// The page: the bar, the banners, and three panes. Wide, they sit side by
// side; narrow, one is shown at a time and the others stay mounted and
// keep their place, so going back to a transcript does not start it over.
import { useEffect, useState } from "react";
import { useNarrow } from "./hooks.ts";
import { Banners, endedLine } from "./Banners.tsx";
import { DetailPanel } from "./DetailPanel.tsx";
import { Conversation } from "./Conversation.tsx";
import { ProjectTree } from "./ProjectTree.tsx";
import { TopBar } from "./TopBar.tsx";
import { useT, useWorkbenchState } from "./context.tsx";

type Pane = "list" | "session" | "details";

export function Shell() {
  const state = useWorkbenchState();
  const t = useT();
  const narrow = useNarrow();
  const [details, setDetails] = useState(false);
  const inHand = state.selection.sessionKey !== null;
  useEffect(() => {
    if (!inHand) setDetails(false);
  }, [inHand]);

  const shown = (pane: Pane): boolean =>
    !narrow ||
    (pane === "list"
      ? !inHand
      : pane === "session"
        ? inHand && !details
        : inHand && details);
  const place = (pane: Pane) => ({
    "data-off": shown(pane) ? undefined : "",
    inert: !shown(pane),
  });
  const reason = endedLine(state, t);

  return (
    <div className="shell bg-background text-foreground">
      <TopBar />
      <Banners />
      {reason ? (
        <div className="ended grid place-items-center p-6" data-testid="ended">
          <div className="max-w-md text-center text-sm">
            <p className="text-base" role="alert">
              {reason}
            </p>
            <p className="mt-1 text-muted-foreground">
              {t(
                "Nothing more can be shown until the desktop app restores access.",
              )}
            </p>
          </div>
        </div>
      ) : (
        <div className="panes">
          <aside
            className="pane border-r"
            aria-label={t("Projects")}
            {...place("list")}
          >
            <ProjectTree />
          </aside>
          <main className="pane" {...place("session")}>
            <Conversation onDetails={() => setDetails(true)} />
          </main>
          <aside
            className="pane pane-details border-l"
            aria-label={t("Details")}
            {...place("details")}
          >
            <DetailPanel onClose={() => setDetails(false)} />
          </aside>
        </div>
      )}
    </div>
  );
}
