// What a change notice means to the store, as plain functions: whether two
// notices are the same one, and which status a failure leaves the page in.
import type { Failure } from "../api/errors.ts";
import type { Notice } from "../api/workbench-api.ts";
import type { Status } from "./model.ts";

/** What makes two notices the same: the stream's id when it sends one, else
 * everything the notice says. A host that repeats a notice is read once. */
export function identityOf(notice: Notice): string {
  if (notice.id !== undefined) return `${notice.type}:${notice.id}`;
  return [
    notice.type,
    notice.revision,
    notice.resources.join(","),
    notice.sessionKey ?? "",
    notice.agentKey ?? "",
  ].join("|");
}

/** The status the workbench is left in when /me itself fails. */
export function statusOf(failure: Failure): Status {
  switch (failure.kind) {
    case "unauthorized":
    case "forbidden":
    case "offline":
    case "unimplemented":
      return failure.kind;
    default:
      return "failed";
  }
}

/** How long to wait before the next try, doubling from a second up to
 * `limit`: the first tries come quickly, then it settles. */
export function backoff(attempts: number, limit: number): number {
  return Math.min(limit, 1000 * 2 ** Math.max(0, attempts));
}
