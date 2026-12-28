// The demo pages, built in mock mode and served from the loopback, in a
// real browser: at 1440×900 and at 390×844. They read nothing from any
// host, show hostile text as text, keep every write disabled, and say why.
import { expect, test } from "@playwright/test";
import { join } from "node:path";
import { startMockHost } from "../src/mock/server.ts";
import { hostile } from "../src/mock/transcripts.ts";
import {
  buildPages,
  clean,
  launch,
  overflow,
  phone,
  place,
  shot,
  watch,
  wide,
} from "./browser/helpers.mjs";

test.use({ launchOptions: launch, locale: "zh-CN" });
test.setTimeout(120_000);

let built;
let demo;

test.beforeAll(async () => {
  built = await buildPages("workbench");
  demo = await startMockHost({ dist: join(built.mock) });
});
test.afterAll(async () => {
  await demo?.close();
});

const tab = (page, name) =>
  page.locator(`[role="tab"][data-tab="${name}"]`).click();
const open = async (page, sessionKey) => {
  await page.locator(`[data-session-key="${sessionKey}"]`).click();
  await expect(page.getByTestId("session-title")).toBeVisible();
};

test("at 1440×900: projects, Agents, a transcript and its tabs", async ({
  page,
}) => {
  await page.setViewportSize(wide);
  const origin = new URL(demo.url).origin;
  const found = watch(page, origin);
  await page.goto(demo.url);

  // The demo says it is the demo, in a badge that stays and a line under it.
  await expect(page.getByTestId("demo-badge")).toHaveText("模拟数据");
  await expect(page.locator('[data-banner="demo"]')).toContainText(
    "演示用的合成数据",
  );

  // Projects: the two named "hud" are told apart by their IDs.
  await expect(page.locator("[data-project-id]")).toHaveCount(4);
  await expect(page.locator('[data-project-id="p_hud_a"]')).toContainText(
    "p_hud_a",
  );
  await expect(page.locator('[data-project-id="p_hud_b"]')).toContainText(
    "p_hud_b",
  );
  await expect(page.locator('[data-project-id="p_sandbox"]')).toHaveCount(1);

  // Sessions of the first project, each with the Agent and the mode that
  // tell it from another row with the same title.
  await expect(page.locator("[data-session-key]")).toHaveCount(5);
  const desktop = page.locator('[data-session-key="s_cx_desk_1"]');
  const cli = page.locator('[data-session-key="s_cx_cli_1"]');
  await expect(desktop).toContainText("Codex");
  await expect(desktop).toContainText("桌面应用");
  await expect(cli).toContainText("Codex CLI");
  await expect(cli).toContainText("命令行");

  // Agents: the ones with a session here, and the one with none at all.
  await expect(page.locator("[data-agent-key]")).toHaveCount(5);
  await expect(page.locator('[data-agent-key="ag_claude_code"]')).toContainText(
    "无会话",
  );
  await page.locator('[data-agent-key="ag_codex"]').click();
  await expect(page.locator("[data-session-key]")).toHaveCount(1);
  await page.getByRole("button", { name: "全部 Agent" }).click();
  await expect(page.locator("[data-session-key]")).toHaveCount(5);

  // An empty project says so.
  await page.locator('[data-project-id="p_sandbox"]').click();
  await expect(page.getByText("这个项目还没有会话。")).toBeVisible();
  await page.locator('[data-project-id="p_hud_a"]').click();

  // The transcript opens at its newest end, with nothing wider than the pane.
  await open(page, "s_cx_desk_1");
  await expect(page.getByTestId("session-title")).toHaveText(
    "HUD020-2650 通信测试",
  );
  await expect(page.getByTestId("agent-badge")).toHaveText("Codex");
  await expect(page.getByTestId("mode-badge")).toHaveText("桌面应用");
  await expect(
    page.locator("dd", { hasText: "inst_codex_desktop" }),
  ).toBeVisible();
  await expect(page.locator("dd", { hasText: "0f-7777-0001" })).toBeVisible();
  await expect.poll(async () => (await place(page)).count).toBe(30);
  await expect.poll(async () => (await place(page)).atEnd).toBeLessThan(4);
  expect(await overflow(page)).toEqual({ page: 0, elements: [] });
  await shot(page, "wide-session");

  // An older page keeps the reader where they were.
  const before = await place(page);
  await page.getByTestId("older").click();
  await expect.poll(async () => (await place(page)).count).toBe(60);
  const after = await place(page);
  expect(after.first).toBe(before.first);
  expect(after.top).toBeGreaterThan(before.top);
  await page.getByTestId("older").click();
  await expect(page.getByText("没有更早的消息。")).toBeVisible();

  // Away from the newest, a button offers the way back.
  await page.getByTestId("history").evaluate((scroller) => {
    scroller.scrollTop = 0;
  });
  await expect(page.getByTestId("newest")).toBeVisible();
  await page.getByTestId("newest").click();
  await expect.poll(async () => (await place(page)).atEnd).toBeLessThan(4);
  await expect(page.getByTestId("newest")).toHaveCount(0);

  // Copying gives plain text: what the host sent, joined by blank lines.
  // (Windows hands the clipboard back with CRLF line endings.)
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByTestId("copy").click();
  const clip = (
    await page.evaluate(() => navigator.clipboard.readText())
  ).replace(/\r\n/g, "\n");
  const texts = await page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="history"] article')].map(
      (item) => item.querySelector("div:last-child").textContent,
    ),
  );
  expect(clip).toBe(texts.join("\n\n"));
  expect(clip).not.toMatch(/<|data-piece|class=/);

  // The same native id on another instance is another session.
  await open(page, "s_cx_cli_1");
  await expect(page.getByTestId("session-title")).toHaveText("迁移脚本");
  await expect(page.locator("dd", { hasText: "inst_codex_cli" })).toBeVisible();
  await expect(page.locator("dd", { hasText: "0f-7777-0001" })).toBeVisible();
  await expect(page.locator('[data-item-id^="i_long_"]')).toHaveCount(0);

  // Receipts are the host's record, never a reply; the ones naming a
  // session this browser cannot see stand apart.
  await open(page, "s_cur_ide_1");
  await expect(page.getByTestId("session-title")).toHaveText("修复登录后白屏");
  await expect(page.locator('[data-banner="demo"]')).toBeVisible();
  await expect(page.locator("[data-tab-panel]")).toContainText(
    "回执是宿主对一次投递的记录，不是模型的回复。",
  );
  await expect(page.locator('[data-receipt-id="op_901"]')).toContainText(
    "已排队",
  );
  await expect(page.locator('[data-receipt-id="op_909"]')).toContainText(
    "撤回请求中",
  );
  await expect(
    page.locator('[data-testid="unlinked"] [data-receipt-id]'),
  ).toHaveCount(3);
  await shot(page, "wide-receipts");
  await page
    .locator('[data-testid="unlinked"] button[data-testid="open-session"]')
    .last()
    .click();
  await expect(page.locator('[data-banner="focus"]')).toContainText(
    "这一行指向的会话此浏览器无权查看。",
  );
  await page.locator('[data-banner="focus"] button').click();

  // Exchanges: a request and the reply that names it, and a delivery that
  // ran a turn but got no reply.
  await tab(page, "exchanges");
  await expect(page.locator('[data-exchange-id="m_101"]')).toContainText(
    "要求回信",
  );
  await expect(page.locator('[data-exchange-id="m_101"]')).toContainText(
    "由 m_102 回信",
  );
  await expect(page.locator('[data-exchange-id="m_102"]')).toContainText(
    "回复 m_101",
  );
  await expect(page.locator('[data-exchange-id="m_103"]')).toContainText(
    "已投递，对方运行了一轮，但没有回信",
  );
  await shot(page, "wide-exchanges");

  // A refused one says why, on the session it was sent to.
  await open(page, "s_cur_ide_2");
  await tab(page, "exchanges");
  await expect(page.locator('[data-exchange-id="m_104"]')).toContainText(
    "发件身份不唯一，已拒绝投递",
  );
  await open(page, "s_cur_ide_1");

  // Requests: the session's own first, then the others'; nothing clickable.
  await tab(page, "requests");
  await expect(page.locator('[data-request-id="rq_501"]')).toBeVisible();
  await expect(page.locator('[data-request-id="rq_503"]')).toContainText(
    "已过期",
  );
  const decisions = page.locator("[data-tab-panel] button[data-decision]");
  expect(await decisions.count()).toBeGreaterThan(0);
  for (const button of await decisions.all())
    await expect(button).toBeDisabled();
  await shot(page, "wide-requests");

  // Undelivered: why, and what may be done about it, disabled.
  await tab(page, "held");
  await expect(page.locator('[data-held-id="h_1"]')).toContainText(
    "等待目标当前一轮结束后领取",
  );
  await expect(page.locator('[data-held-id="h_2"]')).toContainText(
    "目标空闲，只能在本机桌面唤醒",
  );
  const actions = page.locator("[data-tab-panel] button[data-action]");
  expect(await actions.count()).toBeGreaterThan(0);
  for (const button of await actions.all()) await expect(button).toBeDisabled();
  await shot(page, "wide-held");

  // Capabilities come from the host: for this IDE session, pickup waits for
  // the end of a turn and an idle session can only be woken on this desktop.
  await tab(page, "capabilities");
  await expect(
    page.locator("dl dd", { hasText: "等待轮末" }).first(),
  ).toBeVisible();
  await expect(
    page.locator("dl dd", { hasText: "仅限本机桌面唤醒" }),
  ).toBeVisible();
  await expect(page.locator('tr[data-feature="steer"]')).toContainText(
    "不可用",
  );
  await expect(page.locator('[data-state="down"]')).toContainText("不通");
  await expect(
    page.getByText("在电脑的设置页为 Cursor 安装 Hook。"),
  ).toBeVisible();
  await shot(page, "wide-capabilities");

  // Every write control is disabled and says why: the host's own reason
  // where it gave one, and this phase's read-only rule otherwise.
  const composer = page.getByTestId("composer");
  await expect(composer.locator("textarea")).toBeDisabled();
  const writes = composer.locator("button[data-action]");
  expect(await writes.count()).toBe(3);
  for (const button of await writes.all()) await expect(button).toBeDisabled();
  await expect(composer.locator('[data-reason="send"]')).toContainText(
    "工作台本期只读 (readonly_phase)",
  );
  await expect(composer.locator('[data-reason="steer"]')).toContainText(
    "运行中不能注入 (no_live_injection)",
  );
  await expect(composer).toContainText("这个页面不会发出任何内容");

  // The same brand's Agent surface: idle wake is on there.
  await page.locator('[data-project-id="p_notes"]').click();
  await open(page, "s_cur_agent_1");
  await expect(page.getByTestId("mode-badge")).toHaveText("Agent 对话");
  await expect(
    page.locator("dl dd", { hasText: "等待轮末" }).first(),
  ).toBeVisible();
  await expect(
    page.locator("[data-tab-panel] dd").getByText("可用", { exact: true }),
  ).toBeVisible();

  // An external adapter the host has not probed: unknown, and nothing more.
  // Its host listed no capability for sending, which counts as unavailable
  // rather than as allowed.
  await open(page, "s_acme_1");
  await expect(page.getByTestId("mode-badge")).toHaveText("未知");
  await expect(
    page.locator('[data-feature="agentSend"] [data-state]'),
  ).toHaveText("未知");
  await expect(composer.locator('[data-reason="send"]')).toContainText(
    "未列出的能力按不可用处理",
  );

  // English, at a press.
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByTestId("session-title")).toHaveText("外部适配器会话");
  await expect(page.getByRole("tab", { name: /Capabilities/ })).toBeVisible();
  await expect(composer.locator('[data-reason="send"]')).toContainText(
    "Missing from the list counts as unavailable.",
  );
  await expect(page.getByTestId("demo-badge")).toHaveText("Mock data");
  await page.getByRole("button", { name: "中文", exact: true }).click();
  await expect(composer.locator('[data-reason="send"]')).toContainText(
    "未列出的能力按不可用处理",
  );

  // The theme, at a press. The button is named by what it is, and says
  // which theme it would switch to.
  const now = await page.locator("html").getAttribute("data-theme");
  const theme = page.getByRole("button", { name: "主题" });
  await expect(theme).toHaveText(now === "dark" ? "浅色" : "深色");
  await theme.click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-theme",
    now === "dark" ? "light" : "dark",
  );
  await expect(theme).toHaveText(now === "dark" ? "深色" : "浅色");

  expect(await clean(found)).toEqual({
    errors: [],
    away: [],
    csp: [],
    console: [],
  });
  expect(
    demo.requests.filter((request) => request.path.startsWith("/api/")),
  ).toEqual([]);
  expect(demo.requests.filter((request) => request.method !== "GET")).toEqual(
    [],
  );
});

