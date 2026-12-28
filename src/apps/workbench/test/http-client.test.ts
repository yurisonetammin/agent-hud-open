// The same-origin HTTP data source against a fetch that stands in for the
// browser's: what it asks for, how it says no, and what it makes of the
// host's answers. Nothing here opens a connection.
import { test } from "node:test";
import assert from "node:assert/strict";
import { workbenchBasePath } from "@agent-hud/protocol/workbench";
import { drain, eventsUrl, parseNotice } from "../src/api/events.ts";
import { WorkbenchError } from "../src/api/errors.ts";
import { createHttpApi } from "../src/api/http.ts";
import type { Read } from "../src/api/read.ts";

const json = (
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });

function harness(answer: () => Response = () => json({})) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return Promise.resolve(answer());
  };
  return { calls, api: createHttpApi({ fetch }) };
}

const reads: Read[] = [
  { operation: "me", parameters: {} },
  { operation: "projects", parameters: { limit: 10 } },
  { operation: "sessions", parameters: { projectId: "p_1" } },
  { operation: "session", parameters: { sessionKey: "s_1" } },
  { operation: "history", parameters: { sessionKey: "s_1", before: "i_1" } },
  { operation: "operations", parameters: { sessionKey: "s_1" } },
  { operation: "operation", parameters: { operationId: "op_1" } },
  { operation: "requests", parameters: {} },
  { operation: "exchanges", parameters: { sessionKey: "s_1" } },
  { operation: "held", parameters: {} },
  { operation: "agents", parameters: { projectId: "p_1" } },
  {
    operation: "agentCapabilities",
    parameters: { agentKey: "ag_1", sessionKey: "s_1" },
  },
  { operation: "agentHealth", parameters: { agentKey: "ag_1" } },
];

test("every read is a GET of a relative address under the specification's base path", async () => {
  const { calls, api } = harness();
  for (const read of reads) await api.read(read);
  assert.equal(calls.length, reads.length);
  for (const call of calls) {
    assert.ok(call.url.startsWith(`${workbenchBasePath}/`), call.url);
    assert.ok(!call.url.includes("://"), "never an absolute address");
    assert.equal(call.init.method, "GET");
    assert.equal(call.init.body, undefined, "a read carries nothing");
    assert.equal(call.init.credentials, "same-origin");
    assert.equal(call.init.mode, "same-origin");
    assert.equal(call.init.redirect, "error");
    assert.equal(call.init.cache, "no-store");
  }
});

test("the only header sent is Accept; no token, no authorization, no custom base", async () => {
  const { calls, api } = harness();
  await api.read({ operation: "me", parameters: {} });
  assert.deepEqual(calls[0].init.headers, { Accept: "application/json" });
  assert.equal(calls[0].url, `${workbenchBasePath}/me`);
  assert.deepEqual(Object.keys(createHttpApi()).sort(), ["events", "read"]);
});

test("the host's statuses become the failures the page can explain", async () => {
  const cases: [number, string, unknown, string][] = [
    [401, "me", {}, "unauthorized"],
    [403, "me", {}, "forbidden"],
    [404, "me", {}, "unimplemented"],
    [404, "agents", {}, "unimplemented"],
    [404, "session", { sessionKey: "s_x" }, "notFound"],
    [405, "held", {}, "unimplemented"],
    [501, "agentHealth", { agentKey: "ag_1" }, "unimplemented"],
    [410, "history", { sessionKey: "s_1", before: "gone" }, "gone"],
    [429, "requests", {}, "busy"],
    [503, "projects", {}, "busy"],
    [422, "sessions", { projectId: "p_1" }, "invalid"],
    [500, "me", {}, "error"],
  ];
  for (const [status, operation, parameters, kind] of cases) {
    const { api } = harness(() =>
      json(
        { code: "some_code", message: "说明", correlationId: "c_7" },
        status,
      ),
    );
    const error = await api
      .read({ operation, parameters } as Read)
      .catch((e: unknown) => e);
    assert.ok(error instanceof WorkbenchError, `${status} ${operation}`);
    assert.equal(error.failure.kind, kind, `${status} ${operation}`);
    assert.equal(error.correlationId, "c_7");
    assert.match(error.message, /some_code/);
    assert.match(error.message, /说明/);
  }
});

