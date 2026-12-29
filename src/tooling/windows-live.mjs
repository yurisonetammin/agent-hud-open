import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  existsSync,
  copyFileSync,
  readFileSync,
  lstatSync,
  unlinkSync,
  rmdirSync,
} from "node:fs";
import { join, resolve, basename, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { homedir } from "node:os";
import { randomUUID, createHash } from "node:crypto";
import { settings, planBindings, applyBindings } from "./windows-bindings.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const configKey = "agenthud.updateWindowsOnBuild";
const git = (...args) =>
  execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
  }).trim();

export function wantsLive(plan, enabled, env = process.env) {
  return (
    enabled &&
    !env.CI &&
    !env.AGENTHUD_SKIP_LIVE &&
    plan.platform === "windows" &&
    plan.component === "desktop" &&
    !plan.bundle
  );
}
export function enabledHere() {
  const check = spawnSync(
    "git",
    ["config", "--local", "--bool", "--get", configKey],
    { cwd: root, encoding: "utf8", windowsHide: true },
  );
  return check.status === 0 && check.stdout.trim() === "true";
}
function fixedDirectory() {
  const common = git("rev-parse", "--path-format=absolute", "--git-common-dir");
  if (basename(common) !== ".git")
    throw Error("Expected a non-bare primary checkout");
  const live = join(dirname(common), "bin", "m1-live");
  for (let p = live; p !== dirname(p); p = dirname(p)) {
    if (existsSync(p) && lstatSync(p).isSymbolicLink())
      throw Error("Live directory must not use junctions");
  }
  return live;
}
function digest(path) {
  if (!lstatSync(path).isFile()) throw Error("Expected regular file: " + path);
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}
function run(file, args, env = process.env) {
  const p = spawnSync(file, args, {
    cwd: root,
    stdio: "inherit",
    windowsHide: true,
    env,
  });
  if (p.status !== 0)
    throw Error(
      "Local update failed: " +
        basename(file) +
        " " +
        (p.error?.message || p.status),
    );
}
export function syncWindows(profile, mode = "deploy") {
  if (process.platform !== "win32") throw Error("Windows host required");
  if (!["debug", "release"].includes(profile)) throw Error("Invalid profile");
  const live = fixedDirectory(),
    exe = join(live, "Agent HUD.exe");
  const inspect = () => planBindings(settings(homedir(), process.env), exe);
  const scan = inspect();
  const changes = scan.filter((f) => f.text !== f.original);
  for (const f of scan)
    console.log(
      f.id,
      basename(f.path),
      f.text === f.original ? "current" : "needs update",
    );
  if (mode === "check") {
    if (!existsSync(exe) || changes.length)
      throw Error("Live package or bindings out of date");
    return;
  }
  mkdirSync(live, { recursive: true });
  const lock = join(live, ".hud-update-lock");
  mkdirSync(lock);
  const id = randomUUID();
  const backup = join(homedir(), ".agenthud", "backups", "windows-live", id);
  const stage = join(live, ".stage-" + id);
  const staged = [];
  let created = false;
  let rollback;
  try {
    if (mode === "deploy") {
      const output = resolve(
        root,
        process.env.CARGO_TARGET_DIR || "target",
        process.env.CARGO_BUILD_TARGET || "",
        profile,
      );
      const resources = join(root, "src/apps/desktop/src-tauri/resources");
      const main = ["Agent HUD.exe", "agent-hud.exe"]
        .map((name) => join(output, name))
        .filter((p) => existsSync(p))
        .sort((a, b) => lstatSync(b).mtimeMs - lstatSync(a).mtimeMs)[0];
      if (!main) throw Error("Missing desktop in " + output);
      const files = [
        ["Agent HUD.exe", main],
        ["WebView2Loader.dll", join(output, "WebView2Loader.dll")],
        ...["engine", "acp", "mcp"].map((name) => [
          "agent-hud-" + name + ".exe",
          join(resources, "agent-hud-" + name + ".exe"),
        ]),
      ];
      mkdirSync(stage);
      created = true;
      for (const [name, src] of files) {
        const dest = join(stage, name);
        const hash = digest(src);
        copyFileSync(src, dest, 1);
        staged.push(dest);
        if (digest(dest) !== hash) throw Error("Staged file changed: " + name);
        console.log(name, hash.slice(0, 12));
      }
      run(process.execPath, [
        "src/apps/mcp/test/windows-hud-smoke.mjs",
        join(stage, "Agent HUD.exe"),
      ]);
    } else if (mode !== "bind" || !existsSync(exe))
      throw Error("No local desktop package");
    if (changes.length) console.log("Settings backups:", backup);
    rollback = applyBindings(scan, backup);
    const verified = inspect();
    if (
      verified.length !== scan.length ||
      verified.some((f) => f.text !== f.original)
    )
      throw Error("Could not verify client paths");
    if (mode === "deploy") {
      const ps = join(
        process.env.SystemRoot,
        "System32",
        "WindowsPowerShell",
        "v1.0",
        "powershell.exe",
      );
      run(ps, [
        "-NoProfile",
        "-NonInteractive",
        "-File",
        join(root, "src/tooling/switch-windows-live.ps1"),
        "-Live",
        live,
        "-Update",
        id,
        "-Node",
        process.execPath,
      ]);
    }
    console.log(
      "Verified",
      verified.length,
      "configuration files for",
      new Set(verified.map((f) => f.id)).size,
      "clients at",
      exe,
    );
  } catch (e) {
    rollback?.();
    throw e;
  } finally {
    try {
      if (created && existsSync(stage) && !lstatSync(stage).isSymbolicLink()) {
        for (const dest of staged) if (existsSync(dest)) unlinkSync(dest);
        rmdirSync(stage);
      }
    } finally {
      rmdirSync(lock);
    }
  }
}
if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  try {
    const [command, profile = "release"] = process.argv.slice(2);
    if (process.platform !== "win32") throw Error("Windows host required");
    if (command === "enable" || command === "disable") {
      git("config", "--local", configKey, String(command === "enable"));
      console.log("Local Windows updates:", enabledHere());
    } else if (["check", "bind", "deploy"].includes(command))
      syncWindows(profile, command);
    else
      throw Error(
        "Expected enable, disable, check, bind or deploy [debug|release]",
      );
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
