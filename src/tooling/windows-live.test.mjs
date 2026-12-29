import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  syncText,
  settings,
  planBindings,
  applyBindings,
} from "./windows-bindings.mjs";
import { wantsLive } from "./windows-live.mjs";

const exe = "E:\\Local build\\Agent HUD.exe";
const old = "D:\\Old\\agent-hud.exe";
const json = (entry) =>
  JSON.stringify(
    { mcpServers: { other: { command: "keep" }, "agent-hud": entry } },
    null,
    2,
  );
const command = (id) => ({
  command: old,
  args: ["--mcp", "--client", id],
  disabled: true,
});

test("local deployment is opt-in and excludes bundles, CI and engine-only builds", () => {
  const plan = { platform: "windows", component: "desktop", bundle: false };
  assert.ok(wantsLive(plan, true, {}));
  assert.ok(!wantsLive(plan, false, {}));
  for (const env of [{ CI: "true" }, { AGENTHUD_SKIP_LIVE: "1" }])
    assert.ok(!wantsLive(plan, true, env));
  for (const diff of [
    { bundle: true },
    { component: "engine" },
    { platform: "macos" },
  ])
    assert.ok(!wantsLive({ ...plan, ...diff }, true, {}));
});
test("custom profile paths are resolved without touching excluded clients", () => {
  const home = tmpdir(),
    dir = join(home, "custom");
  const files = settings(home, {
    CLAUDE_CONFIG_DIR: dir,
    PI_CODING_AGENT_DIR: dir,
  });
  assert.ok(files.some(([, f]) => f === join(dir, ".claude.json")));
  assert.ok(files.some(([, f]) => f === join(dir, "mcp.json")));
  assert.ok(!files.some(([id]) => id === "antigravity"));
});
test("existing bindings keep disabled status, BOM and unrelated keys and are idempotent", () => {
  const before = "\uFEFF" + json(command("cursor")).replaceAll("\n", "\r\n");
  const first = syncText(before, "cursor", exe);
  assert.equal(first.routes, 1);
  assert.ok(first.text.startsWith("\uFEFF{\r\n"));
  const obj = JSON.parse(first.text.slice(1)).mcpServers;
  assert.deepEqual(obj.other, { command: "keep" });
  assert.deepEqual(obj["agent-hud"], {
    command: exe,
    args: ["--mcp", "--client=cursor"],
    disabled: true,
  });
  assert.deepEqual(syncText(first.text, "cursor", exe), first);
  assert.equal(syncText("{}", "cursor", exe).routes, 0);
  assert.throws(() => syncText(json(command("codex")), "cursor", exe));
});
test("TRAE CN quotes executable paths and OpenCode retains its command array", () => {
  const tr = JSON.parse(syncText(json(command("trae-cn")), "traeCn", exe).text);
  assert.equal(tr.mcpServers["agent-hud"].command, '"' + exe + '"');
  const op = {
    mcp: { "agent-hud": { command: [old, "--mcp", "--client=opencode"] } },
  };
  const out = JSON.parse(syncText(JSON.stringify(op), "opencode", exe).text);
  assert.deepEqual(out.mcp["agent-hud"].command, [
    exe,
    "--mcp",
    "--client=opencode",
  ]);
});
test("Codex TOML edits stop at the next section and preserve comments", () => {
  const section =
    '[mcp_servers."agent-hud"]\r\ncommand = ' +
    JSON.stringify(old) +
    ' # keep\r\nargs=["--mcp", "--client=codex"]\r\n';
  const other = "[other]\r\ncommand = " + JSON.stringify(old);
  assert.equal(
    syncText(section + other, "codex", exe, true).text,
    section.replace(JSON.stringify(old), JSON.stringify(exe)) + other,
  );
  assert.throws(() =>
    syncText(section.replace("--mcp", "--other"), "codex", exe, true),
  );
});
test("only a standalone HUD hook can change, including UTF16LE encoded hooks", () => {
  const encode = (s) =>
    "powershell.exe -NoProfile -EncodedCommand " +
    Buffer.from(s, "utf16le").toString("base64");
  const hook = "& '" + old + "' --call-note-hook codex";
  const hooks = [
    { commandWindows: encode(hook) },
    { command: hook + " | something" },
  ];
  const result = JSON.parse(
    syncText(JSON.stringify({ hooks }), "codex", exe).text,
  );
  assert.deepEqual(result.hooks, [
    { commandWindows: encode(hook.replace(old, exe)) },
    hooks[1],
  ]);
});
test("concurrent edit triggers rollback without overwriting external changes", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hud-bindings-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const entries = ["cursor", "workbuddy"].map((id) => [
    id,
    join(dir, id + ".json"),
  ]);
  for (const [id, path] of entries) writeFileSync(path, json(command(id)));
  const files = planBindings(entries, exe);
  writeFileSync(files[1].path, "{}");
  assert.throws(() => applyBindings(files, join(dir, "backup")), /changed/);
  assert.equal(readFileSync(files[0].path, "utf8"), files[0].original);
  assert.equal(readFileSync(files[1].path, "utf8"), "{}");
  assert.equal(
    readFileSync(join(dir, "backup", "0-cursor.bak"), "utf8"),
    files[0].original,
  );
});
