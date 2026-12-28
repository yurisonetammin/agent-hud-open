// What the page does with a host that answers wrongly, once everything is
// loaded: a 401 or 403 with a body of null, nothing, or a page; a redirect
// to another address, for a read or for the stream; a 200 that is not what
// the specification says. The pages are the host build, served by the
// loopback mock host; the "other address" is a second loopback server that
// writes down every request it gets, and should get none.
import { expect, test } from "@playwright/test";
import { createServer } from "node:http";
import { startMockHost } from "../src/mock/server.ts";
import { hostile } from "../src/mock/transcripts.ts";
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
  built = await buildPages("faults");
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

/** Opens the IDE session and loads every part of it: transcript, receipts,
 * exchanges, requests, undelivered messages, capabilities. */
async function everything(page) {
  await page.goto(host.url);
  await open(page, "s_cur_ide_1");
  await expect(page.getByTestId("session-title")).toHaveText("修复登录后白屏");
  await expect(page.locator('[data-item-id="i_ide_4"]')).toBeVisible();
  for (const [name, first] of [
    ["operations", '[data-receipt-id="op_901"]'],
    ["exchanges", '[data-exchange-id="m_101"]'],
    ["requests", '[data-request-id="rq_501"]'],
    ["held", '[data-held-id="h_1"]'],
    ["capabilities", 'tr[data-feature="reply"]'],
  ]) {
    await tab(page, name);
    await expect(page.locator(first)).toBeVisible();
  }
  await expect(page.locator('[data-connection="open"]')).toHaveCount(1);
}

/** What the page shows anywhere, hidden panes included: it must hold none
 * of what was read once the access has ended. */
const shown = (page) => page.evaluate(() => document.documentElement.outerHTML);

/** Snippets of everything that was read: the device, the projects, the
 * Agents, the session, its transcript, its receipts and exchanges. */
const read = [
  "演示浏览器",
  "p_hud_a",
  "notes",
  "Cursor IDE",
  "Claude Code",
  "修复登录后白屏",
  "登录后页面是白的",
  "window.__xss",
  "inst_cursor_ide",
  "c-aaaa-0001",
  "op_901",
  "op_912",
  "m_101",
  "rq_501",
  "h_1",
  "stop_hook_only",
];

/** The other address: a server on the loopback that answers as temptingly
 * as it can, and writes down every request that reaches it. */
