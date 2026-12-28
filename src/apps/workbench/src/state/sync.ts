// Keeping the state current: the stream of change notices, what each one
// asks to read again, and what to do when the stream ends. Notices that
// arrive together are read for once, shortly, so a burst of them is one
// round of reads. The clock and the API are the store's.
import { failureOf, isExpulsion } from "../api/errors.ts";
import { malformed } from "../api/shape.ts";
import type {
  Notice,
  StreamState,
  WorkbenchApi,
} from "../api/workbench-api.ts";
import { timings, type Timers } from "./clock.ts";
import type { ResyncReason } from "./model.ts";
import { backoff, identityOf } from "./notices.ts";
import type { Store } from "./store.ts";

interface Target {
  sessionKey?: string;
  agentKey?: string;
}

interface Pending {
  resources: Set<string>;
  targets: Target[];
  timer: unknown;
}

const listNames = [
  "projects",
  "sessions",
  "agents",
  "operations",
  "requests",
  "held",
];

export class Sync {
  private readonly store: Store;
  private readonly api: WorkbenchApi;
  private readonly timers: Timers;
  private stream: AbortController | null = null;
  private lastRevision: string | null = null;
  private readonly seen = new Set<string>();
  private pending: Pending | null = null;
  private retry: unknown = null;
  private poll: unknown = null;
  private attempts = 0;

  constructor(store: Store, api: WorkbenchApi, timers: Timers) {
    this.store = store;
    this.api = api;
    this.timers = timers;
  }

  /** Listens from revision `since`, or from now when there is none. */
  listen(since?: string): void {
    this.stop();
    const stream = new AbortController();
    this.stream = stream;
    this.store.setConnection("idle");
    let closed = false;
    this.api.events(
      since,
      {
        notice: (notice) => {
          if (!closed && this.stream === stream) this.receive(notice);
        },
        state: (state) => {
          if (closed || this.stream !== stream) return;
          closed = state !== "open";
          this.streamState(state);
        },
      },
      stream.signal,
    );
  }

  stop(): void {
    this.quiet();
    this.timers.clearTimeout(this.retry);
    this.timers.clearTimeout(this.poll);
    this.retry = this.poll = null;
    if (this.pending) this.timers.clearTimeout(this.pending.timer);
    this.pending = null;
    this.lastRevision = null;
    this.seen.clear();
    this.attempts = 0;
  }

  /** Ends the stream, if there is one. */
  private quiet(): void {
    const stream = this.stream;
    this.stream = null;
    stream?.abort();
  }

  private receive(notice: Notice): void {
    // Nothing is done with a notice once the access has ended, even one
    // already on its way from a stream that is being closed.
    if (this.stream === null) return;
    if (notice.type === "revoked") {
      this.store.revoke();
      return;
    }
    // A notice met before is read for once, whatever brought it again.
    const identity = identityOf(notice);
    if (this.seen.has(identity)) return;
    if (this.seen.size > 1000) this.seen.clear();
    this.seen.add(identity);
    if (notice.type === "reset") {
      void this.resync("reset");
      return;
    }
    if (notice.revision === this.lastRevision) return;
    this.lastRevision = notice.revision;
    if (!this.pending)
      this.pending = {
        resources: new Set(),
        targets: [],
        timer: this.timers.setTimeout(() => this.flush(), timings.debounce),
      };
    for (const resource of notice.resources)
      this.pending.resources.add(resource);
    this.pending.targets.push({
      sessionKey: notice.sessionKey,
      agentKey: notice.agentKey,
    });
  }

  private flush(): void {
    const pending = this.pending;
    this.pending = null;
    if (!pending || this.stream === null) return;
    const resources = pending.resources;
    void this.store.refreshLists(
      listNames.filter((name) => resources.has(name)),
    );
    const view = this.store.current.session;
    if (!view) return;
    // A notice for another session is not this page's; so a notice for
    // another Agent, except for its capabilities, which it names itself.
    const mine = pending.targets.some(
      (t) => !t.sessionKey || t.sessionKey === view.sessionKey,
    );
    const myAgent = pending.targets.some(
      (t) => !t.agentKey || t.agentKey === view.agentKey,
    );
    const inHand = new Set(
      [...resources].filter((name) => mine || name === "capabilities"),
    );
    void this.store.refreshSession(inHand, myAgent);
  }

  private streamState(state: StreamState): void {
    if (state === "unauthorized" || state === "forbidden") {
      this.store.expel(state);
      return;
    }
    if (state === "open") {
      this.attempts = 0;
      this.timers.clearTimeout(this.retry);
      this.timers.clearTimeout(this.poll);
      this.retry = this.poll = null;
      this.store.setConnection("open");
      return;
    }
    // The stream is over, cut or refused. The access is asked about in a
    // moment; each try then waits twice as long as the one before. Until
    // the first answer the page says it is reconnecting, so a stream that
    // comes straight back is no alarm.
    this.timers.clearTimeout(this.retry);
    this.retry = this.timers.setTimeout(
      () => void this.reconnect(),
      backoff(this.attempts, timings.maxBackoff),
    );
    this.attempts += 1;
    this.store.setConnection(this.attempts === 1 ? "reconnecting" : "closed");
  }

  /** Asks /me what became of the access, then either reports its loss or
   * listens again, from the last revision when there is one and from the
   * start otherwise. */
  private async reconnect(): Promise<void> {
    const stream = this.stream;
    if (!stream) return;
    let me;
    try {
      me = await this.api.read(
        { operation: "me", parameters: {} },
        stream.signal,
      );
    } catch (error) {
      if (this.stream !== stream) return;
      const failure = failureOf(error);
      if (isExpulsion(failure)) return this.store.expel(failure.kind);
      this.store.offline(failure);
      this.streamState("closed");
      return;
    }
    if (this.stream !== stream) return;
    const wrong = malformed("me", me);
    if (wrong) return this.store.invalidGrant(wrong);
    const grantChanged = this.store.restored(me);
    const since = grantChanged ? undefined : (this.lastRevision ?? undefined);
    this.listen(since);
    // With no stream to tell of changes, read everything again until one
    // is back.
    if (!this.stream || !this.store.current.me) return;
    if (this.store.current.connection !== "open") this.pollUntilOpen();
    if (grantChanged) void this.resync("grant");
    else void this.resync("reconnect");
  }

  private pollUntilOpen(): void {
    const stream = this.stream;
    this.timers.clearTimeout(this.poll);
    this.poll = this.timers.setTimeout(() => {
      if (this.stream !== stream) return;
      void this.store.refreshAll().finally(() => {
        if (this.stream === stream && this.store.current.connection !== "open")
          this.pollUntilOpen();
      });
    }, timings.poll);
  }

  /** Reads everything the grant allows again, and says so: the page shows
   * that it is resynchronizing and when it has. */
  private async resync(reason: ResyncReason): Promise<void> {
    this.store.beginResync(reason);
    await this.store.refreshAll();
    this.store.endResync(reason);
  }
}
