// Text as the page shows it, and what the records mean. A link is followed
// only to an absolute http(s) address; hostile text stays text. A capability
// says yes only when the host says yes. A delivery is a receipt, and a
// reply is a message that names what it answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Exchange, Receipt } from "@agent-hud/protocol/workbench";
import type { Notice } from "../src/api/workbench-api.ts";
import { backoff, identityOf } from "../src/state/notices.ts";
import { hostile } from "../src/mock/transcripts.ts";
import { pieces, safeHref } from "../src/text/safe-text.ts";
import { t, zh, type Key } from "../src/text/messages.ts";
import { languageOf } from "../src/text/language.ts";
import { allowed, named, receiptPhase, replied } from "../src/text/terms.ts";
import { deadline, time } from "../src/text/time.ts";
import { mergeLatest, mergeMore, mergeOlder } from "../src/state/merge.ts";

test("a link is followed only to an absolute http or https address", () => {
  assert.equal(
    safeHref("https://example.com/a?b=1"),
    "https://example.com/a?b=1",
  );
  assert.equal(
    safeHref("http://example.com:8080/"),
    "http://example.com:8080/",
  );
  assert.equal(safeHref("HTTPS://EXAMPLE.COM/x"), "https://example.com/x");
  for (const href of [
    "javascript:window.__xss=2",
    "JavaScript:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "file:///C:/Windows/win.ini",
    "vbscript:msgbox(1)",
    "//tracker.invalid/p.png",
    "/api/workbench/v1/me",
    "sessions/s_1",
    "mailto:a@b.invalid",
    "",
  ])
    assert.equal(safeHref(href), null, href);
});

test("hostile transcript text comes out exactly as written, with no unsafe link", () => {
  const parts = pieces(hostile);
  // Nothing is lost and nothing is rewritten: joined, the pieces are the
  // text, marks, underscores and angle brackets included.
  assert.equal(parts.map((piece) => piece.text).join(""), hostile);
  assert.deepEqual(
    parts.filter((piece) => piece.kind === "link"),
    [
      {
        kind: "link",
        text: "https://tracker.invalid/p.png",
        href: "https://tracker.invalid/p.png",
      },
    ],
  );
  assert.ok(
    parts.every(
      (piece) => piece.kind !== "link" || /^https?:\/\//.test(piece.href),
    ),
    "the script and file addresses stay text and are never a link's target",
  );
});

test("an absolute http(s) address is a link; everything else is only text", () => {
  // Marks of an inline style are shown, not drawn: a name with underscores
  // is not an emphasis.
  const marked = "Run `make` then **ship** it, __carefully__, a_b_c.";
  assert.deepEqual(pieces(marked), [{ kind: "text", text: marked }]);
  assert.deepEqual(pieces("see https://example.com/x."), [
    { kind: "text", text: "see " },
    {
      kind: "link",
      text: "https://example.com/x",
      href: "https://example.com/x",
    },
    { kind: "text", text: "." },
  ]);
  assert.deepEqual(pieces("两行\n第二行 <img src=x onerror=alert(1)>"), [
    { kind: "text", text: "两行\n第二行 <img src=x onerror=alert(1)>" },
  ]);
  assert.deepEqual(pieces(""), []);
  assert.deepEqual(
    pieces("[a](file:///x) javascript:alert(1) //x.invalid/y (b)"),
    [
      {
        kind: "text",
        text: "[a](file:///x) javascript:alert(1) //x.invalid/y (b)",
      },
    ],
  );
  // Punctuation around an address stays outside it, Western or Chinese.
  const crowd =
    "a http://a.invalid/x, （https://b.invalid/y）c https://c.invalid/z?q=1.";
  assert.deepEqual(pieces(crowd), [
    { kind: "text", text: "a " },
    { kind: "link", text: "http://a.invalid/x", href: "http://a.invalid/x" },
    { kind: "text", text: ", （" },
    {
      kind: "link",
      text: "https://b.invalid/y",
      href: "https://b.invalid/y",
    },
    { kind: "text", text: "）c " },
    {
      kind: "link",
      text: "https://c.invalid/z?q=1",
      href: "https://c.invalid/z?q=1",
    },
    { kind: "text", text: "." },
  ]);
});

