// How the device's rows are shared between the session in hand and the
// rest: its own rows first, then those of sessions the lists have, then
// those naming a session this browser cannot see. Pure, so the sharing is
// tested without a page.
import type { Held, Receipt } from "@agent-hud/protocol/workbench";
import type { State } from "./model.ts";

export interface ReceiptGroups {
  /** The session in hand's own page, read for it. */
  own: Receipt[];
  /** Rows of sessions the lists in hand have. */
  others: Receipt[];
  /** Rows naming no session, or none this browser can see. */
  unlinked: Receipt[];
}

/** The session keys the lists in hand have, with the session in hand. */
function knownSessions(state: State): Set<string> {
  const keys = new Set<string>();
  for (const list of Object.values(state.sessions))
    for (const session of list) keys.add(session.sessionKey);
  if (state.session?.detail) keys.add(state.session.sessionKey);
  return keys;
}

export function groupReceipts(state: State): ReceiptGroups {
  const view = state.session;
  const known = knownSessions(state);
  const groups: ReceiptGroups = {
    own: view?.operations ?? [],
    others: [],
    unlinked: [],
  };
  for (const receipt of state.operations) {
    if (view && receipt.sessionKey === view.sessionKey) continue;
    if (receipt.sessionKey && known.has(receipt.sessionKey))
      groups.others.push(receipt);
    else groups.unlinked.push(receipt);
  }
  return groups;
}

export interface Split<T> {
  own: T[];
  others: T[];
}

/** The rows that name the session in hand, and the rest. */
export function splitRows<T extends { sessionKey: string }>(
  rows: T[],
  sessionKey: string | null,
): Split<T> {
  return {
    own: sessionKey ? rows.filter((row) => row.sessionKey === sessionKey) : [],
    others: sessionKey
      ? rows.filter((row) => row.sessionKey !== sessionKey)
      : rows,
  };
}

/** The undelivered messages sent by or waiting for the session in hand,
 * and the rest. */
export function splitHeld(
  held: Held[],
  sessionKey: string | null,
): Split<Held> {
  const touches = (row: Held) =>
    row.fromSession === sessionKey || row.toSession === sessionKey;
  return {
    own: sessionKey ? held.filter(touches) : [],
    others: sessionKey ? held.filter((row) => !touches(row)) : held,
  };
}
