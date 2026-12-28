// Joining a page that arrived with the pages already in hand. Every item
// appears once, by its own key, whatever order the pages came in: a notice
// that arrives twice reads the same list twice and still shows one row.

export function dedupe<T>(items: T[], keyOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = keyOf(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** A page older than the one in hand goes in front of it. */
export function mergeOlder<T>(
  current: T[],
  older: T[],
  keyOf: (item: T) => string,
): T[] {
  return dedupe([...older, ...current], keyOf);
}

/** A page that follows the one in hand goes after it. */
export function mergeMore<T>(
  current: T[],
  more: T[],
  keyOf: (item: T) => string,
): T[] {
  return dedupe([...current, ...more], keyOf);
}

/** Which end of a list the newest page sits at: a transcript reads oldest
 * first, so it goes at the end; the operation and exchange lists read
 * newest first, so it goes at the start. */
export type Order = "oldestFirst" | "newestFirst";

/** A freshly read newest page replaces what it covers and keeps the pages
 * already loaded beyond it. */
export function mergeLatest<T>(
  current: T[],
  latest: T[],
  keyOf: (item: T) => string,
  order: Order,
): T[] {
  if (!latest.length) return current;
  const first = keyOf(latest[0]);
  const at = current.findIndex((item) => keyOf(item) === first);
  if (at < 0)
    return order === "oldestFirst"
      ? dedupe([...current, ...latest], keyOf)
      : dedupe([...latest, ...current], keyOf);
  return dedupe(
    [...current.slice(0, at), ...latest, ...current.slice(at + latest.length)],
    keyOf,
  );
}
