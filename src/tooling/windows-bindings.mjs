import { strict as assert } from "node:assert";
import {
  existsSync,
  readFileSync,
  lstatSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  copyFileSync,
  unlinkSync,
} from "node:fs";
import { win32, join, dirname, isAbsolute } from "node:path";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

const clients = [
  ["cursor", ".cursor/mcp.json"],
  ["cursor", ".cursor/hooks.json"],
  ["workbuddy", ".workbuddy/mcp.json"],
  ["workbuddy", ".workbuddy/settings.json"],
  ["zcode", ".zcode/cli/config.json"],
  ["trae", ".trae/hooks.json"],
  ["traeCn", ".trae-cn/hooks.json"],
  ["qoder-cn", ".qoder-cn/settings.json"],
  ["kimi", ".kimi-code/mcp.json"],
  ["codebuddy", ".codebuddy/settings.json"],
  ["codebuddy", ".codebuddy/mcp.json"],
];
export function settings(home, env) {
  const items = clients.map(([id, file]) => [id, join(home, file)]);
  const dir = (name, other) =>
    env[name] && isAbsolute(env[name]) ? env[name] : join(home, other);
  const appData = dir("APPDATA", "AppData/Roaming");
  for (const [id, app] of [
    ["trae", "Trae"],
    ["traeCn", "Trae CN"],
  ])
    items.push([id, join(appData, app, "User/mcp.json")]);
  const codex = dir("CODEX_HOME", ".codex");
  items.push(
    ["codex", join(codex, "hooks.json")],
    ["codex", join(codex, "config.toml")],
    ["claudeCode", join(dir("CLAUDE_CONFIG_DIR", ""), ".claude.json")],
    ["claudeCode", join(dir("CLAUDE_CONFIG_DIR", ".claude"), "settings.json")],
    [
      "opencode",
      join(dir("XDG_CONFIG_HOME", ".config"), "opencode/opencode.json"),
    ],
    ["qoder", join(dir("QODER_CONFIG_DIR", ".qoder"), "settings.json")],
    ["pi", join(dir("PI_CODING_AGENT_DIR", ".pi/agent"), "mcp.json")],
    ["deepseek", join(dir("DSH_HOME", ".dsh"), "cordis.patch.yml")],
  );
  return items;
}
const hud = (s) =>
  typeof s === "string" &&
  win32.isAbsolute(s) &&
  /^agent[ -]hud\.exe$/i.test(win32.basename(s));
const quoted = (s) => s.replaceAll("'", "''");
function hookCommand(value, args, target) {
  if (typeof value !== "string") return;
  if (hud(value) && Array.isArray(args) && /^--[\w-]+-hook$/.test(args[0]))
    return target;
  const encoded =
    /^(powershell(?:\.exe)?\s+(?:-\w+\s+)*-EncodedCommand\s+)([\w+/]+=*)$/i.exec(
      value,
    );
  const text = encoded
    ? Buffer.from(encoded[2], "base64").toString("utf16le")
    : value;
  // Only HUD's own one-command hooks, never shell pipelines or scripts.
  const parsed =
    /^((?:\[Console\]::OutputEncoding=\[(?:System\.)?Text\.UTF8Encoding\]::new\(\$false\);\s*)?(?:&\s+)?')((?:[^']|'')+)('\s+--[\w-]+-hook\s+[\w-]+\s*)$/i.exec(
      text,
    );
  if (!parsed || !hud(parsed[2].replaceAll("''", "'"))) return;
  const result = parsed[1] + quoted(target) + parsed[3];
  return encoded
    ? encoded[1] + Buffer.from(result, "utf16le").toString("base64")
    : result;
}
function server(entry, id, target) {
  const array = Array.isArray(entry.command);
  const command = array ? entry.command[0] : entry.command;
  const args = array ? entry.command.slice(1) : entry.args;
  if (
    !Array.isArray(args) ||
    args[0] !== "--mcp" ||
    typeof command !== "string"
  )
    return false;
  const name = id === "traeCn" ? "trae-cn" : id;
  const choices = new Set([id, name]);
  if (!(
    args.length === 1 ||
    (args.length === 2 &&
      args[1]?.startsWith?.("--client=") &&
      choices.has(args[1].slice(9))) ||
    (args.length === 3 && args[1] === "--client" && choices.has(args[2]))
  ))
    return false;
  if (!hud(command.replace(/^"(.*)"$/, "$1"))) return false;
  // Preserve app approvals when the command and arguments already match.
  const exe = ["trae", "traeCn"].includes(id) ? '"' + target + '"' : target;
  const next =
    args.length === 1 && id === "claudeCode"
      ? args
      : ["--mcp", "--client=" + id];
  if (array) entry.command = [exe, ...next];
  else {
    entry.command = exe;
    entry.args = next;
  }
  return true;
}
function toml(input, target) {
  let routes = 0;
  const text = input.replace(
    /^\[mcp_servers\.(?:"agent-hud"|agent-hud)\][^\r\n]*(?:\r?\n(?![ \t]*\[)[^\r\n]*)*/gm,
    (block) => {
      const values = {};
      const line =
        /^([ \t]*)(command|args)([ \t]*=[ \t]*)("(?:[^"\\]|\\.)*"|\[[^\r\n]*?\])([ \t]*(?:#[^\r\n]*)?)(?=\r?$)/gm;
      for (const m of block.matchAll(line)) values[m[2]] = JSON.parse(m[4]);
      if (!server(values, "codex", target))
        throw Error("Unsupported agent-hud Codex entry, left unchanged");
      routes++;
      return block.replace(
        line,
        (_, a, key, b, original, c) =>
          a +
          key +
          b +
          (isDeepStrictEqual(values[key], JSON.parse(original))
            ? original
            : JSON.stringify(values[key])) +
          c,
      );
    },
  );
  return { text, routes };
}

