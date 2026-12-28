// The contract, held to what this phase promises: the OpenAPI file holds
// together, it still honors the baseline of the 24 operations it started
// with, every example is what its schema says, the types in the protocol
// package are the ones the file produces, and the pages read only GET
// routes the file knows.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  workbenchOperations,
  type OperationId,
} from "@agent-hud/protocol/workbench";
import {
  contractProblems,
  drifted,
  loadExamples,
} from "../contract/check-contract.ts";
import { generatedSource } from "../contract/generate.ts";
import { incompatibilities, loadSpec, operationsOf } from "../contract/spec.ts";
import { validate } from "../contract/validate.ts";
import { readOperations } from "../src/api/read.ts";

const spec = loadSpec();

test("the specification holds together and honors its baseline", () => {
  assert.deepEqual(contractProblems(spec), []);
  const entries = operationsOf(spec);
  assert.equal(entries.length, 27, "24 operations and the 3 agent routes");
  assert.equal(
    new Set(entries.map((entry) => entry.operation.operationId)).size,
    27,
  );
  assert.equal(spec.servers[0].url, "/api/workbench/v1");
});

test("the three agent routes are read-only and wait for the host", () => {
  for (const operationId of [
    "agents",
    "agentCapabilities",
    "agentHealth",
  ] as const) {
    const entry = operationsOf(spec).find(
      (candidate) => candidate.operation.operationId === operationId,
    );
    assert.ok(entry, `${operationId} is in the file`);
    assert.equal(entry.method, "GET");
    assert.equal(entry.operation["x-host-status"], "pending");
    assert.equal(entry.operation["x-scope"], "list");
    assert.equal(workbenchOperations[operationId].method, "GET");
  }
  assert.match(spec.info.description ?? "", /x-host-status: pending/);
});

test("the original 24 operations keep their ids, routes and grants", () => {
  const pending = new Set<OperationId>([
    "agents",
    "agentCapabilities",
    "agentHealth",
  ]);
  const original = operationsOf(spec).filter(
    (entry) => !pending.has(entry.operation.operationId as OperationId),
  );
  assert.equal(original.length, 24);
  const expected: Record<string, [string, string]> = {
    pair: ["POST", "/pair"],
    send: ["POST", "/sessions/{sessionKey}/messages"],
    decide: ["POST", "/requests/{requestKey}/decision"],
    resolveHeld: ["POST", "/held/{messageKey}/actions"],
    events: ["GET", "/events"],
    held: ["GET", "/held"],
    exchanges: ["GET", "/exchanges"],
    history: ["GET", "/sessions/{sessionKey}/history"],
  };
  for (const entry of original) {
    const [method, path] = expected[entry.operation.operationId] ?? [
      entry.method,
      entry.path,
    ];
    assert.deepEqual([entry.method, entry.path], [method, path]);
  }
  for (const [operationId, { method, path, scope }] of Object.entries(
    workbenchOperations,
  ))
    assert.deepEqual(
      [method, path, scope],
      [
        operationsOf(spec).find(
          (entry) => entry.operation.operationId === operationId,
        )?.method,
        operationsOf(spec).find(
          (entry) => entry.operation.operationId === operationId,
        )?.path,
        operationsOf(spec).find(
          (entry) => entry.operation.operationId === operationId,
        )?.operation["x-scope"],
      ],
      `${operationId} matches between the file and the generated table`,
    );
});

test("the additions to the original objects are optional", () => {
  const { schemas } = spec.components;
  for (const name of [
    "Session",
    "StartOffer",
    "Receipt",
    "Exchange",
    "Event",
    "Held",
  ])
    assert.ok(schemas[name], name);
  assert.ok(!schemas.Session.required?.includes("agentKey"));
  assert.ok(!schemas.Session.required?.includes("nativeId"));
  assert.ok(!schemas.Receipt.required?.includes("revision"));
  assert.ok(!schemas.Exchange.required?.includes("fromAgentKey"));
  assert.ok(!schemas.Event.required?.includes("agentKey"));
  assert.ok(!schemas.Held.required?.includes("expiresAt"));
  assert.ok(
    schemas.Event.properties?.resources.items?.enum?.includes("agents"),
  );
});