test("authorization status survives missing or malformed error details", async () => {
  for (const status of [401, 403]) {
    for (const body of [null, [], { code: { toString: false } }]) {
      const { api } = harness(() => json(body, status));
      await assert.rejects(
        api.read({ operation: "me", parameters: {} }),
        (error: unknown) =>
          error instanceof WorkbenchError &&
          error.failure.kind ===
            (status === 401 ? "unauthorized" : "forbidden"),
      );
    }
  }
});

test("Retry-After and the body's retryAfterMs are both honored", async () => {
  const header = harness(() => json({}, 429, { "Retry-After": "3" }));
  const body = harness(() => json({ retryAfterMs: 1500 }, 503));
  const first = await header.api
    .read({ operation: "me", parameters: {} })
    .catch((e: unknown) => e);
  const second = await body.api
    .read({ operation: "me", parameters: {} })
    .catch((e: unknown) => e);
  assert.deepEqual(
    [(first as WorkbenchError).failure, (second as WorkbenchError).failure],
    [
      { kind: "busy", retryAfterMs: 3000 },
      { kind: "busy", retryAfterMs: 1500 },
    ],
  );
});

test("a host that cannot be reached is offline; an aborted read is aborted", async () => {
  const down = createHttpApi({
    fetch: () => Promise.reject(new TypeError("fetch failed")),
  });
  const offline = await down
    .read({ operation: "me", parameters: {} })
    .catch((e: unknown) => e);
  assert.equal((offline as WorkbenchError).failure.kind, "offline");

  const controller = new AbortController();
  controller.abort();
  const aborted = await down
    .read({ operation: "me", parameters: {} }, controller.signal)
    .catch((e: unknown) => e);
  assert.equal((aborted as WorkbenchError).failure.kind, "aborted");

  const okay = harness();
  const signal = AbortSignal.abort();
  const afterAbort = await okay.api
    .read({ operation: "me", parameters: {} }, signal)
    .catch((e: unknown) => e);
  assert.equal((afterAbort as WorkbenchError).failure.kind, "aborted");
});

test("a page served in place of data means the route is not there", async () => {
  const { api } = harness(
    () => new Response("<!doctype html><title>index</title>", { status: 200 }),
  );
  const error = await api
    .read({ operation: "held", parameters: {} })
    .catch((e: unknown) => e);
  assert.deepEqual((error as WorkbenchError).failure, {
    kind: "unimplemented",
    operation: "held",
  });
});

test("a notice is parsed from the stream, and anything else is ignored", () => {
  assert.deepEqual(
    parseNotice(
      JSON.stringify({
        type: "revision",
        revision: "r_2",
        resources: ["requests", 7, "held"],
        sessionKey: "s_1",
      }),
    ),
    {
      type: "revision",
      revision: "r_2",
      resources: ["requests", "held"],
      sessionKey: "s_1",
    },
  );
  for (const data of [
    "not json",
    "{}",
    '{"type":"surprise","revision":"r","resources":[]}',
    '{"type":"reset","resources":[]}',
    '{"type":"reset","revision":2,"resources":[]}',
  ])
    assert.equal(parseNotice(data), null, data);
});

/** A host whose stream the test writes to, chunk by chunk as a host would. */
function streamHost(
  answer: (init: RequestInit) => Response | Promise<Response>,
) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return Promise.resolve(answer(init ?? {}));
  };
  return { calls, api: createHttpApi({ fetch }) };
}

function chunks() {
  const encoder = new TextEncoder();
  let push: (chunk: Uint8Array) => void = () => {};
  let close: () => void = () => {};
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      push = (chunk) => controller.enqueue(chunk);
      close = () => controller.close();
    },
  });
  return {
    body,
    push: (text: string) => push(encoder.encode(text)),
    close: () => close(),
  };
}

const settled = () => new Promise((done) => setTimeout(done, 10));

