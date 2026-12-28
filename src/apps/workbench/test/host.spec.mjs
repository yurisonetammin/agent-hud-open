// The pages built for a host, served by the loopback mock host so the HTTP
// data source has something to answer: what it asks for, and what the page
// does when the host refuses, goes away or has not implemented a route.
import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { startMockHost } from "../src/mock/server.ts";
import {
  buildPages,
  clean,
  launch,
  place,
  shot,
  watch,
  wide,
} from "./browser/helpers.mjs";

test.use({ launchOptions: launch, locale: "zh-CN" });
test.setTimeout(120_000);

const api = "/api/workbench/v1";

let built;
let host;
let origin;

test.beforeAll(async () => {
  built = await buildPages("host");
  host = await startMockHost({ dist: built.host });
  origin = new URL(host.url).origin;
});
test.afterAll(async () => {
  await host?.close();
});

const tab = (page, name) =>
  page.locator(`[role="tab"][data-tab="${name}"]`).click();
const open = (page, sessionKey) =>
  page.locator(`[data-session-key="${sessionKey}"]`).click();
/** Opens the IDE session and waits for its transcript. */
async function reading(page) {
  await page.goto(host.url);
  await open(page, "s_cur_ide_1");
  await expect(page.getByTestId("session-title")).toHaveText("修复登录后白屏");
  await expect(page.locator('[data-item-id="i_ide_4"]')).toBeVisible();
}

/** The pages and nothing behind /api: a host that is not ready. */
async function pagesOnly(dist) {
  const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
  };
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, "http://127.0.0.1").pathname;
    if (path.startsWith(api)) {
      response.writeHead(404, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          code: "not_found",
          message: "no route",
          correlationId: "c_bare",
        }),
      );
      return;
    }
    try {
      const file = join(dist, path === "/" ? "index.html" : path);
      const body = await readFile(file);
      response.writeHead(200, {
        "content-type": types[extname(file)] ?? "application/octet-stream",
      });
      response.end(body);
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((done) => server.close(done)),
  };
}

test("the HTTP source reads, and only reads", async ({ page }) => {
  await page.setViewportSize(wide);
  const start = host.requests.length;
  const found = watch(page, origin);
  await page.goto(host.url);
  await expect(page.getByTestId("demo-badge")).toHaveCount(0);
  await expect(page.locator('[data-banner="demo"]')).toHaveCount(0);
  await open(page, "s_cx_desk_1");
  await expect(page.getByTestId("session-title")).toHaveText(
    "HUD020-2650 通信测试",
  );
  await expect(page.locator('[data-connection="open"]')).toHaveCount(1);
  await expect.poll(async () => (await place(page)).count).toBe(30);
  await expect(page.locator('[data-banner="resync"]')).toHaveCount(0);
  // With no banner to show, the page still fills the window: the panes are
  // in their own row, not in the banner's, sized by what they hold.
  const laid = await page.evaluate(() => {
    const rect = (selector) =>
      document.querySelector(selector).getBoundingClientRect();
    return {
      banners: rect("[data-banners]").height,
      panesTop: rect(".panes").top,
      panesBottom: rect(".panes").bottom,
      innerHeight,
    };
  });
  expect(laid.banners).toBe(0);
  expect(laid.panesBottom).toBe(laid.innerHeight);
  expect(laid.panesTop).toBeLessThan(80);

  const sent = host.requests.slice(start);
  const reads = sent.filter((request) => request.path.startsWith(`${api}/`));
  expect(reads.length).toBeGreaterThan(8);
  // Only GET, never a body, and only routes the specification has.
  expect(
    reads.filter((request) => request.method !== "GET" || request.body),
  ).toEqual([]);
  for (const read of reads) {
    expect(read.path).toMatch(/^\/api\/workbench\/v1\/[a-z]/);
    expect(read.path).not.toMatch(
      /messages|control|actions|decision|pair|logout/,
    );
  }
  for (const path of [
    `${api}/me`,
    `${api}/projects`,
    `${api}/sessions`,
    `${api}/sessions/s_cx_desk_1`,
    `${api}/sessions/s_cx_desk_1/history`,
    `${api}/operations`,
    `${api}/requests`,
    `${api}/held`,
    `${api}/exchanges`,
    `${api}/agents`,
    `${api}/agents/ag_codex/capabilities`,
    `${api}/agents/ag_codex/health`,
    `${api}/events`,
  ])
    expect(reads.map((read) => read.path)).toContain(path);
  // The pages themselves, and nothing else.
  const pages = sent.filter((request) => !request.path.startsWith(`${api}/`));
  expect(pages.map((request) => request.path)[0]).toBe("/");
  expect(pages.slice(1).map((request) => request.path)).toEqual([
    expect.stringMatching(/^\/assets\/.*\.js$/),
    expect.stringMatching(/^\/assets\/.*\.css$/),
  ]);
  expect(pages.every((request) => request.method === "GET")).toBe(true);
  // The first project's sessions are asked for by sorted query parameters.
  const sessions = reads.filter((read) => read.path === `${api}/sessions`);
  expect(sessions[0].query).toBe("?limit=30&projectId=p_hud_a");
  expect(
    new Set(
      sessions.map((read) => new URLSearchParams(read.query).get("projectId")),
    ),
  ).toEqual(new Set(["p_hud_a", "p_hud_b", "p_notes", "p_sandbox"]));
  const capabilities = reads.find((read) =>
    read.path.endsWith("/capabilities"),
  );
  expect(capabilities.query).toBe(
    `?projectId=p_hud_a&sessionKey=${"s_cx_desk_1"}`,
  );
  expect(await clean(found)).toEqual({
    errors: [],
    away: [],
    csp: [],
    console: [],
  });
  await shot(page, "http-session");
});

