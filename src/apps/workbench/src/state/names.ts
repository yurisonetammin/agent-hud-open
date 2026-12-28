// A session's title for a row that names it by key, from the lists in hand;
// the key itself when no list has it, so it is never shown under a title
// that may be another's.
import type { State } from "./model.ts";

export function titleOf(state: State, sessionKey: string | undefined): string {
  if (!sessionKey) return "";
  for (const list of Object.values(state.sessions)) {
    const session = list.find((entry) => entry.sessionKey === sessionKey);
    if (session) return session.title;
  }
  const inHand = state.session?.detail;
  return inHand?.sessionKey === sessionKey ? inHand.title : sessionKey;
}
