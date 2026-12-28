import type { Json } from "../contract/spec.ts";
// The mock answers as the specification says: every answer is what its
// schema allows, cursors page without repeats or gaps, a grant that is
// missing is a 403, an unknown object a 404, and two adapter instances
// with the same native id are still two sessions.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  loadSpec,
  operationsOf,
  resolveRef,
  type Schema,
} from "../contract/spec.ts";
import { validate } from "../contract/validate.ts";
import { WorkbenchError } from "../src/api/errors.ts";
import type { Read } from "../src/api/read.ts";
import { createMockApi } from "../src/mock/api.ts";
import { mockData } from "../src/mock/data.ts";
import {
  advance,
  mockState,
  respond,
  revisionOf,
} from "../src/mock/respond.ts";

const spec = loadSpec();

function schemaOf(operation: string): Schema {
  const entry = operationsOf(spec).find(
    (candidate) => candidate.operation.operationId === operation,
  );
  assert.ok(entry, operation);
  const content =
    entry.operation.responses["200"].content?.["application/json"];
  assert.ok(content?.schema?.$ref, `${operation} names its success schema`);
  return resolveRef(spec, content.schema.$ref) as Schema;
}

const data = mockData();
const firstSession = data.sessions[0];
const firstAgent = data.agents[0];

test("every read answers 200 with a body its schema allows", () => {
  const state = mockState(data);
  const reads: Read[] = [
    { operation: "me", parameters: {} },
    { operation: "projects", parameters: {} },
    { operation: "sessions", parameters: { projectId: "p_hud_a" } },
    {
      operation: "session",
      parameters: { sessionKey: firstSession.sessionKey },
    },
    {
      operation: "history",
      parameters: { sessionKey: firstSession.sessionKey },
    },
    { operation: "operations", parameters: {} },
    {
      operation: "operation",
      parameters: { operationId: data.operations[0].operationId },
    },
    { operation: "requests", parameters: {} },
    { operation: "exchanges", parameters: {} },
    { operation: "held", parameters: {} },
    { operation: "agents", parameters: {} },
    {
      operation: "agentCapabilities",
      parameters: { agentKey: firstAgent.agentKey },
    },
    { operation: "agentHealth", parameters: { agentKey: firstAgent.agentKey } },
  ];
  for (const read of reads) {
    const answer = respond(state, read);
    assert.equal(answer.status, 200, read.operation);
    assert.deepEqual(
      validate(spec, schemaOf(read.operation), answer.body as Json),
      [],
      read.operation,
    );
  }
});

test("the mock data itself is what the schemas allow", () => {
  const { schemas } = spec.components;
  for (const [name, session] of data.sessions.entries()) {
    assert.deepEqual(
      validate(spec, schemas.Session, session),
      [],
      `session ${name}`,
    );
    for (const [index, item] of data.history[session.sessionKey]?.entries() ??
      [])
      assert.deepEqual(
        validate(spec, schemas.Item, item),
        [],
        `item ${session.sessionKey}#${index}`,
      );
  }
  for (const [name, agent] of data.agents.entries())
    assert.deepEqual(validate(spec, schemas.Agent, agent), [], `agent ${name}`);
  for (const [key, capabilities] of Object.entries(data.capabilities))
    for (const capability of capabilities)
      assert.deepEqual(
        validate(spec, schemas.AgentCapability, capability),
        [],
        key,
      );
  for (const [key, channels] of Object.entries(data.health))
    for (const channel of channels)
      assert.deepEqual(validate(spec, schemas.AgentChannel, channel), [], key);
});

