// Where a read goes: built from the generated operation table, in the
// terms the OpenAPI file states them. One read has one address, whatever
// order its parameters were given in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSpec, operationsOf } from "../contract/spec.ts";
import {
  locate,
  readOperations,
  type Read,
  type ReadOperation,
} from "../src/api/read.ts";

/** A read of every operation with every parameter given. The mapped type
 * makes this file fail to compile should `Read` and the specification
 * disagree on a parameter's name. */
const samples: { [O in ReadOperation]: Read<O> } = {
  me: { operation: "me", parameters: {} },
  projects: {
    operation: "projects",
    parameters: { cursor: "p_hud_b", limit: 20 },
  },
  sessions: {
    operation: "sessions",
    parameters: { projectId: "p_hud_a", cursor: "s_9", limit: 20 },
  },
  session: { operation: "session", parameters: { sessionKey: "s_1" } },
  history: {
    operation: "history",
    parameters: { sessionKey: "s_1", before: "i_5", limit: 20 },
  },
  operations: {
    operation: "operations",
    parameters: { sessionKey: "s_1", cursor: "op_7", limit: 20 },
  },
  operation: { operation: "operation", parameters: { operationId: "op_1" } },
  requests: {
    operation: "requests",
    parameters: { cursor: "rq_2", limit: 20 },
  },
  exchanges: {
    operation: "exchanges",
    parameters: { sessionKey: "s_1", cursor: "m_3", limit: 20 },
  },
  held: { operation: "held", parameters: { cursor: "h_2", limit: 20 } },
  agents: {
    operation: "agents",
    parameters: { projectId: "p_hud_a", cursor: "ag_3", limit: 20 },
  },
  agentCapabilities: {
    operation: "agentCapabilities",
    parameters: { agentKey: "ag_1", projectId: "p_hud_a", sessionKey: "s_1" },
  },
  agentHealth: {
    operation: "agentHealth",
    parameters: { agentKey: "ag_1", projectId: "p_hud_a" },
  },
};

test("every read is a GET whose path and query are the specification's", () => {
  const spec = loadSpec();
  for (const operation of readOperations) {
    const sample = samples[operation];
    const entry = operationsOf(spec).find(
      (candidate) => candidate.operation.operationId === operation,
    );
    assert.ok(entry, `${operation} is in the specification`);
    const locator = locate(sample as Read);
    assert.equal(locator.method, "GET", operation);
    assert.equal(entry.method, "GET", operation);
    const parameters = Object.fromEntries(
      Object.entries(sample.parameters).filter(
        ([, value]) => value !== undefined,
      ),
    ) as Record<string, string | number>;
    const expectedPath = entry.path.replace(
      /\{(\w+)\}/g,
      (_match, name: string) => String(parameters[name]),
    );
    assert.equal(locator.path, expectedPath, operation);
    const query = [...new URLSearchParams(locator.query).keys()].sort();
    const expectedQuery = (entry.operation.parameters ?? [])
      .filter((parameter) => parameter.in === "query")
      .map((parameter) => parameter.name)
      .sort();
    assert.deepEqual(
      query,
      expectedQuery,
      `${operation} sends the file's query parameters`,
    );
    const names = (entry.operation.parameters ?? [])
      .map((parameter) => parameter.name)
      .sort();
    assert.deepEqual(
      Object.keys(parameters).sort(),
      names,
      `${operation} names the file's parameters`,
    );
  }
});

test("a parameter left out is not sent", () => {
  assert.deepEqual(
    locate({ operation: "sessions", parameters: { projectId: "p_1" } }),
    {
      method: "GET",
      path: "/sessions",
      query: "?projectId=p_1",
    },
  );
  assert.deepEqual(locate({ operation: "me", parameters: {} }), {
    method: "GET",
    path: "/me",
    query: "",
  });
  assert.deepEqual(locate({ operation: "agents", parameters: {} }), {
    method: "GET",
    path: "/agents",
    query: "",
  });
});

test("the query is in one order whatever order the parameters came in", () => {
  const first = locate({
    operation: "history",
    parameters: { limit: 10, before: "i_1", sessionKey: "s_1" },
  });
  const second = locate({
    operation: "history",
    parameters: { sessionKey: "s_1", before: "i_1", limit: 10 },
  });
  assert.deepEqual(first, second);
  assert.equal(first.query, "?before=i_1&limit=10");
});

test("a key is sent as it came, encoded, and never taken apart", () => {
  const key = "a-b_c.d/e f";
  const locator = locate({
    operation: "session",
    parameters: { sessionKey: key },
  });
  // Keys match [A-Za-z0-9_-]; anything else is still one path segment.
  assert.equal(locator.path, `/sessions/${encodeURIComponent(key)}`);
  assert.ok(!locator.path.includes("/e f"));
});
