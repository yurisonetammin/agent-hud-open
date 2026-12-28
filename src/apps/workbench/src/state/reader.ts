// Reading with an abort scope. There are two: the lists' and the session's,
// so choosing a session never cancels a list on its way. A result that
// comes back after its scope was replaced is dropped, an answer the
// specification does not allow is refused rather than drawn, and a 401 or
// 403 anywhere is reported at once, since it ends the device's access.
import type { WorkbenchApi } from "../api/workbench-api.ts";
import { failureOf, isExpulsion, type Failure } from "../api/errors.ts";
import { malformed } from "../api/shape.ts";
import type {
  Read,
  ReadOperation,
  ReadParameters,
  Responses,
} from "../api/read.ts";
import type { Load } from "./model.ts";

export interface Outcome {
  /** /me failed, which decides the page's status. */
  boot(failure: Failure): void;
  /** Access ended: everything read leaves memory. */
  expelled(kind: "unauthorized" | "forbidden"): void;
  /** A read could not reach the host. */
  offline(failure: Failure): void;
  /** A read succeeded after the host had been away. */
  recovered(): void;
}

export type Kind = "root" | "picked";

export class Reader {
  private root = new AbortController();
  private picked = new AbortController();
  private readonly api: WorkbenchApi;
  private readonly on: Outcome;

  constructor(api: WorkbenchApi, on: Outcome) {
    this.api = api;
    this.on = on;
  }

  /** Replaces a scope: what was reading under the old one is dropped. */
  begin(kind: Kind): void {
    this[kind].abort();
    this[kind] = new AbortController();
  }

  stop(): void {
    this.begin("root");
    this.begin("picked");
  }

  /** Reads under a scope; `apply` runs only while that scope is current. */
  async read<O extends ReadOperation>(
    operation: O,
    parameters: ReadParameters[O],
    kind: Kind,
    apply: (value: Responses[O]) => void,
    mark: (load: Load) => void = () => {},
  ): Promise<Responses[O] | undefined> {
    const scope = this[kind];
    mark({ status: "loading" });
    try {
      const value = (await this.api.read(
        { operation, parameters } as Read,
        scope.signal,
      )) as Responses[O];
      // Late: the scope was replaced while this was on its way.
      if (this[kind] !== scope) return undefined;
      const wrong = malformed(operation, value);
      if (wrong)
        return this.refuse(
          operation,
          { kind: "malformed", operation, detail: wrong },
          mark,
        );
      apply(value);
      mark({ status: "ready" });
      if (operation !== "me") this.on.recovered();
      return value;
    } catch (error) {
      const failure = failureOf(error);
      if (this[kind] !== scope || failure.kind === "aborted") return undefined;
      return this.refuse(operation, failure, mark);
    }
  }

  /** Reports a read that did not give an answer: access ended at once,
   * a boot decided by it, and the part marked as failed. */
  private refuse(
    operation: ReadOperation,
    failure: Failure,
    mark: (load: Load) => void,
  ): undefined {
    if (isExpulsion(failure)) {
      this.on.expelled(failure.kind);
      return undefined;
    }
    if (operation === "me") this.on.boot(failure);
    else if (failure.kind === "offline") this.on.offline(failure);
    mark({ status: "failed", failure });
    return undefined;
  }
}
