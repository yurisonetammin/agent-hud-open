// What every page reads through: the store, the interface language and the
// theme, given once at the root.
import {
  createContext,
  use,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { Store } from "../state/store.ts";
import type { State } from "../state/model.ts";
import type { Language, Values } from "../text/language.ts";
import { t, type Key } from "../text/messages.ts";

export type Theme = "light" | "dark";

export interface Workbench {
  store: Store;
  /** The demo: synthetic data and no host. */
  demo: boolean;
  language: Language;
  setLanguage: (language: Language) => void;
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

const WorkbenchContext = createContext<Workbench | null>(null);

export function WorkbenchProvider({
  value,
  children,
}: {
  value: Workbench;
  children: ReactNode;
}) {
  return (
    <WorkbenchContext.Provider value={value}>
      {children}
    </WorkbenchContext.Provider>
  );
}

function useWorkbench(): Workbench {
  const value = use(WorkbenchContext);
  if (!value) throw new Error("WorkbenchProvider is missing");
  return value;
}

/** The state now, rerendering whenever it changes. */
export function useWorkbenchState(): State {
  const { store } = useWorkbench();
  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
}

/** The store, to select with. */
export function useStore(): Store {
  return useWorkbench().store;
}

/** A line of the interface, in the interface language. */
export type T = (key: Key, values?: Values) => string;

/** The line, in the interface language. */
export function useT(): T {
  const { language } = useWorkbench();
  return (key, values) => t(language, key, values);
}

export function useLanguage(): Language {
  return useWorkbench().language;
}

export { useWorkbench };
