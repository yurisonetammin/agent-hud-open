// What the store does, on the in-memory mock: boot and gate by grant,
// choose and load, page, follow notices once, drop what comes late, lose
// and regain access. The timers are quick ones, so a reconnect that would
// take a second takes a few milliseconds.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { NoticeListener } from "../src/api/workbench-api.ts";
import type { Timers } from "../src/state/clock.ts";
import { PAGE, Store } from "../src/state/store.ts";
import { initialState, type Load } from "../src/state/model.ts";
import { createMockApi } from "../src/mock/api.ts";

const quick: Timers = {
  setTimeout: (run, ms) => setTimeout(run, Math.min(ms, 5)),
  clearTimeout: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
  now: Date.now,
};

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function until(check: () => boolean, what: string, ms = 3000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(5);
  }
}

async function open(
  before?: (control: ReturnType<typeof createMockApi>["control"]) => void,
) {
  const mock = createMockApi();
  before?.(mock.control);
  const store = new Store(mock.api, quick);
  await store.start();
  return { store, control: mock.control, state: () => store.getSnapshot() };
}

type Page = Awaited<ReturnType<typeof open>>;

/** The session in hand, once its title, transcript and operations are in. */
const view = (page: Page) => page.state().session!;
const loaded = (page: Page) => {
  const current = page.state().session;
  return (
    !!current &&
    current.detailLoad.status === "ready" &&
    current.historyLoad.status === "ready" &&
    current.operationsLoad.status === "ready"
  );
};
const resyncReason = (page: Page) => {
  const { resync } = page.state();
  return resync.state === "none" ? "none" : resync.reason;
};
const readings = (page: Page, operation: string) =>
  page.control.reads.filter((read) => read.operation === operation).length;
/** Why a read that failed did, when it did. */
const refusal = (load: Load) =>
  load.status === "failed" && load.failure.kind === "malformed"
    ? load.failure
    : undefined;

test("boot reads /me first, then what its grant allows, and picks the first project", async () => {
  const page = await open();
  const { state, control } = page;
  assert.equal(state().status, "ready");
  assert.equal(state().me?.deviceId, "dev_demo");
  assert.equal(control.reads[0].operation, "me");
  assert.equal(state().projects.length, 4);
  assert.equal(state().selection.projectId, "p_hud_a");
  assert.equal(state().sessions.p_hud_a.length, 5);
  assert.ok(state().agents.length > 0);
  assert.equal(state().requests.length, 3);
  assert.equal(state().held.length, 4);
  assert.equal(state().connection, "open");
});

test("a grant that is missing is not asked for", async () => {
  const page = await open((control) => control.set({ scopes: ["list"] }));
  const { store, state, control } = page;
  assert.equal(state().status, "ready");
  assert.deepEqual(
    [state().requestsLoad.status, state().heldLoad.status],
    ["idle", "idle"],
  );
  store.selectSession("s_cur_ide_1");
  await until(
    () =>
      state().session?.detailLoad.status === "ready" &&
      state().session?.operationsLoad.status === "ready",
    "the session's title and operations",
  );
  assert.deepEqual(
    [view(page).historyLoad.status, view(page).exchangesLoad.status],
    ["idle", "idle"],
  );
  const asked = new Set<string>(control.reads.map((read) => read.operation));
  for (const operation of ["requests", "held", "exchanges", "history"])
    assert.ok(!asked.has(operation), `${operation} was not asked for`);
});

test("two adapter instances with the same native id are two sessions", async () => {
  const page = await open();
  const { store, state } = page;
  store.selectSession("s_cx_desk_1");
  await until(() => loaded(page), "the desktop session");
  const desk = view(page);
  assert.equal(desk.detail?.title, "HUD020-2650 通信测试");
  assert.equal(desk.detail?.nativeId, "0f-7777-0001");
  assert.equal(desk.detail?.adapterInstance, "inst_codex_desktop");
  assert.equal(desk.history.length, PAGE);
  assert.equal(
    desk.history[0].itemId,
    "i_long_16_1",
    "the newest page starts at turn 16",
  );

  store.selectSession("s_cx_cli_1");
  await until(
    () => state().selection.sessionKey === "s_cx_cli_1" && loaded(page),
    "the CLI session",
  );
  const cli = view(page);
  assert.equal(cli.detail?.nativeId, "0f-7777-0001");
  assert.equal(cli.detail?.adapterInstance, "inst_codex_cli");
  assert.equal(cli.history.length, 3);
  assert.ok(
    cli.history.every((item) => item.itemId.startsWith("i_cli_")),
    "none of the other instance's transcript",
  );
});

