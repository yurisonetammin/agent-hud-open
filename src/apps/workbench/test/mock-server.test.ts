import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
// The loopback mock host: the API answers as the in-memory mock does, the
// event stream carries notices, and every request is written down. The one
// thing the browser suite relies on is here: a write is refused, and it is
// on the record that none was needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { workbenchBasePath } from "@agent-hud/protocol/workbench";
import { readOf, startMockHost } from "../src/mock/server.ts";
import { appRoot, startHttpMock } from "../src/mock/start.ts";

const api = `${workbenchBasePath}`;

test("a request's path and query are read back into a read", () => {
  assert.deepEqual(
    readOf("/sessions", new URLSearchParams("projectId=p_1&limit=20")),
    {
      operation: "sessions",
      parameters: { projectId: "p_1", limit: 20 },
    },
  );
  assert.deepEqual(
    readOf("/sessions/s_1/history", new URLSearchParams("before=i_1")),
    {
      operation: "history",
      parameters: { sessionKey: "s_1", before: "i_1" },
    },
  );
  assert.deepEqual(
    readOf("/agents/ag_1/capabilities", new URLSearchParams("sessionKey=s_1")),
    {
      operation: "agentCapabilities",
      parameters: { agentKey: "ag_1", sessionKey: "s_1" },
    },
  );
  assert.equal(readOf("/nope", new URLSearchParams()), null);
  assert.equal(readOf("/sessions/s_1/messages", new URLSearchParams()), null);
});

test("the host answers the API, the stream and nothing else", async (t) => {
  const host = await startMockHost();
  t.after(() => host.close());
  const me = await fetch(`${host.url}${api}/me`);
  assert.equal(me.status, 200);
  assert.equal(me.headers.get("cache-control"), "no-store");
  const body = (await me.json()) as { deviceId: string; revision: string };
  assert.equal(body.deviceId, "dev_demo");

  const missing = await fetch(`${host.url}${api}/sessions/s_none`);
  assert.equal(missing.status, 404);
  const unknownRoute = await fetch(`${host.url}${api}/nope`);
  assert.equal(unknownRoute.status, 405);
  const page = await fetch(`${host.url}/index.html`);
  assert.equal(page.status, 404, "no pages without a dist");
  assert.equal(host.requests.length, 4);
});

test("a write is refused and stays on the record", async (t) => {
  const host = await startMockHost();
  t.after(() => host.close());
  const send = await fetch(`${host.url}${api}/sessions/s_1/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "hello" }),
  });
  assert.equal(send.status, 405);
  const decide = await fetch(`${host.url}${api}/requests/rq_1/decision`, {
    method: "POST",
    body: "{}",
  });
  assert.equal(decide.status, 405);
  const wrongMethod = await fetch(`${host.url}${api}/me`, { method: "DELETE" });
  assert.equal(wrongMethod.status, 405);
  const writes = host.requests.filter((request) => request.method !== "GET");
  assert.equal(writes.length, 3);
  assert.equal(writes[0].body, JSON.stringify({ text: "hello" }));
});

test("the stream opens with a retry hint and carries each change", async (t) => {
  const host = await startMockHost();
  t.after(() => host.close());
  const controller = new AbortController();
  t.after(() => controller.abort());
  const response = await fetch(`${host.url}${api}/events`, {
    signal: controller.signal,
  });
  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-type") ?? "",
    /text\/event-stream/,
  );
  const reader = response.body!.getReader();
  const text = new TextDecoder();
  const first = await reader.read();
  assert.equal(text.decode(first.value), "retry: 2000\n\n");
  const next = reader.read();
  host.control.touch({ resources: ["requests"] });
  const event = text.decode((await next).value);
  const [idLine, dataLine] = event.trim().split("\n");
  assert.match(idLine, /^id: r_\d+$/);
  const notice = JSON.parse(dataLine.slice("data: ".length)) as {
    type: string;
    resources: string[];
  };
  assert.equal(notice.type, "revision");
  assert.deepEqual(notice.resources, ["requests"]);
});

test("the stream is refused while the device is not authorized", async (t) => {
  const host = await startMockHost();
  t.after(() => host.close());
  host.control.set({ auth: "forbidden" });
  const response = await fetch(`${host.url}${api}/events`);
  assert.equal(response.status, 403);
});

test("when the host goes away the connection is cut, not answered", async (t) => {
  const host = await startMockHost();
  t.after(() => host.close());
  host.control.set({ auth: "offline" });
  await assert.rejects(fetch(`${host.url}${api}/me`));
  assert.equal(host.requests.at(-1)?.path, `${api}/me`);
});

test("a dist is served from its root and from nowhere else", async (t) => {
  const host = await startMockHost({
    dist: resolve(import.meta.dirname, "..", "contract"),
  });
  t.after(() => host.close());
  const page = await fetch(`${host.url}/examples.json`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type") ?? "", /application\/json/);
  const outside = await fetch(`${host.url}/..%2F..%2Fpackage.json`);
  assert.ok(outside.status === 403 || outside.status === 404);
  const text = await outside.text();
  assert.ok(
    !text.includes('"agent-hud"'),
    "nothing outside the dist is served",
  );
});

test("dev:http-mock builds the pages for a host and serves them with the API", async (t) => {
  const { host } = await startHttpMock();
  t.after(() => host.close());
  assert.ok(
    existsSync(join(appRoot, "index.html")),
    "the root is the package's",
  );
  const page = await fetch(`${host.url}/`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Agent HUD 工作台/);
  assert.ok(
    html.includes("Content-Security-Policy"),
    "the built page carries its policy",
  );
  const me = await fetch(`${host.url}${api}/me`);
  assert.equal(me.status, 200);
});

test("a reply written by hand goes exactly as written, once, for a read or the stream", async (t) => {
  const host = await startMockHost();
  t.after(() => host.close());
  // A body of null, with the status that ends access.
  host.control.answer({ status: 401, text: "null" }, "history");
  const none = await fetch(`${host.url}${api}/sessions/s_1/history`);
  assert.equal(none.status, 401);
  assert.equal(await none.text(), "null");
  // An empty body.
  host.control.answer({ status: 403, text: "" }, "me");
  const empty = await fetch(`${host.url}${api}/me`);
  assert.equal(empty.status, 403);
  assert.equal(await empty.text(), "");
  // A page of HTML where data should be.
  host.control.answer(
    {
      status: 403,
      text: "<!doctype html><title>No</title>",
      type: "text/html",
    },
    "me",
  );
  const page = await fetch(`${host.url}${api}/me`);
  assert.equal(page.status, 403);
  assert.match(page.headers.get("content-type") ?? "", /text\/html/);
  // A redirect elsewhere, for a read and for the stream; neither is followed
  // by a client that asks as this page does.
  const elsewhere = "http://127.0.0.1:9/elsewhere";
  host.control.answer(
    { status: 302, text: "", headers: { Location: `${elsewhere}/sessions` } },
    "sessions",
  );
  const redirect = await fetch(`${host.url}${api}/sessions`, {
    redirect: "manual",
  });
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get("location"), `${elsewhere}/sessions`);
  host.control.answer(
    { status: 302, text: "", headers: { Location: `${elsewhere}/events` } },
    "events",
  );
  const stream = await fetch(`${host.url}${api}/events`, {
    redirect: "manual",
  });
  assert.equal(stream.status, 302);
  assert.equal(stream.headers.get("location"), `${elsewhere}/events`);
  // Once: the next read gets the mock's own answer.
  const again = await fetch(`${host.url}${api}/sessions`);
  assert.equal(again.status, 200);
});
