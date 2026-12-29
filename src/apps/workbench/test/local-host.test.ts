import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import type { Desktop } from "../host/desktop.ts";
import { keys, projectView } from "../host/projection.ts";
import { read } from "../host/routes.ts";
import type { Responses } from "../src/api/read.ts";
import { malformed } from "../src/api/shape.ts";

const project = resolve("isolated-project");
const native = {
  id: "native-007",
  source: "codex",
  clientId: "codex-desktop",
  state: "idle",
  updatedAt: "2026-01-02T03:04:05Z",
  cwd: project,
  title: "private title",
  logPath: "private-location",
};
const messages = [
  { role: "system", text: "secret" },
  { role: "user", text: "first" },
  { role: "assistant", text: "secret", toolCall: {} },
  { role: "assistant", text: "secret", toolCallId: "internal" },
  { role: "developer", text: "secret" },
  { role: "tool", text: "secret" },
  { role: "assistant", text: "last" },
];
async function setup(history = false, exchanges = false) {
  const grant = { project, history, key: keys(), exchanges };
  let calls = 0;
  const desktop: Desktop = {
    exchanges: async (p) => {
      assert.equal(p, project);
      const entry = {
        id: "parent",
        from: native.id,
        to: "second",
        asked: true,
        state: "started",
        sentAtMs: 1760000000000,
        text: "private",
        fingerprint: "private",
      };
      return [
        { ...entry, id: "outside", from: "third" },
        { ...entry, id: "ambiguous", to: "shared" },
        {
          ...entry,
          id: "child",
          from: "second",
          to: native.id,
          replyTo: "parent",
          repliedBy: "outside",
        },
        { ...entry, repliedBy: "child", replyTo: "ambiguous" },
      ];
    },
    snapshot: async () => ({
      mode: "live",
      sessions: [
        native,
        { ...native, id: "second" },
        { ...native, id: "third", cwd: resolve(project, "child") },
        { ...native, id: "shared" },
        { ...native, id: "shared", cwd: resolve("another") },
      ],
    }),
    catalog: async () => [
      {
        agentKey: "codex-desktop",
        engine: "codex",
        name: "Codex",
        capabilities: { receive: true, delivery: "queue" },
      },
      {
        agentKey: "ext",
        engine: "external",
        name: "New client",
        capabilities: { receive: false, send: false },
      },
    ],
    detail: async (id) => {
      calls++;
      return { session: { ...native, id }, messages, messagesComplete: false };
    },
  };
  const view = await projectView(desktop, grant);
  const get = async <T extends keyof Responses>(
    op: T,
    path: string,
    query = "",
  ) => {
    const result = await read(
      path,
      new URLSearchParams(query),
      desktop,
      grant,
      view,
      "2026-01-02T03:14:05Z",
    );
    assert.equal(malformed(op, result), null);
    return result as Responses[T];
  };
  const session = [...view.sessions.values()][0].session;
  const path = "/sessions/" + session.sessionKey;
  return { get, session, path, grant, desktop, view, calls: () => calls };
}

test("exchange metadata requires read and exchanges access and removes out-of-project links", async () => {
  for (const [history, exchanges] of [
    [false, false],
    [true, false],
    [false, true],
  ]) {
    const { get } = await setup(history, exchanges);
    await assert.rejects(get("exchanges", "/exchanges"), /exchangesDenied/);
  }
  const { get, session } = await setup(true, true);
  assert((await get("me", "/me")).scopes.includes("exchanges"));
  const visible = await get("exchanges", "/exchanges");
  assert.equal(visible.items.length, 2);
  const [child, parent] = visible.items;
  assert.equal(parent.fromSession, session.sessionKey);
  assert.equal(parent.repliedBy, child.exchangeId);
  assert.equal(child.replyTo, parent.exchangeId);
  assert.equal(parent.replyTo, undefined);
  assert.equal(child.repliedBy, undefined);
  assert(
    !/native-007|outside|private|parent|child|fingerprint/.test(
      JSON.stringify(visible),
    ),
  );
  const first = await get("exchanges", "/exchanges", "limit=1");
  assert.equal(
    (await get("exchanges", "/exchanges", "cursor=" + first.next)).items[0]
      .exchangeId,
    parent.exchangeId,
  );
  await assert.rejects(
    get("exchanges", "/exchanges", "sessionKey=other"),
    /sessionUnknown/,
  );
  await assert.rejects(
    get(
      "exchanges",
      "/exchanges",
      "sessionKey=" + session.sessionKey + "&cursor=" + first.next,
    ),
    /expiredCursor/,
  );
});

