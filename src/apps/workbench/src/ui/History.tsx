// The transcript. It opens at its newest end; a page read before the oldest
// item keeps the reader where they were; new items that arrive never move
// the page, and a button offers the way back to the newest. The way to
// older pages stays in reach at the top of the pane, wherever the reader is.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Badge } from "@agent-hud/ui/components/badge";
import { Button } from "@agent-hud/ui/components/button";
import type { Item } from "@agent-hud/protocol/workbench";
import { named, turnState } from "../text/terms.ts";
import { SafeText } from "./SafeText.tsx";
import { useCopy } from "./hooks.ts";
import { Ago, Empty, LoadLine, failureText } from "./parts.tsx";
import { useLanguage, useStore, useT, useWorkbenchState } from "./context.tsx";

function ItemCard({ item }: { item: Item }) {
  const language = useLanguage();
  const t = useT();
  return (
    <article
      data-item-id={item.itemId}
      data-kind={item.kind}
      data-role={item.role}
      className="rounded-lg border bg-card p-3"
    >
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="font-medium">
          {named(language, "role", item.role)} ·{" "}
          {named(language, "item", item.kind)}
        </span>
        {item.turnState && (
          <Badge variant="outline">{turnState(language, item.turnState)}</Badge>
        )}
        {item.cut && <Badge variant="outline">{t("Cut")}</Badge>}
        {item.at && <Ago iso={item.at} />}
      </div>
      <div className="min-w-0 text-sm">
        <SafeText text={item.text} />
      </div>
    </article>
  );
}

/** The line at the top: how to read the page before, or that there is
 * none, or what became of the one asked for. */
function Older({ count, onOlder }: { count: number; onOlder: () => void }) {
  const state = useWorkbenchState();
  const t = useT();
  const view = state.session;
  if (!view) return null;
  return (
    <div className="sticky top-0 z-10 flex min-h-8 items-center justify-center gap-2 bg-background/95 px-2 py-1 text-xs text-muted-foreground backdrop-blur-sm">
      {view.historyNext && view.historyLoad.status === "ready" && (
        <Button
          size="xs"
          variant="outline"
          onClick={onOlder}
          data-testid="older"
        >
          {t("Older messages")}
        </Button>
      )}
      {!view.historyNext &&
        count > 0 &&
        view.historyLoad.status === "ready" &&
        view.historyOlderLoad.status === "ready" && (
          <span>{t("No older messages.")}</span>
        )}
      {view.historyOlderLoad.status === "failed" && (
        <span data-testid="older-failed">
          {failureText(t, view.historyOlderLoad.failure)}
        </span>
      )}
    </div>
  );
}

export function History() {
  const state = useWorkbenchState();
  const store = useStore();
  const t = useT();
  const view = state.session;
  const ref = useRef<HTMLDivElement>(null);
  /** The scroll height before a page was read, to keep the reader's place. */
  const anchor = useRef<number | null>(null);
  /** True until the first page of this session has been scrolled to its end. */
  const fresh = useRef(true);
  /** True while the reader is at the newest end, so that it is kept in
   * view when the pane changes height: a banner comes or goes, the window
   * is resized, the phone is turned. */
  const pinned = useRef(true);
  const [away, setAway] = useState(false);
  const [copied, copy] = useCopy();
  const items = view?.history ?? [];
  const count = items.length;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (fresh.current) {
      if (count > 0) {
        el.scrollTop = el.scrollHeight;
        fresh.current = false;
      }
    } else if (anchor.current !== null) {
      el.scrollTop += el.scrollHeight - anchor.current;
      anchor.current = null;
    }
  }, [count]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (pinned.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  if (!view) return null;
  const gap = (el: HTMLDivElement) =>
    el.scrollHeight - el.scrollTop - el.clientHeight;
  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    pinned.current = gap(el) < 4;
    setAway(gap(el) > 120);
  };
  const newest = () => {
    const el = ref.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    setAway(false);
  };
  const older = () => {
    const el = ref.current;
    if (el) anchor.current = el.scrollHeight;
    void store.older("history");
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <div
        ref={ref}
        onScroll={onScroll}
        data-testid="history"
        className="scroll flex flex-col gap-2 px-4 pb-3"
      >
        <Older count={count} onOlder={older} />
        {view.availability === "gone" || view.availability === "unread" ? (
          <p className="text-xs text-muted-foreground" role="status">
            {t("Transcript unavailable")}
          </p>
        ) : null}
        {view.availability === "partial" && (
          <p className="text-xs text-muted-foreground" role="status">
            {t("Only part of the transcript is readable.")}
          </p>
        )}
        {view.historyLoad.status === "loading" && count === 0 && (
          <p className="text-xs text-muted-foreground" role="status">
            {t("Loading…")}
          </p>
        )}
        {view.historyLoad.status === "failed" && (
          <div data-testid="history-failed">
            <LoadLine
              load={view.historyLoad}
              again={() =>
                void store.refreshSession(new Set(["history"]), false)
              }
            />
          </div>
        )}
        {view.historyLoad.status === "ready" && count === 0 && (
          <Empty>{t("Nothing read yet.")}</Empty>
        )}
        {items.map((item) => (
          <ItemCard key={item.itemId} item={item} />
        ))}
      </div>
      {away && (
        <Button
          size="sm"
          variant="secondary"
          onClick={newest}
          data-testid="newest"
          className="absolute bottom-3 left-1/2 -translate-x-1/2 shadow"
        >
          {t("Newest")}
        </Button>
      )}
      <div className="flex items-center justify-end gap-2 border-t px-4 py-1">
        <Button
          size="xs"
          variant="ghost"
          disabled={count === 0}
          onClick={() => copy(items.map((item) => item.text).join("\n\n"))}
          data-testid="copy"
        >
          {copied ? t("Copied") : t("Copy as plain text")}
        </Button>
      </div>
    </div>
  );
}
