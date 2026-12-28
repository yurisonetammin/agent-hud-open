// The requests waiting for a decision: the session in hand's first, then
// the others. Deciding stays on the desktop app in this phase, so every
// decision is a disabled control that says so.
import type { Request } from "@agent-hud/protocol/workbench";
import { Badge } from "@agent-hud/ui/components/badge";
import { splitRows } from "../state/groups.ts";
import { titleOf } from "../state/names.ts";
import { named } from "../text/terms.ts";
import { SafeText } from "./SafeText.tsx";
import { Code, LoadLine, Section, Until } from "./parts.tsx";
import { useLanguage, useStore, useT, useWorkbenchState } from "./context.tsx";

export function RequestCard({
  request,
  far,
}: {
  request: Request;
  /** It belongs to another session: say which. */
  far: boolean;
}) {
  const state = useWorkbenchState();
  const language = useLanguage();
  const t = useT();
  const reason = `${t("Read-only in this phase")} · ${t("Decide in the desktop app")}`;
  return (
    <li
      className="rounded-lg border bg-card p-3"
      data-request-id={request.requestKey}
    >
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge variant="outline">
          {named(language, "request", request.kind)}
        </Badge>
        {request.expiresAt && <Until iso={request.expiresAt} />}
      </div>
      {far && (
        <p className="mt-1 truncate text-xs text-muted-foreground">
          {titleOf(state, request.sessionKey)}
        </p>
      )}
      <div className="mt-1 text-sm break-words">
        <SafeText text={request.summary} />
      </div>
      {request.questions && (
        <ul className="mt-2 flex flex-col gap-1.5 text-xs text-muted-foreground">
          {request.questions.map((question) => (
            <li key={question.answerKey}>
              <span className="text-foreground">{question.question}</span>
              <span className="ml-1">
                {question.options.join(" / ")}
                {question.allowCustom ? ` · ${t("Custom answer allowed")}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      {request.plan && (
        <div className="mt-2 text-sm break-words">
          <SafeText text={request.plan} />
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {request.decisions.map((decision) => (
          <button
            key={decision}
            type="button"
            disabled
            data-decision={decision}
            title={reason}
            className="rounded-md border bg-background px-3 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            {named(language, "decision", decision)}
          </button>
        ))}
        <span className="text-xs text-muted-foreground">{reason}</span>
      </div>
      <Code value={request.requestKey} />
    </li>
  );
}

export function Requests() {
  const state = useWorkbenchState();
  const store = useStore();
  const t = useT();
  const { own, others } = splitRows(
    state.requests,
    state.session?.sessionKey ?? null,
  );
  const load = state.requestsLoad;
  const again = () => void store.refreshLists(["requests"]);
  return (
    <Section name={t("Pending requests")}>
      {!store.can("decide") && (
        <p className="py-1 text-xs text-muted-foreground">
          {t("Not granted: the {scope} grant is missing", { scope: "decide" })}
        </p>
      )}
      <LoadLine load={load} again={again} />
      {own.length === 0 && others.length === 0 && load.status === "ready" && (
        <p className="py-1 text-sm text-muted-foreground">
          {t("No pending requests.")}
        </p>
      )}
      <ul className="flex flex-col gap-2" data-testid="requests">
        {own.map((request) => (
          <RequestCard key={request.requestKey} request={request} far={false} />
        ))}
      </ul>
      {others.length > 0 && (
        <>
          <h4 className="mt-3 mb-1 text-xs font-medium text-muted-foreground">
            {t("Other sessions")}
          </h4>
          <ul className="flex flex-col gap-2">
            {others.map((request) => (
              <RequestCard key={request.requestKey} request={request} far />
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}
