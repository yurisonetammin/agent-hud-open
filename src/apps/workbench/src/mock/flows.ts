// The demo's operations, requests, exchanges and undelivered messages: one
// of each state the page has to tell apart.
import type {
  Exchange,
  Held,
  Receipt,
  Request,
} from "@agent-hud/protocol/workbench";
import type { At } from "./catalog.ts";

export function operations(at: At): Receipt[] {
  const receipt = (
    operationId: string,
    kind: Receipt["kind"],
    state: Receipt["state"],
    secondsAgo: number,
    rest: Partial<Receipt> = {},
  ): Receipt => ({
    operationId,
    kind,
    state,
    updatedAt: at(secondsAgo),
    etag: '"r1"',
    capabilityVersion: "demo-1",
    ...rest,
  });
  return [
    receipt("op_913", "send", "waiting", 20, { reasonCode: "held_for_user" }),
    receipt("op_901", "send", "queued", 200, {
      sessionKey: "s_cur_ide_1",
      agentKey: "ag_cursor_ide",
    }),
    receipt("op_909", "cancel", "cancelRequested", 190, {
      sessionKey: "s_cur_ide_1",
      agentKey: "ag_cursor_ide",
    }),
    receipt("op_902", "send", "taken", 700, {
      sessionKey: "s_cx_desk_1",
      turnId: "t_88",
      agentKey: "ag_codex",
    }),
    receipt("op_903", "send", "started", 690, {
      sessionKey: "s_cx_desk_1",
      turnId: "t_95",
      agentKey: "ag_codex_cli",
      turnState: "running",
      revision: "r_40",
    }),
    receipt("op_904", "action", "done", 650, {
      sessionKey: "s_cur_ide_2",
      agentKey: "ag_cursor_ide",
    }),
    receipt("op_905", "decision", "done", 640, {
      sessionKey: "s_cx_desk_1",
      agentKey: "ag_codex",
    }),
    receipt("op_906", "start", "refused", 630, {
      reasonCode: "workspace_untrusted",
    }),
    receipt("op_907", "send", "expired", 620, {
      sessionKey: "s_wb_1",
      reasonCode: "idle_wake_unsupported",
      agentKey: "ag_workbuddy",
    }),
    receipt("op_908", "send", "uncertain", 610, {
      sessionKey: "s_cx_cli_1",
      reasonCode: "no_client_receipt",
      agentKey: "ag_codex_cli",
    }),
    receipt("op_910", "interrupt", "interrupted", 600, {
      sessionKey: "s_oc_1",
      turnId: "t_9",
      agentKey: "ag_opencode",
    }),
    // No session the device can see: shown apart from the rest.
    receipt("op_912", "send", "failed", 590, {
      sessionKey: "s_gone_1",
      reasonCode: "session_not_visible",
    }),
  ];
}

export function requests(at: At): Request[] {
  return [
    {
      requestKey: "rq_501",
      sessionKey: "s_cx_desk_1",
      kind: "permission",
      summary: "允许修改 src/apps/demo.ts 吗？",
      decisions: ["allow", "deny"],
      expiresAt: at(-900),
      etag: '"q1"',
    },
    {
      requestKey: "rq_502",
      sessionKey: "s_wb_1",
      kind: "question",
      summary: "选一组用例来跑",
      questions: [
        {
          answerKey: "a_1",
          question: "跑哪一组？",
          options: ["全部", "仅单元测试"],
          multiSelect: false,
          allowCustom: true,
        },
        {
          answerKey: "a_2",
          question: "需要生成报告吗？",
          options: ["需要", "不需要"],
          multiSelect: false,
          allowCustom: false,
        },
      ],
      decisions: ["answer"],
      expiresAt: at(-1800),
      etag: '"q2"',
    },
    {
      requestKey: "rq_503",
      sessionKey: "s_cur_ide_2",
      kind: "plan",
      summary: "重写路由守卫的计划",
      plan: "## 计划\n1. 抽出 token 判断\n2. 补三个用例",
      decisions: ["approve_plan", "keep_planning"],
      // Already past: nothing can be decided on it any more.
      expiresAt: at(300),
      etag: '"q3"',
    },
  ];
}