test("hostile text is shown as text, and nothing is loaded or run", async ({
  page,
}) => {
  await page.setViewportSize(wide);
  const found = watch(page, new URL(demo.url).origin);
  await page.goto(demo.url);
  await open(page, "s_cur_ide_1");
  const item = page.locator('[data-item-id="i_ide_4"]');
  await expect(item).toBeVisible();
  // Exactly as written: the marks, the underscores and the tags are text.
  await expect(item).toContainText('<img src=x onerror="window.__xss=1">');
  await expect(item).toContainText("<script>window.__xss=3</script>");
  await expect(item).toContainText("&lt;b&gt;原本就是转义文本&lt;/b&gt;");
  expect(await item.textContent()).toContain(hostile);
  const dom = await item.evaluate((element) => ({
    links: [...element.querySelectorAll("a")].map((link) =>
      link.getAttribute("href"),
    ),
    // No element that loads or runs anything, and no attribute that would.
    active: element.querySelectorAll(
      "img, iframe, svg, style, script, object, embed",
    ).length,
    handlers: [...element.querySelectorAll("*")].flatMap((node) =>
      [...node.attributes].filter((attribute) =>
        /^on|^style$/i.test(attribute.name),
      ),
    ).length,
    space: getComputedStyle(element.querySelector("div.min-w-0 > span"))
      .whiteSpace,
  }));
  // The one ordinary address is a link to itself; nothing else is.
  expect(dom.links).toEqual(["https://tracker.invalid/p.png"]);
  expect(dom.active).toBe(0);
  expect(dom.handlers).toBe(0);
  expect(dom.space).toBe("pre-wrap");
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  expect(await clean(found)).toEqual({
    errors: [],
    away: [],
    csp: [],
    console: [],
  });
  await shot(page, "wide-hostile-text");
});