test("the Chinese catalog covers every line, and values fill their placeholders", () => {
  assert.equal(languageOf("zh-CN"), "zh");
  assert.equal(languageOf("zh-Hans-CN"), "zh");
  assert.equal(languageOf("en-US"), "en");
  assert.equal(languageOf(undefined), "en");
  const key: Key = "Not granted: the {scope} grant is missing";
  assert.equal(
    t("zh", key, { scope: "exchanges" }),
    "未授权：缺少 exchanges 权限",
  );
  assert.equal(
    t("en", key, { scope: "exchanges" }),
    "Not granted: the exchanges grant is missing",
  );
  assert.equal(t("en", "Projects"), "Projects");
  assert.equal(t("zh", "Projects"), "项目");
  // Every line has Chinese of its own, or is a term kept as it is on
  // purpose; nothing was left as its English key by oversight.
  const kept = Object.entries(zh)
    .filter(([, chinese]) => !/\p{Script=Han}/u.test(chinese))
    .map(([english]) => english);
  assert.deepEqual(kept, ["Agents"]);
});

test("a value the host sends that is not known shows as unknown, never as something else", () => {
  assert.equal(named("zh", "receipt", "queued"), "已排队");
  assert.equal(named("en", "receipt", "queued"), "queued");
  assert.equal(named("zh", "capabilityState", "teleport"), "未知（teleport）");
  assert.equal(
    named("en", "capabilityState", "teleport"),
    "unknown (teleport)",
  );
  assert.equal(named("zh", "mode", "agent"), "Agent 对话");
  assert.equal(
    named("zh", "reason", "waitsTurnEnd"),
    "等待目标当前一轮结束后领取",
  );
  assert.equal(named("zh", "reason", "something_new"), "未知（something_new）");
});

test("a receipt is the system's word; a started delivery is only done with a completed turn", () => {
  const receipt = (state: Receipt["state"], turnState?: Receipt["turnState"]) =>
    receiptPhase({
      operationId: "op",
      kind: "send",
      state,
      updatedAt: "",
      etag: "",
      turnState,
    });
  assert.equal(receipt("accepted"), "accepted");
  assert.equal(receipt("queued"), "queued");
  assert.equal(receipt("waiting"), "queued");
  assert.equal(receipt("taken"), "taken");
  assert.equal(receipt("started"), "running");
  assert.equal(receipt("started", "running"), "running");
  assert.equal(receipt("started", "completed"), "done");
  assert.equal(receipt("started", "failed"), "failed");
  assert.equal(receipt("started", "interrupted"), "stopped");
  assert.equal(receipt("steered", "completed"), "done");
  assert.equal(receipt("cancelRequested"), "stopped");
  assert.equal(receipt("refused"), "failed");
  assert.equal(receipt("expired"), "expired");
  assert.equal(receipt("uncertain"), "uncertain");
  assert.equal(receipt("done"), "done");
  assert.equal(
    receiptPhase({
      operationId: "o",
      kind: "send",
      state: "teleported" as Receipt["state"],
      updatedAt: "",
      etag: "",
    }),
    "unknown",
    "a state this client does not know is not guessed at",
  );
});

test("only a message that names another in its replyTo is that one's reply", () => {
  const exchange = (
    exchangeId: string,
    rest: Partial<Exchange> = {},
  ): Exchange => ({
    exchangeId,
    fromSession: "a",
    toSession: "b",
    state: "delivered",
    sentAt: "",
    ...rest,
  });
  const all = [
    exchange("m_1", { asked: true, turnId: "t_1" }),
    exchange("m_3", { asked: true, turnId: "t_9" }),
    exchange("m_2", { replyTo: "m_1" }),
  ];
  assert.equal(replied(all[0], all), true, "m_2 names m_1");
  assert.equal(replied(all[2], all), false, "a reply is not itself replied to");
  assert.equal(
    replied(all[1], all),
    false,
    "a turn that ran on the target is not a reply",
  );
  assert.equal(replied(exchange("m_9", { repliedBy: "m_10" }), []), true);
  assert.equal(
    replied(exchange("m_9", { state: "replied" }), []),
    false,
    "a state alone is not a reply",
  );
});

