// Run explicitly after a Windows bundle build. Never touches the live queue.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  mkdirSync,
  readdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const exe = resolve(process.argv[2] ?? "target/debug/Agent HUD.exe");
assert.ok(existsSync(exe), exe);
const root = mkdtempSync(join(tmpdir(), "hud-smoke-"));
const data = join(root, "data");
const env = {
  ...process.env,
  USERPROFILE: root,
  HOME: root,
  AGENTHUD_DATA_DIR: data,
  AGENTHUD_LEAVE_CLIENTS: "1",
  LOCALAPPDATA: join(root, "local"),
  APPDATA: join(root, "roaming"),
};
delete env.AGENTHUD_ENGINE;
delete env.AGENTHUD_MCP_CLIENT;
const queue = join(data, "hook-channel", "prompts", "cursor--c1");
const complete = (client, payload, flag = "--completion-hook") =>
  new Promise((resolve, reject) => {
    const child = execFile(
      exe,
      [flag, client],
      { env, cwd: root, timeout: 15000, windowsHide: true },
      (error, output) => {
        if (error) return reject(error);
        try {
          resolve(JSON.parse(output));
        } catch (parseError) {
          reject(parseError);
        }
      },
    );
    child.stdin.end(JSON.stringify(payload));
  });
const stop = async (
  generation,
  loop = 0,
  session = "c1",
  status = "completed",
) =>
  (
    await complete("cursor", {
      conversation_id: session,
      generation_id: generation,
      hook_event_name: "stop",
      status,
      loop_count: loop,
    })
  ).followup_message;

async function checkTraeCallNotes(client) {
  const dir = join(data, "hook-channel", "calls", String(process.pid));
  const args = { to: "codex:sample", text: "fixture only" };
  const report = (session, event) =>
    complete(
      client,
      {
        session_id: session,
        hook_event_name: event,
        tool_use_id: "same-call-id",
        tool_name: "mcp__mcp_agent-hud__send_message",
        tool_input: { args },
      },
      "--call-note-hook",
    );
  const notes = () =>
    readdirSync(dir)
      .filter((file) => file.endsWith(".json"))
      .map((file) => JSON.parse(readFileSync(join(dir, file), "utf8")));
  await report("alpha", "PreToolUse");
  await report("beta", "PreToolUse");
  assert.deepEqual(
    notes()
      .map((n) => n.sessionId)
      .sort(),
    [client + ":alpha", client + ":beta"],
  );
  for (const note of notes()) assert.deepEqual(note.arguments, args);
  await report("beta", "PostToolUse");
  assert.deepEqual(
    notes().map((n) => n.sessionId),
    [client + ":alpha"],
  );
  await report("alpha", "PostToolUse");
  assert.deepEqual(notes(), []);
  console.log("PASS", client, "isolated shared relay call notes and cleanup.");
}

async function checkTraeChain(client, session) {
  const dir = join(data, "hook-channel", "prompts", "trae--" + session);
  mkdirSync(dir, { recursive: true });
  const ids = ["m-first-" + client, "m-second-" + client];
  for (const [i, id] of ids.entries()) {
    const at = Date.now() - 100 + i;
    writeFileSync(
      join(dir, id + ".json"),
      JSON.stringify({ id, text: id, at, expiresAt: at + 60000 }),
    );
  }
  for (const loop_count of [0, 1, 2]) {
    const result = await complete(client, {
      session_id: session,
      hook_event_name: "Stop",
      cwd: root,
      stop_hook_active: loop_count !== 0,
      loop_count,
      last_assistant_message: "ok",
    });
    assert.equal(result.reason, ids[loop_count]);
  }
  const inbox = join(data, "hooks", "inbox");
  const records = readdirSync(inbox)
    .filter((file) => file.endsWith(".json"))
    .map((file) => JSON.parse(readFileSync(join(inbox, file), "utf8")));
  const receipt = records.find(
    (r) =>
      r.source === client &&
      r.sessionId === client + ":" + session &&
      r.kind === "completion",
  );
  assert.deepEqual(receipt?.data.completedDeliveries, ids);
  console.log(
    "PASS",
    client,
    "successive Stop receipts across hook processes.",
  );
}

async function checkStop(client, session) {
  const channel = client === "trae-cn" ? "trae" : client;
  const dir = join(data, "hook-channel", "prompts", channel + "--" + session);
  mkdirSync(dir, { recursive: true });
  const id = "m-" + client;
  const at = Date.now();
  writeFileSync(
    join(dir, id + ".json"),
    JSON.stringify({ id, text: client + " test", at, expiresAt: at + 60000 }),
  );
  const run = (session_id) =>
    complete(client, {
      session_id,
      hook_event_name: "Stop",
      cwd: root,
      stop_hook_active: false,
    });
  assert.deepEqual(await run("wrong"), {});
  const replies = await Promise.all([run(session), run(session)]);
  assert.deepEqual(
    replies.filter((x) => x.decision),
    [{ decision: "block", reason: client + " test" }],
  );
  assert.deepEqual(await run(session), {});
  assert.ok(existsSync(join(dir, id + ".claim")));
  console.log(
    "PASS",
    client,
    "Stop: wrong session, competing claims and replay.",
  );
}