test("a notice for another session leaves the one in hand alone", async () => {
  const page = await open();
  const { store, control } = page;
  store.selectSession("s_cx_cli_1");
  await until(() => loaded(page), "the CLI session");
  const history = () =>
    view(page)
      .history.map((item) => item.itemId)
      .join();
  const operations = () =>
    view(page)
      .operations.map((item) => item.operationId)
      .join();
  const before = [history(), operations()];
  control.touch({
    resources: ["history", "operations", "exchanges"],
    sessionKey: "s_cx_desk_1",
  });
  await sleep(60);
  assert.deepEqual([history(), operations()], before);
  const capabilities = view(page).capabilities;
  control.touch({ resources: ["capabilities"], agentKey: "ag_cursor_ide" });
  await sleep(60);
  assert.equal(
    view(page).capabilities,
    capabilities,
    "another Agent's capabilities are not re-read",
  );
});

test("choosing a slow session and then a fast one: the slow one's pages never land", async () => {
  const page = await open();
  const { store, state, control } = page;
  control.slowWhere(120, (read) => {
    const parameters = read.parameters as {
      sessionKey?: string;
      agentKey?: string;
    };
    return (
      parameters.sessionKey === "s_cur_ide_1" ||
      parameters.agentKey === "ag_cursor_ide"
    );
  });
  store.selectSession("s_cur_ide_1");
  store.selectSession("s_zcode_1");
  await until(
    () => state().selection.sessionKey === "s_zcode_1" && loaded(page),
    "the fast session",
  );
  assert.equal(view(page).detail?.title, "M1-W26 专用通信实测");
  await sleep(260);
  const current = view(page);
  assert.equal(current.sessionKey, "s_zcode_1");
  assert.equal(current.detail?.title, "M1-W26 专用通信实测");
  assert.equal(current.detail?.adapterInstance, "inst_zcode");
  assert.equal(current.history.length, 3);
  assert.ok(current.history.every((item) => item.itemId.startsWith("i_zc_")));
});

test("history pages back to the start, each item once, and stops there", async () => {
  const page = await open();
  const { store, state } = page;
  store.selectSession("s_cx_desk_1");
  await until(() => loaded(page), "the first page");
  assert.equal(view(page).history.length, PAGE);
  assert.ok(view(page).historyNext);
  await store.older("history");
  assert.equal(view(page).history.length, 2 * PAGE);
  assert.equal(view(page).history[0].itemId, "i_long_6_1");
  await store.older("history");
  assert.equal(view(page).history.length, 75);
  assert.equal(view(page).historyNext, undefined);
  const asked = readings(page, "history");
  await store.older("history");
  assert.equal(readings(page, "history"), asked);
  assert.equal(new Set(view(page).history.map((item) => item.itemId)).size, 75);
  assert.equal(state().session?.historyOlderLoad.status, "ready");
});

test("a new item arrives on a transcript paged to its start: it lands once, at the end", async () => {
  const page = await open();
  const { store, control } = page;
  store.selectSession("s_cx_desk_1");
  await until(() => loaded(page), "the first page");
  await store.older("history");
  await store.older("history");
  assert.equal(view(page).history.length, 75);
  control.state.data.history.s_cx_desk_1.push({
    itemId: "i_long_new",
    turnId: "t_long_26",
    kind: "text",
    role: "assistant",
    text: "新的一条",
  });
  control.touch({ resources: ["history"], sessionKey: "s_cx_desk_1" });
  await until(() => view(page).history.length === 76, "the new item");
  const items = view(page).history;
  assert.equal(items.at(-1)?.itemId, "i_long_new");
  assert.equal(new Set(items.map((item) => item.itemId)).size, 76);
});

