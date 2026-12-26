#!/usr/bin/env node
// Reference adapter: same protocol as the Rust demo, for developers who
// would rather ship a script than a binary. The host starts this file only
// after Settings approval.
import { createInterface } from "node:readline";

const id = process.env.AGENTHUD_ADAPTER_ID ?? "custom-demo";
const token = process.env.AGENTHUD_ADAPTER_TOKEN ?? "";
const sessions = new Map([
  ["demo-1", { id: "demo-1", title: "Demo session", state: "idle", history: [] }],
]);
const receipts = new Map();
let sequence = 0;

function reply(id, ok, result, error) {
  const body = ok
    ? { v: 1, id, ok: true, result }
    : { v: 1, id, ok: false, error };
  process.stdout.write(`${JSON.stringify(body)}\n`);
}

function handle(method, params) {
  switch (method) {
    case "initialize":
      return {
        protocol: 1,
        adapterId: id,
        capabilities: ["list", "history", "start", "send", "receive", "reply", "cancel"],
      };
    case "health":
      return { ok: true, sessions: sessions.size };
    case "listSessions":
      return {
        sessions: [...sessions.values()].map((session) => ({
          id: session.id,
          title: session.title,
          state: session.state,
          parentId: null,
          updatedAt: "2026-12-25T00:00:00Z",
        })),
      };
    case "history":
      return { messages: sessions.get(params.sessionId)?.history ?? [] };
    case "start": {
      if (receipts.has(params.requestId)) return receipts.get(params.requestId);
      const sessionId = `demo-${sessions.size + 1}`;
      sessions.set(sessionId, {
        id: sessionId,
        title: "Started demo session",
        state: "idle",
        history: params.text ? [{ role: "user", text: params.text }] : [],
      });
      const receipt = { requestId: params.requestId, sessionId, state: "started" };
      receipts.set(params.requestId, receipt);
      return receipt;
    }
    case "send": {
      if (receipts.has(params.requestId)) return receipts.get(params.requestId);
      const session = sessions.get(params.sessionId);
      if (!session) throw new Error("unknown session");
      session.history.push({ role: "user", text: params.text ?? "" });
      const receipt = {
        requestId: params.requestId,
        sessionId: params.sessionId,
        state: "queued",
      };
      receipts.set(params.requestId, receipt);
      process.stdout.write(JSON.stringify({v:1,event:"message",seq:++sequence,params:{sessionId:params.sessionId,requestId:params.requestId,state:"queued"}})+"\n");
      if (params.requireReply) {
        session.history.push({ role: "assistant", text: "demo-reply" });
        process.stdout.write(
          `${JSON.stringify({
            v: 1,
            event: "delegate",
            seq: ++sequence,
            params: {
              fromSession: params.sessionId,
              replyTo: params.messageId,
              text: "demo-reply",
            },
          })}\n`,
        );
      }
      return receipt;
    }
    case "receipt":
      return receipts.get(params.requestId) ?? { state: "refused" };
    case "cancel": {
      const receipt = receipts.get(params.requestId);
      if (receipt) receipt.state = "cancelled";
      return receipt ?? { state: "refused" };
    }
    case "shutdown":
      return { stopped: true };
    default:
      throw new Error(`unknown method ${method}`);
  }
}

const lines = createInterface({ input: process.stdin });
for await (const line of lines) {
  if (!line.trim()) continue;
  const request = JSON.parse(line);
  if (token && request.token !== token) {
    reply(request.id, false, null, {
      code: "identityRejected",
      message: "adapter token did not match",
    });
    continue;
  }
  try {
    reply(request.id, true, handle(request.method, request.params ?? {}));
  } catch (error) {
    reply(request.id, false, null, {
      code: "protocol",
      message: error instanceof Error ? error.message : String(error),
    });
  }
  if (request.method === "shutdown") process.exit(0);
}
