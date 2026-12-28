// Explicit live check. Read-only, never picks a sender or sends a message.
// This tests the relay and host. Only an actual agent turn proves client trust.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const command = resolve(process.argv[2] ?? "bin/m1-live/Agent HUD.exe");
assert.ok(
  existsSync(command),
  "Pass the path of the running Agent HUD executable",
);
// During startup the relay may already list tools before the host has a
// session snapshot. Share one warm-up budget across all read-only probes.
const readyBy = Date.now() + 30000;
for (const name of [
  "codex",
  "cursor",
  "zcode",
  "workbuddy",
  "opencode",
  "trae",
  "trae-cn",
]) {
  const client = new Client({ name: "hud-live-check", version: "1.0.0" });
  try {
    const transport = new StdioClientTransport({
      command,
      args: ["--mcp", "--client=" + (name === "trae-cn" ? "traeCn" : name)],
      stderr: "ignore",
    });
    await client.connect(transport);
    const { tools } = await client.listTools();
    for (const tool of [
      "list_sessions",
      "send_message",
      "get_replies",
      "list_sent_messages",
    ]) {
      assert.ok(
        tools.some(({ name }) => name === tool),
        "missing " + tool,
      );
    }
    let result;
    let attempts = 0;
    do {
      if (attempts) await delay(1500);
      attempts++;
      result = await client.callTool({
        name: "list_sessions",
        arguments: {},
      });
    } while (result.isError && Date.now() < readyBy);
    assert.ok(!result.isError, "the running HUD did not answer list_sessions");
    const { sessions } = JSON.parse(result.content[0].text);
    assert.ok(Array.isArray(sessions), "no session list");
    const own = sessions.filter((row) => row.client === name);
    console.log(
      JSON.stringify({
        client: name,
        attempts,
        version: client.getServerVersion()?.version,
        tools: tools.length,
        listed: own.length,
        reachableNow: own.filter((row) => row.reachable === true).length,
        conditional: own.filter((row) => row.reachable == null).length,
      }),
    );
  } catch (error) {
    console.error(name, error.message);
    process.exitCode = 1;
  } finally {
    await client.close();
  }
}
