// What the pages read: the state the store keeps.
import type {
  Agent,
  AgentCapabilities,
  AgentHealth,
  Exchange,
  Held,
  HistoryAvailability,
  Item,
  Me,
  Project,
  Receipt,
  Request,
  Session,
} from "@agent-hud/protocol/workbench";
import type { Failure } from "../api/errors.ts";

export type Load =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready" }
  | { status: "failed"; failure: Failure };

export const idle = (): Load => ({ status: "idle" });
export const ready = (): Load => ({ status: "ready" });

export type Tab =
  "operations" | "exchanges" | "requests" | "held" | "capabilities";

/** What is loaded for the session in hand. Every part loads on its own, so a
 * slow transcript never holds back the title. */
export interface SessionView {
  sessionKey: string;
  detail: Session | null;
  detailLoad: Load;
  history: Item[];
  historyLoad: Load;
  historyOlderLoad: Load;
  /** The cursor for the page older than the one in hand. */
  historyNext: string | undefined;
  availability: HistoryAvailability | undefined;
  operations: Receipt[];
  operationsLoad: Load;
  operationsNext: string | undefined;
  exchanges: Exchange[];
  exchangesLoad: Load;
  exchangesNext: string | undefined;
  /** The Agent the session list says this session belongs to. */
  agentKey: string | undefined;
  capabilities: AgentCapabilities | null;
  capabilitiesLoad: Load;
  health: AgentHealth | null;
  healthLoad: Load;
}

export interface Selection {
  projectId: string | null;
  agentKey: string | null;
  sessionKey: string | null;
  tab: Tab;
}

export type Status =
  | "idle"
  | "connecting"
  | "ready"
  | "unauthorized"
  | "forbidden"
  | "offline"
  | "revoked"
  | "unimplemented"
  | "failed";

export type Resync =
  | { state: "none" }
  | { state: "needed"; reason: ResyncReason }
  | { state: "done"; reason: ResyncReason; at: number };

/** Why everything was read again: the host reported a gap, the connection
 * was lost, or the grant changed. */
export type ResyncReason = "reset" | "reconnect" | "grant";

export interface State {
  status: Status;
  /** Why the last change of status happened, when it failed. */
  failure: Failure | null;
  me: Me | null;
  projects: Project[];
  projectsLoad: Load;
  agents: Agent[];
  agentsLoad: Load;
  /** By projectId. */
  sessions: Record<string, Session[]>;
  sessionsLoad: Record<string, Load>;
  sessionsNext: Record<string, string | undefined>;
  /** The device's operations as a whole, for the ones that name no
   * session it can see. */
  operations: Receipt[];
  operationsLoad: Load;
  requests: Request[];
  requestsLoad: Load;
  held: Held[];
  heldLoad: Load;
  session: SessionView | null;
  selection: Selection;
  connection: "idle" | "open" | "reconnecting" | "closed";
  resync: Resync;
  /** Set when a history cursor no longer names a position and the
   * transcript was read again from the newest end. */
  notice: { kind: "historyCursorInvalid" } | null;
  /** A row was picked that names a session the device cannot see. */
  focusMiss: string | null;
}

export function initialSelection(): Selection {
  return {
    projectId: null,
    agentKey: null,
    sessionKey: null,
    tab: "operations",
  };
}

export function initialState(): State {
  return {
    status: "idle",
    failure: null,
    me: null,
    projects: [],
    projectsLoad: idle(),
    agents: [],
    agentsLoad: idle(),
    sessions: {},
    sessionsLoad: {},
    sessionsNext: {},
    operations: [],
    operationsLoad: idle(),
    requests: [],
    requestsLoad: idle(),
    held: [],
    heldLoad: idle(),
    session: null,
    selection: initialSelection(),
    connection: "idle",
    resync: { state: "none" },
    notice: null,
    focusMiss: null,
  };
}

export function emptyView(
  sessionKey: string,
  agentKey: string | undefined,
): SessionView {
  return {
    sessionKey,
    detail: null,
    detailLoad: idle(),
    history: [],
    historyLoad: idle(),
    historyOlderLoad: ready(),
    historyNext: undefined,
    availability: undefined,
    operations: [],
    operationsLoad: idle(),
    operationsNext: undefined,
    exchanges: [],
    exchangesLoad: idle(),
    exchangesNext: undefined,
    agentKey,
    capabilities: null,
    capabilitiesLoad: idle(),
    health: null,
    healthLoad: idle(),
  };
}
