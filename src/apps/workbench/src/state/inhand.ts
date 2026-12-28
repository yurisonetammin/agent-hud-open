// What is loaded for the session in hand: its title, transcript, operations,
// exchanges and Agent capabilities, each on its own so a slow transcript
// never holds back the title, and the pages that come before those loaded.
import type {
  AgentHealth,
  Exchange,
  Receipt,
  Scope,
  Item,
} from "@agent-hud/protocol/workbench";
import type { Page } from "../api/read.ts";
import { PAGE } from "./clock.ts";
import { mergeLatest, mergeMore, mergeOlder } from "./merge.ts";
import { ready, type Load, type SessionView, type State } from "./model.ts";
import type { Reader } from "./reader.ts";

export type List = "operations" | "exchanges";
export type Older = "history" | List;
export type Patch = (change: Partial<SessionView>) => void;
type Field =
  | "detailLoad"
  | "historyLoad"
  | "operationsLoad"
  | "exchangesLoad"
  | "capabilitiesLoad"
  | "healthLoad";

const itemId = (item: Item) => item.itemId;
type Row = Exchange | Receipt;
const rowKey: Record<List, (row: Row) => string> = {
  operations: (row) => (row as Receipt).operationId,
  exchanges: (row) => (row as Exchange).exchangeId,
};
const lists: readonly List[] = ["operations", "exchanges"];

/** What the part needs from the whole state. */
export interface Host {
  readonly reader: Reader;
  readonly current: State;
  set(change: (state: State) => State): void;
  can(scope: Scope): boolean;
}

export class InHand {
  private readonly host: Host;

  constructor(host: Host) {
    this.host = host;
  }

  /** Writes into the session in hand, for as long as it is the one in hand. */
  patcher(sessionKey: string): Patch {
    return (change) =>
      this.host.set((s) =>
        s.session && s.session.sessionKey === sessionKey
          ? { ...s, session: { ...s.session, ...change } }
          : s,
      );
  }

  /** Loads every part of the session in hand; with `refresh` the pages
   * already loaded stay under what is read now. */
  load(refresh: boolean): Promise<unknown>[] {
    const view = this.host.current.session;
    if (!view) return [];
    if (!refresh) this.host.reader.begin("picked");
    const { sessionKey, agentKey } = view;
    const patch = this.patcher(sessionKey);
    const mark = (field: Field) => (load: Load) =>
      patch({ [field]: load } as Partial<SessionView>);
    const join = (name: List, rows: Row[]) =>
      refresh
        ? mergeLatest<Row>(
            this.host.current.session?.[name] ?? [],
            rows,
            rowKey[name],
            "newestFirst",
          )
        : rows;
    const work: Promise<unknown>[] = [
      this.host.reader.read(
        "session",
        { sessionKey },
        "picked",
        (detail) => patch({ detail }),
        mark("detailLoad"),
      ),
      this.readList(
        "operations",
        { sessionKey, limit: PAGE },
        (rows, next) =>
          patch({
            operations: join("operations", rows) as Receipt[],
            operationsNext: next,
          }),
        mark("operationsLoad"),
      ),
    ];
    if (this.host.can("read"))
      work.push(
        this.host.reader.read(
          "history",
          { sessionKey, limit: PAGE },
          "picked",
          (value) =>
            patch({
              history: refresh
                ? mergeLatest(
                    this.host.current.session?.history ?? [],
                    value.items,
                    itemId,
                    "oldestFirst",
                  )
                : value.items,
              historyNext: value.before,
              availability: value.availability,
            }),
          mark("historyLoad"),
        ),
      );
    if (this.host.can("exchanges"))
      work.push(
        this.readList(
          "exchanges",
          { sessionKey, limit: PAGE },
          (rows, next) =>
            patch({
              exchanges: join("exchanges", rows) as Exchange[],
              exchangesNext: next,
            }),
          mark("exchangesLoad"),
        ),
      );
    if (agentKey) {
      work.push(
        this.readCapabilities(
          patch,
          sessionKey,
          agentKey,
          mark("capabilitiesLoad"),
        ),
      );
      work.push(this.readHealth(patch, agentKey, mark("healthLoad")));
    }
    return work;
  }

