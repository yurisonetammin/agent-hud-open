// Generated from docs/windows-workbench.openapi.json by
// src/apps/workbench/contract/generate.ts. Do not edit it: run
// `pnpm --filter @agent-hud/workbench generate:contract`, then
// `pnpm --filter @agent-hud/workbench check:contract` to catch drift.

/** An opaque key: 1–128 characters of letters, digits, `_` and `-`. It is
 * sent back exactly as received, never parsed or built from parts. */
export type OpaqueKey = string;

/** An RFC 3339 date-time. */
export type DateTime = string;

export type Error = {
  code: OpaqueKey;
  message: string;
  correlationId: OpaqueKey;
  retryAfterMs?: number;
};

export type Pair = {
  invitation: string;
  label: string;
};

// prettier-ignore
export type PairStatusState = "pending" | "approved" | "denied" | "expired";

export type PairStatus = {
  state: PairStatusState;
  comparisonCode?: string;
  expiresAt: DateTime;
};

// prettier-ignore
export type MeScope = "list" | "read" | "send" | "start" | "decide" | "interrupt" | "manage" | "exchanges" | "held";

export type Me = {
  deviceId: OpaqueKey;
  label: string;
  scopes: MeScope[];
  projects: OpaqueKey[];
  csrfToken: string;
  expiresAt: DateTime;
  revision: OpaqueKey;
};

export type Project = {
  projectId: OpaqueKey;
  name: string;
  sessionCount: number;
};

export type Projects = {
  items: Project[];
  next?: OpaqueKey;
  revision: OpaqueKey;
};

// prettier-ignore
export type CapabilityAction = "read" | "send" | "start" | "decide" | "cancel" | "steer" | "interrupt" | "take" | "release" | "archive" | "restore" | "readExchanges";

// prettier-ignore
export type CapabilityDelivery = "queue" | "turnEnd" | "observer" | "managed" | "none" | "plugin";

// prettier-ignore
export type CapabilityOption = "model" | "effort" | "permission";

export type Capability = {
  action: CapabilityAction;
  available: boolean;
  reasonCode?: OpaqueKey;
  delivery?: CapabilityDelivery;
  options?: CapabilityOption[];
};

// prettier-ignore
export type SessionState = "idle" | "waiting" | "running" | "unverified" | "archived";

export type Session = {
  sessionKey: OpaqueKey;
  projectId: OpaqueKey;
  source: OpaqueKey;
  title: string;
  state: SessionState;
  updatedAt: DateTime;
  turnId?: OpaqueKey;
  capabilities: Capability[];
  /** 可选增量：所属 Agent 的不透明键，与 GET /agents 一致。 */
  agentKey?: OpaqueKey;
  /** 可选增量：适配器实例的不透明键。同一 Agent 的桌面版和 CLI 是两个实例，只用于区分，不用于请求。 */
  adapterInstance?: OpaqueKey;
  /** 可选增量：客户端自己的会话标识，仅供辨认。不同实例可以相同，浏览器一律用 sessionKey 请求。 */
  nativeId?: string;
  engine?: string;
  mode?: AgentMode;
  capabilityVersion?: string;
  etag: string;
};

export type Sessions = {
  items: Session[];
  next?: OpaqueKey;
  revision: OpaqueKey;
};

// prettier-ignore
export type ItemKind = "prompt" | "text" | "toolSummary" | "plan" | "fileSummary" | "outcome";

// prettier-ignore
export type ItemRole = "user" | "assistant" | "tool" | "system";

export type Item = {
  itemId: OpaqueKey;
  turnId?: OpaqueKey;
  kind: ItemKind;
  role: ItemRole;
  text: string;
  at?: DateTime;
  cut?: boolean;
  turnState?: TurnState;
};

// prettier-ignore
export type HistoryAvailability = "here" | "unread" | "gone" | "partial";

export type History = {
  availability: HistoryAvailability;
  items: Item[];
  before?: OpaqueKey;
  revision: OpaqueKey;
};

export type Options = {
  models: {
    id: string;
    efforts: string[];
  }[];
  permissions: {
    id: OpaqueKey;
    label: string;
  }[];
};