test("the stream is a GET asked for like every read, and carries each notice once", async () => {
  const { body, push } = chunks();
  const { calls, api } = streamHost(
    () =>
      new Response(body, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      }),
  );
  const got: unknown[] = [];
  const states: string[] = [];
  const controller = new AbortController();
  api.events(
    "r_9",
    {
      notice: (notice: unknown) => got.push(notice),
      state: (state: string) => states.push(state),
    },
    controller.signal,
  );
  await settled();
  assert.equal(calls[0].url, eventsUrl("r_9"));
  assert.ok(calls[0].url.startsWith(`${workbenchBasePath}/events?since=`));
  assert.equal(calls[0].init.method, "GET");
  assert.equal(calls[0].init.credentials, "same-origin");
  assert.equal(calls[0].init.mode, "same-origin");
  assert.equal(calls[0].init.redirect, "error", "a redirect is refused");
  assert.equal(calls[0].init.cache, "no-store");
  assert.deepEqual(calls[0].init.headers, { Accept: "text/event-stream" });
  assert.deepEqual(states, ["open"]);

  // Split across chunks, with either line ending; a heartbeat and the
  // EventSource's retry hint mean nothing here.
  push("retry: 2000\n\n: ping\n\n");
  push('id: r_10\ndata: {"type":"reset","revision":"r_10",');
  push('"resources":[]}\n\n');
  push(
    'data: not json\n\ndata: {"type":"revision","revision":"r_11","resources":["held",7]}\r\n\r\n',
  );
  await settled();
  assert.deepEqual(got, [
    { type: "reset", revision: "r_10", resources: [], id: "r_10" },
    { type: "revision", revision: "r_11", resources: ["held"] },
  ]);

  // Closed on purpose: nothing more is said of it.
  controller.abort();
  await settled();
  assert.deepEqual(states, ["open"]);
});

test("access denial is distinct from an interrupted or redirected stream", async () => {
  const listen = async (
    answer: (stream: ReturnType<typeof chunks>) => Response | Promise<Response>,
    end?: (stream: ReturnType<typeof chunks>) => void,
  ) => {
    const stream = chunks();
    const { api } = streamHost(() => answer(stream));
    const states: string[] = [];
    api.events(
      undefined,
      {
        notice: () => {},
        state: (state) => states.push(state),
      },
      new AbortController().signal,
    );
    await settled();
    end?.(stream);
    await settled();
    return states;
  };
  const events = { "Content-Type": "text/event-stream" };
  assert.deepEqual(await listen(() => new Response("null", { status: 401 })), [
    "unauthorized",
  ]);
  assert.deepEqual(await listen(() => new Response(null, { status: 403 })), [
    "forbidden",
  ]);
  for (const type of [
    "application/not-text/event-stream-broken",
    "text/event-stream+json",
  ]) {
    assert.deepEqual(
      await listen(
        () =>
          new Response("data: {}\n\n", { headers: { "Content-Type": type } }),
      ),
      ["closed"],
    );
  }
  assert.deepEqual(
    await listen(
      () =>
        new Response("", {
          headers: { "Content-Type": "Text/Event-Stream; charset=utf-8" },
        }),
    ),
    ["open", "closed"],
  );
  assert.deepEqual(
    await listen(() => new Response("<!doctype html>", { status: 200 })),
    ["closed"],
  );
  // Redirected: the browser's fetch refuses it with an error, and the
  // request goes no further.
  assert.deepEqual(
    await listen(() => Promise.reject(new TypeError("Failed to fetch"))),
    ["closed"],
  );
  // Ended by the host.
  assert.deepEqual(
    await listen(
      (stream) => new Response(stream.body, { status: 200, headers: events }),
      (stream) => stream.close(),
    ),
    ["open", "closed"],
  );
});

test("an event is what comes between blank lines, whichever line ending", () => {
  const got: unknown[] = [];
  const drainInto = (text: string) =>
    drain(text, { notice: (notice) => got.push(notice), state: () => {} });
  const first = 'data: {"type":"reset","revision":"r_1","resources":[]}';
  assert.equal(drainInto(first), first, "an unfinished event waits");
  // From where it left off: the id names it; what is not a notice, a
  // heartbeat, and a multi-line body are each dealt with.
  drainInto(
    first +
      "\n\nid: r_1\n\n: beat\n\ndata: not json\n\n" +
      'data: {"type":"revision",\ndata: "revision":"r_2","resources":[]}\r\n\r\n',
  );
  assert.deepEqual(got, [
    { type: "reset", revision: "r_1", resources: [] },
    { type: "revision", revision: "r_2", resources: [] },
  ]);
});
