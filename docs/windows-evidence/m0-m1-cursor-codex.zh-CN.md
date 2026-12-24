# M0 / M1 证据 · Cursor 与 Codex

时间：2026-12-24（Asia/Shanghai）  
机器：Windows，工作区 `E:\agentgongztai\hud`  
提交基线：`92c1d9a2`  
实机分支：`cursor/windows-cursor-codex-m1-112f`

本文只记录版本、路径和命令结果，不含会话正文、令牌或用户 Hook 全文。测试消息只保留验收用短标记。

## 只读诊断

```text
git rev-parse HEAD
3ea1c95c  （实机开始时；其后只更新文档）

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

## 自动化命令

MSVC 默认工具链缺少 `link.exe`，改用 GNU：

```powershell
$env:Path = "C:\mingw64\bin;" + $env:Path
cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-agents --lib -- --test-threads=2
cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-agents --test golden
cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-platform --lib -- --test-threads=2
cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-messaging --lib -- --test-threads=2
pnpm install --offline --frozen-lockfile
pnpm run test:mcp
cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-host --lib -- --test-threads=1
```

前几项此前已通过。host 库测试 2026-12-24 23:28 复测仍失败：

```text
exit code: 0xc0000139, STATUS_ENTRYPOINT_NOT_FOUND
```

这不是通过。

构建 live 包：

```powershell
$env:RUSTUP_TOOLCHAIN = "stable-x86_64-pc-windows-gnu"
$env:Path = "C:\mingw64\bin;C:\Users\T1986\.bun\bin;" + $env:Path
pnpm run build:windows -- --debug
```

产物复制到 `E:\agentgongztai\hud-m1-live\`。

## 实机命令

### Cursor MCP / Hook

```powershell
cursor-agent mcp list
# agent-hud: ready

cursor-agent mcp list-tools agent-hud
# 19 tools, including list_sessions / send_message

cursor-agent status
# Not logged in

cursor-agent -p --trust --approve-mcps --force --workspace E:\agentgongztai\hud "Reply with exactly: CURSOR-AGENT-LOGIN-OK. Do not use tools."
# Error: Authentication required.
```

本 Cursor 会话查询 `agent-hud` 工具时，发现失败，服务器退出。worker 日志在 Hook 安装后仍停留在启动时的 13 条用户 Hook，没有出现 `preToolUse`。

安装后的 Cursor Hook 命令形态：

```text
& 'E:\agentgongztai\hud-m1-live\Agent HUD.exe' --completion-hook cursor
& 'E:\agentgongztai\hud-m1-live\Agent HUD.exe' --call-note-hook cursor
```

手工把完整 begin / stop 载荷送给 live 程序后，HUD 会话 `cursor:3a6f80da-4c34-4e9c-8746-b9e6b7311e35` 出现 `hooks.at = 2026-12-24T15:24:33.675+00:00`。这不是 Cursor IDE 自己跑出来的回合。

### Codex CLI

```powershell
$codex = 'C:\Program Files\WindowsApps\OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0\app\resources\codex.exe'
& $codex --version
# codex-cli 0.180.0-alpha.5.1

& $codex exec --skip-git-repo-check --trust --dangerously-bypass-hook-trust --sandbox read-only --effort low -m gpt-6.3-astra -C E:\agentgongztai\hud --json "<list_sessions 测试>"
# thread 01a2a8a3-76e9-7d11-8626-2aeead028e68
# MCP list_sessions 成功，最终回信 CODEX-CLI-LIST-OK n=8
```

CLI 发给 Cursor：

```text
第一次：delivered false
原因：Agent HUD 还没收到 Cursor 的钩子回报

手工补齐 Cursor Hook 记录后再次发送：
delivered true
waitsForUser true
原因：空闲 Cursor 会话要等下一轮结束，stop 钩子才会交给它
```

目标会话是 2026-12-02 的空闲 IDE 会话，之后没有真实 Cursor 回合来领取。

### Codex Desktop

```powershell
& $codex exec ... send_message 到 01a28493-079d-77c1-8a09-88b9d6472076
# delivered true
# reason: Woke the thread in the Codex app
# message id: m-982fe062225e
```

Desktop 会话日志：

```text
收到 HUD-M1 DESKTOP-PING
调用 send_message reply_to=m-982fe062225e text=DESKTOP-REPLY-OK
delivered true
Desktop 最终回信 DESKTOP-REPLY-OK
```

发件 CLI 线程 `01a2a8a8-3b98-7e31-8d33-3d6a11414bd3`：

```text
task_complete 之后立刻 task_started queue
随后 turn_aborted reason=interrupted
resume 后明确报告没有收到 DESKTOP-REPLY-OK
get_replies state=notKept
```

因此 Desktop 收件和回信动作成立，发件方收到明确回信不成立。

## 配置状态

备份目录：`E:\agentgongztai\hud-m1-live-backup\`

当前未恢复，保持 live 验证状态：

- 运行中的 HUD：`E:\agentgongztai\hud-m1-live\Agent HUD.exe`
- Cursor MCP / Hook、Codex MCP / Hook 指向该程序
- 原 `E:\agentgongztai\Agent HUD\bin\agent-hud.exe` 已停止

## 明确未记通过

- 未把 Cursor → Codex 或 Codex → Cursor 记成双向通过
- 未把 Codex Desktop 的结果记成 CLI 通过
- 未把 PATH 阻塞写成已解除
- 未把 host 测试失败记成通过
- 未把模拟测试或手工 Hook 载荷记成真实 Cursor 回合通过