export type StartOffer = {
  offerId: OpaqueKey;
  source: OpaqueKey;
  projectId: OpaqueKey;
  folderLabel: string;
  expiresAt: DateTime;
  options: Options;
  agentKey?: OpaqueKey;
  engine?: string;
  mode?: AgentMode;
};

export type Offers = {
  items: StartOffer[];
};

export type Start = {
  offerId: OpaqueKey;
  text: string;
  options?: {
    model?: string;
    effort?: string;
    permission?: OpaqueKey;
  };
};

export type Message = {
  text: string;
  options?: {
    model?: string;
    effort?: string;
    permission?: OpaqueKey;
  };
};

export type Control =
  | {
      operation: "steer";
      expectedTurnId: OpaqueKey;
      text: string;
    }
  | {
      operation: "interrupt";
      expectedTurnId: OpaqueKey;
    };

// prettier-ignore
export type ManageAction = "archive" | "restore" | "take" | "release";

export type Manage = {
  action: ManageAction;
};

// prettier-ignore
export type ReceiptKind = "send" | "start" | "steer" | "interrupt" | "action" | "cancel" | "decision";

// prettier-ignore
export type ReceiptState = "accepted" | "waiting" | "queued" | "taken" | "started" | "steered" | "refused" | "cancelRequested" | "cancelled" | "expired" | "uncertain" | "failed" | "interrupted" | "done";

export type Receipt = {
  operationId: OpaqueKey;
  kind: ReceiptKind;
  state: ReceiptState;
  sessionKey?: OpaqueKey;
  turnId?: OpaqueKey;
  reasonCode?: OpaqueKey;
  updatedAt: DateTime;
  etag: string;
  agentKey?: OpaqueKey;
  capabilityVersion?: string;
  /** 可选增量：状态最后一次变更对应的修订号，与 /events 的 revision 同一序列。 */
  revision?: OpaqueKey;
  turnState?: TurnState;
};

export type Operations = {
  items: Receipt[];
  next?: OpaqueKey;
  revision: OpaqueKey;
};

export type Question = {
  answerKey: OpaqueKey;
  question: string;
  options: string[];
  multiSelect: boolean;
  allowCustom: boolean;
};

// prettier-ignore
export type RequestKind = "permission" | "question" | "plan";

// prettier-ignore
export type RequestDecision = "allow" | "deny" | "answer" | "approve_plan" | "keep_planning";

export type Request = {
  requestKey: OpaqueKey;
  sessionKey: OpaqueKey;
  kind: RequestKind;
  summary: string;
  questions?: Question[];
  plan?: string;
  decisions: RequestDecision[];
  expiresAt?: DateTime;
  etag: string;
};

export type Requests = {
  items: Request[];
  next?: OpaqueKey;
  revision: OpaqueKey;
};

export type Decision =
  | {
      kind: "allow" | "deny" | "approve_plan" | "keep_planning";
      message?: string;
    }
  | {
      kind: "answer";
      answers: {
        answerKey: OpaqueKey;
        selected: string[];
        custom?: string;
      }[];
    };

// prettier-ignore
export type ExchangeBodyStatus = "available" | "cut" | "notStored" | "restricted";

export type Exchange = {
  exchangeId: OpaqueKey;
  fromSession: OpaqueKey;
  toSession: OpaqueKey;
  replyTo?: OpaqueKey;
  state: string;
  sentAt: DateTime;
  /** 需要与正文相同的权限。所有关联键均按当前授权过滤。 */
  preview?: string;
  /** 发件人明确要求回信 */
  asked?: boolean;
  repliedBy?: OpaqueKey;
  turnId?: OpaqueKey;
  reasonCode?: OpaqueKey;
  endedAt?: DateTime;
  fromAgentKey?: OpaqueKey;
  toAgentKey?: OpaqueKey;
  /** 只在有双方 read 与 exchanges 授权、且实际保留正文时提供。 */
  text?: string;
  bodyStatus?: ExchangeBodyStatus;
};

export type Exchanges = {
  items: Exchange[];
  next?: OpaqueKey;
  revision: OpaqueKey;
};

// prettier-ignore
export type HeldAction = "queue" | "cancel" | "newSession" | "takeOver" | "steer";

