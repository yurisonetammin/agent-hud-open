import { randomUUID, X509Certificate } from "node:crypto";
import { readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { createServer } from "node:https";
import type { ServerResponse } from "node:http";
import { join, extname } from "node:path";
import {
  workbenchBasePath as base,
  workbenchOperations as routes,
  type Event,
} from "@agent-hud/protocol/workbench";
import { policy } from "../src/csp.ts";
import type { Desktop } from "./desktop.ts";
import { keys, projectView, type View } from "./projection.ts";
import { read, Fault } from "./routes.ts";

interface Options {
  cert: Buffer;
  key: Buffer;
  clientCert: Buffer;
  desktop: Desktop;
  project: string;
  history?: boolean;
  exchanges?: boolean;
}

function files() {
  // Dedicated Vite build, never the demo build or the desktop bundle.
  const dir = join(import.meta.dirname, "dist");
  const result = new Map<string, { type: string; bytes: Buffer }>();
  result.set("/", {
    type: "text/html; charset=utf-8",
    bytes: readFileSync(join(dir, "index.html")),
  });
  const types = new Map([
    [".js", "text/javascript"],
    [".css", "text/css"],
    [".woff2", "font/woff2"],
  ]);
  for (const file of readdirSync(join(dir, "assets"), {
    withFileTypes: true,
  })) {
    const type = types.get(extname(file.name));
    if (file.isFile() && type)
      result.set("/assets/" + file.name, {
        type,
        bytes: readFileSync(join(dir, "assets", file.name)),
      });
  }
  return result;
}

function event(res: ServerResponse, notice: Event) {
  res.write("data: " + JSON.stringify(notice) + "\n\n");
}

export async function localHost(options: Options) {
  const assets = files();
  const pin = new X509Certificate(options.clientCert).fingerprint256;
  const project = realpathSync.native(options.project);
  if (!statSync(project).isDirectory())
    throw new Error("Project directory required");
  if (options.exchanges && !options.history)
    throw new Error("Reading exchanges requires history access");
  const grant = {
    key: keys(),
    project,
    history: options.history === true,
    exchanges: options.exchanges === true,
  };
  const expires = Date.now() + 15 * 60_000;
  const streams = new Set<ServerResponse>();
  let closed = false;
  let pending: Promise<View> | undefined;
  let until = 0;
  function current() {
    if (!pending || Date.now() >= until) {
      until = Infinity;
      pending = projectView(options.desktop, grant).finally(() => {
        until = Date.now() + 1000;
      });
    }
    return pending;
  }
  let origin = "";
  function check() {
    if (closed || Date.now() >= expires) throw new Fault(401, "expired");
  }
  async function handle(
    req: import("node:http").IncomingMessage,
    res: ServerResponse,
  ) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      policy + "; frame-ancestors 'none'",
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    const socket = req.socket as import("node:tls").TLSSocket;
    if (
      !socket.authorized ||
      socket.getPeerCertificate()?.fingerprint256 !== pin
    )
      throw new Fault(403, "clientDenied");
    if (
      "https://" + req.headers.host !== origin ||
      (req.headers.origin !== undefined && req.headers.origin !== origin) ||
      !["none", "same-origin"].includes(req.headers["sec-fetch-site"] ?? "none")
    )
      throw new Fault(403, "originDenied");
    check();
    if (req.method !== "GET") throw new Fault(405, "readOnly");
    if (
      !req.url?.startsWith("/") ||
      req.url.startsWith("//") ||
      req.url.includes("\\")
    )
      throw new Fault(400, "invalidPath");
    const { pathname, searchParams } = new URL(req.url, origin);
    const asset = assets.get(pathname);
    if (asset) {
      res.writeHead(200, { "Content-Type": asset.type });
      return res.end(asset.bytes);
    }
    if (!pathname.startsWith(base + "/")) throw new Fault(404, "unknownPath");
    const path = pathname.slice(base.length);
    const view = await current();
    check();
    if (path === routes.events.path) {
      if (streams.size >= 4) throw new Fault(429, "streamLimit");
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "X-Accel-Buffering": "no",
      });
      streams.add(res);
      let revision = searchParams.get("since");
      function update(value: View) {
        if (revision !== value.revision) {
          event(res, {
            type: revision === null ? "reset" : "revision",
            revision: value.revision,
            resources: [
              "projects",
              "sessions",
              "history",
              ...(grant.exchanges ? ["exchanges" as const] : []),
              "agents",
              "capabilities",
            ],
          });
          revision = value.revision;
        } else res.write(": connected\n\n");
      }
      update(view);
      let busy = false;
      const poll = setInterval(async () => {
        if (busy || res.writableNeedDrain) return;
        busy = true;
        try {
          const next = await current();
          check();
          if (!res.destroyed && !res.writableEnded) update(next);
        } catch {
          res.end();
        } finally {
          busy = false;
        }
      }, 4000);
      res.on("close", () => {
        clearInterval(poll);
        streams.delete(res);
      });
      return;
    }
    const body = await read(
      path,
      searchParams,
      options.desktop,
      grant,
      view,
      new Date(expires).toISOString(),
    );
    check();
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  }
  const server = createServer(
    {
      cert: options.cert,
      key: options.key,
      ca: options.clientCert,
      requestCert: true,
      rejectUnauthorized: true,
      minVersion: "TLSv1.2",
    },
    (req, res) => {
      void handle(req, res).catch((err) => {
        if (res.headersSent) return res.end();
        const fault =
          err instanceof Fault ? err : new Fault(503, "desktopUnavailable");
        res.writeHead(fault.status, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            code: fault.message,
            message: fault.message,
            correlationId: randomUUID(),
          }),
        );
      });
    },
  );
  server.maxConnections = 16;
  server.headersTimeout = 5000;
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("No loopback listener");
  origin = "https://127.0.0.1:" + address.port;
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(expiry);
    for (const stream of streams) {
      event(stream, {
        type: "revoked",
        revision: grant.key("expired"),
        resources: [],
      });
      stream.end();
    }
    server.close();
    setTimeout(() => server.closeAllConnections(), 250).unref();
  }
  const expiry = setTimeout(close, Math.max(1, expires - Date.now()));
  return { origin, close };
}
