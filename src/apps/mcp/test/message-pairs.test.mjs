import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";

const verify = fileURLToPath(
  new URL("./verify-message-pairs.mjs", import.meta.url),
);
const a = { client: "codex", sessionId: "private-thread" };
const b = { client: "opencode", sessionId: "opencode:ses_private" };
const fixture = [
  { id: "m-a", from: a, to: b, state: "started", repliedBy: "m-b" },
  {
    id: "m-b",
    from: b,
    to: a,
    state: "queued",
    replyTo: "m-a",
    answered: true,
    turn: { id: "turn1" },
  },
  {
    id: "m-c",
    from: { ...b, sessionId: "ses_private" },
    to: a,
    state: "queued",
    repliedBy: "m-d",
  },
  {
    id: "m-d",
    from: a,
    to: b,
    state: "started",
    replyTo: "m-c",
    answered: true,
  },
];
function check(t, messages, ids = ["m-a", "m-c"]) {
  const dir = mkdtempSync(join(tmpdir(), "hud-journal-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "messaging"));
  writeFileSync(
    join(dir, "messaging", "messages.json"),
    JSON.stringify({ messages }),
  );
  const result = spawnSync(process.execPath, [verify, ...ids], {
    encoding: "utf8",
    env: { ...process.env, AGENTHUD_DATA_DIR: dir },
  });
  assert.ifError(result.error);
  assert.doesNotMatch(
    result.stdout + result.stderr,
    /private-thread|ses_private/,
  );
  return result;
}
test("verification checks both initiators without exposing session IDs", (t) => {
  const result = check(t, fixture);
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    result.stdout,
    /Verified 2 explicit replies across 1 session pairs/,
  );
  for (const ids of [["m-a"], ["m-a", "m-b"], ["m-a", "m-a"]]) {
    assert.notEqual(check(t, fixture, ids).status, 0);
  }
});
test("a duplicate, a different recipient or an unconfirmed return fails verification", (t) => {
  assert.notEqual(check(t, [...fixture, fixture[1]]).status, 0);
  for (const change of [
    { to: { ...a, sessionId: "other" } },
    { turn: null },
    { answered: false },
    { state: "cancelled" },
  ]) {
    const rows = structuredClone(fixture);
    Object.assign(rows[1], change);
    assert.notEqual(check(t, rows).status, 0);
  }
});