export function exchanges(at: At): Exchange[] {
  const exchange = (
    exchangeId: string,
    fromSession: string,
    toSession: string,
    state: string,
    secondsAgo: number,
    rest: Partial<Exchange> = {},
  ): Exchange => ({
    exchangeId,
    fromSession,
    toSession,
    state,
    sentAt: at(secondsAgo),
    bodyStatus: "available",
    ...rest,
  });
  return [
    // A request and its explicit reply: the reply names the request.
    exchange("m_101", "s_cur_ide_1", "s_cx_desk_1", "replied", 640, {
      preview: "请汇总刚才的测试结果。",
      text: "请汇总刚才的测试结果。",
      asked: true,
      turnId: "t_88",
      repliedBy: "m_102",
      fromAgentKey: "ag_cursor_ide",
      toAgentKey: "ag_codex",
    }),
    exchange("m_102", "s_cx_desk_1", "s_cur_ide_1", "delivered", 630, {
      replyTo: "m_101",
      preview: "三项通过，一项跳过。",
      text: "三项通过，一项跳过。",
      fromAgentKey: "ag_codex",
      toAgentKey: "ag_cursor_ide",
    }),
    // Delivered, and the target's turn ran: still no reply.
    exchange("m_103", "s_cur_ide_1", "s_zcode_1", "delivered", 120, {
      preview: "M1-W26-Z81 计算 516+283，用 send_message 回传标记和答案。",
      text: "M1-W26-Z81 计算 516+283，用 send_message 回传标记和答案。",
      asked: true,
      turnId: "t_88",
      fromAgentKey: "ag_cursor_ide",
      toAgentKey: "ag_zcode",
    }),
    exchange("m_104", "s_cx_cli_1", "s_cur_ide_2", "refused", 500, {
      preview: "帮我看一下第 14 行。",
      reasonCode: "identity_ambiguous",
      fromAgentKey: "ag_codex_cli",
      toAgentKey: "ag_cursor_ide",
    }),
    exchange("m_105", "s_cur_agent_1", "s_wb_1", "expired", 4000, {
      preview: "整理一下今天的记录。",
      asked: true,
      reasonCode: "idle_wake_unsupported",
      fromAgentKey: "ag_cursor_agent",
      toAgentKey: "ag_workbuddy",
    }),
    exchange("m_106", "s_cx_desk_1", "s_oc_1", "delivered", 3800, {
      preview: "本周周报的要点。",
      asked: true,
      turnId: "t_12",
      bodyStatus: "notStored",
      fromAgentKey: "ag_codex",
      toAgentKey: "ag_opencode",
    }),
    exchange("m_107", "s_oc_1", "s_cx_desk_1", "replied", 3700, {
      preview: "核对一下第 3 组用例的数量。",
      text: "核对一下第 3 组用例的数量。",
      asked: true,
      repliedBy: "m_108",
      fromAgentKey: "ag_opencode",
      toAgentKey: "ag_codex",
    }),
    exchange("m_108", "s_cx_desk_1", "s_oc_1", "delivered", 3690, {
      replyTo: "m_107",
      preview: "是 13 项，不是 12 项。",
      text: "是 13 项，不是 12 项。",
      fromAgentKey: "ag_codex",
      toAgentKey: "ag_opencode",
    }),
  ];
}

export function held(at: At): Held[] {
  return [
    {
      messageKey: "h_1",
      fromSession: "s_cur_ide_1",
      toSession: "s_zcode_1",
      state: "waiting",
      reasonCode: "waitsTurnEnd",
      actions: ["queue", "cancel"],
      etag: '"h1"',
      expiresAt: at(-2700),
    },
    {
      messageKey: "h_2",
      fromSession: "s_cx_cli_1",
      toSession: "s_wb_1",
      state: "held",
      reasonCode: "idleRestricted",
      actions: ["cancel", "newSession"],
      etag: '"h2"',
      expiresAt: at(-600),
    },
    {
      // Its target is not a session the device can see.
      messageKey: "h_3",
      fromSession: "s_cur_agent_1",
      toSession: "s_claude_none",
      state: "held",
      reasonCode: "target_offline",
      actions: ["cancel"],
      etag: '"h3"',
    },
    {
      messageKey: "h_4",
      fromSession: "s_oc_1",
      toSession: "s_cur_ide_1",
      state: "expired",
      reasonCode: "expired",
      actions: [],
      etag: '"h4"',
      expiresAt: at(600),
    },
  ];
}
