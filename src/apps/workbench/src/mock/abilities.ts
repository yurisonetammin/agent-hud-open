// What each demo Agent can do, feature by feature, and the health of its
// channels. A capability is only ever what the host verified: installed,
// online, hooked or shaken hands with MCP say nothing about sending.
import type {
  AgentCapability,
  AgentChannel,
} from "@agent-hud/protocol/workbench";
import type { At } from "./catalog.ts";

const feature = (
  name: AgentCapability["feature"],
  state: AgentCapability["state"],
  reasonCode?: string,
  detail?: string,
): AgentCapability => ({
  feature: name,
  state,
  ...(reasonCode ? { reasonCode } : {}),
  ...(detail ? { detail } : {}),
});

/** Each entry with the time and version of the evidence behind it. */
const evidenced =
  (at: At, secondsAgo: number) =>
  (entries: AgentCapability[]): AgentCapability[] =>
    entries.map((entry) => ({
      ...entry,
      evidenceAt: at(secondsAgo),
      version: "demo-1",
    }));

export function capabilities(at: At): Record<string, AgentCapability[]> {
  const fresh = evidenced(at, 30);
  return {
    ag_cursor_ide: fresh([
      feature("discover", "available"),
      feature("history", "available", "transcript_readable"),
      feature("agentSend", "available", "caller_verified"),
      feature(
        "agentReceive",
        "waitsTurnEnd",
        "stop_hook_only",
        "只能在当前一轮结束后的下一次 stop 领取。",
      ),
      feature("reply", "available", "mcp_send_message"),
      feature("userSend", "available"),
      feature("start", "available"),
      feature("turnEnd", "available"),
      feature(
        "idle",
        "desktopWakeOnly",
        "local_wake_only",
        "空闲会话只能由本机桌面唤醒，不能承诺空闲唤醒。",
      ),
      feature("steer", "unavailable", "no_live_injection"),
      feature("interrupt", "unavailable", "no_live_injection"),
      feature("decide", "available"),
      feature("files", "unavailable", "not_collected"),
      feature("web", "available"),
      feature("mobile", "needsAuthorization", "no_remote_grant"),
    ]),
    // The same brand's Agent surface: idle wake is on, pickup still waits
    // for the stop hook.
    ag_cursor_agent: fresh([
      feature("discover", "available"),
      feature("history", "available"),
      feature("agentSend", "available"),
      feature("agentReceive", "waitsTurnEnd", "stop_hook_only"),
      feature("reply", "available"),
      feature(
        "idle",
        "available",
        "desktop_wake_enabled",
        "已为此对话开启本机桌面唤醒；消息仍需停止钩子在一小时内领取。",
      ),
      feature("steer", "unavailable", "no_live_injection"),
      feature("interrupt", "unavailable", "no_live_injection"),
      feature("mobile", "needsAuthorization", "no_remote_grant"),
    ]),
    ag_codex: fresh([
      feature("discover", "available"),
      feature("history", "available"),
      feature("agentSend", "available", "thread_turn_metadata"),
      feature("agentReceive", "available", "shared_queue"),
      feature("reply", "available"),
      feature("userSend", "available"),
      feature("start", "available"),
      feature("turnEnd", "available"),
      feature("idle", "available", "queue_wakes_idle"),
      feature(
        "steer",
        "unavailable",
        "queue_no_steer",
        "普通队列不展示打断或插话。",
      ),
      feature("interrupt", "available"),
      feature("decide", "available"),
      feature("files", "needsAuthorization", "read_grant_limited"),
      feature("web", "available"),
      feature("mobile", "needsAuthorization", "no_remote_grant"),
    ]),
    ag_codex_cli: fresh([
      feature("agentReceive", "available", "shared_queue"),
      feature("steer", "unavailable", "queue_no_steer"),
      feature("reply", "available"),
      feature("idle", "available", "queue_wakes_idle"),
    ]),
    ag_zcode: fresh([
      feature("discover", "available"),
      feature("history", "available"),
      feature("agentSend", "available", "hook_process_identity"),
      feature(
        "agentReceive",
        "waitsTurnEnd",
        "stop_hook_pickup",
        "消息会等到这个会话下一轮结束时由停止钩子交给它。",
      ),
      feature("reply", "available", "reply_pickup"),
      feature("userSend", "unavailable", "remote_send_unverified"),
      feature("start", "unavailable", "remote_start_unverified"),
      feature(
        "idle",
        "desktopWakeOnly",
        "local_wake_only",
        "已开启唤醒，但只在本机桌面、对话可见且输入框为空时发起。",
      ),
      feature("steer", "unavailable", "not_supported"),
      feature("interrupt", "unavailable", "not_supported"),
      feature("decide", "available"),
      feature("files", "unavailable", "not_collected"),
      feature("web", "available"),
      feature("mobile", "unavailable", "no_remote_grant"),
    ]),
    // Idle is restricted to the local desktop, and sending is unverified.
    ag_workbuddy: evidenced(
      at,
      3600,
    )([
      feature("agentReceive", "waitsTurnEnd", "stop_hook_pickup"),
      feature("idle", "desktopWakeOnly", "local_wake_only"),
      feature("agentSend", "unknown"),
      feature("reply", "unknown"),
      feature("history", "unavailable", "transcript_unparsed"),
      feature("decide", "available"),
    ]),
    ag_opencode: fresh([
      feature("discover", "available"),
      feature("history", "available"),
      feature("agentSend", "available", "observer_identity"),
      feature("agentReceive", "available", "observer_mailbox"),
      feature("reply", "available"),
      feature("idle", "available", "observer_mailbox_open"),
      feature("steer", "unavailable", "not_supported"),
      feature("decide", "available"),
      feature("web", "available"),
    ]),
    // No session yet: still a legal target to start one from.
    ag_claude_code: evidenced(
      at,
      7200,
    )([
      feature("start", "available", undefined, "没有会话，也可以从这里新建。"),
      feature("discover", "available"),
      feature("history", "unavailable", "not_running"),
      feature("agentReceive", "unavailable", "not_running"),
      feature("agentSend", "unavailable", "not_running"),
      feature("idle", "unavailable", "not_running"),
    ]),
    // An external adapter the host has not probed: the page must show this
    // without knowing the brand.
    ag_acme: [
      feature("discover", "unknown"),
      feature("history", "unknown"),
      feature("agentSend", "unknown"),
      feature("agentReceive", "unknown"),
      feature("reply", "unknown"),
      feature("userSend", "unavailable", "adapter_unprobed"),
      feature("start", "unknown"),
      feature("idle", "unknown"),
      feature("web", "unknown"),
      feature("mobile", "unknown"),
    ],
  };
}