function harness(input, target) {
  let routes = 0;
  const text = input.replace(
    /^# >>> agent-hud \(added by Agent HUD;[^\n]+\n[\s\S]*?^# <<< agent-hud\r?$/gm,
    (block) => {
      if (
        !block.includes("@deepseek-ai/dsh-mcp-client") ||
        !block.includes("--mcp")
      )
        throw Error("Unsupported Harness block");
      const updated = block.replace(
        /^([ \t]+command: *)("(?:[^"\\]|\\.)*")(?=\r?$)/m,
        (_, prefix, value) => {
          if (!hud(JSON.parse(value)))
            throw Error("Unsupported Harness command");
          routes++;
          return prefix + JSON.stringify(target);
        },
      );
      if (routes !== 1) throw Error("Ambiguous Harness block");
      return updated;
    },
  );
  return { text, routes };
}
export function syncText(input, id, target, isToml = false) {
  if (!hud(target)) throw Error("Expected an absolute Agent HUD executable");
  if (id === "deepseek") return harness(input, target);
  if (isToml) return toml(input, target);
  const bom = input.startsWith("\uFEFF") ? "\uFEFF" : "";
  const source = input.slice(bom.length);
  if (!/agent[ -]hud|EncodedCommand/i.test(source))
    return { text: input, routes: 0 };
  const doc = JSON.parse(source);
  let routes = 0;
  const replacements = new Map();
  function change(obj, key, value) {
    routes++;
    const old = obj[key];
    if (isDeepStrictEqual(old, value)) return;
    replacements.set(JSON.stringify(old), JSON.stringify(value));
    obj[key] = value;
  }
  const entry =
    doc.mcpServers?.["agent-hud"] ??
    doc.mcp?.servers?.["agent-hud"] ??
    doc.mcp?.["agent-hud"];
  if (entry) {
    const next = structuredClone(entry);
    if (server(next, id, target)) {
      change(entry, "command", next.command);
      if (!isDeepStrictEqual(entry.args, next.args)) {
        change(entry, "args", next.args);
        routes--;
      }
    } else if (
      entry.args?.includes?.("--mcp") ||
      entry.command?.includes?.("--mcp")
    )
      throw Error("Unrecognized agent-hud MCP command");
  }
  function visit(hook) {
    if (!hook || typeof hook !== "object") return;
    for (const key of ["command", "commandWindows"]) {
      const updated = hookCommand(hook[key], hook.args, target);
      if (updated !== undefined) change(hook, key, updated);
    }
    for (const child of Object.values(hook)) visit(child);
  }
  visit(doc.hooks);
  if (!replacements.size) return { text: input, routes };
  // Rewrite only command/args tokens. Verify that no other property changed.
  const result = source.replace(
    /("(?:command|commandWindows|args)"\s*:\s*)("(?:[^"\\]|\\.)*"|\[\s*(?:"(?:[^"\\]|\\.)*"\s*,?\s*)*\])/g,
    (_, prefix, raw) =>
      prefix + (replacements.get(JSON.stringify(JSON.parse(raw))) ?? raw),
  );
  assert(
    isDeepStrictEqual(JSON.parse(result), doc),
    "Ambiguous JSON edit, refusing to change other entries",
  );
  return { text: bom + result, routes };
}

export function planBindings(items, target) {
  const files = [];
  for (const [id, path] of items) {
    if (!existsSync(path)) continue;
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.size > 4 * 1024 * 1024)
      throw Error(id + ": unsafe configuration file");
    const original = readFileSync(path, "utf8");
    let next;
    try {
      next = syncText(original, id, target, path.endsWith(".toml"));
    } catch {
      throw Error(id + ": cannot safely inspect " + path);
    }
    if (next.routes) files.push({ path, id, original, ...next });
  }
  return files;
}
function replace(path, old, text) {
  const tmp = join(dirname(path), ".hud-" + randomUUID() + ".tmp");
  try {
    writeFileSync(tmp, text, { flag: "wx", mode: 0o600 });
    if (readFileSync(path, "utf8") !== old)
      throw Error("Settings changed during update: " + path);
    renameSync(tmp, path);
  } finally {
    if (existsSync(tmp)) unlinkSync(tmp);
  }
}
export function applyBindings(files, backup) {
  const applied = [];
  function rollback() {
    const failed = [];
    for (const f of applied.reverse()) {
      try {
        replace(f.path, f.text, f.original);
      } catch {
        failed.push(f.id);
      }
    }
    if (failed.length)
      throw Error(
        "External changes preserved, inspect backups for " + failed.join(", "),
      );
  }
  try {
    for (const f of files) {
      if (f.original === f.text) continue;
      mkdirSync(backup, { recursive: true, mode: 0o700 });
      const save = join(backup, applied.length + "-" + f.id + ".bak");
      copyFileSync(f.path, save, 1);
      writeFileSync(save + ".path", f.path, { flag: "wx", mode: 0o600 });
      replace(f.path, f.original, f.text);
      applied.push(f);
    }
  } catch (e) {
    rollback();
    throw e;
  }
  return rollback;
}