test("a 401 at boot ends the page, and nothing is asked again", async ({
  page,
}) => {
  await page.setViewportSize(wide);
  const found = watch(page, origin);
  host.control.fail(401, "me");
  await page.goto(host.url);
  await expect(page.getByTestId("ended")).toContainText("未授权");
  await expect(page.locator("[data-project-id]")).toHaveCount(0);
  const asked = host.requests.length;
  await page.waitForTimeout(2500);
  expect(host.requests.length).toBe(asked);
  expect(await clean(found, { faults: true })).toEqual({
    errors: [],
    away: [],
    csp: [],
    console: [],
  });
  await shot(page, "http-ended-401");
});

test("a 403 while reading clears everything that was read", async ({
  page,
}) => {
  await page.setViewportSize(wide);
  await reading(page);
  const found = watch(page, origin);
  host.control.fail(403, "history");
  host.control.touch({ resources: ["history"], sessionKey: "s_cur_ide_1" });
  await expect(page.getByTestId("ended")).toContainText("无权访问");
  await expect(page.locator("[data-session-key]")).toHaveCount(0);
  await expect(page.locator("[data-item-id]")).toHaveCount(0);
  expect(await clean(found, { faults: true })).toEqual({
    errors: [],
    away: [],
    csp: [],
    console: [],
  });
  await shot(page, "http-ended-403");
});

test("a revoked notice clears everything, and the page stays bare", async ({
  page,
}) => {
  await page.setViewportSize(wide);
  await reading(page);
  const before = host.requests.length;
  host.control.deliver({
    type: "revoked",
    revision: "r_revoked",
    resources: [],
  });
  await expect(page.getByTestId("ended")).toContainText("授权已被收回");
  await expect(page.locator("[data-session-key]")).toHaveCount(0);
  await expect(page.locator("[data-item-id]")).toHaveCount(0);
  await page.waitForTimeout(2000);
  expect(
    host.requests.slice(before).filter((r) => r.path !== `${api}/events`),
  ).toEqual([]);
  await shot(page, "http-revoked");
});

