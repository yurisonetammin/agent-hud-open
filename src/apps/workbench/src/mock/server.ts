// A loopback HTTP host for the HTTP data source to talk to in a test or by
// hand: the built pages from a directory, and /api/workbench/v1 answered
// by the same `respond` as the demo. It records every request it receives,
// writes included, so a test can show the browser sent none.
import { readFile } from "node:fs/promises";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { extname, resolve, sep } from "node:path";
import {
  workbenchBasePath,
  workbenchOperations,
} from "@agent-hud/protocol/workbench";
import type { NoticeListener } from "../api/workbench-api.ts";
import { readOperations, type Read } from "../api/read.ts";
import { createMockApi, type MockControl } from "./api.ts";
import { respond, takeReply, type RawReply, type Target } from "./respond.ts";

export interface RecordedRequest {
  method: string;
  path: string;
  query: string;
  /** The body of a request that carried one: a write, in this phase. */
  body?: string;
}

export interface MockHost {
  url: string;
  /** Every request, in the order they arrived. */
  requests: RecordedRequest[];
  control: MockControl;
  close(): Promise<void>;
}

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

const eventsPath = workbenchBasePath + workbenchOperations.events.path;
const apiPrefix = workbenchBasePath + "/";

const routes = readOperations.map((operation) => {
  const names: string[] = [];
  const pattern = new RegExp(
    `^${workbenchOperations[operation].path.replace(
      /\{(\w+)\}/g,
      (_match, name: string) => {
        names.push(name);
        return "([^/]+)";
      },
    )}$`,
  );
  return { operation, pattern, names };
});

/** The read a request names, or null when it names none of the read routes. */
export function readOf(path: string, query: URLSearchParams): Read | null {
  for (const route of routes) {
    const match = route.pattern.exec(path);
    if (!match) continue;
    const parameters: Record<string, string | number> = {};
    route.names.forEach((name, index) => {
      parameters[name] = decodeURIComponent(match[index + 1]);
    });
    for (const [name, value] of query)
      parameters[name] = name === "limit" ? Number(value) : value;
    return { operation: route.operation, parameters } as Read;
  }
  return null;
}

function text(request: IncomingMessage): Promise<string> {
  return new Promise((done, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => done(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

/** Starts the host on 127.0.0.1 at a free port. Without `dist` it answers
 * the API alone. */
export async function startMockHost(
  options: { dist?: string; mock?: ReturnType<typeof createMockApi> } = {},
): Promise<MockHost> {
  const mock = options.mock ?? createMockApi();
  const dist = options.dist ? resolve(options.dist) : null;
  const requests: RecordedRequest[] = [];
  const streams = new Map<ServerResponse, AbortController>();

  const reply = (
    response: ServerResponse,
    status: number,
    type: string,
    body: string,
  ) => {
    // The page may have stopped waiting; there is nowhere to answer then.
    if (response.destroyed) return;
    response.writeHead(status, {
      "Content-Type": type,
      "Cache-Control": "no-store",
      "Content-Length": Buffer.byteLength(body),
    });
    response.end(body);
  };
  const errorBody = (code: string, message: string): string =>
    JSON.stringify({
      code,
      message,
      correlationId: `c_http_${requests.length}`,
    });
  /** A reply written by hand goes as it was written, headers included. */
  const written = (response: ServerResponse, reply: RawReply) => {
    if (response.destroyed) return;
    response.writeHead(reply.status, {
      "Content-Type": reply.type ?? types[".json"],
      "Cache-Control": "no-store",
      "Content-Length": Buffer.byteLength(reply.text),
      ...reply.headers,
    });
    response.end(reply.text);
  };

  const stream = async (request: IncomingMessage, response: ServerResponse) => {
    if (mock.control.state.auth !== "ok") {
      reply(
        response,
        mock.control.state.auth === "forbidden" ? 403 : 401,
        types[".json"],
        errorBody("unauthorized", "设备会话无效"),
      );
      return;
    }
    response.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
    });
    response.write("retry: 2000\n\n");
    const controller = new AbortController();
    const since =
      new URL(request.url ?? "/", "http://127.0.0.1").searchParams.get(
        "since",
      ) ?? undefined;
    const listener: NoticeListener = {
      notice: (notice) =>
        response.write(
          `id: ${notice.revision}\ndata: ${JSON.stringify(notice)}\n\n`,
        ),
      state: (state) => {
        if (state === "closed") response.destroy();
      },
    };
    streams.set(response, controller);
    request.on("close", () => {
      controller.abort();
      streams.delete(response);
    });
    mock.api.events(since, listener, controller.signal);
  };

  const serve = async (response: ServerResponse, path: string) => {
    const file = resolve(dist!, path === "/" ? "index.html" : `.${path}`);
    const root = resolve(dist!);
    if (file !== root && !file.startsWith(root + sep)) {
      reply(response, 403, "text/plain; charset=utf-8", "Forbidden");
      return;
    }
    try {
      const bytes = await readFile(file);
      response.writeHead(200, {
        "Content-Type": types[extname(file)] ?? "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      response.end(bytes);
    } catch {
      reply(response, 404, "text/plain; charset=utf-8", "Not found");
    }
  };

  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const method = request.method ?? "GET";
    const recorded: RecordedRequest = {
      method,
      path: url.pathname,
      query: url.search,
    };
    requests.push(recorded);
    if (
      url.pathname === workbenchBasePath ||
      url.pathname.startsWith(apiPrefix)
    ) {
      const body =
        method === "GET" || method === "HEAD" ? "" : await text(request);
      recorded.body = body || undefined;
      const read = readOf(
        url.pathname.slice(workbenchBasePath.length),
        url.searchParams,
      );
      // A reply written by hand comes first, for the stream as for a read.
      const target: Target | undefined =
        url.pathname === eventsPath ? "events" : read?.operation;
      const hand =
        method === "GET" && target
          ? takeReply(mock.control.state, target)
          : undefined;
      if (hand) return written(response, hand);
      if (mock.control.state.auth === "offline") {
        request.socket.destroy();
        return;
      }
      if (url.pathname === eventsPath) return stream(request, response);
      if (!read)
        return reply(
          response,
          405,
          types[".json"],
          errorBody("read_only", "这个阶段只读：没有这个接口，也不接受写操作"),
        );
      if (workbenchOperations[read.operation].method !== method)
        return reply(
          response,
          405,
          types[".json"],
          errorBody("method_not_allowed", "只接受 GET"),
        );
      // A slow answer, when a test asked for one, is slow over HTTP too.
      const slow = mock.control.state.slows.get(read.operation);
      if (slow) await new Promise((done) => setTimeout(done, slow));
      const answer = respond(mock.control.state, read);
      return reply(
        response,
        answer.status,
        types[".json"],
        JSON.stringify(answer.body),
      );
    }
    if (!dist)
      return reply(response, 404, "text/plain; charset=utf-8", "Not found");
    return serve(response, url.pathname);
  };

  const server = createServer((request, response) => {
    // A client that stopped waiting must not take the host down with it.
    handle(request, response).catch(() => response.destroy());
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");
  const heartbeat = setInterval(() => {
    for (const [response] of streams) response.write(": ping\n\n");
  }, 15_000);

  return {
    url: `http://127.0.0.1:${address.port}`,
    requests,
    control: mock.control,
    async close() {
      clearInterval(heartbeat);
      for (const controller of streams.values()) controller.abort();
      streams.clear();
      mock.control.drop();
      server.closeAllConnections?.();
      await new Promise<void>((done) => server.close(() => done()));
    },
  };
}