test("exact directory only, ambiguous native ids hidden, keys bound to this grant", async () => {
  const { get, path } = await setup();
  const data = await get("sessions", "/sessions");
  assert.equal(data.items.length, 2);
  assert(!/private|native-007|isolated-project/.test(JSON.stringify(data)));
  assert.deepEqual((await get("me", "/me")).scopes, ["list"]);
  await assert.rejects((await setup()).get("session", path), { status: 404 });
  await assert.rejects(get("sessions", "/sessions", "projectId=ungranted"), {
    status: 403,
  });
});

test("list access never asks the desktop to open a transcript", async () => {
  const { get, path, calls } = await setup();
  await assert.rejects(get("history", path + "/history"), { status: 403 });
  assert.equal(calls(), 0);
});

test("bounded user and assistant history excludes tool messages and private metadata", async () => {
  const { get, path } = await setup(true);
  const last = await get("history", path + "/history", "limit=1");
  assert.equal(last.availability, "partial");
  assert.deepEqual(
    last.items.map((i) => i.text),
    ["last"],
  );
  const prev = await get("history", path + "/history", "before=" + last.before);
  assert.deepEqual(
    prev.items.map((i) => i.text),
    ["first"],
  );
  assert(!/native-007|private|secret/.test(JSON.stringify([prev, last])));
  await assert.rejects(get("history", path + "/history", "before=old"), {
    status: 410,
  });
});

test("a session moved between snapshot and detail fails closed", async () => {
  const { desktop, get, path } = await setup(true);
  for (const change of [
    { id: "changed" },
    { source: "other" },
    { cwd: resolve("other") },
    { clientId: "different" },
  ]) {
    desktop.detail = async () => ({
      session: { ...native, ...change },
      messages,
    });
    await assert.rejects(
      get("history", path + "/history"),
      /Desktop session changed/,
    );
  }
});

test("session without a transcript reports unread, malformed messages still fail closed", async () => {
  const { desktop, get, path } = await setup(true);
  desktop.detail = async () => ({
    session: native,
    turns: [],
    calls: [{ text: "private" }],
  });
  const page = await get("history", path + "/history");
  assert.equal(page.availability, "unread");
  assert.deepEqual(page.items, []);
  desktop.detail = async () => ({ session: native, turns: [], messages: null });
  await assert.rejects(
    get("history", path + "/history"),
    /Invalid desktop list/,
  );
});

test("no cross-resource cursors, duplicate parameters or invalid sizes", async () => {
  const { get } = await setup();
  const page = await get("sessions", "/sessions", "limit=1");
  const next = await get("sessions", "/sessions", "cursor=" + page.next);
  assert.equal(next.items.length, 1);
  assert.notEqual(page.items[0].sessionKey, next.items[0].sessionKey);
  await assert.rejects(get("agents", "/agents", "cursor=" + page.next), {
    status: 410,
  });
  for (const q of ["limit=0", "limit=101", "limit=1&limit=2", "limit=NaN"])
    await assert.rejects(get("sessions", "/sessions", q), { status: 400 });
});

test("capability queries require a session of that client, health never infers liveness", async () => {
  const { session, get } = await setup();
  const agents = await get("agents", "/agents");
  assert.deepEqual(
    agents.items.map((v) => v.sessionCount),
    [2, 0],
  );
  const foreign = "/agents/" + agents.items[1].agentKey;
  await assert.rejects(
    get(
      "agentCapabilities",
      foreign + "/capabilities",
      "sessionKey=" + session.sessionKey,
    ),
    { status: 404 },
  );
  const path = "/agents/" + session.agentKey;
  const health = await get("agentHealth", path + "/health");
  assert.equal(health.channels[0].state, "unknown");
  const caps = await get("agentCapabilities", path + "/capabilities");
  const scoped = await get(
    "agentCapabilities",
    path + "/capabilities",
    "sessionKey=" + session.sessionKey,
  );
  const state = (agent: Responses["agentCapabilities"], feature: string) =>
    agent.capabilities.find((v) => v.feature === feature)?.state;
  assert.equal(state(caps, "agentReceive"), "available");
  assert.equal(state(scoped, "agentReceive"), "unknown");
  assert.equal(state(scoped, "history"), "needsAuthorization");
  assert.notEqual(scoped.capabilityVersion, caps.capabilityVersion);
  assert.equal(
    caps.capabilities.find((c) => c.feature === "idle")?.state,
    "unknown",
  );
});

test("rejects demo mode and duplicate agent keys without a mock fallback", async () => {
  const { grant, desktop } = await setup();
  await assert.rejects(
    projectView(
      { ...desktop, snapshot: async () => ({ mode: "demo", sessions: [] }) },
      grant,
    ),
  );
  const a = { agentKey: "dup", name: "Duplicate", capabilities: {} };
  await assert.rejects(
    projectView({ ...desktop, catalog: async () => [a, a] }, grant),
  );
});
