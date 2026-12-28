// The page's root: one source, one store, the interface language and the
// theme. The source is the host's API, or the demo's in-memory one when
// built in mock mode; nothing here falls back from one to the other.
import {
  Component,
  useEffect,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import { createSource } from "virtual:workbench-source";
import { languageOf, type Language } from "./text/language.ts";
import { Store } from "./state/store.ts";
import { Shell } from "./ui/Shell.tsx";
import {
  WorkbenchProvider,
  type Theme,
  type Workbench,
} from "./ui/context.tsx";

const source = createSource();

const preferred = (): Theme =>
  typeof matchMedia !== "undefined" &&
  matchMedia("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";

function App() {
  const [store] = useState(() => new Store(source.api));
  const [language, setLanguage] = useState<Language>(() =>
    languageOf(navigator.language),
  );
  const [theme, setTheme] = useState<Theme>(preferred);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
  }, [theme]);
  useEffect(() => {
    document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
  }, [language]);
  useEffect(() => {
    void store.start();
    return () => store.stop();
  }, [store]);
  const value: Workbench = {
    store,
    demo: source.demo,
    language,
    setLanguage,
    theme,
    setTheme,
  };
  return (
    <WorkbenchProvider value={value}>
      <Shell />
    </WorkbenchProvider>
  );
}

/** A page that failed to draw says so, and offers to start over. It never
 * shows a half-drawn interface as if nothing were wrong. */
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("The workbench failed to draw.", error, info.componentStack);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="alert"
        className="grid h-dvh place-items-center bg-background p-6 text-foreground"
      >
        <div className="text-center text-sm">
          <p className="text-base">界面出错了。</p>
          <p className="mt-1 text-muted-foreground">The page failed to draw.</p>
          <button
            type="button"
            onClick={() => location.reload()}
            className="mt-3 rounded-md border px-3 py-1"
          >
            重新加载 / Reload
          </button>
        </div>
      </div>
    );
  }
}

export function Root() {
  return (
    <Boundary>
      <App />
    </Boundary>
  );
}
