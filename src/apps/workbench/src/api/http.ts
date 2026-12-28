// The same-origin HTTP data source. It requests the generated paths as
// relative addresses and nothing else: there is no base URL to configure, no
// proxy, no token to forward and no environment variable to read, so this
// client cannot be pointed anywhere but the host that served the page.
import type {
  Error as ErrorBody,
  OperationId,
} from "@agent-hud/protocol/workbench";
import { workbenchBasePath } from "@agent-hud/protocol/workbench";
import { failureFromStatus, WorkbenchError } from "./errors.ts";
import { streamNotices } from "./events.ts";
import type { Read, Responses } from "./read.ts";
import { locate } from "./read.ts";
import type { NoticeListener, WorkbenchApi } from "./workbench-api.ts";

export interface Transport {
  fetch?: typeof fetch;
}

function retryAfter(
  response: Response,
  body: Partial<ErrorBody>,
): number | undefined {
  const header = response.headers.get("Retry-After");
  const seconds = header === null ? NaN : Number(header);
  if (!Number.isNaN(seconds)) return seconds * 1000;
  return typeof body.retryAfterMs === "number" ? body.retryAfterMs : undefined;
}

/** The structured error of a failed response, with its correlation id kept
 * for the page to show. */
export async function responseFailure(
  response: Response,
  operation: OperationId,
): Promise<WorkbenchError> {
  let body: Partial<ErrorBody> = {};
  try {
    const parsed: unknown = await response.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      body = parsed as Partial<ErrorBody>;
  } catch {
    // Not JSON: the status is all the host said.
  }
  const failure = failureFromStatus(
    response.status,
    operation,
    retryAfter(response, body),
  );
  const text = typeof body.message === "string" ? body.message : failure.kind;
  const correlationId =
    typeof body.correlationId === "string" ? body.correlationId : undefined;
  return new WorkbenchError(
    failure,
    [text, typeof body.code === "string" ? body.code : ""]
      .filter(Boolean)
      .join(" · "),
    correlationId,
  );
}

export function createHttpApi(transport: Transport = {}): WorkbenchApi {
  const request =
    transport.fetch ??
    ((input: string | URL | Request, init?: RequestInit) =>
      globalThis.fetch(input, init));
  return {
    async read<R extends Read>(read: R, signal?: AbortSignal) {
      const { method, path, query } = locate(read);
      if (method !== "GET")
        // Unreachable through `Read`; kept so nothing can widen it by hand.
        throw new WorkbenchError(
          { kind: "invalid" },
          `${read.operation} is not a read`,
        );
      // A read asked for under a signal already aborted is not sent at all.
      if (signal?.aborted) throw new WorkbenchError({ kind: "aborted" });
      let response: Response;
      try {
        response = await request(workbenchBasePath + path + query, {
          method: "GET",
          credentials: "same-origin",
          mode: "same-origin",
          redirect: "error",
          cache: "no-store",
          headers: { Accept: "application/json" },
          signal,
        });
      } catch (error) {
        if (signal?.aborted) throw new WorkbenchError({ kind: "aborted" });
        throw new WorkbenchError({ kind: "offline" }, String(error));
      }
      if (signal?.aborted) throw new WorkbenchError({ kind: "aborted" });
      if (!response.ok) throw await responseFailure(response, read.operation);
      try {
        return (await response.json()) as Responses[R["operation"]];
      } catch {
        // A page served in place of data means the route is not there.
        throw new WorkbenchError(
          { kind: "unimplemented", operation: read.operation },
          "the response was not JSON",
        );
      }
    },
    events(since, listener: NoticeListener, signal: AbortSignal) {
      void streamNotices(request, since, listener, signal);
    },
  };
}