export type Held = {
  messageKey: OpaqueKey;
  fromSession: OpaqueKey;
  toSession: OpaqueKey;
  state: OpaqueKey;
  reasonCode?: OpaqueKey;
  actions: HeldAction[];
  etag: string;
  turnId?: OpaqueKey;
  /** 可选增量：这条未送达消息等待的截止时间，过期后只能由原发件方重投。 */
  expiresAt?: DateTime;
};

export type HeldPage = {
  items: Held[];
  next?: OpaqueKey;
  revision: OpaqueKey;
};

// prettier-ignore
export type HeldDecisionAction = "queue" | "cancel" | "newSession" | "takeOver" | "steer";

export type HeldDecision =
  | {
      action: Exclude<HeldDecisionAction, "steer">;
      expectedTurnId?: OpaqueKey;
    }
  | {
      action: "steer";
      expectedTurnId: OpaqueKey;
    };

// prettier-ignore
export type EventType = "revision" | "reset" | "revoked";

// prettier-ignore
export type EventResource = "projects" | "sessions" | "history" | "operations" | "requests" | "exchanges" | "held" | "capabilities" | "agents";

export type Event = {
  type: EventType;
  revision: OpaqueKey;
  resources: EventResource[];
  sessionKey?: OpaqueKey;
  /** 可选增量：能力或健康发生变化的 Agent。 */
  agentKey?: OpaqueKey;
};

/** 运行模式：cli 命令行，desktop 桌面应用，ide 编辑器内会话，agent 客户端的独立 Agent 对话（如 Cursor Agent），extension 编辑器扩展，plugin 宿主内插件。未知时为 unknown。浏览器遇到未知值按 unknown 显示。 */
// prettier-ignore
export type AgentMode = "cli" | "desktop" | "ide" | "agent" | "extension" | "plugin" | "unknown";

// prettier-ignore
export type AgentInstallState = "installed" | "notInstalled" | "unknown";

/** 是否在线只说明此刻能否联系到客户端，不代表可以收发。 */
// prettier-ignore
export type AgentAvailability = "online" | "offline" | "unverified";

export type Agent = {
  agentKey: OpaqueKey;
  brand: OpaqueKey;
  clientKey: OpaqueKey;
  label: string;
  engine?: string;
  version?: string;
  mode: AgentMode;
  installState: AgentInstallState;
  /** 是否在线只说明此刻能否联系到客户端，不代表可以收发。 */
  availability: AgentAvailability;
  sessionCount: number;
};

export type Agents = {
  items: Agent[];
  next?: OpaqueKey;
  revision: OpaqueKey;
};

/** discover 发现会话，history 读取历史，agentSend 作为发件人，agentReceive 作为收件人，reply 明确回信，userSend 用户发送，start 新建会话，turnEnd 轮末领取，idle 空闲唤醒，steer 运行中追加，interrupt 中断，decide 处理审批与提问，files 文件详情，web 浏览器工作台，mobile 手机工作台。 */
// prettier-ignore
export type AgentFeature = "discover" | "history" | "agentSend" | "agentReceive" | "reply" | "userSend" | "start" | "turnEnd" | "idle" | "steer" | "interrupt" | "decide" | "files" | "web" | "mobile";

/** available 可用；unavailable 不可用；needsAuthorization 需授权；waitsTurnEnd 只能等目标当前一轮结束后的下一次 stop 领取；desktopWakeOnly 仅限本机桌面唤醒，不能承诺空闲唤醒；unknown 证据不足。浏览器遇到未知值按 unknown 处理，能力默认关闭。 */
// prettier-ignore
export type AgentCapabilityState = "available" | "unavailable" | "needsAuthorization" | "waitsTurnEnd" | "desktopWakeOnly" | "unknown";

export type AgentCapability = {
  feature: AgentFeature;
  state: AgentCapabilityState;
  reasonCode?: OpaqueKey;
  /** 面向用户的补充说明，不含路径、命令、环境变量或密钥。 */
  detail?: string;
  /** 这项判断所依据证据的时间，越旧越不可信。 */
  evidenceAt?: DateTime;
  /** 作出判断的适配器或能力版本。 */
  version?: string;
};

