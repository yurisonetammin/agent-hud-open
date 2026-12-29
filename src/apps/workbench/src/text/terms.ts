// The names of what the host reports, in Chinese. A value the host sends
// that is not in its table shows as written after "unknown", so a new
// member never breaks the page and never passes for something it is not.
import type {
  AgentCapabilityState,
  AgentFeature,
  Capability,
  Exchange,
  Receipt,
  Session,
  TurnState,
} from "@agent-hud/protocol/workbench";
import type { Catalog, Language } from "./language.ts";

const tables = {
  session: {
    idle: "空闲",
    waiting: "等待中",
    running: "运行中",
    unverified: "未验证",
    archived: "已归档",
  },
  item: {
    prompt: "提示",
    text: "回复",
    toolSummary: "工具摘要",
    plan: "计划",
    fileSummary: "文件变更",
    outcome: "结果",
  },
  role: { user: "用户", assistant: "助手", tool: "工具", system: "系统" },
  turn: {
    running: "轮次进行中",
    completed: "轮次已完成",
    interrupted: "轮次已中断",
    failed: "轮次失败",
    limited: "轮次受限",
  },
  /** A receipt is the system's word on a delivery, never a model's reply. */
  receipt: {
    accepted: "已受理",
    waiting: "等待中",
    queued: "已排队",
    taken: "已领取",
    started: "已开始",
    steered: "已追加",
    refused: "已拒绝",
    cancelRequested: "撤回请求中",
    cancelled: "已撤回",
    expired: "已过期",
    uncertain: "结果不明",
    failed: "已失败",
    interrupted: "已中断",
    done: "已完成",
  },
  kind: {
    send: "发送",
    start: "新建",
    steer: "追加",
    interrupt: "中断",
    action: "管理",
    cancel: "撤回",
    decision: "审批",
  },
  exchange: {
    queued: "排队中",
    delivered: "已投递",
    taken: "已领取",
    replied: "已回信",
    refused: "已拒绝",
    failed: "已失败",
    expired: "已过期",
  },
  body: {
    available: "有正文",
    cut: "已截断",
    notStored: "未保留",
    restricted: "受限",
  },
  request: { permission: "权限请求", question: "提问", plan: "计划" },
  decision: {
    allow: "允许",
    deny: "拒绝",
    answer: "回答",
    approve_plan: "批准计划",
    keep_planning: "继续规划",
  },
  held: {
    queue: "排队",
    cancel: "取消",
    newSession: "转入新会话",
    takeOver: "接管",
    steer: "追加",
  },
  /** Why a message is undelivered. */
  reason: {
    waitsTurnEnd: "等待目标当前一轮结束后领取",
    idleRestricted: "目标空闲，只能在本机桌面唤醒",
    idle_wake_unsupported: "目标空闲，没有可用的唤醒方式",
    target_offline: "目标不在线",
    expired: "已过期",
    identity_ambiguous: "发件身份不唯一，已拒绝投递",
    not_running: "客户端没有运行",
    stop_hook_only: "只能由轮末 Hook 领取",
    stop_hook_pickup: "由停止钩子在轮末领取",
    local_wake_only: "只在本机桌面唤醒",
    queueReady: "当前已打开的队列可接收消息",
    sessionUnavailable: "会话当前不可用",
    noLiveProbe: "尚未验证实时连接",
    catalogOnly: "仅表示适配器支持",
    scopeRequired: "需要对应授权",
    readonly_phase: "工作台本期只读",
    no_client_receipt: "没有客户端回执",
    session_not_visible: "会话不存在或无权查看",
    workspace_untrusted: "目录未受信任",
    held_for_user: "等待用户处理",
    queue_no_steer: "普通队列不支持插话",
    no_live_injection: "运行中不能注入",
  },
  mode: {
    cli: "命令行",
    desktop: "桌面应用",
    ide: "编辑器",
    agent: "Agent 对话",
    extension: "扩展",
    plugin: "插件",
    unknown: "未知",
  },
  install: { installed: "已安装", notInstalled: "未安装", unknown: "未知" },
  availability: { online: "在线", offline: "离线", unverified: "未验证" },
  feature: {
    discover: "发现会话",
    history: "读取历史",
    agentSend: "Agent 发件",
    agentReceive: "Agent 收件",
    reply: "明确回信",
    userSend: "用户发送",
    start: "新建会话",
    turnEnd: "轮末领取",
    idle: "空闲唤醒",
    steer: "运行中追加",
    interrupt: "中断",
    decide: "审批与提问",
    files: "文件详情",
    web: "浏览器工作台",
    mobile: "手机工作台",
  },
  capabilityState: {
    available: "可用",
    unavailable: "不可用",
    needsAuthorization: "需授权",
    waitsTurnEnd: "等待轮末",
    desktopWakeOnly: "仅限本机桌面唤醒",
    unknown: "未知",
  },
  action: {
    read: "读取",
    send: "发送",
    start: "新建",
    decide: "审批",
    cancel: "取消",
    steer: "追加",
    interrupt: "中断",
    take: "接管",
    release: "归还",
    archive: "归档",
    restore: "恢复",
    readExchanges: "读取往来",
  },
  delivery: {
    queue: "经队列",
    turnEnd: "在轮末",
    observer: "经观察器",
    managed: "受管会话",
    none: "没有通道",
    plugin: "经插件",
  },
  channel: { ok: "正常", degraded: "降级", down: "不通", unknown: "未知" },
};

