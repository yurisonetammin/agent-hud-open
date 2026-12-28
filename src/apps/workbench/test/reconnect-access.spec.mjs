import { test, expect } from "@playwright/test";
import { mockData } from "../src/mock/data.ts";
import { startMockHost } from "../src/mock/server.ts";
import { buildPages, launch, shot, wide } from "./browser/helpers.mjs";

test.use({ launchOptions: launch, locale: "zh-CN", viewport: wide });
test.setTimeout(90_000);

let dist;
let host;
let errors;
test.beforeAll(async () => {
  dist = (await buildPages("reconnect-access")).host;
});
test.beforeEach(async ({ page }) => {
  host = await startMockHost({ dist });
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (
      request.method() !== "GET" ||
      new URL(request.url()).origin !== new URL(host.url).origin
    )
      errors.push(request.method() + " " + request.url());
  });
  await page.goto(host.url);
  await page.locator('[data-session-key="s_cur_ide_1"]').click();
  await expect(page.locator('[data-item-id="i_ide_4"]')).toBeVisible();
  await expect(page.locator('[data-connection="open"]')).toHaveCount(1);
});
test.afterEach(async () => {
  await host?.close();
  expect(errors).toEqual([]);
});

async function reconnect(target, reply) {
  const count = host.requests.length;
  host.control.answer(reply, target);
  host.control.drop();
  await expect
    .poll(
      () =>
        host.requests.slice(count).some((r) => r.path.endsWith("/" + target)),
      { timeout: 15_000 },
    )
    .toBe(true);
}

for (const status of [401, 403]) {
  test(`/events alone denies access with ${status} while /me still works`, async ({
    page,
  }) => {
    await reconnect("events", { status, text: "null" });
    await expect(page.getByTestId("ended")).toContainText(
      status === 401 ? "未授权" : "无权访问",
    );
    await expect(
      page.locator("article,[data-session-key],[data-receipt-id]"),
    ).toHaveCount(0);
    const count = host.requests.length;
    await page.waitForTimeout(2600);
    expect(host.requests).toHaveLength(count);
    expect(await page.content()).not.toContain("登录后页面是白的");
    await shot(page, "events-denied-" + status);
  });
}

test("list-only reconnect discards already displayed history and exchanges", async ({
  page,
}) => {
  const me = { ...mockData().me, scopes: ["list"] };
  await reconnect("me", { status: 200, text: JSON.stringify(me) });
  await expect(page.locator("article")).toHaveCount(0);
  await expect(page.locator('[data-connection="open"]')).toHaveCount(1);
  await expect(page.getByTestId("session-title")).toHaveCount(0);
  await page.locator('[data-session-key="s_cur_ide_1"]').click();
  await expect(page.getByTestId("session-title")).toHaveText("修复登录后白屏");
  await expect(page.locator("article")).toHaveCount(0);
  expect(host.requests.filter((r) => r.path.endsWith("/history"))).toHaveLength(
    1,
  );
  expect(await page.content()).not.toContain("登录后页面是白的");
});

test("a reduced project grant filters the old project even with a stale project list", async ({
  page,
}) => {
  const me = { ...mockData().me, projects: ["p_hud_b"] };
  await reconnect("me", { status: 200, text: JSON.stringify(me) });
  await expect(page.locator('[data-session-key="s_cur_ide_1"]')).toHaveCount(0);
  await expect(page.locator("[data-session-key]")).toHaveCount(1);
  await expect(page.locator("article")).toHaveCount(0);
  await expect(page.getByTestId("session-title")).toHaveCount(0);
});

test("malformed /me on reconnect clears the grant and allows a clean retry", async ({
  page,
}) => {
  await reconnect("me", { status: 200, text: "null" });
  const issue = page.locator('[data-banner="status"]');
  await expect(issue).toContainText("宿主返回的数据与约定的格式不符");
  await expect(issue).toContainText("me");
  await expect(page.locator("article,[data-session-key]")).toHaveCount(0);
  await shot(page, "reconnect-malformed-me");
  await issue.getByRole("button", { name: "重试" }).click();
  await expect(page.locator("[data-session-key]")).toHaveCount(5);
  await expect(issue).toHaveCount(0);
});

test("a media type containing the stream type cannot deliver a revoked notice", async ({
  page,
}) => {
  const initial = host.requests.length;
  await reconnect("events", {
    status: 200,
    type: "application/not-text/event-stream-broken",
    text: 'data: {"type":"revoked","revision":"r_bad","resources":[]}\n\n',
  });
  await expect
    .poll(
      () =>
        host.requests.slice(initial).filter((r) => r.path.endsWith("/events"))
          .length,
      { timeout: 15_000 },
    )
    .toBeGreaterThanOrEqual(2);
  await expect(page.locator('[data-connection="open"]')).toHaveCount(1);
  await expect(page.getByTestId("ended")).toHaveCount(0);
  await expect(page.locator('[data-item-id="i_ide_4"]')).toBeVisible();
});