  /** Reads the parts that a notice said changed, and says how each went:
   * a part that was refused is known as refused until it is read again. */
  refresh(resources: Set<string>, myAgent: boolean): Promise<unknown> {
    const view = this.host.current.session;
    if (!view) return Promise.resolve();
    const { sessionKey, agentKey } = view;
    const patch = this.patcher(sessionKey);
    const mark = (field: Field) => (load: Load) =>
      patch({ [field]: load } as Partial<SessionView>);
    const work: Promise<unknown>[] = [];
    // The session's own row changed: its title and state come again too.
    if (resources.has("sessions"))
      work.push(
        this.host.reader.read(
          "session",
          { sessionKey },
          "picked",
          (detail) => patch({ detail }),
          mark("detailLoad"),
        ),
      );
    if (resources.has("history") && this.host.can("read"))
      work.push(
        this.host.reader.read(
          "history",
          { sessionKey, limit: PAGE },
          "picked",
          (value) =>
            patch({
              history: mergeLatest(
                this.host.current.session?.history ?? [],
                value.items,
                itemId,
                "oldestFirst",
              ),
              availability: value.availability,
            }),
          mark("historyLoad"),
        ),
      );
    for (const name of lists)
      if (
        resources.has(name) &&
        (name !== "exchanges" || this.host.can("exchanges"))
      )
        work.push(
          this.readList(
            name,
            { sessionKey, limit: PAGE },
            (rows) =>
              patch({
                [name]: mergeLatest<Row>(
                  this.host.current.session?.[name] ?? [],
                  rows,
                  rowKey[name],
                  "newestFirst",
                ),
              } as Partial<SessionView>),
            mark(`${name}Load`),
          ),
        );
    if (
      (resources.has("capabilities") || resources.has("agents")) &&
      myAgent &&
      agentKey
    ) {
      work.push(
        this.readCapabilities(
          patch,
          sessionKey,
          agentKey,
          mark("capabilitiesLoad"),
        ),
      );
      work.push(this.readHealth(patch, agentKey, mark("healthLoad")));
    }
    return Promise.all(work);
  }

  private readList(
    name: List,
    parameters: Page & { sessionKey: string },
    apply: (rows: Row[], next: string | undefined) => void,
    mark?: (load: Load) => void,
  ): Promise<unknown> {
    return this.host.reader.read(
      name,
      parameters,
      "picked",
      (value) => apply(value.items as Row[], value.next),
      mark,
    );
  }

  private readCapabilities(
    patch: Patch,
    sessionKey: string,
    agentKey: string,
    mark?: (load: Load) => void,
  ): Promise<unknown> {
    return this.host.reader.read(
      "agentCapabilities",
      {
        agentKey,
        projectId: this.host.current.selection.projectId ?? undefined,
        sessionKey,
      },
      "picked",
      (capabilities) => patch({ capabilities }),
      mark,
    );
  }

  /** Reads the Agent's channels and heartbeats. */
  private readHealth(
    patch: Patch,
    agentKey: string,
    mark?: (load: Load) => void,
  ): Promise<unknown> {
    return this.host.reader.read(
      "agentHealth",
      {
        agentKey,
        projectId: this.host.current.selection.projectId ?? undefined,
      },
      "picked",
      (health: AgentHealth) => patch({ health }),
      mark,
    );
  }

  /** Reads the page before the oldest one in hand. A history cursor the
   * host no longer knows is reported, and the transcript read from its
   * newest end. */
  async older(kind: Older): Promise<void> {
    const view = this.host.current.session;
    if (!view) return;
    const { sessionKey } = view;
    const patch = this.patcher(sessionKey);
    if (kind === "history") {
      if (!view.historyNext) return;
      await this.host.reader.read(
        "history",
        { sessionKey, before: view.historyNext, limit: PAGE },
        "picked",
        (value) =>
          patch({
            history: mergeOlder(
              this.host.current.session?.history ?? [],
              value.items,
              itemId,
            ),
            historyNext: value.before,
          }),
        (load) => patch({ historyOlderLoad: load }),
      );
      const older = this.host.current.session?.historyOlderLoad;
      if (older?.status === "failed" && older.failure.kind === "gone")
        this.again(patch, sessionKey);
      return;
    }
    const cursor = view[`${kind}Next`];
    if (!cursor) return;
    await this.readList(
      kind,
      { sessionKey, cursor, limit: PAGE },
      (rows, next) =>
        patch({
          [kind]: mergeMore<Row>(
            this.host.current.session?.[kind] ?? [],
            rows,
            rowKey[kind],
          ),
          [`${kind}Next`]: next,
        } as Partial<SessionView>),
    );
  }

  /** After a cursor went stale: read the newest page, from the top. */
  private again(patch: Patch, sessionKey: string): void {
    this.host.set((s) => ({ ...s, notice: { kind: "historyCursorInvalid" } }));
    void this.host.reader.read(
      "history",
      { sessionKey, limit: PAGE },
      "picked",
      (value) =>
        patch({
          history: value.items,
          historyNext: value.before,
          historyOlderLoad: ready(),
        }),
      (load) => patch({ historyLoad: load }),
    );
  }
}
