// The shapes every answer is checked against as it arrives: the contract's
// examples and the mock's own answers pass them; null, a missing field or a
// wrong kind does not, and is said with where.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { malformed, shapes } from "../src/api/shape.ts";
import {
  readOperations,
  type Read,
  type ReadOperation,
} from "../src/api/read.ts";
import { createMockApi } from "../src/mock/api.ts";

const bySchema: Record<string, ReadOperation | undefined> = {
  Me: "me",
  Projects: "projects",
  Sessions: "sessions",
  Session: "session",
  History: "history",
  Operations: "operations",
  Receipt: "operation",
  Requests: "requests",
  Exchanges: "exchanges",
  HeldPage: "held",
  Agents: "agents",
  AgentCapabilities: "agentCapabilities",
  AgentHealth: "agentHealth",
};

test("every read has a shape", () => {
  for (const operation of readOperations)
    assert.ok(shapes[operation], operation);
});

test("the contract's examples and the mock's own answers have the shapes", async () => {
  const examples = JSON.parse(
    readFileSync(
      join(import.meta.dirname, "../contract/examples.json"),
      "utf8",
    ),
  ) as { label: string; schema: string; value: unknown; rejects?: boolean }[];
  let checked = 0;
  for (const example of examples) {
    // The examples meant to be refused are refused by the contract's own
    // validator, for reasons (a length, an enum member) the shapes leave to it.
    if (example.rejects) continue;
    const operation = bySchema[example.schema];
    if (!operation) continue;
    assert.equal(
      malformed(operation, example.value),
      null,
      `${example.label} (${example.schema})`,
    );
    checked += 1;
  }
  assert.ok(checked >= 12, "each answer schema has an example checked");

  const mock = createMockApi();
  const parameters: Record<string, Record<string, string | number>> = {
    sessions: { projectId: "p_hud_a" },
    session: { sessionKey: "s_cur_ide_1" },
    history: { sessionKey: "s_cur_ide_1", limit: 30 },
    operations: { sessionKey: "s_cur_ide_1" },
    operation: { operationId: "op_901" },
    agents: { projectId: "p_hud_a" },
    agentCapabilities: { agentKey: "ag_codex", sessionKey: "s_cx_desk_1" },
    agentHealth: { agentKey: "ag_codex" },
  };
  for (const operation of readOperations) {
    const value = await mock.api.read({
      operation,
      parameters: parameters[operation] ?? {},
    } as Read);
    assert.equal(malformed(operation, value), null, operation);
  }
});

test("null, a missing field and a wrong kind are each said with where", () => {
  assert.equal(
    malformed("sessions", null),
    "$: object expected, null received",
  );
  assert.equal(
    malformed("projects", []),
    "$: object expected, an array received",
  );
  assert.equal(
    malformed("sessions", { items: null, revision: "r" }),
    "$.items: array expected, null received",
  );
  assert.equal(
    malformed("sessions", { items: ["s_1"], revision: "r" }),
    "$.items[0]: object expected, a string received",
  );
  assert.equal(
    malformed("history", { availability: "here", revision: "r" }),
    "$.items: missing",
  );
  assert.equal(
    malformed("history", {
      availability: "here",
      items: [{ itemId: "i", kind: "text", role: "user", text: 42 }],
      revision: "r",
    }),
    "$.items[0].text: string expected, a number received",
  );
  assert.equal(malformed("me", { deviceId: "d" }), "$.label: missing");
  assert.equal(
    malformed("agents", {
      items: [{ agentKey: "a", sessionCount: "3" }],
      revision: "r",
    }),
    "$.items[0].brand: missing",
  );
});

test("what the shapes do not know passes, as it did before", () => {
  // An enum member or a property this client has not heard of is shown as
  // unknown; it is not a reason to refuse the whole page.
  assert.equal(
    malformed("sessions", {
      items: [
        {
          sessionKey: "s",
          projectId: "p",
          source: "x",
          title: "t",
          state: "somewhere-new",
          updatedAt: "now",
          capabilities: [],
          etag: '"v"',
          extra: { anything: true },
        },
      ],
      revision: "r",
      next: "n",
      more: true,
    }),
    null,
  );
  assert.equal(
    malformed("me", { ...minimum("me"), scopes: ["read", "teleport"] }),
    null,
  );
});

/** The least an answer may hold: every required field, with a value of its kind. */
function minimum(operation: string): Record<string, unknown> {
  const sample: Record<string, Record<string, unknown>> = {
    me: {
      deviceId: "d",
      label: "l",
      scopes: ["read"],
      projects: ["p"],
      csrfToken: "c",
      expiresAt: "soon",
      revision: "r",
    },
  };
  return sample[operation];
}
