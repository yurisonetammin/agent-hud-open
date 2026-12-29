// The bar above everything: what this is, whether the data is the demo's,
// and the language and theme.
import { Badge } from "@agent-hud/ui/components/badge";
import { Button } from "@agent-hud/ui/components/button";
import type { State } from "../state/model.ts";
import type { Key } from "../text/messages.ts";
import { useNarrow } from "./hooks.ts";
import { useT, useWorkbench, useWorkbenchState } from "./context.tsx";

const signal = (
  connection: State["connection"],
): { tone: string; text: Key | null } => {
  switch (connection) {
    case "open":
      return { tone: "bg-primary", text: null };
    case "reconnecting":
      return {
        tone: "bg-muted-foreground animate-pulse",
        text: "Reconnecting…",
      };
    case "closed":
      return {
        tone: "bg-muted-foreground",
        text: "Real-time notices are unavailable; reading again every few seconds.",
      };
    default:
      return { tone: "bg-muted-foreground/50", text: null };
  }
};

export function TopBar() {
  const state = useWorkbenchState();
  const t = useT();
  const narrow = useNarrow();
  const { demo, language, setLanguage, theme, setTheme } = useWorkbench();
  const live = signal(state.connection);
  const words = (speak: "zh" | "en", name: string) => (
    <Button
      size="xs"
      variant={language === speak ? "secondary" : "ghost"}
      aria-pressed={language === speak}
      onClick={() => setLanguage(speak)}
    >
      {name}
    </Button>
  );
  return (
    <header className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 border-b px-3 py-1.5">
      <h1 className="text-sm font-semibold">{t("Agent HUD Workbench")}</h1>
      {demo && (
        <Badge variant="secondary" data-testid="demo-badge">
          {t("Mock data")}
        </Badge>
      )}
      <Badge variant="outline">
        {t(
          !demo && state.me?.scopes.includes("send")
            ? "One session authorized"
            : "Read-only in this phase",
        )}
      </Badge>
      {state.me && !narrow && (
        <span className="max-w-40 truncate text-xs text-muted-foreground">
          {state.me.label}
        </span>
      )}
      <div className="ml-auto flex items-center gap-1">
        {live.text && !narrow && (
          <span className="text-xs text-muted-foreground">{t(live.text)}</span>
        )}
        <span
          data-connection={state.connection}
          className={`size-2 rounded-full ${live.tone}`}
          title={live.text ? t(live.text) : undefined}
        />
        {words("zh", "中文")}
        {words("en", "English")}
        <Button
          size="xs"
          variant="ghost"
          aria-label={t("Theme")}
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        >
          {theme === "dark" ? t("Light") : t("Dark")}
        </Button>
      </div>
    </header>
  );
}