test("the demo shows each case the task book asks for", () => {
  const names = data.projects.map((project) => project.name);
  assert.equal(
    names.filter((name) => name === "hud").length,
    2,
    "same-named projects",
  );
  assert.ok(
    data.projects.some((project) => project.sessionCount === 0),
    "an empty project",
  );
  const sameNative = data.sessions.filter(
    (session) => session.nativeId === "0f-7777-0001",
  );
  assert.equal(sameNative.length, 2);
  assert.notEqual(sameNative[0].adapterInstance, sameNative[1].adapterInstance);
  assert.notEqual(sameNative[0].sessionKey, sameNative[1].sessionKey);
  const labels = data.agents.map((agent) => agent.label);
  for (const label of [
    "Cursor IDE",
    "Cursor Agent",
    "Codex",
    "ZCode",
    "WorkBuddy",
    "OpenCode",
  ])
    assert.ok(labels.includes(label), label);
  assert.ok(
    data.agents.some((agent) => agent.sessionCount === 0),
    "an agent with no session",
  );
  assert.ok(
    data.agents.some((agent) => agent.mode === "unknown"),
    "an unknown adapter",
  );
  assert.ok(
    data.held.some((item) => item.reasonCode === "waitsTurnEnd"),
    "waits for turn end",
  );
  assert.ok(
    data.held.some((item) => item.reasonCode === "idleRestricted"),
    "idle restricted",
  );
  assert.ok(
    data.exchanges.some((item) => item.replyTo !== undefined),
    "a reply chain",
  );
  assert.ok(
    data.exchanges.some((item) => item.state === "refused"),
    "a refusal",
  );
  assert.ok(
    data.exchanges.some((item) => item.state === "expired"),
    "an expiry",
  );
  assert.ok(
    data.requests.some(
      (request) => new Date(request.expiresAt!).getTime() < Date.now(),
    ),
    "an expired request",
  );
  const states = data.capabilities.ag_cursor_ide;
  assert.equal(
    states.find((entry) => entry.feature === "idle")?.state,
    "desktopWakeOnly",
  );
  assert.equal(
    states.find((entry) => entry.feature === "agentReceive")?.state,
    "waitsTurnEnd",
  );
  assert.equal(
    data.capabilities.ag_cursor_agent.find((entry) => entry.feature === "idle")
      ?.state,
    "available",
  );
});

test("cursors page through a list without repeats or gaps", () => {
  const state = mockState(data);
  const keys: string[] = [];
  let cursor: string | undefined;
  for (let guard = 0; guard < 20; guard += 1) {
    const answer = respond(state, {
      operation: "sessions",
      parameters: { projectId: "p_hud_a", limit: 2, cursor },
    });
    const body = answer.body as {
      items: { sessionKey: string }[];
      next?: string;
    };
    keys.push(...body.items.map((item) => item.sessionKey));
    cursor = body.next;
    if (!cursor) break;
  }
  const expected = data.sessions
    .filter((session) => session.projectId === "p_hud_a")
    .map((s) => s.sessionKey);
  assert.deepEqual(keys, expected);
});

test("history pages backwards, oldest first on every page, to the very start", () => {
  const state = mockState(data);
  const sessionKey = "s_cx_desk_1";
  const collected: string[] = [];
  let before: string | undefined;
  let pages = 0;
  for (let guard = 0; guard < 20; guard += 1) {
    const answer = respond(state, {
      operation: "history",
      parameters: { sessionKey, limit: 30, before },
    });
    const body = answer.body as {
      items: { itemId: string }[];
      before?: string;
    };
    assert.deepEqual(validate(spec, schemaOf("history"), body), []);
    collected.unshift(...body.items.map((item) => item.itemId));
    before = body.before;
    pages += 1;
    if (!before) break;
  }
  assert.equal(pages, 3);
  assert.equal(collected.length, data.history[sessionKey].length);
  assert.deepEqual(
    collected,
    data.history[sessionKey].map((item) => item.itemId),
  );
  assert.equal(new Set(collected).size, collected.length);
});

test("a cursor the host no longer knows is gone", () => {
  const state = mockState(data);
  const answer = respond(state, {
    operation: "history",
    parameters: { sessionKey: "s_cx_desk_1", before: "i_removed" },
  });
  assert.equal(answer.status, 410);
});

