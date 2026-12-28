// /events over fetch, read as a stream: change notices only, never data.
// It is a fetch and not an EventSource so that the stream is asked for
// exactly as every other read is: same-origin only, a redirect refused. An
// EventSource follows a redirect wherever the host sends it, and would
// take another server's notices for the host's.
import {
  workbenchBasePath,
  workbenchOperations,
} from "@agent-hud/protocol/workbench";
import type { Notice, NoticeListener } from "./workbench-api.ts";

export const eventsPath = workbenchBasePath + workbenchOperations.events.path;

export const eventsUrl = (since: string | undefined) =>
  since === undefined
    ? eventsPath
    : `${eventsPath}?since=${encodeURIComponent(since)}`;

const types = new Set(["revision", "reset", "revoked"]);

/** The notice in a stream message, or null for anything else: a heartbeat
 * comment, a malformed line or a type this client does not know. An unknown
 * notice is ignored rather than guessed at. */
export function parseNotice(data: string): Notice | null {
  try {
    const value = JSON.parse(data) as Record<string, unknown>;
    if (!types.has(String(value.type))) return null;
    if (typeof value.revision !== "string" || !Array.isArray(value.resources))
      return null;
    return {
      type: value.type as Notice["type"],
      revision: value.revision,
      resources: value.resources.filter(
        (resource): resource is string => typeof resource === "string",
      ) as Notice["resources"],
      ...(typeof value.sessionKey === "string"
        ? { sessionKey: value.sessionKey }
        : {}),
      ...(typeof value.agentKey === "string"
        ? { agentKey: value.agentKey }
        : {}),
    };
  } catch {
    return null;
  }
}

/** An event ends at a blank line, with either line ending. */
const blank = /\r?\n\r?\n/;

/** Hands the listener every notice complete in `buffer`, and returns what
 * is left of it: the event still on its way. A line starting with a colon
 * is the host's heartbeat and is skipped; `retry:` is the EventSource's and
 * means nothing here, where the waiting is the store's. */
export function drain(buffer: string, listener: NoticeListener): string {
  for (;;) {
    const end = blank.exec(buffer);
    if (!end) return buffer;
    const event = buffer.slice(0, end.index);
    buffer = buffer.slice(end.index + end[0].length);
    const data: string[] = [];
    let id: string | undefined;
    for (const line of event.split(/\r?\n/)) {
      if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
      else if (line.startsWith("id:")) id = line.slice(3).trim();
    }
    if (data.length === 0) continue;
    const notice = parseNotice(data.join("\n"));
    if (notice) listener.notice(id ? { ...notice, id } : notice);
  }
}

/** A denied stream ends access immediately. A dropped stream can reconnect.
 * A subscription the store cancelled no longer reports any state. */
export async function streamNotices(
  fetcher: typeof fetch,
  since: string | undefined,
  listener: NoticeListener,
  signal: AbortSignal,
): Promise<void> {
  try {
    const response = await fetcher(eventsUrl(since), {
      method: "GET",
      credentials: "same-origin",
      mode: "same-origin",
      redirect: "error",
      cache: "no-store",
      headers: { Accept: "text/event-stream" },
      signal,
    });
    const type = response.headers
      .get("content-type")
      ?.split(";", 1)[0]
      .trim()
      .toLowerCase();
    if (
      signal.aborted ||
      !response.ok ||
      !response.body ||
      type !== "text/event-stream"
    ) {
      void response.body?.cancel().catch(() => {});
      if (signal.aborted) return;
      if (response.status === 401) listener.state("unauthorized");
      else if (response.status === 403) listener.state("forbidden");
      else listener.state("closed");
      return;
    }
    listener.state("open");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (signal.aborted) return;
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = drain(buffer, listener);
    }
    listener.state("closed");
  } catch {
    if (!signal.aborted) listener.state("closed");
  }
}
