// Opt-in Windows integration. Read only unless a specific test session AND
// HUD_WORKBENCH_TEST_SEND=1 are supplied. No private key files or global trust.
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
  const expectedInbox = process.env.HUD_WORKBENCH_TEST_INBOX;
  if (expectedInbox) {
    const target = sessions.items.find((s) => s.source === expectedInbox);
    assert(target?.agentKey, "Missing inbox session in this project");
    const caps = await get(
      "agentCapabilities",
      "/agents/" +
        target.agentKey +
        "/capabilities?sessionKey=" +
        target.sessionKey,
    );
    assert(
      caps.capabilities.some(
        (c) => c.feature === "idle" && c.state === "desktopWakeOnly",
      ),
    );
    console.log("Session-specific desktop wake route", expectedInbox);
  }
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
      const selected = process.env.HUD_WORKBENCH_TEST_CODEX;
      if (selected && process.env.HUD_WORKBENCH_TEST_SEND === "1") {
        const write = await localHost({
          ...server,
          project,
          desktop: desktop(engine),
          history: true,
          clientCert: client.cert,
          sendCodex: selected,
        });
        try {
          const tab = await browser.newPage({
            clientCertificates: [{ origin: write.origin, ...client }],
            serviceWorkers: "block",
          });
          let count = 0;
          const marker = "WB-" + Date.now();
          const message =
            marker + " 本机工作台收件测试，仅作送达标记，无需回复或执行操作。";
          await tab.route("**/*", (route) => {
            const req = route.request();
            if (new URL(req.url()).origin !== write.origin)
              return route.abort();
            if (req.method() === "GET") return route.continue();
            if (
              req.method() !== "POST" ||
              !req.url().endsWith("/messages") ||
              req.postDataJSON().text !== message ||
              ++count > 1
            )
              return route.abort();
            return route.continue();
          });
          await tab.goto(write.origin, { waitUntil: "domcontentloaded" });
          const key = await tab.evaluate(async (url) => {
            const list = await (await fetch(url)).json();
            return list.items.find((s: Responses["session"]) =>
              s.capabilities.some((c) => c.action === "send" && c.available),
            )?.sessionKey;
          }, base + "/sessions?limit=100");
          assert(key, "No authorized open Codex queue");
          await tab.locator("[data-project-id]").first().click();
          await tab.locator('[data-session-key="' + key + '"]').click();
          await tab.getByTestId("composer").locator("textarea").fill(message);
          const posted = tab.waitForResponse(
            (r) => r.request().method() === "POST",
          );
          await tab.locator('button[data-action="send"]').click();
          const response = await posted;
          assert.equal(response.status(), 202);
          const receipt = await response.json();
          assert.equal(malformed("operation", receipt), null);
          assert.equal(receipt.sessionKey, key);
          console.log("One browser send", marker, receipt.state);
          const op = await tab.evaluate(
            async (url) => (await fetch(url)).json(),
            base + "/operations/" + receipt.operationId,
          );
          assert.equal(op.operationId, receipt.operationId);
          assert.equal(count, 1);
          assert(["queued", "waiting", "taken", "started"].includes(op.state));
          console.log("Operation lookup", op.state);
          await tab.close();
        } finally {
          write.close();
        }
      }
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
