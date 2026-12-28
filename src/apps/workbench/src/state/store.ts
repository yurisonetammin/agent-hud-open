// The workbench's state and all that changes it: the boot from /me, what is
// selected and what is loaded for it. What is loaded for the session in
// hand is inhand.ts; keeping it all current is sync.ts. The API and the
// timers are handed in, so a test runs it without a browser.
import type { Me, Scope, Session } from "@agent-hud/protocol/workbench";
import type { Failure } from "../api/errors.ts";
import type { WorkbenchApi } from "../api/workbench-api.ts";
import { PAGE, browserTimers, type Timers } from "./clock.ts";
import type { Host, Older } from "./inhand.ts";
import { InHand } from "./inhand.ts";
import { mergeMore } from "./merge.ts";
import {
  emptyView,
  initialState,
  type ResyncReason,
  type State,
  type Tab,
} from "./model.ts";
import { statusOf } from "./notices.ts";
import { Reader } from "./reader.ts";
import { Sync } from "./sync.ts";

export { PAGE };

const sessionKeyOf = (session: Session) => session.sessionKey;
const away = new Set<State["status"]>(["offline", "failed"]);

export class Store implements Host {
  private state: State = initialState();
  private readonly listeners = new Set<() => void>();
  readonly reader: Reader;
  private readonly sync: Sync;
  private readonly inHand: InHand;
  private readonly timers: Timers;
  private wanted: string | null = null;

  constructor(api: WorkbenchApi, timers: Timers = browserTimers) {
    this.timers = timers;
    this.reader = new Reader(api, {
      boot: (failure) => this.assign({ status: statusOf(failure), failure }),
      expelled: (kind) => this.expel(kind),
      offline: (failure) => this.assign({ status: "offline", failure }),
      recovered: () => {
        if (away.has(this.state.status))
          this.assign({ status: "ready", failure: null });
      },
    });
    this.inHand = new InHand(this);
    this.sync = new Sync(this, api, timers);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): State => this.state;

  /** The state now, for the parts that read it. */
  get current(): State {
    return this.state;
  }

  /** Replaces the state and tells the page. For the parts that write it. */
  set(change: (state: State) => State): void {
    this.state = change(this.state);
    for (const listener of this.listeners) listener();
  }

  private assign(patch: Partial<State>): void {
    this.set((s) => ({ ...s, ...patch }));
  }

  /** Whether the device's grant covers an operation's scope. */
  can = (scope: Scope): boolean => {
    const me = this.state.me;
    if (!me) return false;
    if (scope === "authenticated" || scope === "public" || scope === "pairing")
      return true;
    return (me.scopes as readonly string[]).includes(scope);
  };

  // ---- starting, losing and regaining access ---------------------------

  start = (): Promise<void> => {
    return this.boot();
  };

  /** Reads everything again from the start, after the host was away. */
  retry = (): Promise<void> => {
    return this.boot();
  };

  /** Stops reading and listening, for when the page goes away. */
  stop = (): void => {
    this.teardown();
    this.state = initialState();
  };

  private async boot(): Promise<void> {
    this.teardown();
    this.assign({ ...initialState(), status: "connecting" });
    const me = await this.reader.read("me", {}, "root", (value) =>
      this.assign({ me: value, status: "ready", failure: null }),
    );
    if (!me) return;
    await this.refreshAll();
    if (this.state.me === me) this.sync.listen();
  }

  private teardown(): void {
    this.sync.stop();
    this.reader.stop();
    this.wanted = null;
  }

  /** A 401 or 403 anywhere ends the device's access: everything read so far
   * leaves memory, the stream closes and nothing is asked again. */
  expel(kind: "unauthorized" | "forbidden"): void {
    this.teardown();
    this.assign({ ...initialState(), status: kind });
  }

  /** The host took the grant back: the same clearing, said its own way. */
  revoke(): void {
    this.teardown();
    this.assign({ ...initialState(), status: "revoked" });
  }

  /** A read could not reach the host; what was read stays on the page. */
  offline(failure: Failure): void {
    this.assign({ status: "offline", failure });
  }

  /** Never keep a previous grant when a new one cannot be verified. */
  invalidGrant(detail: string): void {
    this.teardown();
    this.assign({
      ...initialState(),
      status: "failed",
      failure: { kind: "malformed", operation: "me", detail },
    });
  }

  /** Publish a changed grant and an empty snapshot in one notification.
   * No response under the previous grant may merge into the new one. */
  restored(me: Me): boolean {
    const before = this.state.me;
    const changed =
      !before ||
      before.deviceId !== me.deviceId ||
      JSON.stringify(before.scopes) !== JSON.stringify(me.scopes) ||
      JSON.stringify(before.projects) !== JSON.stringify(me.projects);
    if (changed) {
      this.reader.stop();
      this.wanted = null;
    }
    this.assign({
      ...(changed ? initialState() : {}),
      status: "ready",
      failure: null,
      me,
    });
    return changed;
  }

