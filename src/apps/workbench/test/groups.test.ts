// How the device's rows are shared between the session in hand and the
// rest, and how a row that names a session gets its title.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Held, Receipt } from "@agent-hud/protocol/workbench";
import { groupReceipts, splitHeld, splitRows } from "../src/state/groups.ts";
import { initialState } from "../src/state/model.ts";
import { titleOf } from "../src/state/names.ts";
import { sessions } from "../src/mock/catalog.ts";
import { held, operations, requests } from "../src/mock/flows.ts";

const ago = (seconds: number) =>
  new Date(Date.now() - seconds * 1000).toISOString();

test("the device's receipts fall into the session's own, other sessions' and the unlinked", () => {
  const all = sessions(ago);
  const state = initialState();
  // Only the first project's list is in hand.
  state.sessions.p_hud_a = all.filter((s) => s.projectId === "p_hud_a");
  state.operations = operations(ago);
  const without = groupReceipts(state);
  // Named by no session, or by one no list has yet: apart from the rest.
  assert.deepEqual(without.unlinked.map((r) => r.operationId).sort(), [
    "op_906",
    "op_907",
    "op_910",
    "op_912",
    "op_913",
  ]);
  assert.deepEqual(without.others.map((r) => r.operationId).sort(), [
    "op_901",
    "op_902",
    "op_903",
    "op_904",
    "op_905",
    "op_908",
    "op_909",
  ]);
  assert.deepEqual(without.own, [], "no session in hand, so no own page");

  // With another project's first page in hand, its session's receipt is
  // another session's; the ones still unnamed stay apart.
  state.sessions.p_hud_b = all.filter((s) => s.projectId === "p_hud_b");
  const grouped = groupReceipts(state);
  assert.deepEqual(grouped.unlinked.map((r) => r.operationId).sort(), [
    "op_906",
    "op_910",
    "op_912",
    "op_913",
  ]);
  assert.ok(grouped.others.some((r) => r.operationId === "op_907"));

  // The session in hand's own page is read for it, and left out of the rest.
  state.session = {
    sessionKey: "s_cur_ide_1",
    operations: operations(ago).filter((r) => r.sessionKey === "s_cur_ide_1"),
  } as typeof state.session;
  const own = groupReceipts(state);
  assert.deepEqual(own.own.map((r) => r.operationId).sort(), [
    "op_901",
    "op_909",
  ]);
  assert.ok(!own.others.some((r) => r.sessionKey === "s_cur_ide_1"));
});

test("rows naming the session in hand come first, and the rest follow", () => {
  const rows = requests(ago);
  const split = splitRows(rows, "s_wb_1");
  assert.deepEqual(
    split.own.map((r) => r.requestKey),
    ["rq_502"],
  );
  assert.deepEqual(
    split.others.map((r) => r.requestKey),
    ["rq_501", "rq_503"],
  );
  const none = splitRows(rows, null);
  assert.deepEqual(none.own, []);
  assert.equal(none.others.length, rows.length);
});

test("an undelivered message is the session's when it sent it or waits for it", () => {
  const rows = held(ago) as Held[];
  const toMe = splitHeld(rows, "s_zcode_1");
  assert.deepEqual(
    toMe.own.map((r) => r.messageKey),
    ["h_1"],
  );
  assert.equal(toMe.others.length, rows.length - 1);
  const fromMe = splitHeld(rows, "s_cur_agent_1");
  assert.deepEqual(
    fromMe.own.map((r) => r.messageKey),
    ["h_3"],
  );
  assert.deepEqual(splitHeld(rows, null).own, []);
});

test("a row's session is named by its title when a list has it, by its key otherwise", () => {
  const state = initialState();
  state.sessions.p_hud_a = sessions(ago).filter(
    (s) => s.projectId === "p_hud_a",
  );
  assert.equal(titleOf(state, "s_cx_desk_1"), "HUD020-2650 通信测试");
  assert.equal(titleOf(state, "s_gone_1"), "s_gone_1", "never another's title");
  assert.equal(titleOf(state, undefined), "");
  // Before its list is in hand, the session in hand still has its title.
  const inHand = sessions(ago).find((s) => s.sessionKey === "s_wb_1")!;
  state.session = {
    sessionKey: "s_wb_1",
    detail: inHand,
  } as typeof state.session;
  assert.equal(titleOf(state, "s_wb_1"), "发送计算请求");
});

test("a receipt without a session is never shown under a title", () => {
  const state = initialState();
  state.operations = operations(ago);
  const orphan: Receipt[] = state.operations.filter((r) => !r.sessionKey);
  assert.equal(orphan.length, 2);
  assert.ok(groupReceipts(state).unlinked.includes(orphan[0]));
});
