// The catalog of the demo's synthetic world: projects, agents and sessions,
// with the cases the task book asks to see. Nothing here is real. `at`
// turns a number of seconds ago into a timestamp.
import type {
  Agent,
  Capability,
  Project,
  Session,
  SessionState,
} from "@agent-hud/protocol/workbench";

export type At = (secondsAgo: number) => string;

const capability = (
  action: Capability["action"],
  available: boolean,
  rest: Partial<Capability> = {},
): Capability => ({ action, available, ...rest });

const agent = (
  agentKey: string,
  brand: string,
  clientKey: string,
  label: string,
  mode: Agent["mode"],
  availability: Agent["availability"],
  sessionCount: number,
  rest: Partial<Agent> = {},
): Agent => ({
  agentKey,
  brand,
  clientKey,
  label,
  mode,
  installState: "installed",
  availability,
  sessionCount,
  ...rest,
});

/** A session: what project it is in, and the four things that tell it from
 * another, its Agent, its adapter instance, its native id and its mode. */
const session = (
  sessionKey: string,
  projectId: string,
  source: string,
  title: string,
  state: SessionState,
  secondsAgo: number,
  identity: [
    agentKey: string,
    adapterInstance: string,
    nativeId: string,
    mode: Session["mode"],
  ],
  at: At,
  capabilities: Capability[] = [],
): Session => ({
  sessionKey,
  projectId,
  source,
  title,
  state,
  updatedAt: at(secondsAgo),
  agentKey: identity[0],
  adapterInstance: identity[1],
  nativeId: identity[2],
  mode: identity[3],
  capabilityVersion: "demo-1",
  capabilities,
  etag: '"v1"',
});

export const projects: Project[] = [
  { projectId: "p_hud_a", name: "hud", sessionCount: 5 },
  { projectId: "p_hud_b", name: "hud", sessionCount: 1 },
  { projectId: "p_notes", name: "notes", sessionCount: 3 },
  { projectId: "p_sandbox", name: "sandbox", sessionCount: 0 },
];

/** The list comes from the host, never from the page. One has no session
 * and is still a legal target to start one from; one is an external adapter
 * the host has not probed. */
export const agents: Agent[] = [
  agent(
    "ag_cursor_ide",
    "cursor",
    "cursor-ide",
    "Cursor IDE",
    "ide",
    "online",
    2,
  ),
  agent(
    "ag_cursor_agent",
    "cursor",
    "cursor-agent",
    "Cursor Agent",
    "agent",
    "online",
    1,
  ),
  agent("ag_codex", "codex", "codex-desktop", "Codex", "desktop", "online", 1, {
    engine: "gpt-demo",
    version: "0.999.0",
  }),
  agent("ag_codex_cli", "codex", "codex-cli", "Codex CLI", "cli", "online", 1, {
    engine: "gpt-demo",
    version: "0.999.0-cli",
  }),
  agent("ag_zcode", "zcode", "zcode-desktop", "ZCode", "desktop", "online", 1),
  agent(
    "ag_workbuddy",
    "workbuddy",
    "workbuddy",
    "WorkBuddy",
    "desktop",
    "unverified",
    1,
  ),
  agent("ag_opencode", "opencode", "opencode", "OpenCode", "cli", "online", 1),
  agent(
    "ag_claude_code",
    "claude",
    "claude-code",
    "Claude Code",
    "cli",
    "offline",
    0,
  ),
  agent(
    "ag_acme",
    "acme",
    "acme-adapter",
    "Acme Adapter（外部）",
    "unknown",
    "unverified",
    1,
    {
      installState: "unknown",
    },
  ),
];

export function sessions(at: At): Session[] {
  return [
    session(
      "s_cur_ide_1",
      "p_hud_a",
      "cursor",
      "修复登录后白屏",
      "idle",
      300,
      ["ag_cursor_ide", "inst_cursor_ide", "c-aaaa-0001", "ide"],
      at,
      [
        capability("read", true),
        capability("readExchanges", true),
        capability("send", false, { reasonCode: "readonly_phase" }),
        capability("steer", false, { reasonCode: "no_live_injection" }),
      ],
    ),
    session(
      "s_cur_ide_2",
      "p_hud_a",
      "cursor",
      "整理组件库文档",
      "running",
      40,
      ["ag_cursor_ide", "inst_cursor_ide", "c-aaaa-0002", "ide"],
      at,
    ),
    session(
      "s_cx_desk_1",
      "p_hud_a",
      "codex",
      "HUD020-2650 通信测试",
      "idle",
      720,
      ["ag_codex", "inst_codex_desktop", "0f-7777-0001", "desktop"],
      at,
      [
        capability("read", true),
        capability("send", true, { delivery: "queue" }),
        capability("interrupt", true),
        capability("steer", false, { reasonCode: "queue_no_steer" }),
        capability("readExchanges", true),
      ],
    ),
    // The same native id as the desktop session above, on another instance.
    session(
      "s_cx_cli_1",
      "p_hud_a",
      "codex",
      "迁移脚本",
      "waiting",
      180,
      ["ag_codex_cli", "inst_codex_cli", "0f-7777-0001", "cli"],
      at,
      [
        capability("read", true),
        capability("send", true, { delivery: "queue" }),
        capability("interrupt", true),
      ],
    ),
    session(
      "s_zcode_1",
      "p_hud_a",
      "zcode",
      "M1-W26 专用通信实测",
      "idle",
      60,
      ["ag_zcode", "inst_zcode", "z-0001", "desktop"],
      at,
      [
        capability("read", true),
        capability("send", false, { reasonCode: "remote_send_unverified" }),
        capability("readExchanges", true),
      ],
    ),
    session(
      "s_wb_1",
      "p_hud_b",
      "workbuddy",
      "发送计算请求",
      "waiting",
      900,
      ["ag_workbuddy", "inst_workbuddy", "w-0001", "desktop"],
      at,
    ),
    session(
      "s_cur_agent_1",
      "p_notes",
      "cursor",
      "调研笔记",
      "idle",
      2400,
      ["ag_cursor_agent", "inst_cursor_agent", "c-bbbb-0001", "agent"],
      at,
    ),
    session(
      "s_oc_1",
      "p_notes",
      "opencode",
      "整理周报",
      "running",
      20,
      ["ag_opencode", "inst_opencode", "o-0001", "cli"],
      at,
    ),
    session(
      "s_acme_1",
      "p_notes",
      "acme",
      "外部适配器会话",
      "unverified",
      6000,
      ["ag_acme", "inst_acme", "x-0001", "unknown"],
      at,
    ),
  ].map((entry) =>
    turns[entry.sessionKey]
      ? { ...entry, turnId: turns[entry.sessionKey] }
      : entry,
  );
}

/** The turn each session with one in flight is on. */
const turns: Record<string, string> = {
  s_cur_ide_2: "t_31",
  s_cx_cli_1: "t_95",
  s_wb_1: "t_44",
  s_oc_1: "t_12",
};