  setConnection(connection: State["connection"]): void {
    this.assign({ connection });
  }

  dismissResync = (): void => {
    this.assign({ resync: { state: "none" } });
  };

  dismissNotice = (): void => {
    this.assign({ notice: null });
  };

  beginResync(reason: ResyncReason): void {
    this.assign({ resync: { state: "needed", reason } });
  }

  /** Says the resynchronizing is over once every read it needed is back. */
  endResync(reason: ResyncReason): void {
    const { resync, status } = this.state;
    if (resync.state === "needed" && status === "ready")
      this.assign({ resync: { state: "done", reason, at: this.timers.now() } });
  }

  // ---- reading -----------------------------------------------------------

  /** Whether the device has access: nothing is read once it has lost it. */
  private get granted(): boolean {
    return this.state.me !== null;
  }

  /** Reads everything the grant allows; with a session in hand, its pages
   * already loaded stay under what is read now. */
  refreshAll = (): Promise<unknown> => {
    if (!this.granted) return Promise.resolve();
    this.reader.begin("root");
    this.reader.begin("picked");
    const work: Promise<unknown>[] = [
      this.loadProjects(),
      this.loadOperations(),
      this.loadRequests(),
      this.loadHeld(),
      this.loadProject(),
    ];
    work.push(...this.inHand.load(true));
    return Promise.all(work);
  };

  /** Reads the named lists again: projects, sessions, agents, requests, held. */
  refreshLists = (names: string[]): Promise<unknown> => {
    if (!this.granted) return Promise.resolve();
    const work: Promise<unknown>[] = [];
    if (names.includes("projects")) work.push(this.loadProjects());
    if (names.includes("sessions")) work.push(this.loadProject());
    if (names.includes("agents")) work.push(this.loadAgents());
    if (names.includes("operations")) work.push(this.loadOperations());
    if (names.includes("requests")) work.push(this.loadRequests());
    if (names.includes("held")) work.push(this.loadHeld());
    return Promise.all(work);
  };

  /** Reads the parts of the session in hand that a notice said changed. */
  refreshSession = (
    resources: Set<string>,
    myAgent: boolean,
  ): Promise<unknown> => {
    return this.granted
      ? this.inHand.refresh(resources, myAgent)
      : Promise.resolve();
  };

  /** Reads the page before the oldest one in hand. */
  older = (kind: Older): Promise<void> => {
    return this.granted ? this.inHand.older(kind) : Promise.resolve();
  };

  // ---- the lists --------------------------------------------------------

  private async loadProjects(): Promise<void> {
    if (!this.can("list")) return;
    const page = await this.reader.read(
      "projects",
      {},
      "root",
      (value) =>
        this.assign({
          projects: value.items.filter((project) =>
            this.state.me?.projects.includes(project.projectId),
          ),
        }),
      (load) => this.assign({ projectsLoad: load }),
    );
    const { selection, projects } = this.state;
    if (!page || !this.granted) return;
    if (selection.projectId === null && projects[0])
      this.openProject(projects[0].projectId);
    // The first page of every other project too, so a row anywhere that
    // names a session is shown under its title and opens through its
    // project. The selected one is read by loadProject.
    const selected = this.state.selection.projectId;
    await Promise.all(
      projects
        .filter((project) => project.projectId !== selected)
        .map((project) => this.loadSessions(project.projectId)),
    );
  }

  /** The sessions and agents of the selected project. */
  private async loadProject(): Promise<void> {
    const projectId = this.state.selection.projectId;
    if (
      !projectId ||
      !this.can("list") ||
      !this.state.me?.projects.includes(projectId)
    )
      return;
    this.resolveWanted();
    await Promise.all([this.loadSessions(projectId), this.loadAgents()]);
  }

  private loadSessions(projectId: string): Promise<unknown> {
    return this.reader.read(
      "sessions",
      { projectId, limit: PAGE },
      "root",
      (value) => {
        this.assign({
          sessions: { ...this.state.sessions, [projectId]: value.items },
          sessionsNext: { ...this.state.sessionsNext, [projectId]: value.next },
        });
        this.resolveWanted();
      },
      (load) =>
        this.assign({
          sessionsLoad: { ...this.state.sessionsLoad, [projectId]: load },
        }),
    );
  }

  private loadAgents(): Promise<unknown> {
    if (!this.can("list")) return Promise.resolve();
    return this.reader.read(
      "agents",
      { projectId: this.state.selection.projectId ?? undefined },
      "root",
      (value) => this.assign({ agents: value.items }),
      (load) => this.assign({ agentsLoad: load }),
    );
  }

