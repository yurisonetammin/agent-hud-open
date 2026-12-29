import { useEffect, useRef, useState } from "react";
import {
  workbenchBasePath,
  workbenchOperations,
  type Me,
  type Receipt,
  type Session,
} from "@agent-hud/protocol/workbench";
import { malformed } from "../api/shape.ts";
import { named, sessionCapability } from "../text/terms.ts";
import { useStore, useLanguage, useT, useWorkbenchState } from "./context.tsx";
import type { Key } from "../text/messages.ts";

export function QueueMessage({ me, session }: { me: Me; session: Session }) {
  const state = useWorkbenchState(),
    store = useStore(),
    t = useT(),
    language = useLanguage();
  const [text, setText] = useState("");
  const [notice, setNotice] = useState<Key | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const pending = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      pending.current?.abort();
    },
    [],
  );
  const available =
    sessionCapability(session, "send")?.available &&
    state.status === "ready" &&
    state.session?.detailLoad.status === "ready" &&
    Date.parse(me.expiresAt) > Date.now();
  const tooLong = new TextEncoder().encode(text).length > 8192;
  const current =
    state.session?.operations.find(
      (r) => r.operationId === receipt?.operationId,
    ) ?? receipt;
  const busy = notice === "Sending…";
  async function submit() {
    if (pending.current || !available || !text.trim() || tooLong) return;
    const controller = new AbortController();
    pending.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    setReceipt(null);
    setNotice("Sending…");
    try {
      const path = workbenchOperations.send.path.replace(
        "{sessionKey}",
        encodeURIComponent(session.sessionKey),
      );
      const response = await fetch(workbenchBasePath + path, {
        method: "POST",
        mode: "same-origin",
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": me.csrfToken,
          "Idempotency-Key": crypto.randomUUID(),
          "If-Match": '"' + session.etag + '"',
        },
        body: JSON.stringify({ text }),
        signal: controller.signal,
      });
      if (store.getSnapshot().me?.deviceId !== me.deviceId) return;
      if (response.status === 401 || response.status === 403) {
        store.revoke();
        return;
      }
      if (response.status === 412) {
        setNotice(
          "The session changed. Review the conversation before sending again.",
        );
        return;
      }
      if ([400, 404, 405, 409, 413, 415, 428, 429].includes(response.status)) {
        setNotice("The message was not accepted.");
        return;
      }
      if (response.status !== 202) throw new Error();
      const result = await response.json();
      if (
        malformed("operation", result) ||
        result.kind !== "send" ||
        result.sessionKey !== session.sessionKey
      )
        throw new Error();
      setReceipt(result);
      setNotice(null);
      if (!["refused", "failed", "expired"].includes(result.state)) setText("");
    } catch {
      setNotice("No confirmation. Check operations before trying again.");
      setText("");
    } finally {
      clearTimeout(timer);
      pending.current = null;
      if (store.getSnapshot().me?.deviceId === me.deviceId)
        void store.refreshSession(
          new Set(["sessions", "operations", "history"]),
          false,
        );
    }
  }
  return (
    <section
      className="border-t px-4 py-2"
      aria-label={t("Writing")}
      data-testid="composer"
    >
      <textarea
        rows={2}
        aria-label={t("Message")}
        value={text}
        disabled={!available || busy}
        className="mb-2 w-full resize-none rounded-md border bg-background px-3 py-2 text-sm"
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <button
          type="button"
          data-action="send"
          onClick={submit}
          disabled={!available || busy || !text.trim() || tooLong}
          className="rounded-md bg-primary px-3 py-1 text-sm text-primary-foreground disabled:opacity-50"
        >
          {t("Send")}
        </button>
        <span role="status" data-testid="queue-status">
          {notice
            ? t(notice)
            : current
              ? named(language, "receipt", current.state)
              : null}
        </span>
        <span className="text-muted-foreground">
          {!available
            ? t("Queue unavailable")
            : tooLong
              ? t("Message exceeds 8192 bytes")
              : t("Delivery status only. Read replies in the conversation.")}
        </span>
      </div>
    </section>
  );
}
