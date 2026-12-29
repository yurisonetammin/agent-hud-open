import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import type { IncomingMessage } from "node:http";
import { randomUUID } from "node:crypto";
import { deliveries, message, type Binding } from "../host/delivery.ts";
import { keys, projectView } from "../host/projection.ts";
import { read } from "../host/routes.ts";
import type { Desktop } from "../host/desktop.ts";

const origin = "https://127.0.0.1:443";
function input(body: string, headers: Record<string, string> = {}) {
  const stream = Object.assign(Readable.from([Buffer.from(body)]), {
    headers: {
      origin,
      "content-type": "application/json",
      "x-csrf-token": "token",
      "if-match": '"abc"',
      "idempotency-key": randomUUID(),
      ...headers,
    },
  });
  return message(stream as unknown as IncomingMessage, origin, "token");
}
test("queue requires origin, CSRF, a version, UUID and a bounded text-only request", async () => {
  const text = JSON.stringify({ text: "hello" });
  assert.equal((await input(text)).text, "hello");
  for (const [field, status] of Object.entries({
    origin: 403,
    "x-csrf-token": 403,
    "if-match": 428,
    "content-type": 415,
    "idempotency-key": 400,
  })) {
    await assert.rejects(input(text, { [field]: "" }), { status });
  }
  for (const body of [
    null,
    {},
    { text: 12 },
    { text: " " },
    { text: "\0" },
    { text: "中".repeat(2731) },
    { text: "go", options: {} },
    { text: "go", caller: "codex" },
    { text: "go", project: "other" },
  ]) {
    await assert.rejects(input(JSON.stringify(body)), { status: 400 });
  }
  await assert.rejects(input("x".repeat(16385)), { status: 413 });
});
async function setup() {
  const id = randomUUID(),
    project = process.cwd();
  let sent = 0,
    ready = true,
    failed = false,
    stale = false;
  const binding: Binding = {
    session: id,
    probe: async () => ready,
    close() {},
    async call(req) {
      if (req.action === "receipt")
        return { state: "taken", turn: "native-turn", text: "private" };
      sent++;
      assert.equal(req.action, "send");
      if (failed) throw new Error("timeout");
      if (stale) return { stale: true };
      return { state: "queued", reason: "private" };
    },
  };
  const grant = { key: keys(), project, history: true, send: binding };
  const session = {
    id,
    source: "codex",
    clientId: "codex-desktop",
    cwd: project,
    state: "idle",
    updatedAt: "2026-01-01T00:00:00Z",
  };
  const desktop: Desktop = {
    snapshot: async () => ({
      mode: "live",
      sessions: [
        session,
        { ...session, id: "other" },
        { ...session, id: "trae-cn:one", source: "trae-cn", clientId: null },
      ],
    }),
    catalog: async () =>
      ["codex-desktop", "trae-cn"].map((agentKey) => ({
        agentKey,
        name: agentKey,
        capabilities: {
          receive: true,
          delivery: "turnEnd",
          idleRoute: "turnEndOnly",
        },
      })),
    detail: async () => ({}),
    inboxes: async () => [
      { id: "trae-cn:one", source: "trae-cn", route: "desktopWakeOnly" },
    ],
  };
  const view = await projectView(desktop, grant);
  const [one, two, trae] = [...view.sessions.values()].map((x) => x.session);
  const request = {
    match: '"' + one.etag + '"',
    intent: randomUUID(),
    text: "private",
  };
  const jobs = deliveries(binding, grant.key);
  return {
    jobs,
    view,
    one,
    two,
    trae,
    request,
    desktop,
    grant,
    sent: () => sent,
    disable: () => {
      ready = false;
    },
    fail: () => {
      failed = true;
    },
    stale: () => {
      stale = true;
    },
  };
}

test("one authorized session, duplicate intent coalesced before version check, receipt refresh has no native data", async () => {
  const { jobs, view, one, two, request, sent, desktop, grant } = await setup();
  const send = () => jobs.send(view, one.sessionKey, request);
  assert.equal(
    two.capabilities.some((c) => c.action === "send"),
    false,
  );
  await assert.rejects(jobs.send(view, two.sessionKey, request), {
    status: 404,
  });
  await assert.rejects(
    jobs.send(view, one.sessionKey, { ...request, match: '"old"' }),
    { status: 412 },
  );
  const [a, b] = await Promise.all([send(), send()]);
  assert.deepEqual(a, b);
  assert.equal(a.state, "queued");
  assert.deepEqual(
    await jobs.send(view, one.sessionKey, { ...request, match: '"old"' }),
    a,
  );
  await assert.rejects(
    jobs.send(view, one.sessionKey, { ...request, text: "different" }),
    { status: 409 },
  );
  const operations = await jobs.list(view);
  assert.equal(operations[0].state, "taken");
  assert.doesNotMatch(JSON.stringify(operations), /private|native-turn/);
  const route = (path: string) =>
    read(
      path,
      new URLSearchParams(),
      desktop,
      grant,
      { ...view, operations },
      "",
    );
  assert.deepEqual(await route("/operations/" + a.operationId), operations[0]);
  await assert.rejects(route("/operations/missing"), { status: 404 });
  assert.equal(sent(), 1);
});

test("ambiguous submissions are reconciled without a second send", async () => {
  const { jobs, view, one, request, sent, fail } = await setup();
  fail();
  for (let i = 0; i < 2; i++)
    assert.equal(
      (await jobs.send(view, one.sessionKey, request)).state,
      "uncertain",
    );
  assert.equal(sent(), 1);
  assert.equal((await jobs.list(view))[0].state, "taken");
  view.sessions.clear();
  assert.deepEqual(await jobs.list(view), []);
});

test("desktop stale result never becomes a receipt and disabled route cannot submit", async () => {
  const { jobs, view, one, request, stale, disable, desktop, grant, sent } =
    await setup();
  stale();
  await assert.rejects(jobs.send(view, one.sessionKey, request), {
    status: 412,
  });
  assert.deepEqual(await jobs.list(view), []);
  disable();
  const next = await projectView(desktop, grant);
  const entry = next.sessions.get(one.sessionKey)!;
  await assert.rejects(
    jobs.send(next, one.sessionKey, {
      ...request,
      match: '"' + entry.session.etag + '"',
    }),
    { status: 409 },
  );
  assert.equal(sent(), 1);
});

test("only a matching inbox changes the session's idle capability, no live connection inferred", async () => {
  const { one, two, trae, view, desktop, grant } = await setup();
  const get = async (s: typeof one) => {
    const data = await read(
      "/agents/" + s.agentKey + "/capabilities",
      new URLSearchParams({ sessionKey: s.sessionKey }),
      desktop,
      grant,
      view,
      "",
    );
    assert(
      "evaluatedAt" in data && "capabilities" in data && data.capabilities,
    );
    return data.capabilities;
  };
  assert(
    (await get(trae)).some(
      (c) => c.feature === "idle" && c.state === "desktopWakeOnly",
    ),
  );
  assert(
    (await get(one)).some(
      (c) => c.feature === "userSend" && c.state === "available",
    ),
  );
  assert(
    !(await get(two)).some(
      (c) => c.feature === "userSend" || c.state === "desktopWakeOnly",
    ),
  );
  const old = await projectView({ ...desktop, inboxes: undefined }, grant);
  assert.notEqual(old.revision, view.revision);
});