  /** The device's operations as a whole: the ones naming no session it
   * can see are shown apart from any session's. */
  private loadOperations(): Promise<unknown> {
    return this.reader.read(
      "operations",
      {},
      "root",
      (value) => this.assign({ operations: value.items }),
      (load) => this.assign({ operationsLoad: load }),
    );
  }

  private loadRequests(): Promise<unknown> {
    return this.can("decide")
      ? this.reader.read(
          "requests",
          {},
          "root",
          (value) => this.assign({ requests: value.items }),
          (load) => this.assign({ requestsLoad: load }),
        )
      : Promise.resolve();
  }

  private loadHeld(): Promise<unknown> {
    return this.can("held")
      ? this.reader.read(
          "held",
          {},
          "root",
          (value) => this.assign({ held: value.items }),
          (load) => this.assign({ heldLoad: load }),
        )
      : Promise.resolve();
  }

  /** Reads the next page of the selected project's session list. */
  moreSessions = (): Promise<unknown> => {
    const projectId = this.state.selection.projectId;
    const cursor = this.state.sessionsNext[projectId ?? ""];
    if (!this.granted || !projectId || !cursor) return Promise.resolve();
    return this.reader.read(
      "sessions",
      { projectId, cursor, limit: PAGE },
      "root",
      (value) =>
        this.assign({
          sessions: {
            ...this.state.sessions,
            [projectId]: mergeMore(
              this.state.sessions[projectId] ?? [],
              value.items,
              sessionKeyOf,
            ),
          },
          sessionsNext: { ...this.state.sessionsNext, [projectId]: value.next },
        }),
    );
  };

  // ---- selection --------------------------------------------------------

  selectProject = (projectId: string | null): void => {
    this.wanted = null;
    this.openProject(projectId);
  };

  private openProject(projectId: string | null): void {
    if (
      projectId &&
      (!this.can("list") || !this.state.me?.projects.includes(projectId))
    )
      return;
    this.assign({
      selection: { ...this.state.selection, projectId, sessionKey: null },
      session: null,
      notice: null,
      focusMiss: null,
    });
    this.reader.begin("picked");
    if (this.granted) void this.loadProject();
  }

  selectAgent = (agentKey: string | null): void => {
    this.assign({ selection: { ...this.state.selection, agentKey } });
  };

  selectTab = (tab: Tab): void => {
    this.assign({ selection: { ...this.state.selection, tab } });
  };

  selectSession = (sessionKey: string | null): void => {
    if (sessionKey && !this.can("list")) return;
    this.assign({
      selection: { ...this.state.selection, sessionKey },
      session: sessionKey
        ? emptyView(sessionKey, this.agentKeyOf(sessionKey))
        : null,
      notice: null,
      focusMiss: null,
    });
    if (sessionKey && this.granted) void Promise.all(this.inHand.load(false));
  };

  /** Opens the session a row refers to, through its project. A session the
   * lists in hand do not have is looked for through the other projects
   * before the row is reported as naming one this browser cannot see. */
  focus = (sessionKey: string): void => {
    const found = this.locate(sessionKey);
    this.wanted = null;
    if (!this.granted) return;
    if (!found) {
      void this.hunt(sessionKey);
      return;
    }
    if (found.projectId === this.state.selection.projectId)
      this.selectSession(sessionKey);
    else {
      this.wanted = sessionKey;
      this.openProject(found.projectId);
    }
  };

  private async hunt(sessionKey: string): Promise<void> {
    this.wanted = sessionKey;
    for (const project of this.state.projects) {
      if (this.wanted !== sessionKey || !this.granted) return;
      if (!this.state.sessions[project.projectId])
        await this.loadSessions(project.projectId);
    }
    if (this.wanted !== sessionKey || !this.granted) return;
    this.wanted = null;
    this.assign({ focusMiss: sessionKey });
  }

  clearFocusMiss = (): void => {
    this.assign({ focusMiss: null });
  };

  private locate(
    sessionKey: string,
  ): { session: Session; projectId: string } | null {
    for (const [projectId, sessions] of Object.entries(this.state.sessions)) {
      const session = sessions.find((entry) => entry.sessionKey === sessionKey);
      if (session) return { session, projectId };
    }
    return null;
  }

  private agentKeyOf(sessionKey: string): string | undefined {
    return this.locate(sessionKey)?.session.agentKey;
  }

  /** Opens the session a row asked for once a list has it, through its
   * project when that is not the one selected. */
  private resolveWanted(): void {
    const found = this.wanted ? this.locate(this.wanted) : null;
    if (!found) return;
    const key = found.session.sessionKey;
    this.wanted = null;
    if (found.projectId === this.state.selection.projectId)
      this.selectSession(key);
    else this.focus(key);
  }
}
