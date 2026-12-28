// The in-memory data source behind the demo entry. It answers reads from
// the mock state and hands change notices to its listeners. Nothing here
// touches the network, so the demo cannot reach a host however it is used.
import type {
  EventResource,
  MeScope,
  OperationId,
} from "@agent-hud/protocol/workbench";
import { WorkbenchError } from "../api/errors.ts";
import type {
  Notice,
  NoticeListener,
  WorkbenchApi,
} from "../api/workbench-api.ts";
import type { Read, ReadOperation, Responses } from "../api/read.ts";
import { mockData } from "./data.ts";
import {
  advance,
  failureOfResponse,
  mockState,
  respond,
  revisionOf,
  type Auth,
  type MockState,
  type RawReply,
  type Target,
} from "./respond.ts";

const resources: EventResource[] = [
  "projects",
  "sessions",
  "history",
  "operations",
  "requests",
  "exchanges",
  "held",
  "capabilities",
  "agents",
];

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => clearTimeout(timer), {
      once: true,
    });
  });
}

/** What a test or the demo's own controls may do to the mock. */
export interface MockControl {
  readonly state: MockState;
  /** Every read asked, in order. */
  readonly reads: Read[];
  /** Changes data and tells every listener, as the host would. */
  touch(scope?: {
    resources?: EventResource[];
    sessionKey?: string;
    agentKey?: string;
  }): void;
  /** Delivers a notice exactly as given, for a stream that repeats or
   * reorders what it carries. */
  deliver(notice: Notice): void;
  set(options: {
    auth?: Auth;
    unimplemented?: Iterable<OperationId>;
    scopes?: MeScope[];
    resume?: boolean;
  }): void;
  /** Makes the next read of each operation answer with this status. */
  fail(status: number, ...operations: OperationId[]): void;
  /** Makes the next read of each target answer with this, exactly as
   * written: a body of null, an empty body, a page, a redirect, a 200 that
   * is not what the specification says. `"events"` is the stream. */
  answer(reply: RawReply, ...targets: Target[]): void;
  /** Makes each read of these operations take this long. */
  slow(ms: number, ...operations: ReadOperation[]): void;
  /** Makes each read that `when` accepts take this long. */
  slowWhere(ms: number, when: (read: Read) => boolean): void;
  /** Ends every listener's stream, as a dropped connection does. */
  drop(): void;
}

export function createMockApi(data = mockData()): {
  api: WorkbenchApi;
  control: MockControl;
} {
  const state = mockState(data);
  const reads: Read[] = [];
  const listeners = new Set<NoticeListener>();
  const delays: { when: (read: Read) => boolean; ms: number }[] = [];

  const api: WorkbenchApi = {
    async read<R extends Read>(read: R, signal?: AbortSignal) {
      reads.push(read);
      const delay = delays.find((entry) => entry.when(read))?.ms;
      if (delay) await pause(delay, signal);
      if (signal?.aborted) throw new WorkbenchError({ kind: "aborted" });
      const response = respond(state, read);
      if (response.status !== 200) {
        // The body may be null, or nothing at all.
        const body = response.body as
          { code?: string; correlationId?: string } | null | undefined;
        throw new WorkbenchError(
          failureOfResponse(response, read.operation),
          [body?.code, body?.correlationId].filter(Boolean).join(" · "),
        );
      }
      return response.body as Responses[R["operation"]];
    },
    events(since, listener, signal) {
      const close = () => listeners.delete(listener);
      signal.addEventListener("abort", close, { once: true });
      if (signal.aborted) return close();
      listeners.add(listener);
      listener.state("open");
      // This host keeps no backlog: a stream that asks to resume from
      // anything but the current revision is told to start over.
      if (since !== undefined && !state.resume && since !== revisionOf(state))
        listener.notice({
          type: "reset",
          revision: revisionOf(state),
          resources,
        });
    },
  };

  const control: MockControl = {
    state,
    reads,
    touch(scope = {}) {
      control.deliver({
        type: "revision",
        revision: advance(state),
        resources: scope.resources ?? resources,
        ...(scope.sessionKey ? { sessionKey: scope.sessionKey } : {}),
        ...(scope.agentKey ? { agentKey: scope.agentKey } : {}),
      });
    },
    deliver(notice) {
      for (const listener of listeners) listener.notice(notice);
    },
    set(options) {
      if (options.auth) {
        state.auth = options.auth;
        if (options.auth === "offline") control.drop();
      }
      if (options.unimplemented) {
        state.unimplemented.clear();
        for (const operation of options.unimplemented)
          state.unimplemented.add(operation);
      }
      if (options.scopes) state.data.me.scopes = options.scopes;
      if (options.resume !== undefined) state.resume = options.resume;
    },
    fail(status, ...operations) {
      for (const operation of operations) state.failures.set(operation, status);
    },
    answer(reply, ...targets) {
      for (const target of targets) state.replies.set(target, reply);
    },
    slow(ms, ...operations) {
      const names = new Set<ReadOperation>(operations);
      delays.push({ when: (read) => names.has(read.operation), ms });
      for (const operation of operations) state.slows.set(operation, ms);
    },
    slowWhere(ms, when) {
      delays.push({ when, ms });
    },
    drop() {
      const ended = [...listeners];
      listeners.clear();
      for (const listener of ended) listener.state("closed");
    },
  };
  return { api, control };
}
