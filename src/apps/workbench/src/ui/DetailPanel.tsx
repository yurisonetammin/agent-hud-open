// The right pane: the session in hand's receipts, exchanges, the requests
// waiting and the messages undelivered, and what its Agent can do. Narrow,
// it is shown over the transcript and has a way back.
import { Button } from "@agent-hud/ui/components/button";
import { groupReceipts } from "../state/groups.ts";
import type { Tab } from "../state/model.ts";
import type { Key } from "../text/messages.ts";
import { Capabilities } from "./Capabilities.tsx";
import { Exchanges } from "./Exchanges.tsx";
import { HeldList } from "./Held.tsx";
import { Receipts } from "./Receipts.tsx";
import { Requests } from "./Requests.tsx";
import { agentLabel } from "./ProjectTree.tsx";
import { useNarrow } from "./hooks.ts";
import { useStore, useT, useWorkbenchState } from "./context.tsx";

const tabs: [Tab, Key][] = [
  ["operations", "Operations"],
  ["exchanges", "Exchanges"],
  ["requests", "Requests"],
  ["held", "Undelivered"],
  ["capabilities", "Capabilities"],
];

export function DetailPanel({ onClose }: { onClose: () => void }) {
  const state = useWorkbenchState();
  const store = useStore();
  const t = useT();
  const narrow = useNarrow();
  const view = state.session;
  const tab = state.selection.tab;
  const groups = groupReceipts(state);
  const counts: Record<Tab, number> = {
    operations:
      groups.own.length + groups.others.length + groups.unlinked.length,
    exchanges: view?.exchanges.length ?? 0,
    requests: state.requests.length,
    held: state.held.length,
    capabilities: 0,
  };
  const page = {
    operations: <Receipts />,
    exchanges: <Exchanges />,
    requests: <Requests />,
    held: <HeldList />,
    capabilities: <Capabilities />,
  }[tab];
  return (
    <>
      <header className="flex items-start gap-2 border-b px-3 py-2">
        <div className="min-w-0 flex-1">
          <h2
            className="truncate text-sm font-semibold"
            data-testid="detail-title"
          >
            {view?.detail?.title ?? t("No session in hand")}
          </h2>
          <p className="truncate text-xs text-muted-foreground">
            {view
              ? agentLabel(state.agents, view.agentKey)
              : t("Lists of the whole device; pick a session to see its own.")}
          </p>
        </div>
        {narrow && (
          <Button
            size="sm"
            variant="ghost"
            onClick={onClose}
            data-testid="close-details"
          >
            {t("Back")}
          </Button>
        )}
      </header>
      <div
        role="tablist"
        aria-label={t("Details")}
        className="flex gap-1 overflow-x-auto border-b px-2 py-1.5"
      >
        {tabs.map(([name, key]) => (
          <button
            key={name}
            type="button"
            role="tab"
            data-tab={name}
            aria-selected={tab === name}
            onClick={() => store.selectTab(name)}
            className="shrink-0 rounded-md px-2 py-1 text-xs hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-selected:bg-accent aria-selected:font-medium"
          >
            {t(key)}
            {counts[name] > 0 && (
              <span className="ml-1 tabular-nums text-muted-foreground">
                {counts[name]}
              </span>
            )}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        data-tab-panel={tab}
        className="scroll py-1"
        key={`${view?.sessionKey ?? "none"}:${tab}`}
      >
        {page}
      </div>
    </>
  );
}
