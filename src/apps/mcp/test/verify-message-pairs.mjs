#!/usr/bin/env node
// Read only the requested chains. No MCP calls, transcript text or session IDs
// in the report. A queued reply alone never counts as execution.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const data = process.env.AGENTHUD_DATA_DIR;
const ids = process.argv.slice(2);
if (!data || ids.length === 0 || ids.some((id) => !/^m-[0-9a-f]+$/.test(id))) {
  throw new Error("Set AGENTHUD_DATA_DIR and pass the initiating message IDs.");
}
assert.equal(new Set(ids).size, ids.length, "Duplicate test request");
const path = join(data, "messaging", "messages.json");
const { messages } = JSON.parse(readFileSync(path, "utf8"));
const pairs = new Map();
for (const id of ids) {
  const originals = messages.filter((row) => row.id === id);
  assert.equal(originals.length, 1, id + " must exist exactly once");
  const [sent] = originals;
  assert.ok(!sent.replyTo, id + " cannot substitute a reply for a new request");
  const replies = messages.filter((row) => row.replyTo === id);
  assert.equal(replies.length, 1, id + " needs exactly one explicit reply");
  const [reply] = replies;
  assert.ok(
    reply.id && reply.id !== id && reply.id === sent.repliedBy,
    id + " has mismatched reply IDs",
  );
  const party = (p) => {
    assert.ok(p.client && p.sessionId, id + " lacks an identity");
    // OpenCode's MCP metadata can carry a bare ses_ ID. The queue key
    // strips exactly this one prefix (delivery/service.rs).
    const session =
      p.client === "opencode"
        ? p.sessionId.replace(/^opencode:(?=ses_)/, "")
        : p.sessionId;
    return JSON.stringify([p.client, session]);
  };
  const from = party(sent.from);
  const to = party(sent.to);
  assert.ok(
    from !== to && party(reply.from) === to && party(reply.to) === from,
    id + " targets the wrong session",
  );
  for (const row of [sent, reply]) {
    assert.ok(
      ["queued", "started"].includes(row.state),
      row.id + " is " + row.state,
    );
  }
  // An explicit response establishes that the initial request ran. For
  // the return trip, require independent consumption or transcript evidence.
  assert.ok(
    reply.answered === true && (reply.state === "started" || reply.turn?.id),
    reply.id + " has no confirmed answer yet",
  );
  const key = JSON.stringify([from, to].sort());
  if (!pairs.has(key)) pairs.set(key, new Set());
  pairs.get(key).add(from);
  console.log(
    JSON.stringify({
      request: id,
      from: sent.from.client,
      to: sent.to.client,
      reply: reply.id,
      replyState: reply.state,
      replyTurn: Boolean(reply.turn?.id),
    }),
  );
}
for (const directions of pairs.values()) {
  assert.equal(
    directions.size,
    2,
    "Each session pair needs an independent request in both directions",
  );
}
console.log(
  "Verified " +
    ids.length +
    " explicit replies across " +
    pairs.size +
    " session pairs.",
);