type Name = keyof typeof tables;

/** The value's name; one the tables do not have reads "unknown (as written)"
 * and never borrows another's. */
export function named(language: Language, table: Name, value: string): string {
  const catalog: Catalog = tables[table];
  if (language !== "zh") return catalog[value] ? value : `unknown (${value})`;
  return catalog[value] ?? `未知（${value}）`;
}

/** How far an operation got. "started" is the system saying the client took
 * the message: it is a completed turn, and only that, which makes a task
 * done. */
export type ReceiptPhase =
  | "accepted"
  | "queued"
  | "taken"
  | "running"
  | "done"
  | "stopped"
  | "failed"
  | "expired"
  | "uncertain"
  /** A state this client does not know: shown as such, never guessed. */
  | "unknown";

export function receiptPhase(receipt: Receipt): ReceiptPhase {
  const turn = receipt.turnState;
  switch (receipt.state) {
    case "accepted":
      return "accepted";
    case "waiting":
    case "queued":
      return "queued";
    case "taken":
      return "taken";
    case "started":
    case "steered":
      if (turn === "completed") return "done";
      if (turn === "failed") return "failed";
      if (turn === "interrupted" || turn === "limited") return "stopped";
      return "running";
    case "done":
      return "done";
    case "cancelRequested":
    case "cancelled":
      return "stopped";
    case "refused":
    case "failed":
    case "interrupted":
      return "failed";
    case "expired":
      return "expired";
    case "uncertain":
      return "uncertain";
    default:
      return "unknown";
  }
}

/** The phases in which a delivery ended without going through. */
export const unsuccessful = new Set<ReceiptPhase>([
  "stopped",
  "failed",
  "expired",
  "uncertain",
]);

/** Whether an exchange was really replied to: only a message that names it
 * in its replyTo counts. The target having produced output does not. */
export function replied(exchange: Exchange, all: Exchange[]): boolean {
  return (
    exchange.repliedBy !== undefined ||
    all.some((other) => other.replyTo === exchange.exchangeId)
  );
}

/** Whether a capability says yes. Missing, unknown or unreadable is no:
 * nothing is inferred from an installation, a heartbeat or a handshake. */
export function allowed(
  capability: { available?: boolean; state?: string } | undefined,
): boolean {
  if (!capability) return false;
  if (typeof capability.available === "boolean") return capability.available;
  return capability.state === "available";
}

/** The capability of an Agent for a feature, by feature name. */
export function capabilityOf(
  capabilities: { feature: AgentFeature; state: AgentCapabilityState }[],
  feature: AgentFeature,
) {
  return capabilities.find((entry) => entry.feature === feature);
}

/** The capability of a session for an action, by action name. */
export function sessionCapability(
  session: Session | null,
  action: Capability["action"],
) {
  return session?.capabilities.find((entry) => entry.action === action);
}

/** A turn's state as the page says it; empty when the host gave none. */
export function turnState(
  language: Language,
  state: TurnState | undefined,
): string {
  return state ? named(language, "turn", state) : "";
}