test("a compatible addition passes, a breaking change is reported", () => {
  const baseline = JSON.parse(
    JSON.stringify({
      source: "test",
      operations: operationsOf(spec).map(({ method, path, operation }) => ({
        operationId: operation.operationId,
        method,
        path,
        scope: operation["x-scope"] ?? "",
        parameters: operation.parameters ?? [],
        responses: Object.keys(operation.responses).sort(),
      })),
      schemas: spec.components.schemas,
    }),
  );
  assert.deepEqual(incompatibilities(spec, baseline), []);
  const fine = structuredClone(spec);
  fine.components.schemas.Session.properties!.summary = { type: "string" };
  fine.components.schemas.Me.properties!.scopes.items!.enum!.push("admin");
  fine.components.schemas.Item.properties!.text.maxLength = 131072;
  fine.paths["/later"] = { get: structuredClone(fine.paths["/me"].get) };
  fine.paths["/later"].get.operationId = "later";
  assert.deepEqual(incompatibilities(fine, baseline), []);

  const broken = structuredClone(spec);
  delete broken.paths["/pair/status"];
  broken.components.schemas.Me.properties!.scopes.items!.enum =
    broken.components.schemas.Me.properties!.scopes.items!.enum!.filter(
      (value) => value !== "held",
    );
  broken.components.schemas.Session.required =
    broken.components.schemas.Session.required!.filter(
      (name) => name !== "title",
    );
  broken.paths["/sessions/{sessionKey}/history"].get.parameters!.find(
    (p) => p.name === "before",
  )!.required = true;
  const problems = incompatibilities(broken, baseline);
  assert.equal(problems.length, 4, problems.join("\n"));
});

test("every example is what its schema says, including the ones refused", () => {
  const examples = loadExamples();
  assert.ok(examples.length >= 28);
  assert.ok(examples.some((example) => example.rejects));
  for (const example of examples) {
    const schema = spec.components.schemas[example.schema];
    const errors = validate(spec, schema, example.value);
    assert.equal(
      errors.length === 0,
      !example.rejects,
      `${example.label}: ${errors.join("; ")}`,
    );
  }
});

test("the generated types are what the specification produces now", async () => {
  assert.equal(await drifted(spec), null);
  const source = await generatedSource(spec);
  assert.match(source, /export const workbenchOperations = \{/);
  assert.match(source, /export type Session = \{/);
  assert.match(source, /export type AgentCapabilities = \{/);
  assert.ok(
    !/\benum\b|\bnamespace\b/.test(source),
    "only syntax Node can strip is written",
  );
});

test("the validator reports what is wrong and where", () => {
  const { Receipt, HeldDecision } = spec.components.schemas;
  assert.deepEqual(validate(spec, Receipt, {}), [
    "$: missing operationId",
    "$: missing kind",
    "$: missing state",
    "$: missing updatedAt",
    "$: missing etag",
  ]);
  assert.deepEqual(validate(spec, HeldDecision, { action: "steer" }), [
    "$: missing expectedTurnId",
  ]);
  assert.deepEqual(validate(spec, HeldDecision, { action: "queue" }), []);
});

test("the pages read only GET routes the specification knows", () => {
  const unread = new Set<OperationId>([
    "options",
    "startOffers",
    "events",
    "pairStatus",
  ]);
  const gets = operationsOf(spec)
    .filter((entry) => entry.method === "GET")
    .map((entry) => entry.operation.operationId as OperationId);
  for (const operation of readOperations) {
    assert.equal(workbenchOperations[operation].method, "GET", operation);
    assert.ok(gets.includes(operation), `${operation} is in the specification`);
  }
  assert.deepEqual(
    gets
      .filter(
        (operation) =>
          !(readOperations as readonly string[]).includes(operation),
      )
      .sort(),
    [...unread].sort(),
  );
});