test("a notice that comes twice is read once and adds no row", async () => {
  const page = await open();
  const { state, control } = page;
  const before = readings(page, "requests");
  control.deliver({
    type: "revision",
    revision: "r_777",
    resources: ["requests"],
  });
  control.deliver({
    type: "revision",
    revision: "r_777",
    resources: ["requests"],
  });
  await sleep(80);
  assert.equal(readings(page, "requests"), before + 1);
  assert.equal(state().requests.length, 3);
  control.deliver({
    type: "revision",
    revision: "r_778",
    resources: ["requests"],
    id: "r_778",
  });
  control.deliver({
    type: "revision",
    revision: "r_778",
    resources: ["requests", "held"],
    id: "r_778",
  });
  await sleep(80);
  assert.equal(
    readings(page, "requests"),
    before + 2,
    "the same revision under its id is still the same notice",
  );
});

test("a reset notice reads everything again and says so", async () => {
  const page = await open();
  const { store, state, control } = page;
  store.selectSession("s_cur_ide_1");
  await until(() => loaded(page), "the session");
  assert.equal(resyncReason(page), "none");
  const before = control.reads.length;
  control.deliver({
    type: "reset",
    revision: "r_800",
    resources: ["projects", "sessions"],
  });
  await until(() => state().resync.state === "done", "the resync");
  assert.equal(resyncReason(page), "reset");
  assert.ok(control.reads.length > before);
  assert.deepEqual(
    [state().projects.length, view(page).detail?.title],
    [4, "修复登录后白屏"],
  );
  assert.equal(
    state().selection.sessionKey,
    "s_cur_ide_1",
    "the selection survives a reset",
  );
  store.dismissResync();
  assert.equal(state().resync.state, "none");
});

test("a revoked notice clears everything and nothing more is asked for", async () => {
  const page = await open();
  const { store, state, control } = page;
  store.selectSession("s_cur_ide_1");
  await until(() => loaded(page), "the session");
  const asked = control.reads.length;
  control.deliver({ type: "revoked", revision: "r_801", resources: [] });
  const after = state();
  assert.equal(after.status, "revoked");
  assert.equal(after.me, null);
  assert.equal(after.session, null);
  assert.deepEqual(
    [after.projects, after.agents, after.requests, after.held, after.sessions],
    [[], [], [], [], {}],
  );
  control.touch({ resources: ["requests"] });
  await sleep(80);
  assert.equal(control.reads.length, asked);
  store.selectSession("s_cur_ide_1");
  assert.equal(
    control.reads.length,
    asked,
    "a selection after revoking reads nothing",
  );
});

test("a 401 or 403 on any read ends access then and there", async () => {
  for (const [status, expected] of [
    [401, "unauthorized"],
    [403, "forbidden"],
  ] as const) {
    const page = await open();
    const { store, state, control } = page;
    store.selectSession("s_cur_ide_1");
    await until(() => loaded(page), "the session");
    control.fail(status, "operations");
    control.touch({ resources: ["operations"], sessionKey: "s_cur_ide_1" });
    await until(() => state().status === expected, "access to end");
    assert.equal(state().status, expected);
    assert.equal(state().session, null);
    assert.deepEqual(state().projects, []);
    assert.equal(state().connection, "idle");
  }
});

test("the host going away keeps what was read, and coming back reads it all again", async () => {
  const page = await open();
  const { store, state, control } = page;
  store.selectSession("s_cur_ide_1");
  await until(() => loaded(page), "the session");
  control.set({ auth: "offline" });
  // The first break reads as reconnecting; a failed ask makes it "closed".
  assert.equal(state().connection, "reconnecting");
  await until(() => state().status === "offline", "the offline status");
  assert.equal(state().connection, "closed");
  assert.equal(state().projects.length, 4, "what was read stays");
  assert.equal(view(page).detail?.title, "修复登录后白屏");
  control.set({ auth: "ok" });
  await until(
    () =>
      state().status === "ready" &&
      state().connection === "open" &&
      state().resync.state === "done",
    "the recovery",
  );
  assert.equal(resyncReason(page), "reconnect");
  assert.equal(state().selection.sessionKey, "s_cur_ide_1");
  assert.equal(view(page).detail?.title, "修复登录后白屏");
});

