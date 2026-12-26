// Run explicitly after a Windows bundle build. Never touches the live queue.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  mkdirSync,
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
const stop = (generation, loop = 0, session = "c1", status = "completed") =>
  new Promise((resolve, reject) => {
    const child = execFile(
      exe,
      ["--completion-hook", "cursor"],
      { env, cwd: root, timeout: 15000, windowsHide: true },
      (error, output) => {
        if (error) return reject(error);
        try {
          resolve(JSON.parse(output).followup_message);
        } catch (parseError) {
          reject(parseError);
        }
      },
    );
    child.stdin.end(
      JSON.stringify({
        conversation_id: session,
        generation_id: generation,
        hook_event_name: "stop",
        status,
        loop_count: loop,
      }),
    );
  });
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
  for (const args of [
    ["--mcp", "--client", "cursor"],
    ["--mcp", "--client=codex"],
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
