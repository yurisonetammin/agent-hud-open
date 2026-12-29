// Every line of the interface, in Chinese, by the English it is written
// as. A key is typed, so a line used on a page is one this catalog has.
import { line, type Values, type Language } from "./language.ts";

export const zh = {
  "Agent HUD Workbench": "Agent HUD 工作台",
  "Mock data": "模拟数据",
  "Synthetic data for a demo. Nothing here is connected to a host.":
    "演示用的合成数据，没有连接任何宿主。",
  "Connecting…": "正在连接…",
  "Loading…": "加载中…",
  Retry: "重试",
  Dismiss: "关闭",
  Back: "返回",
  Details: "详情",
  "Correlation ID": "关联 ID",
  "Not authorized. Pair this browser with the desktop app again.":
    "未授权。请在桌面应用里重新配对这个浏览器。",
  "Forbidden. This browser may not use the workbench for these projects.":
    "无权访问。这个浏览器不能对这些项目使用工作台。",
  "Access was revoked. Everything read has been cleared.":
    "授权已被收回，已读取的内容已全部清除。",
  "The host is unreachable. What was read is still shown.":
    "无法连接宿主。已读取的内容仍然显示。",
  "The host has not implemented the workbench API yet.":
    "宿主尚未实现工作台接口。",
  "The host answered with an error.": "宿主返回了错误。",
  "Resynchronizing…": "正在重新同步…",
  "Resynchronized after the host asked for a reset": "宿主要求重置，已重新同步",
  "Resynchronized after reconnecting": "重新连接后已重新同步",
  "Resynchronized after the grant changed": "授权变更后已重新同步",
  "Reconnecting…": "正在重连…",
  "Real-time notices are unavailable; reading again every few seconds.":
    "实时通知不可用，每隔几秒重新读取一次。",
  "The history cursor expired, so the transcript was read again from its newest end.":
    "历史游标已失效，已从最新处重新读取。",
  "This row names a session this browser cannot see.":
    "这一行指向的会话此浏览器无权查看。",
  "Read-only in this phase": "本期只读",
  "One session authorized": "已授权一个会话",
  "The session changed. Review the conversation before sending again.":
    "会话已变化，请核对最新对话后再发送。",
  "No confirmation. Check operations before trying again.":
    "未收到确认，请先查看操作记录，避免重复发送。",
  "The message was not accepted.": "消息未受理。",
  "Sending…": "正在发送…",
  "Queue unavailable": "当前无法排队",
  "Message exceeds 8192 bytes": "消息超过 8192 字节",
  "Delivery status only. Read replies in the conversation.":
    "这里只显示投递状态，回复请看对话正文。",
  "Sending, approving, cancelling and resending are not wired to the host yet. This page sends nothing.":
    "发送、批准、取消与重投尚未接入宿主，这个页面不会发出任何内容。",
  "Not implemented by the host": "宿主未实现",
  "Not granted: the {scope} grant is missing": "未授权：缺少 {scope} 权限",
  "Not found, or not visible to this browser": "不存在，或此浏览器无权查看",
  Projects: "项目",
  Agents: "Agent",
  "All agents": "全部 Agent",
  "No projects are authorized.": "没有已授权的项目。",
  "No sessions in this project.": "这个项目没有会话。",
  "No session matches this agent.": "这个 Agent 在当前项目没有会话。",
  "no sessions": "无会话",
  "More sessions": "更多会话",
  "Pick a session": "选择一个会话",
  "Pick a session from the list to read it.": "从列表中选择一个会话来阅读。",
  "Pick a project": "选择一个项目",
  "This project has no sessions yet.": "这个项目还没有会话。",
  "Same name as another project; told apart by its ID":
    "与另一个项目同名，以 ID 区分",
  "Installing, being online or completing a handshake says nothing about whether an Agent can send or receive.":
    "安装、在线或握手成功，都不代表这个 Agent 能否收发。",
  "Open session": "打开会话",
  State: "状态",
  Instance: "实例",
  "Native ID": "原生 ID",
  Mode: "模式",
  Engine: "引擎",
  Version: "版本",
  Project: "项目",
  Newest: "回到最新",
  "Copy as plain text": "复制纯文本",
  Copied: "已复制",
  "Older messages": "更早的消息",
  "No older messages.": "没有更早的消息。",
  "Transcript unavailable": "正文暂不可读",
  "Only part of the transcript is readable.": "只能读到一部分正文。",
  "Nothing read yet.": "还没有内容。",
  Operations: "操作",
  Exchanges: "往来",
  Requests: "待审批",
  Undelivered: "未送达",
  Capabilities: "能力",
  "System receipt": "系统回执",
  "System receipts": "系统回执",
  "A receipt is the host's record of a delivery, not a reply from a model.":
    "回执是宿主对一次投递的记录，不是模型的回复。",
  "Receipts without a session": "未关联回执",
  "Receipts that name no session this browser can see.":
    "指向此浏览器无权查看的会话的回执。",
  "No operations for this session.": "这个会话没有操作。",
  "Open the session": "打开会话",
  "Replies {id}": "回复 {id}",
  "Replied by {id}": "由 {id} 回信",
  "Explicit reply": "明确回信",
  "Delivered; the target's turn ran, but no reply was sent":
    "已投递，对方运行了一轮，但没有回信",
  "Delivered; no reply was sent": "已投递，未回信",
  "Reply requested": "要求回信",
  "No reply requested": "未要求回信",
  "The body was not stored.": "正文未保留。",
  "The body is restricted.": "正文受限，未下发。",
  "No exchanges for this session.": "这个会话没有往来。",
  "Pending requests": "待处理的请求",
  "No pending requests.": "没有待处理的请求。",
  Expired: "已过期",
  "Expires {time}": "{time} 到期",
  "Decide in the desktop app": "请在桌面应用里处理",
  "Undelivered messages": "未送达的消息",
  "No undelivered messages.": "没有未送达的消息。",
  "Deadline {time}": "{time} 截止",
  "Offered by the host": "宿主允许",
  "Resending, queueing and cancelling stay on the desktop app in this phase.":
    "本期重投、排队与取消只在桌面应用里进行。",
  "Agent capabilities": "Agent 能力",
  "Session capabilities": "会话能力",
  "The host returned no capabilities. Nothing is assumed.":
    "宿主没有返回能力信息，不做任何推断。",
  "Evidence {time}": "依据 {time}",
  "Missing from the list counts as unavailable.": "未列出的能力按不可用处理。",
  Health: "健康",
  "No channel information.": "没有通道信息。",
  "Agent health": "Agent 健康",
  "Read-only": "只读",
  Language: "语言",
  Theme: "主题",
  Light: "浅色",
  Dark: "深色",
  Offline: "离线",
  "What was read is still shown.": "已读取的内容仍然显示。",
  "The host is unreachable.": "无法连接宿主。",
  "The host is busy. Try again shortly.": "宿主忙，请稍后再试。",
  "The host refused the request.": "宿主拒绝了这次请求。",
  "The host's answer was not shaped as the specification says":
    "宿主返回的数据与约定的格式不符",
  "Nothing more can be shown until the desktop app restores access.":
    "在桌面应用恢复授权之前，无法显示更多内容。",
  Pickup: "领取",
  "Idle wake": "空闲唤醒",
  Feature: "能力项",
  Evidence: "依据",
  Checked: "检查于",
  Installed: "安装",
  Availability: "在线状态",
  "The Agent": "所在 Agent",
  "Not offered": "不可用",
  "Pick a session to see what its Agent can do for it.":
    "选择一个会话，查看它的 Agent 能为它做什么。",
  Send: "发送",
  Interrupt: "中断",
  Steer: "追加",
  Writing: "输入区",
  Message: "消息",
  "Turn {id}": "轮次 {id}",
  "No session in hand": "未选择会话",
  "Lists of the whole device; pick a session to see its own.":
    "整台设备的列表；选择会话后显示它自己的。",
  Reply: "回信",
  Sent: "发出",
  Received: "收到",
  More: "更多",
  "Other sessions": "其他会话",
  "No reason was given.": "宿主没有给出原因。",
  "No action is offered.": "宿主没有提供可用的操作。",
  Cut: "已截断",
  "Custom answer allowed": "可自定义回答",
} as const;

export type Key = keyof typeof zh;

/** The line, in the interface language, with its placeholders filled. */
export function t(language: Language, key: Key, values?: Values): string {
  return line(language, zh, key, values);
}
