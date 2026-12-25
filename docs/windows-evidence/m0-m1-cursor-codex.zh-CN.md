# M0 / M1 证据 · Cursor 与 Codex

时间：2026-12-24 至 2026-12-25（Asia/Shanghai）  
机器：Windows，工作区 `E:\agentgongztai\hud`  
提交基线：`92c1d9a2`  
实机分支：`cursor/windows-cursor-codex-m1-112f`

本文只记录版本、路径和命令结果，不含会话正文、令牌或用户 Hook 全文。测试消息只保留验收用短标记。载荷摘录已去掉邮箱字段。

## 只读诊断

```text
cursor --version
3.36.4

Cursor.exe
D:\cursor\Cursor.exe
ProductVersion 3.36.4

Codex Store
OpenAI.Codex 26.1218.6710.0
内置 CLI: C:\Program Files\WindowsApps\OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0\app\resources\codex.exe
codex-cli 0.180.0-alpha.5.1

PATH 上的 codex
where.exe codex
exit 1，未找到
```

官方依据： [Cursor Hooks](https://cursor.com/docs/hooks) 写明 Windows 桌面端通过 PowerShell 运行 hook 命令，并用 stdin 传入 JSON。`stop` 可返回 `followup_message`。

## 1. Cursor 是否加载最新 hooks.json

窗口日志：

```text
C:\Users\T1986\AppData\Roaming\Cursor\logs\20261224T233058\window2\output_20261224T233102\cursor.hooks.workspaceId-1798033692300.log
[2026-12-24T15:31:02.966Z] Loaded 20 user hook(s) for steps: sessionStart, sessionEnd, beforeSubmitPrompt, postToolUse, postToolUseFailure, afterShellExecution, afterMCPExecution, afterFileEdit, afterAgentThought, afterAgentResponse, subagentStop, preCompact, stop, preToolUse
```

这是 UTC，对应 Asia/Shanghai 23:31。此前 21:40 的旧窗口日志仍是 13 条，没有 `preToolUse`。

Worker 在 23:31:18 重载后的配置含：

```text
& 'E:\agentgongztai\hud-m1-live\Agent HUD.exe' --completion-hook cursor   timeout 5
& 'E:\agentgongztai\hud-m1-live\Agent HUD.exe' --call-note-hook cursor    timeout 10
```

真实进程命令行显示 Cursor 并不是直接执行上述字符串，而是：

```text
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -c
  Get-Content -LiteralPath 'C:\Users\T1986\AppData\Local\Temp\cursor-hooks-*\payload.json' -Raw -Encoding UTF8
  | & 'E:\agentgongztai\hud-m1-live\Agent HUD.exe' --call-note-hook cursor
```

父进程是 Worker `node.exe` 25128。工作目录观察值为 `E:\agentgongztai\hud`。配置 timeout：completion 5 秒，call-note 10 秒。PowerShell 包装在非 0 时原样退出。

真实载荷字段包括 `hook_event_name`、`conversation_id`、`generation_id`、`session_id`、`workspace_roots`、`tool_name`、`mcp_server_name`。本轮抓到的事件有 `preToolUse`、`postToolUse`、`postToolUseFailure`、`afterShellExecution`、`afterMCPExecution`、`afterFileEdit`、`afterAgentThought`。`stop` 要等本轮结束才会出现。

用 live 程序回放一条真实 `preToolUse` 载荷：

```text
--call-note-hook cursor
exit 0
stdout {}

--completion-hook cursor
exit 0
stdout {"continue":true}
```

HUD inbox 真实记录：

```text
sessionId cursor:bc-70167d40-593f-58bf-aadc-608fb656112f
turnId 1683611b-85b4-4946-b501-836e5454246a
workspace E:\agentgongztai\hud
state running
```

这不是手工构造的 begin / stop 载荷。

## 2. Agent Worker 会话与 MCP

```text
conversation_id / session_id
bc-70167d40-593f-58bf-aadc-608fb656112f

generation_id
1683611b-85b4-4946-b501-836e5454246a

cwd / workspace_roots
E:\agentgongztai\hud

Worker
name cursor-agent-worker-e4354ae2c4
cwd E:\agentgongztai\hud
node.exe pid 25128

MCP
Agent HUD.exe --mcp --client=cursor
父进程 25128

进程链
hook pid → 25128 node.exe → 21324 Cursor.exe → 22520 Cursor.exe
```

`composerHeaders` 中没有任何 `bc-` id。Worker 会话只出现在 Hook 观察里。Worker 载荷的 `cursor_version` 为 `1.0.0`，IDE 版本仍是 3.36.4。

MCP 工具名的真实形态：

```text
preToolUse     tool_name=MCP:hud_sessions   mcp_server_name=agent-hud
afterMCPExecution tool_name=hud_sessions    mcp_server_name=agent-hud
```

旧 `call_note` 解析要求 `mcp__agent-hud__send_message`，因此真实调用没有留下 `hook-channel\calls`。本轮已按上述形态修补，并重建 live 程序。

HUD 重启后：

```text
Grok Build daemon 拉起 `--mcp --client=cursor`
daemon.log 2026-12-24T15:52:37Z 与 16:13:05Z Loading MCP server user-agent-hud
Worker mcp_disk_discovery_freshness_mismatch extra_tool_count=19
live HUD stdio tools/list 仍返回 19
本会话 GetDynamicTools agent-hud 仍失败
```

## 3. 为什么 51 条 composerHeaders 只剩两条旧会话

```text
DB
C:\Users\T1986\AppData\Roaming\Cursor\User\globalStorage\state.vscdb

composerHeaders 51
composerData:     83
drafts             6
有 name 或 checkpoint 5
无 name 且无 checkpoint 46
30 天内且有 name/checkpoint 3
HUD 历史里的旧 IDE 会话 2
```

30 天内三条：

```text
e0cafdc7-860d-40bb-98aa-5c3fe3a48eab  Cursor agent token usage
a96a8aef-e717-4c79-b7cd-cecd9408d976  Project enhancement and bug fixes  archived
3a6f80da-4c34-4e9c-8746-b9e6b7311e35  Project enhancement and bug fixes
```

`sessions.rs` 丢掉草稿，以及既无名字也无 checkpoint 的行。未命名行在 `composerData` 里同样没有 `name`，`text` 为空。当前 Worker 会话不在该库。`list_sessions` 只列最近 24 小时，所以当时看不到这两条旧 IDE 会话；Hook 恢复后，当前 Worker 会话出现在列表里。

## 4. 真实双向

没有把 `reachable` 手工改成 true。下列 `delivered` 与 `reachable` 都是 HUD 当时返回的值。

### A1 Cursor → Codex Desktop

```text
send_message to 01a28493-079d-77c1-8a09-88b9d6472076
require_reply true
text HUD-M1 A1-DESKTOP
message m-8f4bedc1b355
Desktop 日志写入该消息，并调用 send_message reply_to=m-8f4bedc1b355 text=A1-DESKTOP-OK
HUD delivered true
原因：这一轮结束时，它的停止钩子会把消息作为下一条输入交给会话。
排队文件 m-aee8c8dfbad3.json

2026-12-25 00:00（Asia/Shanghai）真实 stop：
completion loopCount=0
turnId=run-bb428635-0605-4003-9d06-ed70f9808a6f
随后本 Cursor 会话收到：
[Agent HUD · 来自 Codex · m-aee8c8dfbad3 · 回复 m-8f4bedc1b355]
A1-DESKTOP-OK
队列文件改为 m-aee8c8dfbad3.claim
新回合 generation_id=b51990b7-e8eb-5a14-9e4e-4cd0fe226cb5
```

### A1 Cursor → Codex CLI

```text
CLI exec 线程 01a2a8af-2145-7da2-ad28-af1fe758489b
第一次 exec 在收到消息前结束，回信 CLI-HOLDER-READY
随后 send_message 返回 Woke the thread in the Codex app
该线程日志写入 HUD-M1 A1-CLI
send_message reply_to=m-746df009eaa8 text=A1-CLI-OK
排队文件 m-6f8fda243774.json

2026-12-25 00:06（Asia/Shanghai）真实 stop：
completion loopCount=1
turnId=stop-hook-followup:bc-70167d40-593f-58bf-aadc-608fb656112f:run-bb428635-0605-4003-9d06-ed70f9808a6f:eca5a4c3c9e81acf:1:run
随后本 Cursor 会话收到：
[Agent HUD · 来自 Codex · m-6f8fda243774 · 回复 m-746df009eaa8]
A1-CLI-OK
队列文件改为 m-6f8fda243774.claim
新回合 generation_id=e0e0105f-8658-5ed8-be2b-261a2f0acde8
```

CLI 与 Desktop 分开记。CLI 线程是 `codex exec` 拉起的；`exec` 退出后由 Codex 应用唤醒，不能写成 CLI 进程仍在领取。

### A2 Codex → Cursor

Desktop：

```text
Desktop 调用 send_message
to cursor:bc-70167d40-593f-58bf-aadc-608fb656112f
text HUD-M1 A2-DESKTOP-PING
delivered true
原因：这一轮结束时，它的停止钩子会把消息作为下一条输入交给会话。
排队文件 m-25560969b59a.json

2026-12-25 00:18（Asia/Shanghai）真实 stop：
completion loopCount=2
turnId=stop-hook-followup:bc-70167d40-593f-58bf-aadc-608fb656112f:run-bb428635-0605-4003-9d06-ed70f9808a6f:5be4c1a3a40b41b7:2:run
随后本 Cursor 会话收到：
[Agent HUD · 来自 Codex · m-25560969b59a]
HUD-M1 A2-DESKTOP-PING
队列文件改为 m-25560969b59a.claim
新回合 generation_id=78ff42cf-78d9-5f54-b6ed-21cd94d77d70
本会话当时未能调用 send_message 回信：agent-hud MCP 发现失败

2026-12-25 10:02（Asia/Shanghai）MCP 恢复后：
list_sessions self=true id=cursor:bc-70167d40-593f-58bf-aadc-608fb656112f
send_message reply_to=m-25560969b59a text=完成
delivered true
回信 id m-08d184a90ebc
Desktop 线程 01a28493-079d-77c1-8a09-88b9d6472076 随后完成该轮
```

CLI：

```text
thread 01a2a8b1-c486-7600-bc5e-f5e46155e283
send_message to cursor:bc-70167d40-593f-58bf-aadc-608fb656112f
text HUD-M1 A2-CLI
delivered true
原因同上
排队文件 m-4dc0b19911f9.json
CLI 最终输出 A2-CLI-SENT
```

第一次真实 `stop` 交了 `A1-DESKTOP-OK`。第二次真实 `stop` 交了 `A1-CLI-OK`。第三次真实 `stop` 交了 `HUD-M1 A2-DESKTOP-PING`。第四次真实 `stop` 交了 `A2-DESKTOP-SENT`：

```text
completion loopCount=3
turnId=stop-hook-followup:bc-70167d40-593f-58bf-aadc-608fb656112f:run-bb428635-0605-4003-9d06-ed70f9808a6f:21f5cc0b9c972165:3:run
本会话收到 A2-DESKTOP-SENT
队列文件改为 m-32ee82351b20.claim
新回合 generation_id=af987c6a-6e03-58cc-b4f8-c5c676e419f2
```

`A2-CLI` 没有被后续 `stop` 领取。2026-12-25 00:37（Asia/Shanghai）该消息过期：

```text
m-4dc0b19911f9.json cancelledAt/untakenAt 已写入
m-4dc0b19911f9.claim 内容为 untaken
当时 hook-channel chain count=4
```

Cursor 的 `stop` 每次只返回一条 `followup_message`。A2 Desktop 回信已在 10:02 发出。A2-CLI-2 在 10:06 由真实 `stop` 领取，10:07 已回信。

2026-12-25 10:04 Codex CLI 另发：

```text
thread 01a2aaf0-8d5c-7540-b49a-bc2466cc43dc
origin host=cli hostVerified=true
send_message to cursor:bc-70167d40-593f-58bf-aadc-608fb656112f
text HUD-M1 A2-CLI-2
delivered true
排队文件 m-3a99d6638f72.json
```

2026-12-25 10:06（Asia/Shanghai）真实 stop：

```text
completion loopCount=0
turnId=run-2cffb381-d17f-4b49-bc68-263126f7f5eb
session-observation delivered=m-3a99d6638f72
随后本 Cursor 会话收到：
[Agent HUD · 来自 Codex · m-3a99d6638f72]
HUD-M1 A2-CLI-2
队列文件改为 m-3a99d6638f72.claim
takenAt 2026-12-25 10:06:23
```

2026-12-25 10:07 本会话真实 send_message：

```text
list_sessions self=true id=cursor:bc-70167d40-593f-58bf-aadc-608fb656112f
send_message reply_to=m-3a99d6638f72 text=完成
delivered true
原因：Woke the thread in the Codex app
回信 id m-72c3dd36def3
CLI 拉起的线程 01a2aaf0-8d5c-7540-b49a-bc2466cc43dc
在 10:07:34 写入该回信
回合 01a2aaf4-10f4-7612-9a74-8a42389a8b60 于 10:07:40 完成
list_sent_messages execution.state=completed
```

CLI 与 Desktop 仍分开记。该线程由 `codex exec` 拉起；回信时 `exec` 已退出，由 Codex 应用唤醒该线程，不能写成 CLI 进程仍在领取。

### A3 两个 Cursor 会话并行

2026-12-25 10:12 `list_sessions` 仍只有一个 `state=running` 的 Cursor 会话：`cursor:bc-70167d40-593f-58bf-aadc-608fb656112f`。`cursor:3a6f80da-4c34-4e9c-8746-b9e6b7311e35` 为空闲。`hud_sessions` active 也只有这一条 running。

本机尝试再开第二个真实 Cursor 回合：

```text
cursor-agent status
Not logged in

cursor-agent -p "HUD-M1 A3 probe..."
Error: Authentication required. Please run 'agent login' first, or set CURSOR_API_KEY environment variable, or pass --api-key-file, or set CURSOR_API_KEY_FILE.
exit 1

环境变量 CURSOR_API_KEY / GROK_BUILD_API_KEY / CURSOR_API_KEY_FILE 均未设置
未执行 agent login，避免弹出登录

HUD start_session client=cursor
delivered false
原因：只能发给 Claude Code、Codex、DeepSeek Harness、Cursor、TRAE、WorkBuddy、ZCode、Qoder、Kimi Code、Pi 和 OpenCode 会话。
list_sessions.startFolders 没有 cursor

cursor.cmd --help 列出子命令 agent
cursor.cmd agent -h 仍打印桌面主帮助，没有拉起新会话

本机 self-hosted worker 4 个，同机不同仓库目录
当前云端 Cursor 会话只有 bc-70167d40-593f-58bf-aadc-608fb656112f 在跑
```

因此 A3 不能做两个正在跑的 Cursor 会话并行，也不能验证同名会话不串话。已观察到的定向入队：`m-17b5eee91098` 只出现在 `cursor--3a6f80da-...` 队列，本会话队列没有这条消息。这不是 A3 通过。

2026-12-25 13:42 再查：

```text
主 HUD 当时没在听，list_sessions 报 Agent HUD is not listening
重新启动 E:\agentgongztai\hud-m1-live\Agent HUD.exe 后 MCP 恢复
window1 / window2 日志都 Loaded 20 user hook(s)，含 preToolUse 与 stop

用户打开的第二个会话：
cursor:961b58bb-a926-4504-800e-91ddd69d7868
title 开新会话
project E:\agentgongztai\Agent HUD
13:40:24 Hook 观察 state=running
随后 list_sessions / hud_session 为 idle，reachable null
```

2026-12-25 13:44 本会话真实 send_message：

```text
to cursor:961b58bb-a926-4504-800e-91ddd69d7868
text HUD-M1 A3-TO-B
require_reply true
delivered true
waitsForUser true
message m-4ad4fb93765a
from cursor:bc-70167d40-593f-58bf-aadc-608fb656112f
排队文件 cursor--961b58bb-.../m-4ad4fb93765a.json
expiresAt 2026-12-25 14:44:42
本会话队列没有这条消息
cursor:bc-182196a1-... 与 cursor:bc-ca4af06e-... 当时也在跑，它们没有该队列目录
发送后 961b58bb 仍 idle，updatedAt 仍是 2026-12-25T05:40:24.701Z
没有领取，没有回信
```

本会话再给自己发 `HUD-M1 A3-TO-A` 被拒绝：`这是你自己的会话。` 没有另造一条发给本会话的 A3 消息。A3 仍不记通过。

2026-12-25 13:53 `961b58bb` 结束一轮后：

```text
completion at 2026-12-25 13:53:20.493 Asia/Shanghai
session cursor:961b58bb-a926-4504-800e-91ddd69d7868
turnId 740bfbbd-3898-4537-a095-b96491a88e43
loopCount 0
m-4ad4fb93765a.json 随后只剩 m-4ad4fb93765a.claim
claim mtime 2026-12-25 13:53:20
messages.json state started
answered false
repliedBy null
本会话队列没有 m-4ad4fb93765a
```

2026-12-25 13:57 起出现新会话：

```text
cursor:bc-1f8689a8-2dec-44d4-ac9d-1cbd5fbfe8e1
project E:\agentgongztai\Agent HUD
13:57:46 Hook 观察 state=running
13:59:18 completion turnId run-7ed38689-e8d1-42ce-93cc-ada1fd8b84cc
该会话结束语写明收到 HUD-M1 A3-TO-B
reply_to m-4ad4fb93765a 被拒绝：不是这个会话收到的消息
随后 send_message 发给 cursor:bc-70167d40-593f-58bf-aadc-608fb656112f
正文 完成
message m-04e028d24383
replyTo null
只进入 cursor--bc-70167d40-... 队列
```

没有把这条不带 `reply_to` 的 `完成` 记成 `m-4ad4fb93765a` 的正式回信。

2026-12-25 14:07:51 本会话真实 stop 领取了这条回信：

```text
completion at 2026-12-25 14:07:51.012 Asia/Shanghai
session cursor:bc-70167d40-593f-58bf-aadc-608fb656112f
turnId run-1e36d55a-80ce-4721-8218-f0eec403d743
delivered m-04e028d24383
正文 完成
takenAt 2026-12-25 14:07:51.025
队列留下 m-04e028d24383.claim
messages.json state started
replyTo null
m-4ad4fb93765a answered 仍 false
bc-1f8689a8 队列仍只有 m-411bd837269e.json
961b58bb 队列仍只有 m-208557155df3.json 与旧 claim
这两个目标当时仍 idle，reachable 仍 null
```

2026-12-25 14:00 本会话再次真实 send_message：

```text
to cursor:bc-1f8689a8-2dec-44d4-ac9d-1cbd5fbfe8e1
text HUD-M1 A3-TO-C
require_reply true
delivered true
waitsForUser true
message m-411bd837269e
排队文件 cursor--bc-1f8689a8-.../m-411bd837269e.json
expiresAt 2026-12-25 15:00:02
961b58bb 队列没有这条消息
本会话队列没有这条消息

to cursor:961b58bb-a926-4504-800e-91ddd69d7868
text HUD-M1 A3-TO-B2
require_reply true
delivered true
waitsForUser true
message m-208557155df3
排队文件 cursor--961b58bb-.../m-208557155df3.json
bc-1f8689a8 队列没有这条消息
本会话队列没有这条消息

发送后两个目标都是 idle，reachable 仍 null
没有领取，没有回信
本会话再给自己发 HUD-M1 A3-TO-A 仍被拒绝：这是你自己的会话。
```

2026-12-25 14:11 再查：

```text
用户要求结束 bc-1f8689a8 当前轮
14:11:22.238 completion turnId run-fbad5917-fddd-4552-bf0d-759121195586
随后 stop 领取 m-411bd837269e
队列留下 m-411bd837269e.claim
messages.json state started
961b58bb 队列没有这条消息
本会话队列没有这条消息

14:12:43 bc-1f8689a8 send_message
reply_to m-411bd837269e
正文 A3-C-OK
message m-49835e6f4e8f
只进入 cursor--bc-70167d40-... 队列

961b58bb 仍 idle，reachable 仍 null
m-208557155df3.json 仍在，takenAt 空
没有 reply_to=m-208557155df3 的回信
```

2026-12-25 14:14:37 本会话真实 stop 领取了这条回信：

```text
delivered m-49835e6f4e8f
takenAt 2026-12-25 14:14:37.753
正文 A3-C-OK
replyTo m-411bd837269e
发送方 cursor:bc-1f8689a8-2dec-44d4-ac9d-1cbd5fbfe8e1
队列留下 m-49835e6f4e8f.claim
messages.json state started
961b58bb 队列没有这条回信
m-208557155df3 仍未领取
```

2026-12-25 13:56 旧会话转入 Project：

```text
engine log 2026-12-25 13:56:28.257 Asia/Shanghai
transfer local/961b58bb-a926-4504-800e-91ddd69d7868 -> cloud: 148 blobs (0 prompt), 0 missing
随后出现 cursor:bc-1f8689a8-2dec-44d4-ac9d-1cbd5fbfe8e1
同标题 New conversation，同工作区 E:\agentgongztai\Agent HUD
旧 id 最后 Hook 2026-12-25 13:56:30.460
HUD 仍把两个 id 列成两个会话
发给旧 id 的排队消息没有改投到新 id
```

2026-12-25 14:26 用户批准后，本会话只向新 id 重发：

```text
to cursor:bc-1f8689a8-2dec-44d4-ac9d-1cbd5fbfe8e1
text HUD-M1 A3-TO-C2
require_reply true
delivered true
waitsForUser true
message m-d52ad268bf58
sentAt 2026-12-25 14:26:06.879 Asia/Shanghai
排队文件 cursor--bc-1f8689a8-.../m-d52ad268bf58.json
expiresAt 2026-12-25 15:26:06
没有发给 cursor:961b58bb-a926-4504-800e-91ddd69d7868
旧 id 队列没有这条消息
本会话队列没有这条消息

目标上一轮 completion 2026-12-25 14:26:06.375
这次 stop 早于入队，没有领取
发送后目标 idle，reachable 仍 null
```

2026-12-25 14:26:55 新 id 结束下一轮后：

```text
takenAt 2026-12-25 14:26:55.114
队列留下 m-d52ad268bf58.claim
messages.json state started
answered true
repliedBy m-b1b857a77f7d
旧 id 队列没有这条消息

14:27:07.767 bc-1f8689a8 send_message
reply_to m-d52ad268bf58
正文 A3-C2-OK
message m-b1b857a77f7d
只进入 cursor--bc-70167d40-... 队列
```

2026-12-25 14:27:48 本会话真实 stop 领取了这条回信：

```text
completion at 2026-12-25 14:27:48.334 Asia/Shanghai
session cursor:bc-70167d40-593f-58bf-aadc-608fb656112f
turnId run-47390f3b-6a27-44a4-923e-d4c9f6cffa15
delivered m-b1b857a77f7d
takenAt 2026-12-25 14:27:48.347
正文 A3-C2-OK
replyTo m-d52ad268bf58
发送方 cursor:bc-1f8689a8-2dec-44d4-ac9d-1cbd5fbfe8e1
队列留下 m-b1b857a77f7d.claim
messages.json state started
旧 id 队列没有这条回信
```

2026-12-25 14:29:11 HUD 通知：

```text
message m-4544e2655f99
正文写明 m-208557155df3 已移除，没有确认是否送到
messages.json 现为 state uncertain，code mayHaveRun
旧 id 队列文件 m-208557155df3.json 仍在，takenAt 空
没有领取记录，没有 reply_to 回信
没有重发
```

A3 按这次重发给新 id 的领取和 `reply_to` 回信记闭环。旧 id 上被移除的 `A3-TO-B2` 不记领取。

### A4 空闲 Cursor 收件

```text
cursor:3a6f80da-4c34-4e9c-8746-b9e6b7311e35
state idle
reachable null
原因：Agent HUD 不会让空闲的 Cursor 会话开始新一轮：消息会等到这个会话下一轮结束时由停止钩子交给它；一小时内没有轮次结束就过期。

2026-12-25 00:25（Asia/Shanghai）后：
m-e11dabb74a96.json cancelledAt/untakenAt 已写入
m-e11dabb74a96.claim 内容为 untaken
空闲会话没有领取 HUD-M1 CLI-TO-CURSOR-3

2026-12-25 10:12（Asia/Shanghai）本会话再发：
send_message to cursor:3a6f80da-4c34-4e9c-8746-b9e6b7311e35
text HUD-M1 A4-IDLE-2
message m-17b5eee91098
delivered true
waitsForUser true
排队文件 cursor--3a6f80da-.../m-17b5eee91098.json
expiresAt 2026-12-25 11:12:01
发送后该会话仍 idle，reachable 仍 null
updatedAt 仍是 2026-12-24T15:24:33.675Z
本会话没有收到这条消息

2026-12-25 11:12（Asia/Shanghai）后：
m-17b5eee91098.json cancelledAt/untakenAt 已写入
m-17b5eee91098.claim 内容为 untaken

2026-12-25 14:09:32 本会话真实 stop 领取 HUD 通知：
delivered m-a9b0982efc70
正文写明 m-17b5eee91098 已取消，没有送到
messages.json 现为 state cancelled，code cancelled
没有重发这条消息
该通知不用回复

2026-12-25 13:44 发给 idle 会话 961b58bb 的 m-4ad4fb93765a
同样没有让该会话开始新一轮
该消息后来在 13:53 的真实 stop 被领取，不是空闲唤醒

2026-12-25 14:00 再查：
cursor:3a6f80da-4c34-4e9c-8746-b9e6b7311e35 仍 idle，list_sessions.reachable 仍 null
cursor:bc-1f8689a8-2dec-44d4-ac9d-1cbd5fbfe8e1 发送 A3-TO-C 后仍 idle，reachable 仍 null
cursor:961b58bb-a926-4504-800e-91ddd69d7868 发送 A3-TO-B2 后仍 idle，reachable 仍 null
没有把 reachable 写成 true

2026-12-25 14:26 再查：
向 idle 的 bc-1f8689a8 重发 A3-TO-C2 后，该会话没有自己开始新一轮
list_sessions.reachable 仍 null
消息等到 14:26:55 的下一轮 stop 才被领取
2026-12-25 14:30 list_sessions：
cursor:bc-1f8689a8-... idle，reachable null
cursor:961b58bb-... idle，reachable null
cursor:3a6f80da-... idle，reachable null
没有把 reachable 写成 true
```

支持的收件通道只有回合结束时的 `stop` / `followup_message`。官方文档把 `followup_message` 定义在 `stop` 且回合完成后，用来自动提交下一条用户消息。没有空闲唤醒接口。`cursor://` 在 Windows 上仍未验证，而且它只用于打开会话，不是收件通道。没有把 `reachable` 写成 true。

收件速度的实际限制：

```text
每次 stop 只交一条 followup_message
两次领取间隔约等于上一回合时长，本轮见到约 9 到 11 分钟
HUD 对 Cursor 连续 follow-up 上限 most=4
Cursor 文档默认 loop_limit=5
连续 4 次 follow-up 后，下一条要等用户自己开始的回合结束
空闲会话不会被 stop 唤醒
消息一小时未领取就过期
```

2026-12-25 00:43 再次重拉 MCP 后：

```text
daemon.log 16:43:34Z / 16:43:46Z Loading MCP server user-agent-hud
Worker 工具缓存 mtime 仍是 2026-12-24 23:32:26
live HUD stdio tools/list 仍返回 19
本会话 GetDynamicTools agent-hud 仍失败
随后 mcp_auth 提示被用户拒绝

2026-12-25 10:00 机器重连后：
Cursor 窗口日志 Loaded 20 user hook(s)
主 HUD 进程当时不在，MCP 中继在，list_sessions 报 Agent HUD is not listening
重新启动 live Agent HUD.exe 后 list_sessions 与 send_message 可用
```

## 自动化命令

MSVC 默认工具链缺少 `link.exe`，改用 GNU：

```powershell
$env:Path = "C:\mingw64\bin;" + $env:Path
cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-platform --lib -- --test-threads=2
cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-host --lib -- --test-threads=1
pnpm run build:windows -- --debug
```

host 库测试仍失败：

```text
exit code: 0xc0000139, STATUS_ENTRYPOINT_NOT_FOUND
```

这不是通过。

## 配置状态

备份目录：`E:\agentgongztai\hud-m1-live-backup\`

当前未恢复，保持 live 验证状态：

- 运行中的 HUD：`E:\agentgongztai\hud-m1-live\Agent HUD.exe`
- Cursor MCP / Hook、Codex MCP / Hook 指向该程序
- 原 `E:\agentgongztai\Agent HUD\bin\agent-hud.exe` 已停止

## 明确未记通过

- 已把 Cursor 领取 A2 Desktop 任务 `HUD-M1 A2-DESKTOP-PING` 和确认 `A2-DESKTOP-SENT` 记成通过
- 已把 Cursor 对 A2 Desktop 的真实 `send_message` 回信记成通过
- 已把空闲 Cursor 消息过期且 `untaken` 记成 A4 限制证据
- 已把 Cursor 领取 `A2-CLI-2` 并真实回信记成通过
- 已把 Cursor 领取 A1 Desktop 回信 `A1-DESKTOP-OK` 和 A1 CLI 回信 `A1-CLI-OK` 记成通过
- 已把重发给 `bc-1f8689a8` 的 `A3-TO-C2` 领取、`reply_to` 回信和本会话领取 `A3-C2-OK` 记成通过
- 未把旧 id 上被移除的 `m-208557155df3` 记成已领取
- 未把空闲 Cursor 即时收件记成通过。A4-IDLE-2 已过期 untaken。14:26 发给 idle 目标的消息也没有唤醒它
- 未把 Codex Desktop 的结果记成 CLI 通过
- 未把 PATH 阻塞写成已解除
- 未把 host 测试失败记成通过
- 未把模拟测试或手工 Hook 载荷记成真实 Cursor 回合通过