export function health(at: At): Record<string, AgentChannel[]> {
  return {
    ag_cursor_ide: [
      { channel: "mcp", state: "ok", lastHeartbeatAt: at(20) },
      {
        channel: "hook",
        state: "down",
        reasonCode: "hook_not_installed",
        hint: "在电脑的设置页为 Cursor 安装 Hook。",
      },
    ],
    ag_cursor_agent: [
      { channel: "mcp", state: "ok", lastHeartbeatAt: at(25) },
      { channel: "hook", state: "ok", lastHeartbeatAt: at(25) },
    ],
    ag_codex: [
      { channel: "mcp", state: "ok", lastHeartbeatAt: at(10) },
      { channel: "queue", state: "ok", lastHeartbeatAt: at(10) },
      {
        channel: "plugin",
        state: "degraded",
        reasonCode: "plugin_outdated",
        hint: "插件版本落后于宿主，更新后会恢复自动回信。",
      },
    ],
    ag_codex_cli: [{ channel: "queue", state: "ok", lastHeartbeatAt: at(15) }],
    ag_zcode: [{ channel: "hook", state: "ok", lastHeartbeatAt: at(60) }],
    ag_workbuddy: [
      { channel: "hook", state: "unknown", reasonCode: "not_probed" },
    ],
    ag_opencode: [{ channel: "observer", state: "ok", lastHeartbeatAt: at(5) }],
    ag_claude_code: [
      { channel: "plugin", state: "down", reasonCode: "client_offline" },
    ],
    ag_acme: [
      { channel: "adapter", state: "unknown", reasonCode: "adapter_unprobed" },
    ],
  };
}