test("at 390×844: one pane at a time, nothing wider than the screen", async ({
  page,
}) => {
  await page.setViewportSize(phone);
  const found = watch(page, new URL(demo.url).origin);
  await page.goto(demo.url);
  await expect(page.getByTestId("demo-badge")).toHaveText("模拟数据");
  await expect(page.locator('[data-project-id="p_hud_a"]')).toBeVisible();
  await expect(page.getByTestId("no-session")).toBeHidden();
  expect(await overflow(page)).toEqual({ page: 0, elements: [] });
  await shot(page, "phone-list");

  await open(page, "s_cx_desk_1");
  await expect(page.getByTestId("session-title")).toBeVisible();
  await expect(page.locator('[data-project-id="p_hud_a"]')).toBeHidden();
  await expect.poll(async () => (await place(page)).atEnd).toBeLessThan(4);
  expect(await overflow(page)).toEqual({ page: 0, elements: [] });
  await shot(page, "phone-session");

  // Details over the transcript, and back to the same place in it.
  await page.getByTestId("history").evaluate((scroller) => {
    scroller.scrollTop = 700;
  });
  await expect.poll(async () => (await place(page)).top).toBe(700);
  await page.getByTestId("open-details").click();
  await expect(page.locator('[role="tab"][data-tab="held"]')).toBeVisible();
  // At once, not a moment later: nothing of the transcript floats over it.
  expect(await page.getByTestId("older").isVisible()).toBe(false);
  expect(await page.getByTestId("copy").isVisible()).toBe(false);
  await expect(page.getByTestId("session-title")).toBeHidden();
  expect(await overflow(page)).toEqual({ page: 0, elements: [] });
  await shot(page, "phone-details");
  await tab(page, "capabilities");
  expect(await overflow(page)).toEqual({ page: 0, elements: [] });
  await page.getByTestId("close-details").click();
  await expect(page.getByTestId("session-title")).toBeVisible();
  expect((await place(page)).top).toBe(700);

  // Every tab fits.
  await page.getByTestId("open-details").click();
  for (const name of [
    "operations",
    "exchanges",
    "requests",
    "held",
    "capabilities",
  ]) {
    await tab(page, name);
    await expect(page.locator(`[data-tab-panel="${name}"]`)).toBeVisible();
    expect(await overflow(page)).toEqual({ page: 0, elements: [] });
  }
  expect(await clean(found)).toEqual({
    errors: [],
    away: [],
    csp: [],
    console: [],
  });
});
