// Why a read failed, in the terms the pages can explain: the device is not
// authorized, the host is not there, the host has not implemented the route,
// or the object is not visible. The status alone cannot tell the last two
// apart, so a missing object is only "not found" on a route that names one.
import type { OperationId } from "@agent-hud/protocol/workbench";

export type Failure =
  | { kind: "unauthorized" }
  | { kind: "forbidden" }
  | { kind: "offline" }
  | { kind: "unimplemented"; operation: OperationId }
  /** A 200 whose body is not what the specification says it is. */
  | { kind: "malformed"; operation: OperationId; detail: string }
  | { kind: "notFound" }
  | { kind: "gone" }
  | { kind: "busy"; retryAfterMs?: number }
  | { kind: "invalid" }
  | { kind: "error"; status: number }
  | { kind: "aborted" };

export class WorkbenchError extends Error {
  readonly failure: Failure;
  /** The host's correlation id for the failed request, when it sent one. */
  readonly correlationId: string | undefined;

  constructor(
    failure: Failure,
    message: string = failure.kind,
    correlationId?: string,
  ) {
    super(message);
    this.name = "WorkbenchError";
    this.failure = failure;
    this.correlationId = correlationId;
  }
}

/** Routes that name a collection: a 404 on one of these means the host has
 * no such route, since there is no single object to be invisible. */
const collections = new Set<string>([
  "me",
  "projects",
  "sessions",
  "startOffers",
  "operations",
  "requests",
  "exchanges",
  "events",
  "held",
  "agents",
]);

export function failureOf(error: unknown): Failure {
  if (error instanceof WorkbenchError) return error.failure;
  if ((error as { name?: string } | null)?.name === "AbortError")
    return { kind: "aborted" };
  return { kind: "offline" };
}

export const aborted = (error: unknown) => failureOf(error).kind === "aborted";

/** The failure an HTTP status stands for. `retryAfterMs` comes from the
 * response's Retry-After header or error body. */
export function failureFromStatus(
  status: number,
  operation: OperationId,
  retryAfterMs?: number,
): Failure {
  if (status === 401) return { kind: "unauthorized" };
  if (status === 403) return { kind: "forbidden" };
  if (status === 410) return { kind: "gone" };
  if (status === 405 || status === 501)
    return { kind: "unimplemented", operation };
  if (status === 404)
    return collections.has(operation)
      ? { kind: "unimplemented", operation }
      : { kind: "notFound" };
  if (status === 429 || status === 503) return { kind: "busy", retryAfterMs };
  if (status >= 400 && status < 500) return { kind: "invalid" };
  return { kind: "error", status };
}

/** A failure that ends the device's access, wherever it is met. */
export const isExpulsion = (failure: Failure) =>
  failure.kind === "unauthorized" || failure.kind === "forbidden";
