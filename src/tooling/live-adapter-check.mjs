#!/usr/bin/env node
// Live M2 check: talk to an isolated Agent HUD over its local tools pipe.
// Does not touch another HUD's data directory or client Hook/MCP files.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const data = process.env.AGENTHUD_DATA_DIR;
const engine = process.env.AGENTHUD_ENGINE;
const manifest = process.argv[2];
if (!data || !engine || !manifest) {
  console.error(
    "Need AGENTHUD_DATA_DIR, AGENTHUD_ENGINE and a manifest path.",
  );
  process.exit(2);
}

function ask(method, params = {}) {
  const result = spawnSync(engine, ["--app-channel"], {
    input: `${JSON.stringify({ id: 1, method, params })}\n`,
    encoding: "utf8",
    env: process.env,
    timeout: 45000,
  });
  if (result.status !== 0) {
    throw new Error(result.stderr || `engine exited ${result.status}`);
  }
  const line = result.stdout.trim().split(/\n/).filter(Boolean).at(-1);
  const body = JSON.parse(line);
  if (body.error) throw new Error(JSON.stringify(body.error));
  return body.result;
}

function host(name, args, caller) {
  return ask("host_tool", {
    name,
    arguments: args,
    caller,
    call: `${name}-${Date.now()}`,
  });
}

mkdirSync(data, { recursive: true });
const evidence = { steps: [] };

function record(step, value) {
  evidence.steps.push({ step, at: new Date().toISOString(), value });
  console.log(JSON.stringify({ step, value }, null, 2));
}

record("host_tools", ask("host_tools"));
record("import", ask("custom_agents", { import: manifest }));
record("approve", ask("custom_agents", { approve: "custom-demo" }));
record("enable", ask("custom_agents", { enable: "custom-demo" }));

const listed = host("list_sessions", {}, null);
record("list_sessions", listed);
const demo = (listed.sessions ?? []).find((row) => row.client === "custom-demo");
if (!demo) throw new Error("demo adapter session was not listed");
const sender = (listed.sessions ?? []).find(
  (row) => row.client !== "custom-demo" && row.self !== true && row.id,
);
if (!sender) throw new Error("no sender session was listed");

const sent = host(
  "send_message",
  { to: demo.id, text: "M2 live adapter check: please reply." },
  { client: sender.client, sessionId: sender.id, turnId: null },
);
record("send_message", sent);
if (sent.delivered !== true) {
  throw new Error(`send was not delivered: ${JSON.stringify(sent)}`);
}

const journalPath = join(data, "messaging", "messages.json");
if (!existsSync(journalPath)) throw new Error("journal missing");
const journal = JSON.parse(readFileSync(journalPath, "utf8"));
const messages = journal.messages ?? journal;
record("journal", messages);
writeFileSync(
  join(data, "m2-live-adapter-check.json"),
  `${JSON.stringify(evidence, null, 2)}\n`,
);
