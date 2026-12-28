#!/usr/bin/env node
// Read-only companion to the isolated adapter round trip. Only Settings may
// approve programs. Never borrow an arbitrary live session as the caller.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

const data = process.env.AGENTHUD_DATA_DIR;
const engine = process.env.AGENTHUD_ENGINE;
const [manifest, messageId] = process.argv.slice(2);
if (!data || !engine || Boolean(manifest) !== Boolean(messageId)) {
  throw new Error(
    "Set AGENTHUD_DATA_DIR and AGENTHUD_ENGINE. Optional arguments: manifest.json message-id",
  );
}

function ask(method, params) {
  const result = spawnSync(engine, ["--app-channel"], {
    input: JSON.stringify({ id: 1, method, params }) + "\n",
    encoding: "utf8",
    timeout: 45000,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  const body = JSON.parse(result.stdout.trim().split(/\r?\n/).at(-1));
  if (body.error) throw new Error(JSON.stringify(body.error));
  return body.result;
}

const catalog = ask("custom_agents", { catalog: true });
assert.ok(Array.isArray(catalog) && catalog.length > 0);
if (!manifest) {
  const keys = new Set();
  for (const { agentKey, builtin, capabilities } of catalog) {
    assert(!keys.has(agentKey), "Duplicate client key");
    keys.add(agentKey);
    const { send, receive, reply, start, delivery, idleRoute, callNote } =
      capabilities;
    // The desktop may predate transport metadata. Missing evidence is unknown.
    if (delivery !== undefined) {
      assert.equal(delivery !== "none", receive, agentKey);
      if (!builtin) {
        assert.equal(delivery, receive ? "managed" : "none");
        assert.equal(idleRoute, receive ? "unknown" : "none");
        assert.equal(callNote, false);
      }
    }
    console.log(
      JSON.stringify({
        agentKey,
        builtin,
        send,
        receive,
        reply,
        start,
        delivery: delivery ?? "unknown",
        idleRoute: idleRoute ?? "unknown",
        callNote: callNote ?? null,
      }),
    );
  }
} else {
  const { id } = JSON.parse(readFileSync(manifest, "utf8"));
  assert.match(id, /^custom-[a-z0-9]+(-[a-z0-9]+)*$/);
  const target = catalog.find((row) => row.agentKey === id);
  assert.ok(target && !target.builtin && target.capabilities.reply);
  const path = join(data, "messaging", "messages.json");
  const { messages } = JSON.parse(readFileSync(path, "utf8"));
  const sent = messages.find((row) => row.id === messageId);
  assert.equal(sent?.to.client, id);
  const replies = messages.filter((row) => row.replyTo === messageId);
  assert.equal(replies.length, 1, "Expected exactly one explicit reply");
  const [reply] = replies;
  assert.equal(reply.id, sent.repliedBy);
  for (const key of ["client", "sessionId"]) {
    assert.equal(reply.from[key], sent.to[key]);
    assert.equal(reply.to[key], sent.from[key]);
  }
  for (const row of [sent, reply]) {
    assert.ok(["queued", "started"].includes(row.state), row.state);
  }
  console.log(
    JSON.stringify({ id, messageId, replyId: reply.id, state: reply.state }),
  );
}
