// What changed for the device as a whole: connecting, the host away, the
// grant lost, a resynchronizing, a cursor that expired. Always one element,
// so the shell's rows stay where they are when there is nothing to say.
import type { ReactNode } from "react";
import { Button } from "@agent-hud/ui/components/button";
import type { State } from "../state/model.ts";
import type { Key } from "../text/messages.ts";
import {
  useStore,
  useT,
  useWorkbench,
  useWorkbenchState,
  type T,
} from "./context.tsx";
import { failureText } from "./parts.tsx";

const ended: Partial<Record<State["status"], Key>> = {
  unauthorized: "Not authorized. Pair this browser with the desktop app again.",
  forbidden:
    "Forbidden. This browser may not use the workbench for these projects.",
  revoked: "Access was revoked. Everything read has been cleared.",
  unimplemented: "The host has not implemented the workbench API yet.",
};

const resynced = {
  reset: "Resynchronized after the host asked for a reset",
  reconnect: "Resynchronized after reconnecting",
  grant: "Resynchronized after the grant changed",
} as const;

/** The line for a status under which nothing can be shown: the page says
 * it in full, in the middle, rather than in a banner. */
export function endedLine(state: State, t: T): string | null {
  const key = ended[state.status];
  if (!key) return null;
  const which =
    state.failure?.kind === "unimplemented"
      ? ` (${state.failure.operation})`
      : "";
  return t(key) + which;
}

interface Note {
  id: string;
  text: string;
  tone: "info" | "warn" | "bad";
  dismiss?: () => void;
  retry?: boolean;
}

export function Banners() {
  const state = useWorkbenchState();
  const store = useStore();
  const t = useT();
  const { demo } = useWorkbench();
  const notes: Note[] = [];
  if (demo)
    notes.push({
      id: "demo",
      tone: "info",
      text: t(
        "Synthetic data for a demo. Nothing here is connected to a host.",
      ),
    });
  if (state.status === "connecting")
    notes.push({ id: "status", tone: "info", text: t("Connecting…") });
  if (
    (state.status === "offline" || state.status === "failed") &&
    state.failure
  )
    notes.push({
      id: "status",
      tone: "warn",
      text: state.me
        ? `${failureText(t, state.failure)} ${t("What was read is still shown.")}`
        : failureText(t, state.failure),
      retry: true,
    });
  if (state.resync.state === "needed")
    notes.push({ id: "resync", tone: "info", text: t("Resynchronizing…") });
  if (state.resync.state === "done")
    notes.push({
      id: "resync",
      tone: "info",
      text: t(resynced[state.resync.reason]),
      dismiss: store.dismissResync,
    });
  if (state.notice)
    notes.push({
      id: "notice",
      tone: "warn",
      text: t(
        "The history cursor expired, so the transcript was read again from its newest end.",
      ),
      dismiss: store.dismissNotice,
    });
  if (state.focusMiss)
    notes.push({
      id: "focus",
      tone: "warn",
      text: t("This row names a session this browser cannot see."),
      dismiss: store.clearFocusMiss,
    });

  const paint = (note: Note): ReactNode => (
    <div
      key={note.id}
      data-banner={note.id}
      role={note.tone === "info" ? "status" : "alert"}
      className="flex items-center gap-2 text-xs"
    >
      <span
        className={
          note.tone === "bad"
            ? "text-destructive"
            : note.tone === "warn"
              ? "text-foreground"
              : "text-muted-foreground"
        }
      >
        {note.text}
      </span>
      {note.retry && (
        <Button size="xs" variant="outline" onClick={() => void store.retry()}>
          {t("Retry")}
        </Button>
      )}
      {note.dismiss && (
        <Button size="xs" variant="ghost" onClick={note.dismiss}>
          {t("Dismiss")}
        </Button>
      )}
    </div>
  );
  return (
    <div
      data-banners={notes.length}
      className={
        notes.length
          ? "flex flex-col gap-1 border-b px-3 py-1.5"
          : "hidden border-b-0"
      }
    >
      {notes.map(paint)}
    </div>
  );
}
