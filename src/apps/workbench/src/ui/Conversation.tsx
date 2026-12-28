// The middle pane: the session in hand, its transcript and, under it, the
// writing controls this phase keeps disabled.
import { Badge } from "@agent-hud/ui/components/badge";
import { Button } from "@agent-hud/ui/components/button";
import { Skeleton } from "@agent-hud/ui/components/skeleton";
import type { Session } from "@agent-hud/protocol/workbench";
import { named } from "../text/terms.ts";
import { agentLabel } from "./ProjectTree.tsx";
import { Composer } from "./Composer.tsx";
import { History } from "./History.tsx";
import { Ago, Field, LoadLine } from "./parts.tsx";
import { useNarrow } from "./hooks.ts";
import { useLanguage, useStore, useT, useWorkbenchState } from "./context.tsx";

/** What tells a session from another with the same title: its instance,
 * its native id, its engine and its turn. All from the host. */
export function Identity({ session }: { session: Session }) {
  const language = useLanguage();
  const t = useT();
  return (
    <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
      <Field name={t("Instance")}>{session.adapterInstance ?? "—"}</Field>
      <Field name={t("Native ID")} title={session.nativeId}>
        {session.nativeId ?? "—"}
      </Field>
      <Field name={t("Engine")}>{session.engine ?? "—"}</Field>
      <Field name={t("State")}>
        {named(language, "session", session.state)}
        {session.turnId && (
          <span className="text-muted-foreground">
            {" · "}
            {t("Turn {id}", { id: session.turnId })}
          </span>
        )}
      </Field>
    </dl>
  );
}

export function Conversation({ onDetails }: { onDetails: () => void }) {
  const state = useWorkbenchState();
  const store = useStore();
  const t = useT();
  const language = useLanguage();
  const narrow = useNarrow();
  const view = state.session;
  if (!view)
    return (
      <div className="grid place-items-center p-6" data-testid="no-session">
        <div className="text-center text-sm text-muted-foreground">
          <p className="text-base text-foreground">{t("Pick a session")}</p>
          <p className="mt-1">
            {t("Pick a session from the list to read it.")}
          </p>
        </div>
      </div>
    );
  const detail = view.detail;
  return (
    <>
      <header className="flex items-start gap-2 border-b px-4 py-2">
        <div className="min-w-0 flex-1">
          {detail ? (
            <>
              <h2
                className="truncate text-sm font-semibold"
                data-testid="session-title"
                title={detail.title}
              >
                {detail.title}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                <Badge variant="secondary" data-testid="agent-badge">
                  {agentLabel(state.agents, view.agentKey)}
                </Badge>
                <Badge variant="outline" data-testid="mode-badge">
                  {named(language, "mode", detail.mode ?? "unknown")}
                </Badge>
                <Badge variant="outline" data-testid="state-badge">
                  {named(language, "session", detail.state)}
                </Badge>
                <span className="ml-auto">
                  <Ago iso={detail.updatedAt} />
                </span>
              </div>
              <Identity session={detail} />
            </>
          ) : (
            <LoadLine
              load={view.detailLoad}
              again={() =>
                void store.refreshSession(new Set(["sessions"]), false)
              }
            />
          )}
          {view.detailLoad.status === "loading" && !detail && (
            <Skeleton className="mt-1 h-4 w-1/2" />
          )}
        </div>
        {narrow && (
          <Button
            size="sm"
            variant="outline"
            onClick={onDetails}
            data-testid="open-details"
          >
            {t("Details")}
          </Button>
        )}
      </header>
      <History key={view.sessionKey} />
      <Composer />
    </>
  );
}