test("the host going away keeps what was read, and says so until it is back", async ({
  page,
}) => {
  await page.setViewportSize(wide);
  await reading(page);
  host.control.set({ auth: "offline" });
  // The stream is cut with everything else; the page learns the host is
  // away when it asks again, a moment later.
  await expect(page.locator('[data-connection="reconnecting"]')).toHaveCount(1);
  await expect(page.locator('[data-banner="status"]')).toContainText(
    "无法连接宿主",
    { timeout: 15_000 },
  );
  await expect(page.locator('[data-banner="status"]')).toContainText(
    "已读取的内容仍然显示",
  );
  await expect(page.locator('[data-item-id="i_ide_4"]')).toBeVisible();
  await expect(
    page.locator('[data-banner="status"] button', { hasText: "重试" }),
  ).toBeVisible();
  await shot(page, "http-offline");
  host.control.set({ auth: "ok", resume: true });
  await expect(page.locator('[data-banner="status"]')).toHaveCount(0, {
    timeout: 45_000,
  });
  await expect(page.locator('[data-item-id="i_ide_4"]')).toBeVisible();
  await expect(page.locator('[data-connection="open"]')).toHaveCount(1, {
    timeout: 20_000,
  });
});

test("a history cursor that expired reads the transcript again from its newest end", async ({
  page,
}) => {
  await page.setViewportSize(wide);
  await reading(page);
  await open(page, "s_cx_desk_1");
  await expect.poll(async () => (await place(page)).count).toBe(30);
  host.control.fail(410, "history");
  await page.getByTestId("older").click();
  await expect(page.locator('[data-banner="notice"]')).toContainText(
    "历史游标已失效",
  );
  await expect.poll(async () => (await place(page)).count).toBe(30);
  await expect.poll(async () => (await place(page)).atEnd).toBeLessThan(4);
});

test("routes the host has not implemented are said so, and nothing is guessed", async ({
  page,
}) => {
  await page.setViewportSize(wide);
  await reading(page);
  await tab(page, "capabilities");
  host.control.set({ unimplemented: ["agentCapabilities", "agentHealth"] });
  await page.reload();
  await open(page, "s_cur_ide_1");
  await tab(page, "capabilities");
  const panel = page.locator('[data-tab-panel="capabilities"]');
  await expect(panel).toContainText("宿主未实现 (agentCapabilities)");
  await expect(panel).toContainText("宿主未实现 (agentHealth)");
  await expect(panel.locator("table")).toHaveCount(0);
  await expect(panel.locator('[data-state="available"]')).toHaveCount(0);
  expect(await panel.textContent()).not.toContain("宿主没有返回能力信息");
  await shot(page, "http-unimplemented");
  host.control.set({ unimplemented: [] });
});

test("a session the browser may not see is said so, not shown", async ({
  page,
}) => {
  await page.setViewportSize(wide);
  await reading(page);
  await tab(page, "operations");
  await page
    .locator('[data-testid="unlinked"] button[data-testid="open-session"]')
    .last()
    .click();
  await expect(page.locator('[data-banner="focus"]')).toContainText("无权查看");
  await expect(page.getByTestId("session-title")).toHaveText("修复登录后白屏");
});

test("a host that has not implemented the API is said so; nothing falls back to the demo", async ({
  page,
}) => {
  await page.setViewportSize(wide);
  const bare = await pagesOnly(built.host);
  try {
    const found = watch(page, new URL(bare.url).origin);
    await page.goto(bare.url);
    await expect(page.getByTestId("ended")).toContainText(
      "宿主尚未实现工作台接口",
    );
    await expect(page.getByTestId("demo-badge")).toHaveCount(0);
    await expect(page.locator("[data-banner]")).toHaveCount(0);
    await expect(page.locator("[data-session-key]")).toHaveCount(0);
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => document.body.textContent)).not.toContain(
      "修复登录后白屏",
    );
    expect(await clean(found, { faults: true })).toEqual({
      errors: [],
      away: [],
      csp: [],
      console: [],
    });
    await shot(page, "host-not-ready");
  } finally {
    await bare.close();
  }
});
