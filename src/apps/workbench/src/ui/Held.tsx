// The messages that did not get through, and why: a target that only
// picks up at the end of a turn, one that is idle and can only be woken
// from the local desktop, one that is offline. Resolving them stays on
// the desktop app, so each offered action is a disabled control.
import type { Held } from "@agent-hud/protocol/workbench";
import { Badge } from "@agent-hud/ui/components/badge";
import { splitHeld } from "../state/groups.ts";
import { titleOf } from "../state/names.ts";
import { named } from "../text/terms.ts";
import { Code, LoadLine, Section, Until } from "./parts.tsx";
import { useLanguage, useStore, useT, useWorkbenchState } from "./context.tsx";

export function HeldCard({ held }: { held: Held }) {
  const state = useWorkbenchState();
  const language = useLanguage();
  const t = useT();
  const reason = `${t("Read-only in this phase")} · ${t("Resending, queueing and cancelling stay on the desktop app in this phase.")}`;
  return (
    <li
      className="rounded-lg border bg-card p-3"
      data-held-id={held.messageKey}
    >
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="outline">{t("Undelivered")}</Badge>
        <span className="truncate">
          {titleOf(state, held.fromSession)} → {titleOf(state, held.toSession)}
        </span>
      </div>
      <p className="mt-1 text-sm" data-reason={held.reasonCode}>
        {held.reasonCode
          ? named(language, "reason", held.reasonCode)
          : t("No reason was given.")}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        <Until iso={held.expiresAt} />
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {held.actions.length === 0 && (
          <span className="text-xs text-muted-foreground">
            {t("No action is offered.")}
          </span>
        )}
        {held.actions.map((action) => (
          <button
            key={action}
            type="button"
            disabled
            data-action={action}
            title={reason}
            className="rounded-md border bg-background px-3 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            {named(language, "held", action)}
          </button>
        ))}
        {held.actions.length > 0 && (
          <span className="text-xs text-muted-foreground">{reason}</span>
        )}
      </div>
      <Code value={held.messageKey} />
    </li>
  );
}

export function HeldList() {
  const state = useWorkbenchState();
  const store = useStore();
  const t = useT();
  const { own, others } = splitHeld(
    state.held,
    state.session?.sessionKey ?? null,
  );
  const load = state.heldLoad;
  const again = () => void store.refreshLists(["held"]);
  return (
    <Section name={t("Undelivered messages")}>
      {!store.can("held") && (
        <p className="py-1 text-xs text-muted-foreground">
          {t("Not granted: the {scope} grant is missing", { scope: "held" })}
        </p>
      )}
      <LoadLine load={load} again={again} />
      {own.length === 0 && others.length === 0 && load.status === "ready" && (
        <p className="py-1 text-sm text-muted-foreground">
          {t("No undelivered messages.")}
        </p>
      )}
      <ul className="flex flex-col gap-2" data-testid="held">
        {own.map((held) => (
          <HeldCard key={held.messageKey} held={held} />
        ))}
      </ul>
      {others.length > 0 && (
        <>
          <h4 className="mt-3 mb-1 text-xs font-medium text-muted-foreground">
            {t("Other sessions")}
          </h4>
          <ul className="flex flex-col gap-2">
            {others.map((held) => (
              <HeldCard key={held.messageKey} held={held} />
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}