async function elsewhere() {
  const requests = [];
  const server = createServer((request, response) => {
    requests.push({
      method: request.method,
      url: request.url,
      headers: request.headers,
    });
    if (request.url.startsWith("/events")) {
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.write(
        `data: ${JSON.stringify({ type: "revoked", revision: "r_elsewhere", resources: [] })}\n\n`,
      );
      return;
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({ items: [], next: undefined, revision: "r_elsewhere" }),
    );
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests,
    close: () =>
      new Promise((done) => {
        server.closeAllConnections?.();
        server.close(done);
      }),
  };
}

/** Waits until the host has answered `count` more reads of an operation. */
async function answered(operation, count) {
  const path = `${api}/${operation}`;
  await expect
    .poll(() => host.requests.filter((r) => r.path === path).length, {
      timeout: 15_000,
    })
    .toBeGreaterThanOrEqual(count);
}

for (const [label, status, text, type, target, ended] of [
  ["401 with a body of null", 401, "null", undefined, "history", "未授权"],
  ["403 with an empty body", 403, "", undefined, "sessions", "无权访问"],
  [
    "403 with a page of HTML",
    403,
    "<!doctype html><title>Forbidden</title>",
    "text/html",
    "history",
    "无权访问",
  ],
]) {
  test(`${label} once everything is loaded ends access at once`, async ({
    page,
  }) => {
    await page.setViewportSize(wide);
    const found = watch(page, origin);
    await everything(page);
    // Other parts are slow to answer, so their answers come back after the
    // access has ended; they must land nowhere.
    const before = host.requests.length;
    const slow = ["exchanges", "requests", "held", "operations"];
    host.control.slow(1_500, ...slow);
    host.control.answer({ status, text, ...(type ? { type } : {}) }, target);
    host.control.touch({
      resources: [target, ...slow],
      sessionKey: "s_cur_ide_1",
    });
    await expect(page.getByTestId("ended")).toContainText(ended, {
      timeout: 10_000,
    });
    const bare = async () => {
      const html = await shown(page);
      for (const snippet of read)
        expect(html, `still shows ${snippet}`).not.toContain(snippet);
      await expect(
        page.locator("[data-session-key], article, [data-receipt-id]"),
      ).toHaveCount(0);
      await expect(page.getByTestId("demo-badge")).toHaveCount(0);
    };
    await bare();
    await shot(
      page,
      `ended-${status}-${type ? "html" : text === "" ? "empty" : "null"}`,
    );

    // The slow answers come back now; nothing reappears, and nothing more is
    // asked: no probe, no stream, no poll.
    const asked = host.requests.slice(before).map((r) => r.path);
    for (const name of slow)
      expect(asked, `${name} was asked`).toContain(`${api}/${name}`);
    await page.waitForTimeout(2_500);
    await bare();
    const settled = host.requests.length;
    host.control.touch({
      resources: ["history", "sessions", "projects"],
      sessionKey: "s_cur_ide_1",
    });
    await page.waitForTimeout(2_000);
    expect(host.requests.length).toBe(settled);
    await expect(page.getByTestId("ended")).toContainText(ended);
    expect(await clean(found, { faults: true })).toEqual({
      errors: [],
      away: [],
      csp: [],
      console: [],
    });
  });
}

test("a 401 with a body of null on the access probe, after the stream broke, ends access too", async ({
  page,
}) => {
  await page.setViewportSize(wide);
  const found = watch(page, origin);
  await everything(page);
  await tab(page, "operations");
  const probes = host.requests.filter((r) => r.path === `${api}/me`).length;
  host.control.answer({ status: 401, text: "null" }, "me");
  host.control.drop();
  await expect(page.getByTestId("ended")).toContainText("未授权", {
    timeout: 15_000,
  });
  expect(host.requests.filter((r) => r.path === `${api}/me`).length).toBe(
    probes + 1,
  );
  const html = await shown(page);
  for (const snippet of read) expect(html).not.toContain(snippet);
  const settled = host.requests.length;
  await page.waitForTimeout(2_500);
  expect(host.requests.length).toBe(settled);
  expect(await clean(found, { faults: true })).toEqual({
    errors: [],
    away: [],
    csp: [],
    console: [],
  });
});

test("a read answered with a redirect to another address is not followed", async ({
  page,
}) => {
  await page.setViewportSize(wide);
  const other = await elsewhere();
  try {
    const found = watch(page, origin);
    await everything(page);
    host.control.answer(
      {
        status: 302,
        text: "",
        headers: { Location: `${other.url}/sessions?from=workbench` },
      },
      "sessions",
    );
    host.control.touch({ resources: ["sessions"] });
    // The host did send it; the page would not go there.
    await answered("sessions", 5);
    await page.waitForTimeout(1_500);
    expect(other.requests).toEqual([]);
    // What was read stays, with the part's failure said beside it; the
    // demo is not fallen back to.
    const list = page.locator("aside").first();
    await expect(list.getByTestId("load-failed")).toContainText(
      "无法连接宿主",
      { timeout: 10_000 },
    );
    await expect(page.getByTestId("demo-badge")).toHaveCount(0);
    await expect(page.locator("[data-session-key]")).toHaveCount(5);
    await expect(page.getByTestId("session-title")).toHaveText(
      "修复登录后白屏",
    );
    expect(await clean(found, { faults: true })).toEqual({
      errors: [],
      away: [],
      csp: [],
      console: [],
    });
    await shot(page, "redirect-read");
    // With the host answering again, the part is whole again.
    host.control.touch({ resources: ["sessions"] });
    await expect(list.getByTestId("load-failed")).toHaveCount(0, {
      timeout: 10_000,
    });
    expect(other.requests).toEqual([]);
  } finally {
    await other.close();
  }
});

test("a stream answered with a redirect to another address is not followed, and its notices are not taken", async ({
  page,
}) => {
  await page.setViewportSize(wide);
  const other = await elsewhere();
  try {
    const found = watch(page, origin);
    await everything(page);
    const streams = host.requests.filter(
      (r) => r.path === `${api}/events`,
    ).length;
    host.control.answer(
      {
        status: 302,
        text: "",
        headers: { Location: `${other.url}/events?leak=1` },
      },
      "events",
    );
    host.control.drop();
    await answered("events", streams + 1);
    await page.waitForTimeout(2_500);
    // The other server would have cleared the page in the host's name; it
    // never heard of the page.
    expect(other.requests).toEqual([]);
    await expect(page.getByTestId("ended")).toHaveCount(0);
    await expect(page.getByTestId("demo-badge")).toHaveCount(0);
    await expect(page.locator('[data-item-id="i_ide_4"]')).toBeVisible();
    expect(await clean(found, { faults: true })).toEqual({
      errors: [],
      away: [],
      csp: [],
      console: [],
    });
    await shot(page, "redirect-stream");
  } finally {
    await other.close();
  }
});

test("a 200 that is null or wrongly shaped is a data error on that part; nothing crashes, nothing of another session shows", async ({
  page,
}) => {
  await page.setViewportSize(wide);
  const found = watch(page, origin);
  await everything(page);
  const crashed = () => expect(page.getByText("界面出错了。")).toHaveCount(0);

  // The session list of the project answers null.
  host.control.answer({ status: 200, text: "null" }, "sessions");
  host.control.touch({ resources: ["sessions"] });
  const list = page.locator("aside").first();
  await expect(list.getByTestId("load-failed")).toContainText("sessions", {
    timeout: 10_000,
  });
  await expect(list.getByTestId("load-failed")).toContainText(
    "宿主返回的数据与约定的格式不符",
  );
  await expect(page.locator("[data-session-key]")).toHaveCount(5);
  await crashed();

  // The transcript of another session has a number where text should be:
  // it is refused whole, and the session in hand before is not shown in its place.
  host.control.answer(
    {
      status: 200,
      text: JSON.stringify({
        availability: "here",
        items: [{ itemId: "i_bad", kind: "text", role: "assistant", text: 42 }],
        revision: "r_9",
      }),
    },
    "history",
  );
  await open(page, "s_cx_desk_1");
  await tab(page, "operations");
  await expect(page.getByTestId("session-title")).toHaveText(
    "HUD020-2650 通信测试",
  );
  await expect(page.getByTestId("history-failed")).toContainText(
    "宿主返回的数据与约定的格式不符",
    { timeout: 10_000 },
  );
  await expect(page.getByTestId("history-failed")).toContainText("history");
  await expect(page.locator("article")).toHaveCount(0);
  await expect(page.getByText("登录后页面是白的")).toHaveCount(0);
  await expect(page.getByText(hostile)).toHaveCount(0);
  await expect(page.locator('[data-receipt-id="op_902"]')).toBeVisible();
  await crashed();
  await shot(page, "malformed-history");

  // Reading again asks the host, and takes a proper answer.
  await page
    .getByTestId("history-failed")
    .getByRole("button", { name: "重试" })
    .click();
  await expect(page.locator("article")).toHaveCount(30, { timeout: 10_000 });
  await expect(page.getByTestId("history-failed")).toHaveCount(0);

  // The transcript of the session in hand answers null on a refresh: what
  // was read stays, with the error said beside it.
  host.control.answer({ status: 200, text: "null" }, "history");
  host.control.touch({ resources: ["history"], sessionKey: "s_cx_desk_1" });
  await expect(page.getByTestId("history-failed")).toContainText(
    "$: object expected, null received",
    { timeout: 10_000 },
  );
  await expect(page.locator("article")).toHaveCount(30);
  await crashed();

  expect(await clean(found)).toEqual({
    errors: [],
    away: [],
    csp: [],
    console: [],
  });
});

test("a /me that is null ends the boot with a data error, and a retry asks again", async ({
  page,
}) => {
  await page.setViewportSize(wide);
  const found = watch(page, origin);
  host.control.answer({ status: 200, text: "null" }, "me");
  await page.goto(host.url);
  await expect(page.locator('[data-banner="status"]')).toContainText(
    "宿主返回的数据与约定的格式不符",
    { timeout: 10_000 },
  );
  await expect(page.locator('[data-banner="status"]')).toContainText("me");
  await expect(page.locator("[data-session-key]")).toHaveCount(0);
  await expect(page.getByText("界面出错了。")).toHaveCount(0);
  await shot(page, "malformed-me");
  await page
    .locator('[data-banner="status"] button', { hasText: "重试" })
    .click();
  await expect(page.locator("[data-session-key]")).toHaveCount(5, {
    timeout: 10_000,
  });
  await expect(page.locator('[data-banner="status"]')).toHaveCount(0);
  expect(await clean(found)).toEqual({
    errors: [],
    away: [],
    csp: [],
    console: [],
  });
});