test("grants, missing routes and unknown objects are told apart", async () => {
  const { api, control } = createMockApi();
  const failure = (read: Read) =>
    api.read(read).catch((error: unknown) => (error as WorkbenchError).failure);
  assert.deepEqual(
    await failure({
      operation: "session",
      parameters: { sessionKey: "s_none" },
    }),
    { kind: "notFound" },
  );
  assert.deepEqual(
    await failure({
      operation: "agentHealth",
      parameters: { agentKey: "ag_none" },
    }),
    { kind: "notFound" },
  );
  control.set({ unimplemented: ["agents", "agentCapabilities"] });
  assert.deepEqual(await failure({ operation: "agents", parameters: {} }), {
    kind: "unimplemented",
    operation: "agents",
  });
  control.set({ unimplemented: [] });
  control.set({ scopes: ["list"] });
  assert.deepEqual(await failure({ operation: "requests", parameters: {} }), {
    kind: "forbidden",
  });
  assert.deepEqual(await failure({ operation: "held", parameters: {} }), {
    kind: "forbidden",
  });
  assert.deepEqual(
    await failure({
      operation: "history",
      parameters: { sessionKey: "s_cur_ide_1" },
    }),
    { kind: "forbidden" },
  );
  assert.equal(
    (
      await api.read({
        operation: "sessions",
        parameters: { projectId: "p_hud_a" },
      })
    ).items.length,
    5,
  );
  control.set({ auth: "unauthorized" });
  assert.deepEqual(await failure({ operation: "me", parameters: {} }), {
    kind: "unauthorized",
  });
  control.set({ auth: "forbidden" });
  assert.deepEqual(await failure({ operation: "me", parameters: {} }), {
    kind: "forbidden",
  });
  control.set({ auth: "offline" });
  assert.deepEqual(await failure({ operation: "me", parameters: {} }), {
    kind: "offline",
  });
  control.set({ auth: "ok" });
  control.fail(500, "projects");
  assert.deepEqual(await failure({ operation: "projects", parameters: {} }), {
    kind: "error",
    status: 500,
  });
  assert.equal(
    (await api.read({ operation: "projects", parameters: {} })).items.length,
    4,
    "a failure is spent once",
  );
});

test("the mock API records what it was asked and answers from the revision now", async () => {
  const { api, control } = createMockApi();
  await api.read({ operation: "me", parameters: {} });
  await api.read({ operation: "agents", parameters: { projectId: "p_notes" } });
  assert.deepEqual(
    control.reads.map((read) => read.operation),
    ["me", "agents"],
  );
  advance(control.state);
  assert.equal(
    (await api.read({ operation: "me", parameters: {} })).revision,
    revisionOf(control.state),
  );
  // Agents with no session are listed for any project.
  const agents = await api.read({
    operation: "agents",
    parameters: { projectId: "p_sandbox" },
  });
  assert.ok(agents.items.every((agent) => agent.sessionCount === 0));
  // An exchange is listed for a session on either end.
  const sent = await api.read({
    operation: "exchanges",
    parameters: { sessionKey: "s_cur_ide_1" },
  });
  assert.deepEqual(sent.items.map((item) => item.exchangeId).sort(), [
    "m_101",
    "m_102",
    "m_103",
  ]);
});

test("notices reach listeners, repeats are the listener's to drop, and a resume from a stale revision resets", () => {
  const { api, control } = createMockApi();
  const got: unknown[] = [];
  const states: string[] = [];
  const controller = new AbortController();
  api.events(
    undefined,
    {
      notice: (notice) => got.push(notice),
      state: (state) => states.push(state),
    },
    controller.signal,
  );
  api.events(
    "r_0",
    {
      notice: (notice) => got.push(notice),
      state: (state) => states.push(state),
    },
    controller.signal,
  );
  assert.deepEqual(states, ["open", "open"]);
  assert.deepEqual(got, [
    {
      type: "reset",
      revision: "r_1",
      resources: got[0] ? (got[0] as { resources: string[] }).resources : [],
    },
  ]);
  got.length = 0;
  control.touch({ resources: ["requests"] });
  control.deliver({
    type: "revision",
    revision: "r_1",
    resources: ["requests"],
  });
  control.deliver({
    type: "revision",
    revision: "r_1",
    resources: ["requests"],
  });
  assert.equal(
    got.length,
    6,
    "each of two listeners hears each of three notices",
  );
  control.drop();
  assert.deepEqual(states.slice(-2), ["closed", "closed"]);
  got.length = 0;
  control.touch({ resources: ["held"] });
  assert.equal(got.length, 0, "a dropped listener hears nothing");
});
