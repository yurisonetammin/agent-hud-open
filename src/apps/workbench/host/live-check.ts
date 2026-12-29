// Opt-in Windows integration run. No fixture data, message sends, files containing
// private keys, global trust changes, transcript logging or second collector.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { request } from "node:https";
import { setDefaultCACertificates } from "node:tls";
import { workbenchBasePath as base } from "@agent-hud/protocol/workbench";
import { malformed } from "../src/api/shape.ts";
import type { ReadOperation, Responses } from "../src/api/read.ts";
import { desktop } from "./desktop.ts";
import { localHost } from "./server.ts";

function certificate(name: string) {
  const pem = execFileSync(
    process.env.OPENSSL ?? "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=" + name,
      "-addext",
      "subjectAltName=IP:127.0.0.1",
      "-keyout",
      "-",
      "-out",
      "-",
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  );
  const part = (name: string) =>
    Buffer.from(
      pem.match(
        new RegExp(
          "-----BEGIN " + name + "-----[\\s\\S]+?-----END " + name + "-----",
        ),
      )![0],
    );
  return { key: part("PRIVATE KEY"), cert: part("CERTIFICATE") };
}

const project = process.env.HUD_WORKBENCH_PROJECT,
  engine = process.env.AGENTHUD_ENGINE;
if (!project || !engine)
  throw new Error("Set HUD_WORKBENCH_PROJECT and AGENTHUD_ENGINE explicitly");
const server = certificate("loopback"),
  client = certificate("workbench-test");
const host = await localHost({
  ...server,
  project,
  desktop: desktop(engine),
  clientCert: client.cert,
  history: true,
  exchanges: true,
});

function fetchLocal(
  path: string,
  method = "GET",
  headers: Record<string, string> = {},
  auth = true,
) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request(
      host.origin + path,
      {
        method,
        headers,
        ca: server.cert,
        ...(auth ? client : {}),
        agent: false,
        timeout: 12000,
      },
      (res) => {
        let body = "";
        const done = () => resolve({ status: res.statusCode ?? 0, body });
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          body += chunk;
          if (
            res.headers["content-type"] === "text/event-stream" &&
            body.includes("\n\n")
          ) {
            done();
            res.destroy();
          }
        });
        res.on("end", done);
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new Error("Timeout")));
    req.on("error", reject);
    req.end();
  });
}
async function get<T extends ReadOperation>(
  kind: T,
  path: string,
): Promise<Responses[T]> {
  const { status, body } = await fetchLocal(base + path);
  assert.equal(status, 200, kind + " status " + status);
  const data = JSON.parse(body);
  assert.equal(malformed(kind, data), null);
  assert(
    !/"(?:cwd|nativeId|logPath|toolCall|navigationTarget|liveFacts)"\s*:/.test(
      body,
    ),
  );
  return data;
}

try {
  await assert.rejects(fetchLocal(base + "/me", "GET", {}, false));
  assert.equal((await fetchLocal("/")).status, 200);
  assert.equal(
    (await fetchLocal(base + "/me", "GET", { Host: "127.0.0.1:1" })).status,
    403,
  );
  assert.equal(
    (await fetchLocal(base + "/me", "GET", { Origin: "https://other.invalid" }))
      .status,
    403,
  );
  assert.equal((await fetchLocal(base + "/sessions", "POST")).status, 405);
  assert.equal(
    (await fetchLocal(base + "/sessions?projectId=other")).status,
    403,
  );
  assert.equal((await fetchLocal(base + "/operations")).status, 501);
  const me = await get("me", "/me");
  const projects = await get("projects", "/projects");
  assert.equal(me.projects[0], projects.items[0].projectId);
  const sessions = await get(
    "sessions",
    "/sessions?projectId=" + me.projects[0],
  );
  const agents = await get("agents", "/agents?limit=100");
  const exchanges = await get("exchanges", "/exchanges?limit=100");
  assert(me.scopes.includes("exchanges"));
  assert(
    exchanges.items.every(
      (m) => m.bodyStatus === "notStored" && !m.text && !m.preview,
    ),
  );
  const first = sessions.items.find((s) => s.agentKey);
  assert(first, "No project session with a catalog entry");
  assert(agents.items.some((a) => a.agentKey === first.agentKey));
  const path = "/sessions/" + first.sessionKey;
  await get("session", path);
  const history = await get("history", path + "/history");
  assert(
    history.items.every((i) => i.role === "assistant" || i.role === "user"),
  );
  const agent = "/agents/" + first.agentKey;
  await get(
    "agentCapabilities",
    agent + "/capabilities?sessionKey=" + first.sessionKey,
  );
  await get("agentHealth", agent + "/health");
  const events = await fetchLocal(base + "/events");
  assert.equal(events.status, 200);
  const event = JSON.parse(events.body.trim().slice(6));
  assert.equal(event.type, "reset");
  assert.deepEqual(Object.keys(event).sort(), [
    "resources",
    "revision",
    "type",
  ]);
  if (process.env.HUD_WORKBENCH_BROWSER === "1") {
    // The Playwright mTLS proxy validates this run's loopback certificate.
    // Trust is confined to this disposable Node test process.
    setDefaultCACertificates([server.cert.toString()]);
    const { chromium } = await import("@playwright/test");
    const browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        clientCertificates: [{ origin: host.origin, ...client }],
        serviceWorkers: "block",
      });
      const violations: string[] = [];
      page.on("pageerror", () => violations.push("runtime error"));
      await page.route("**/*", (route) => {
        const req = route.request();
        if (
          new URL(req.url()).origin !== host.origin ||
          req.method() !== "GET"
        ) {
          violations.push("unexpected request");
          return route.abort();
        }
        return route.continue();
      });
      await page.goto(host.origin, { waitUntil: "domcontentloaded" });
      await page.locator("[data-project-id]").first().click();
      await page
        .locator('[data-session-key="' + first.sessionKey + '"]')
        .click();
      await page.getByTestId("session-title").waitFor();
      if (history.items.length)
        await page.locator("[data-item-id]").first().waitFor();
      assert.deepEqual(violations, []);
      console.log("Chrome opened a real project and session through mTLS");
    } finally {
      await browser.close();
    }
  }
  console.log(
    "Real HUD HTTPS: 10 read routes, mTLS, origin, scope, write denial and 501 verified",
  );
  console.log({
    sessions: sessions.items.length,
    agents: agents.items.length,
    exchanges: exchanges.items.length,
    replies: exchanges.items.filter((m) => m.replyTo).length,
    visibleItems: history.items.length,
    availability: history.availability,
  });
} finally {
  host.close();
}