test("a capability is yes only when the host says yes", () => {
  assert.equal(allowed(undefined), false);
  assert.equal(allowed({ state: "unknown" }), false);
  assert.equal(allowed({ state: "unavailable" }), false);
  assert.equal(allowed({ state: "needsAuthorization" }), false);
  assert.equal(allowed({ state: "waitsTurnEnd" }), false);
  assert.equal(allowed({ state: "desktopWakeOnly" }), false);
  assert.equal(allowed({ state: "somethingNew" }), false);
  assert.equal(allowed({ state: "available" }), true);
  assert.equal(allowed({ available: true }), true);
  assert.equal(allowed({ available: false }), false);
  // Being installed, online or hooked is not a capability at all.
  assert.equal(allowed({ state: "available", available: undefined }), true);
});

test("a notice's identity and the reconnect's waiting time", () => {
  const notice: Notice = {
    type: "revision",
    revision: "r_5",
    resources: ["requests"],
    sessionKey: "s_1",
  };
  assert.equal(identityOf(notice), identityOf({ ...notice }));
  assert.notEqual(
    identityOf(notice),
    identityOf({ ...notice, resources: ["held"] }),
  );
  assert.equal(identityOf({ ...notice, id: "r_5" }), "revision:r_5");
  assert.equal(
    identityOf({ ...notice, id: "r_5" }),
    identityOf({ ...notice, resources: ["held"], id: "r_5" }),
  );
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 9].map((attempt) => backoff(attempt, 30_000)),
    [1000, 2000, 4000, 8000, 16_000, 30_000, 30_000],
  );
});

test("a time reads as how long ago, a deadline as when", () => {
  const now = Date.parse("2026-12-27T10:00:00Z");
  assert.match(
    time("zh", new Date(now - 5 * 60_000).toISOString(), now),
    /5.*前/,
  );
  assert.match(
    time("en", new Date(now - 5 * 60_000).toISOString(), now),
    /5 .*ago/,
  );
  assert.match(
    time("en", new Date(now - 3 * 3_600_000).toISOString(), now),
    /3 .*ago/,
  );
  assert.doesNotMatch(
    time("en", new Date(now - 3 * 86_400_000).toISOString(), now),
    /ago/,
  );
  assert.equal(time("en", undefined, now), "");
  assert.equal(time("en", "not a date", now), "not a date");
  assert.deepEqual(
    deadline("en", new Date(now - 1000).toISOString(), now)?.passed,
    true,
  );
  assert.equal(deadline("en", undefined, now), null);
});

test("pages join by their own keys, whichever order they arrive in", () => {
  const key = (item: { id: string }) => item.id;
  const page = (ids: string) => ids.split("").map((id) => ({ id }));
  assert.deepEqual(mergeOlder(page("def"), page("abc"), key).map(key), [
    "a",
    "b",
    "c",
    "d",
    "e",
    "f",
  ]);
  assert.deepEqual(mergeOlder(page("cde"), page("abc"), key).map(key), [
    "a",
    "b",
    "c",
    "d",
    "e",
  ]);
  assert.deepEqual(mergeMore(page("abc"), page("cdef"), key).map(key), [
    "a",
    "b",
    "c",
    "d",
    "e",
    "f",
  ]);
  // The newest page replaced what it covers, and the older ones stay in front.
  assert.deepEqual(
    mergeLatest(page("abcdef"), page("cxyz"), key, "oldestFirst").map(key),
    ["a", "b", "c", "x", "y", "z"],
  );
  assert.deepEqual(
    mergeLatest(page("abcdef"), page("vwxyz"), key, "oldestFirst").map(key),
    ["a", "b", "c", "d", "e", "f", "v", "w", "x", "y", "z"],
  );
  assert.deepEqual(mergeLatest([], page("abc"), key, "oldestFirst").map(key), [
    "a",
    "b",
    "c",
  ]);
  assert.deepEqual(mergeLatest(page("abc"), [], key, "oldestFirst").map(key), [
    "a",
    "b",
    "c",
  ]);
});
