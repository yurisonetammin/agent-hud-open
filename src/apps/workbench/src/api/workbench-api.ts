// The one interface the pages read the workbench through. It is read-only
// by construction: `read` takes a `Read`, which only names GET operations,
// and `events` only listens. Nothing here can send, decide or cancel.
import type { Event } from "@agent-hud/protocol/workbench";
import type { Read, Responses } from "./read.ts";

/** A change notice from /events. `id` is the stream's event id, the
 * revision, when the host sends one. */
export type Notice = Event & { id?: string };

/** Only a transport failure or an ordinary end can be retried. */
export type StreamState = "open" | "closed" | "unauthorized" | "forbidden";

export interface NoticeListener {
  notice(notice: Notice): void;
  state(state: StreamState): void;
}

export interface WorkbenchApi {
  /** Reads one resource, rejecting with a WorkbenchError when it fails. A
   * read aborted through `signal` rejects with an "aborted" failure. */
  read<R extends Read>(
    request: R,
    signal?: AbortSignal,
  ): Promise<Responses[R["operation"]]>;
  /** Listens to change notices, from revision `since` when given. The host
   * reports a gap or a changed grant as a reset or revoked notice. */
  events(
    since: string | undefined,
    listener: NoticeListener,
    signal: AbortSignal,
  ): void;
}
