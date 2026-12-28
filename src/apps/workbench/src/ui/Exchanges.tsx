// The messages a session exchanged: which way each went, whether the
// sender asked for a reply, and whether one came. Only a message that
// names another in its replyTo is that other's reply; the target having
// run a turn is not.
import type { Exchange } from "@agent-hud/protocol/workbench";
import { Badge } from "@agent-hud/ui/components/badge";
import { Button } from "@agent-hud/ui/components/button";
import { titleOf } from "../state/names.ts";
import { named, replied } from "../text/terms.ts";
import type { Language } from "../text/language.ts";
import { SafeText } from "./SafeText.tsx";
import { Ago, Code, LoadLine, Section } from "./parts.tsx";
import { useLanguage, useStore, useT, useWorkbenchState } from "./context.tsx";
import type { T } from "./context.tsx";

/** What there is to read of a body, or why there is nothing. */
export function bodyLine(
  t: T,
  language: Language,
  status: string | undefined,
): string {
  switch (status) {
    case "notStored":
      return t("The body was not stored.");
    case "restricted":
      return t("The body is restricted.");
    case "cut":
    case "available":
    case undefined:
      return "";
    default:
      return `${named(language, "body", status)}`;
  }
}

function ExchangeCard({
  exchange,
  all,
  mine,
}: {
  exchange: Exchange;
  all: Exchange[];
  mine: string;
}) {
  const state = useWorkbenchState();
  const language = useLanguage();
  const t = useT();
  const sent = exchange.fromSession === mine;
  const isReply = Boolean(exchange.replyTo);
  const answered = replied(exchange, all);
  const other = sent ? exchange.toSession : exchange.fromSession;
  const body = exchange.text ?? exchange.preview;
  const nothing =
    body === undefined ? bodyLine(t, language, exchange.bodyStatus) : "";
  const outcome = answered
    ? exchange.repliedBy
      ? t("Replied by {id}", { id: exchange.repliedBy })
      : t("Explicit reply")
    : exchange.state === "delivered"
      ? exchange.turnId
        ? t("Delivered; the target's turn ran, but no reply was sent")
        : t("Delivered; no reply was sent")
      : null;
  return (
    <li
      className="rounded-lg border bg-card p-3"
      data-exchange-id={exchange.exchangeId}
      data-direction={isReply ? "reply" : sent ? "sent" : "received"}
    >
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="secondary">
          {isReply ? t("Reply") : sent ? t("Sent") : t("Received")}
        </Badge>
        <Badge
          variant={answered ? "secondary" : "outline"}
          data-state={exchange.state}
        >
          {named(language, "exchange", exchange.state)}
        </Badge>
        <span className="truncate">
          {sent ? "→ " : "← "}
          {titleOf(state, other)}
        </span>
        <Ago iso={exchange.sentAt} />
      </div>
      {body === undefined ? (
        <p className="text-sm text-muted-foreground">{nothing}</p>
      ) : (
        <div className="text-sm break-words">
          <SafeText text={body} />
        </div>
      )}
      {exchange.bodyStatus === "cut" && body !== undefined && (
        <p className="mt-1 text-xs text-muted-foreground">
          {named(language, "body", "cut")}
        </p>
      )}
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {exchange.asked && <span>{t("Reply requested")}</span>}
        {exchange.replyTo && (
          <span>{t("Replies {id}", { id: exchange.replyTo })}</span>
        )}
        {outcome && (
          <span data-outcome={answered ? "replied" : "none"}>{outcome}</span>
        )}
        {exchange.reasonCode && (
          <span>{named(language, "reason", exchange.reasonCode)}</span>
        )}
      </div>
      <Code value={exchange.exchangeId} />
    </li>
  );
}

export function Exchanges() {
  const state = useWorkbenchState();
  const store = useStore();
  const t = useT();
  const view = state.session;
  const items = view?.exchanges ?? [];
  const load = view?.exchangesLoad ?? { status: "ready" as const };
  const again = () => void store.refreshSession(new Set(["exchanges"]), false);
  return (
    <Section name={t("Exchanges")}>
      <LoadLine load={load} again={again} />
      {items.length === 0 && load.status === "ready" && view && (
        <p className="py-1 text-sm text-muted-foreground">
          {t("No exchanges for this session.")}
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {items.map((exchange) => (
          <ExchangeCard
            key={exchange.exchangeId}
            exchange={exchange}
            all={items}
            mine={view?.sessionKey ?? ""}
          />
        ))}
      </ul>
      {view?.exchangesNext && (
        <Button
          size="xs"
          variant="ghost"
          className="mt-1"
          onClick={() => void store.older("exchanges")}
        >
          {t("More")}
        </Button>
      )}
    </Section>
  );
}