test("a notice already on its way when the access ends asks for nothing", async () => {
  // The stream is closing, but a notice it sent may still be delivered to
  // the listener: it must not start a read, nor bring anything back.
  const mock = createMockApi();
  const held: { listener?: NoticeListener } = {};
  const api = {
    ...mock.api,
    events: (
      since: string | undefined,
      listener: NoticeListener,
      signal: AbortSignal,
    ) => {
      held.listener = listener;
      mock.api.events(since, listener, signal);
    },
  };
  const store = new Store(api, quick);
  await store.start();
  store.selectSession("s_cur_ide_1");
  await until(
    () => store.getSnapshot().session?.historyLoad.status === "ready",
    "the session",
  );
  mock.control.fail(401, "history");
  mock.control.touch({ resources: ["history"], sessionKey: "s_cur_ide_1" });
  await until(() => store.getSnapshot().status === "unauthorized", "the end");
  const asked = mock.control.reads.length;
  const stale = held.listener!;
  stale.notice({
    type: "revision",
    revision: "r_late",
    resources: ["projects", "sessions", "history", "requests"],
  });
  stale.notice({ type: "reset", revision: "r_later", resources: [] });
  await sleep(60);
  assert.equal(mock.control.reads.length, asked, "nothing is read again");
  assert.deepEqual(store.getSnapshot(), {
    ...initialState(),
    status: "unauthorized",
  });
});

test("a read answered after the access ended lands nowhere", async () => {
  const mock = createMockApi();
  const store = new Store(mock.api, quick);
  await store.start();
  store.selectSession("s_cur_ide_1");
  await until(
    () => store.getSnapshot().session?.historyLoad.status === "ready",
    "the session",
  );
  // One part answers slowly; another ends the access while it is on its way.
  mock.control.slow(60, "exchanges", "requests");
  mock.control.fail(403, "history");
  mock.control.touch({ resources: ["history", "exchanges", "requests"] });
  await until(() => store.getSnapshot().status === "forbidden", "the end");
  await sleep(150);
  assert.deepEqual(store.getSnapshot(), {
    ...initialState(),
    status: "forbidden",
  });
});

test("a history cursor the host no longer knows starts the transcript over", async () => {
  const page = await open();
  const { store, state, control } = page;
  store.selectSession("s_cx_desk_1");
  await until(() => loaded(page), "the first page");
  await store.older("history");
  assert.equal(view(page).history.length, 60);
  control.fail(410, "history");
  await store.older("history");
  assert.deepEqual(state().notice, { kind: "historyCursorInvalid" });
  await until(
    () => view(page).historyOlderLoad.status === "ready",
    "the newest page",
  );
  assert.equal(view(page).history.length, PAGE);
  store.dismissNotice();
  assert.equal(state().notice, null);
});

test("a row opens its session through its project, or says it cannot", async () => {
  const page = await open();
  const { store, state } = page;
  store.focus("s_wb_1");
  await until(
    () =>
      state().selection.sessionKey === "s_wb_1" &&
      state().session?.detailLoad.status === "ready",
    "the session in another project",
  );
  assert.equal(state().selection.projectId, "p_hud_b");
  store.focus("s_gone_1");
  await until(() => state().focusMiss === "s_gone_1", "the report");
  assert.equal(state().focusMiss, "s_gone_1");
  assert.equal(state().selection.sessionKey, "s_wb_1", "the page did not move");
  store.clearFocusMiss();
  assert.equal(state().focusMiss, null);
});

test("a route the host has not implemented fails on its own", async () => {
  const page = await open();
  const { state, control } = page;
  control.set({ unimplemented: ["agents", "agentHealth"] });
  control.touch({ resources: ["agents"] });
  await until(() => state().agentsLoad.status === "failed", "the failure");
  assert.deepEqual(state().agentsLoad, {
    status: "failed",
    failure: { kind: "unimplemented", operation: "agents" },
  });
  assert.equal(state().status, "ready");
  assert.equal(state().projects.length, 4);
});

