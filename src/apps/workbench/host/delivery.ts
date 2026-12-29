import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, realpathSync, unlinkSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import type { IncomingMessage } from "node:http";
import type { Receipt, ReceiptState } from "@agent-hud/protocol/workbench";
import type { Desktop } from "./desktop.ts";
import type { Key, View } from "./projection.ts";
import { Fault } from "./routes.ts";

export interface Binding {
  session: string;
  probe(): Promise<boolean>;
  call(request: Record<string, unknown>): Promise<unknown>;
  close(): void;
}

// Only the explicitly launched local developer process creates a grant.
// The desktop finds it by the digest of an in-memory, per-launch secret.
export function bind(
  desktop: Desktop,
  project: string,
  session: string,
  expires: number,
): Binding {
  const data = process.env.AGENTHUD_DATA_DIR;
  if (!desktop.delivery || !data || !isAbsolute(data) || !uuid.test(session))
    throw new Error(
      "Explicit HUD data directory and Codex Desktop session UUID required",
    );
  const secret = randomBytes(32).toString("hex");
  const folder = join(realpathSync.native(data), "workbench-grants");
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const path = join(
    folder,
    createHash("sha256").update(secret).digest("hex") + ".json",
  );
  writeFileSync(
    path,
    JSON.stringify({ project, session, issued: Date.now(), expires }),
    { flag: "wx", mode: 0o600 },
  );
  let closed = false;
  async function call(request: Record<string, unknown>) {
    if (closed || Date.now() >= expires) throw new Fault(401, "expired");
    return desktop.delivery!({ ...request, secret, project, session });
  }
  return {
    session,
    call,
    async probe() {
      const value = await call({ action: "probe" }).catch(() => {
        throw new Fault(403, "grantUnavailable");
      });
      return (value as { ready?: boolean })?.ready === true;
    },
    close() {
      if (closed) return;
      closed = true;
      try {
        unlinkSync(path);
      } catch {
        /* Desktop also enforces expiry. */
      }
    },
  };
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const states: ReceiptState[] = [
  "waiting",
  "queued",
  "taken",
  "started",
  "refused",
  "expired",
  "cancelRequested",
  "cancelled",
  "uncertain",
  "failed",
  "interrupted",
];

export async function message(
  req: IncomingMessage,
  origin: string,
  csrf: string,
) {
  if (req.headers.origin !== origin || req.headers["x-csrf-token"] !== csrf)
    throw new Fault(403, "csrfDenied");
  if (
    !/^application\/json(?:;\s*charset=utf-8)?$/i.test(
      req.headers["content-type"] ?? "",
    ) ||
    req.headers["content-encoding"]
  )
    throw new Fault(415, "jsonRequired");
  const intent = req.headers["idempotency-key"],
    match = req.headers["if-match"];
  if (typeof intent !== "string" || !uuid.test(intent))
    throw new Fault(400, "invalidIntent");
  if (!match || !/^"[a-zA-Z0-9_-]{1,128}"$/.test(match))
    throw new Fault(428, "versionRequired");
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 16384) throw new Fault(413, "tooLarge");
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    );
    if (
      Object.keys(body).length === 1 &&
      typeof body.text === "string" &&
      body.text.trim() &&
      !body.text.includes("\0") &&
      Buffer.byteLength(body.text) <= 8192
    )
      return { intent: intent.toLowerCase(), match, text: body.text as string };
  } catch {
    /* no body in diagnostics */
  }
  throw new Fault(400, "invalidMessage");
}

interface Attempt {
  digest: string;
  receipt: Receipt;
  pending?: Promise<void>;
  checked: number;
}
export function deliveries(binding: Binding, key: Key) {
  const records = new Map<string, Attempt>();
  function update(attempt: Attempt, raw: unknown) {
    const value = raw as { state: ReceiptState; turn?: unknown };
    const state = states.includes(value?.state) ? value.state : "uncertain";
    const turnId =
      typeof value?.turn === "string" ? key("turn", value.turn) : undefined;
    const old = attempt.receipt;
    if (old.state !== state || old.turnId !== turnId)
      attempt.receipt = {
        ...old,
        state,
        turnId,
        updatedAt: new Date().toISOString(),
        etag: key(old.operationId, state, turnId),
      };
  }
  async function send(
    view: View,
    sessionKey: string,
    input: Awaited<ReturnType<typeof message>>,
  ) {
    const target = view.sessions.get(sessionKey);
    if (!target || target.id !== binding.session)
      throw new Fault(404, "sessionUnknown");
    const operationId = key("send", input.intent);
    const digest = key(sessionKey, input.text);
    const old = records.get(operationId);
    if (old) {
      if (old.digest !== digest) throw new Fault(409, "identityConflict");
      await old.pending;
      return old.receipt;
    }
    if (input.match !== '"' + target.session.etag + '"')
      throw new Fault(412, "staleSession");
    if (
      !target.session.capabilities.some(
        (c) => c.action === "send" && c.available,
      )
    )
      throw new Fault(409, "cannotSend");
    if (records.size >= 50 || [...records.values()].some((r) => r.pending))
      throw new Fault(429, "operationLimit");
    const attempt: Attempt = {
      digest,
      checked: 0,
      receipt: {
        operationId,
        sessionKey,
        kind: "send",
        state: "uncertain",
        updatedAt: new Date().toISOString(),
        etag: key(operationId, "uncertain"),
      },
    };
    records.set(operationId, attempt);
    attempt.pending = (async () => {
      const result = await binding
        .call({
          action: "send",
          text: input.text,
          operation: operationId,
          updatedAt: target.version,
          state: target.session.state,
        })
        .catch(() => null);
      if ((result as { stale?: boolean })?.stale === true) {
        records.delete(operationId);
        throw new Fault(412, "staleSession");
      }
      update(attempt, result);
    })().finally(() => {
      attempt.pending = undefined;
    });
    await attempt.pending;
    return attempt.receipt;
  }
  async function list(view: View) {
    const visible = [...records.values()]
      .reverse()
      .filter(
        (a) => view.sessions.get(a.receipt.sessionKey!)?.id === binding.session,
      );
    const next = visible
      .filter(
        (a) =>
          !a.pending &&
          Date.now() - a.checked >= 3000 &&
          [
            "queued",
            "waiting",
            "uncertain",
            "taken",
            "cancelRequested",
          ].includes(a.receipt.state),
      )
      .sort((a, b) => a.checked - b.checked)[0];
    if (next) {
      next.checked = Date.now();
      const value = await binding
        .call({ action: "receipt", operation: next.receipt.operationId })
        .catch(() => null);
      if (value) update(next, value);
    }
    return visible.map((a) => a.receipt);
  }
  return { send, list };
}