export type AgentCapabilities = {
  agentKey: OpaqueKey;
  projectId?: OpaqueKey;
  /** 给出时按该会话评估；同一 Agent 的不同会话可以有不同的能力。 */
  sessionKey?: OpaqueKey;
  capabilities: AgentCapability[];
  capabilityVersion: string;
  evaluatedAt: DateTime;
  revision: OpaqueKey;
};

// prettier-ignore
export type AgentChannelState = "ok" | "degraded" | "down" | "unknown";

export type AgentChannel = {
  /** 通道名，如 mcp、hook、queue、observer、plugin、adapter。 */
  channel: OpaqueKey;
  state: AgentChannelState;
  lastHeartbeatAt?: DateTime;
  reasonCode?: OpaqueKey;
  /** 修复提示，不含路径、命令、环境变量或密钥。 */
  hint?: string;
};

export type AgentHealth = {
  agentKey: OpaqueKey;
  projectId?: OpaqueKey;
  channels: AgentChannel[];
  checkedAt: DateTime;
  revision: OpaqueKey;
};

/** 仅根据客户端可验证的轮次事件更新。缺少关联证据时省略。 */
// prettier-ignore
export type TurnState = "running" | "completed" | "interrupted" | "failed" | "limited";

/** The same-origin path every workbench request is relative to. */
export const workbenchBasePath = "/api/workbench/v1";

/** Every operation, by operationId: the HTTP method, the path relative to
 * `workbenchBasePath` and the grant it needs. The client builds its
 * requests from this table and the mock answers from it, so both stay
 * on the specification. */
// prettier-ignore
export const workbenchOperations = {
  pair: { method: "POST", path: "/pair", scope: "public" },
  pairStatus: { method: "GET", path: "/pair/status", scope: "pairing" },
  confirm: { method: "POST", path: "/pair/confirm", scope: "pairing" },
  me: { method: "GET", path: "/me", scope: "authenticated" },
  logout: { method: "POST", path: "/logout", scope: "authenticated" },
  projects: { method: "GET", path: "/projects", scope: "list" },
  sessions: { method: "GET", path: "/sessions", scope: "list" },
  start: { method: "POST", path: "/sessions", scope: "start" },
  session: { method: "GET", path: "/sessions/{sessionKey}", scope: "list" },
  history: { method: "GET", path: "/sessions/{sessionKey}/history", scope: "read" },
  options: { method: "GET", path: "/sessions/{sessionKey}/options", scope: "send" },
  startOffers: { method: "GET", path: "/start-offers", scope: "start" },
  agents: { method: "GET", path: "/agents", scope: "list" },
  agentCapabilities: { method: "GET", path: "/agents/{agentKey}/capabilities", scope: "list" },
  agentHealth: { method: "GET", path: "/agents/{agentKey}/health", scope: "list" },
  send: { method: "POST", path: "/sessions/{sessionKey}/messages", scope: "send" },
  control: { method: "POST", path: "/sessions/{sessionKey}/control", scope: "conditional" },
  manage: { method: "POST", path: "/sessions/{sessionKey}/actions", scope: "manage" },
  operations: { method: "GET", path: "/operations", scope: "authenticated" },
  operation: { method: "GET", path: "/operations/{operationId}", scope: "authenticated" },
  cancel: { method: "POST", path: "/operations/{operationId}/cancel", scope: "conditional" },
  requests: { method: "GET", path: "/requests", scope: "decide" },
  decide: { method: "POST", path: "/requests/{requestKey}/decision", scope: "decide" },
  exchanges: { method: "GET", path: "/exchanges", scope: "exchanges" },
  events: { method: "GET", path: "/events", scope: "authenticated" },
  held: { method: "GET", path: "/held", scope: "held" },
  resolveHeld: { method: "POST", path: "/held/{messageKey}/actions", scope: "held" },
} as const satisfies Record<string, { method: string; path: string; scope: string }>;

export type OperationId = keyof typeof workbenchOperations;
export type Scope = (typeof workbenchOperations)[OperationId]["scope"];
export type Method = (typeof workbenchOperations)[OperationId]["method"];