test("a host that is away at boot is reported, and read again on request", async () => {
  const mock = createMockApi();
  mock.control.set({ auth: "offline" });
  const store = new Store(mock.api, quick);
  await store.start();
  assert.equal(store.getSnapshot().status, "offline");
  assert.equal(store.getSnapshot().projects.length, 0);
  mock.control.set({ auth: "ok" });
  await store.retry();
  const state = store.getSnapshot();
  assert.equal(state.status, "ready");
  assert.equal(state.projects.length, 4);
  assert.equal(state.connection, "open");
});

test("a host without the workbench API is said so, not shown as empty", async () => {
  const mock = createMockApi();
  mock.control.set({ unimplemented: ["me"] });
  const store = new Store(mock.api, quick);
  await store.start();
  const state = store.getSnapshot();
  assert.equal(state.status, "unimplemented");
  assert.equal(state.failure?.kind, "unimplemented");
  assert.equal(state.me, null);
  assert.deepEqual(state.projects, []);
});

test("a 200 that is null or wrongly shaped is a data error on that part, never a crash", async () => {
  const page = await open();
  const { store, state, control } = page;
  // The selected project's session list answers null.
  control.answer({ status: 200, text: "null" }, "sessions");
  control.touch({ resources: ["sessions"] });
  await until(
    () => state().sessionsLoad.p_hud_a?.status === "failed",
    "the refusal",
  );
  const sessionsLoad = state().sessionsLoad.p_hud_a;
  assert.equal(sessionsLoad?.status, "failed");
  assert.equal(refusal(sessionsLoad!)?.kind, "malformed");
  assert.match(
    refusal(sessionsLoad!)?.detail ?? "",
    /object expected, null received/,
  );
  assert.equal(state().sessions.p_hud_a.length, 5, "what was read stays");
  assert.equal(
    state().status,
    "ready",
    "the host answered: this is not offline",
  );

  // A transcript with a number where text should be is refused whole, and
  // nothing of it is drawn under the session in hand.
  store.selectSession("s_cur_ide_1");
  await until(() => loaded(page), "the first session");
  control.answer(
    {
      status: 200,
      text: JSON.stringify({
        availability: "here",
        items: [{ itemId: "i_x", kind: "text", role: "assistant", text: 42 }],
        revision: "r_9",
      }),
    },
    "history",
  );
  store.selectSession("s_cx_desk_1");
  await until(
    () => state().session?.historyLoad.status === "failed",
    "the refusal",
  );
  const historyLoad = state().session!.historyLoad;
  assert.equal(refusal(historyLoad)?.kind, "malformed");
  assert.equal(
    refusal(historyLoad)?.detail,
    "$.items[0].text: string expected, a number received",
  );
  assert.deepEqual(state().session?.history, []);
  assert.equal(
    state().session?.detail?.title,
    "HUD020-2650 通信测试",
    "the rest loads",
  );
  // Reading again asks the host, and takes a proper answer.
  await store.refreshSession(new Set(["history"]), false);
  assert.equal(state().session?.historyLoad.status, "ready");
  assert.equal(state().session?.history.length, 30);
});

test("a /me that is not what it says ends the boot with a data error", async () => {
  const mock = createMockApi();
  mock.control.answer(
    { status: 200, text: JSON.stringify({ deviceId: "d" }) },
    "me",
  );
  const store = new Store(mock.api, quick);
  await store.start();
  assert.equal(store.getSnapshot().status, "failed");
  assert.equal(store.getSnapshot().failure?.kind, "malformed");
  const failure = store.getSnapshot().failure;
  assert.equal(
    failure?.kind === "malformed" ? failure.detail : undefined,
    "$.label: missing",
  );
  assert.equal(store.getSnapshot().projects.length, 0, "nothing else is asked");
  assert.equal(mock.control.reads.length, 1);
});
