// The receipts of the session in hand, then those of other sessions, then
// the ones naming a session this browser cannot see. A receipt is the
// host's record of a delivery; it is never shown as a model's reply.
import type { Receipt } from "@agent-hud/protocol/workbench";
import { Badge } from "@agent-hud/ui/components/badge";
import { Button } from "@agent-hud/ui/components/button";
import { groupReceipts } from "../state/groups.ts";
import { titleOf } from "../state/names.ts";
import { named, receiptPhase, unsuccessful } from "../text/terms.ts";
import { useLanguage, useStore, useT, useWorkbenchState } from "./context.tsx";
import { Ago, Code, LoadLine, Section } from "./parts.tsx";

const tone = (receipt: Receipt): "destructive" | "secondary" | "outline" =>
  unsuccessful.has(receiptPhase(receipt))
    ? "destructive"
    : receipt.state === "done"
      ? "secondary"
      : "outline";

/** One receipt, as a card; the list around it supplies the item. */
export function ReceiptCard({ receipt }: { receipt: Receipt }) {
  const language = useLanguage();
  return (
    <div
      className="rounded-lg border bg-card p-3"
      data-receipt-id={receipt.operationId}
    >
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge variant="outline">{named(language, "kind", receipt.kind)}</Badge>
        <Badge variant={tone(receipt)} data-state={receipt.state}>
          {named(language, "receipt", receipt.state)}
        </Badge>
        <span className="text-muted-foreground">
          <Ago iso={receipt.updatedAt} />
        </span>
      </div>
      {receipt.turnState && (
        <p className="mt-1 text-xs text-muted-foreground">
          {named(language, "turn", receipt.turnState)}
        </p>
      )}
      {receipt.reasonCode && (
        <p className="mt-1 text-xs text-muted-foreground">
          {named(language, "reason", receipt.reasonCode)}
        </p>
      )}
      <div className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
        <Code value={receipt.operationId} />
        {receipt.sessionKey && <Code value={receipt.sessionKey} />}
      </div>
    </div>
  );
}

export function Receipts() {
  const state = useWorkbenchState();
  const store = useStore();
  const t = useT();
  const view = state.session;
  const own = view?.operations ?? [];
  const load = view?.operationsLoad ?? { status: "ready" as const };
  const groups = groupReceipts(state);
  const again = () => void store.refreshSession(new Set(["operations"]), false);
  const link = (sessionKey: string) => (
    <Button
      size="xs"
      variant="ghost"
      onClick={() => store.focus(sessionKey)}
      data-testid="open-session"
    >
      {t("Open session")}
    </Button>
  );
  return (
    <>
      <LoadLine load={state.operationsLoad} again={again} />
      <Section
        name={t("System receipts")}
        note={t(
          "A receipt is the host's record of a delivery, not a reply from a model.",
        )}
      >
        <LoadLine load={load} again={again} />
        {own.length === 0 && load.status === "ready" && view && (
          <p className="py-1 text-sm text-muted-foreground">
            {t("No operations for this session.")}
          </p>
        )}
        <ul className="flex flex-col gap-2">
          {own.map((receipt) => (
            <li key={receipt.operationId}>
              <ReceiptCard receipt={receipt} />
            </li>
          ))}
        </ul>
        {view?.operationsNext && (
          <Button
            size="xs"
            variant="ghost"
            className="mt-1"
            onClick={() => void store.older("operations")}
          >
            {t("More")}
          </Button>
        )}
      </Section>
      {groups.others.length > 0 && (
        <Section name={t("Other sessions")}>
          <ul className="flex flex-col gap-2">
            {groups.others.map((receipt) => (
              <li key={receipt.operationId}>
                <ReceiptCard receipt={receipt} />
                <div className="mt-1 flex items-center gap-2 text-xs">
                  <span className="truncate text-muted-foreground">
                    {titleOf(state, receipt.sessionKey)}
                  </span>
                  {receipt.sessionKey && link(receipt.sessionKey)}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {groups.unlinked.length > 0 && (
        <Section
          name={t("Receipts without a session")}
          note={t("Receipts that name no session this browser can see.")}
        >
          <ul className="flex flex-col gap-2" data-testid="unlinked">
            {groups.unlinked.map((receipt) => (
              <li key={receipt.operationId}>
                <ReceiptCard receipt={receipt} />
                {receipt.sessionKey && (
                  <div className="mt-1">{link(receipt.sessionKey)}</div>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