// Each invocation is a new process. Leave a claim without an acknowledgement
// to model a crash after reservation. It must never replay on the next Stop.
async function checkRecovery(client) {
  const now = Date.now();
  const run = async (session, turn) => {
    if (client === "cursor") return stop(turn, 0, session);
    const result = await complete(client, {
      session_id: session,
      hook_event_name: "Stop",
      cwd: root,
      stop_hook_active: false,
    });
    return result.reason;
  };
  const channel = client === "trae-cn" ? "trae" : client;
  const sessions = [client + "-left", client + "-right"];
  const path = (session, file) =>
    join(data, "hook-channel", "prompts", channel + "--" + session, file);
  for (const session of sessions) {
    mkdirSync(path(session, "."), { recursive: true });
    for (const [id, extra] of [
      ["a-expired", { expiresAt: now - 1 }],
      ["b-cancel", {}],
      ["c-crash", {}],
      ["d-refused", { refused: "disabled" }],
      ["e-taken", { takenAt: now }],
      ["f-started", { startedAt: now }],
      ["g-live", {}],
    ]) {
      const text = [client, session, id].join("/");
      const row = { id, text, at: now, expiresAt: now + 120000, ...extra };
      writeFileSync(path(session, id + ".json"), JSON.stringify(row));
    }
    writeFileSync(path(session, "b-cancel.cancel"), "");
    writeFileSync(path(session, "c-crash.claim"), "");
    writeFileSync(path(session, "bad.json"), "{");
  }
  const result = await Promise.all(sessions.map((id) => run(id, "same-turn")));
  assert.deepEqual(
    result,
    sessions.map((id) => client + "/" + id + "/g-live"),
  );
  for (const id of sessions) {
    assert.equal(await run(id, "next-turn"), undefined);
    const read = (key) =>
      JSON.parse(readFileSync(path(id, key + ".json"), "utf8"));
    assert.ok(read("a-expired").expiredAt);
    assert.ok(read("b-cancel").cancelledAt);
    assert.equal(read("c-crash").takenAt, undefined);
    assert.ok(read("g-live").startedAt);
  }
  console.log(
    "PASS",
    client,
    "two sessions, expiry, cancellation and crash recovery.",
  );
}
try {
  mkdirSync(queue, { recursive: true });
  const now = Date.now();
  for (let i = 1; i <= 5; i++) {
    const id = "m-" + i;
    writeFileSync(
      join(queue, id + ".json"),
      JSON.stringify({
        id,
        text: "task-" + i,
        at: now + i,
        expiresAt: now + 3600000,
      }),
    );
  }
  assert.equal(await stop("wrong", 0, "c2"), undefined);
  assert.equal(await stop("failed", 0, "c1", "error"), undefined);
  const concurrent = await Promise.all([stop("g1"), stop("g1"), stop("g1")]);
  assert.deepEqual(concurrent.filter(Boolean), ["task-1"]);
  assert.equal(await stop("g2", 1), "task-2");
  assert.equal(await stop("g1"), undefined);
  assert.equal(await stop("g3", 2), "task-3");
  assert.equal(await stop("g4", 3), "task-4");
  assert.equal(await stop("limit", 4), undefined);
  assert.ok(!existsSync(join(queue, "m-5.claim")));
  assert.equal(await stop("new-turn"), "task-5");
  assert.equal(await stop("after"), undefined);
  for (let i = 1; i <= 5; i++) {
    const item = JSON.parse(
      readFileSync(join(queue, "m-" + i + ".json"), "utf8"),
    );
    assert.ok(item.takenAt && item.startedAt);
  }
  console.log(
    "PASS Cursor fixture: five ordered claims, duplicate processes, wrong session, failed turn, loop limit and restart.",
  );
  await checkStop("zcode", "z1");
  await checkStop("workbuddy", "w1");
  await checkStop("trae", "t1");
  await checkStop("trae-cn", "t2");
  await checkTraeCallNotes("trae");
  await checkTraeCallNotes("trae-cn");
  await checkTraeChain("trae", "chain1");
  await checkTraeChain("trae-cn", "chain2");
  for (const client of ["cursor", "zcode", "workbuddy", "trae", "trae-cn"]) {
    await checkRecovery(client);
  }
  for (const args of [
    ["--mcp", "--client", "cursor"],
    ["--mcp", "--client=codex"],
    ["--mcp", "--client=zcode"],
    ["--mcp", "--client=workbuddy"],
    ["--mcp", "--client=opencode"],
    ["--mcp", "--client=trae"],
    ["--mcp", "--client=traeCn"],
  ]) {
    const client = new Client({ name: "hud-isolated-smoke", version: "1.0.0" });
    try {
      await client.connect(
        new StdioClientTransport({ command: exe, args, env, cwd: root }),
      );
      const { tools } = await client.listTools();
      assert.ok(tools.length > 0);
      console.log(
        "PASS",
        args.join(" "),
        "initialize and tools/list without a running test HUD:",
        tools.length,
      );
    } finally {
      await client.close();
    }
  }
} finally {
  rmSync(root, {
    recursive: true,
    force: true,
    maxRetries: 4,
    retryDelay: 200,
  });
}
