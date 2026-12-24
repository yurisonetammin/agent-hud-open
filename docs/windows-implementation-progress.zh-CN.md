# Windows 实施进度 · M0 / M1

当前分支：`cursor/windows-cursor-codex-m1-112f`  
基线提交：`92c1d9a2`（Agent HUD Open 0.1.2）  
记录时间：2026-12-24 23:30 前后（Asia/Shanghai）  
范围：M0 基线与 M1 Cursor ↔ Codex 双向通道。用户已授权改 Hook / MCP 并发真实测试任务。

用户原先未跟踪的任务书、验收表和 OpenAPI 草案保持原样，没有纳入本次代码提交。

## 当前批次目标

Windows 上 Cursor IDE 与 Codex 要能各自主动发任务，并收到对方的明确回信。Codex CLI 与 Codex Desktop 分开记录。

本轮在用户授权后做了实机联调。双向闭环尚未通过，下面按通过 / 失败分开写。

## 差距（实施前）

- Cursor 的 Hook 启动是 `POSIX_ONLY`，品牌 `STOP` / `FITTINGS_WITH_TOOLS` 也只开 POSIX。Windows 上 Cursor 不能收件。
- Windows Hook 安装器按分组布局改写，Cursor 是扁平 `hooks.<event>[]`。即便打开启动开关，也会写错格式。
- Cursor 的 MCP 调用不带会话。Windows `app_ancestors` 返回空列表，两个会话并行时无法可靠认出发件人。
- `call_note` 只认 `session_id` 和 `PreToolUse`。Cursor 用 `conversation_id` 和 `preToolUse`。
- 消息宿主另建的 `SessionStarts` 没有绑上 Codex 首轮审批队列。
- 本机 Cursor MCP 手写参数是 `--client cursor`，启动器原先只认 `--client=cursor`。

## 已改文件

- `src/crates/agents/src/cursor/{hooks,brand,mod}.rs`
- `src/crates/agents/src/hooks/{windows,tests}.rs`
- `src/crates/agents/tests/golden.rs`、`src/crates/agents/tests/golden/hook_formats.json`
- `src/crates/platform/src/hooks/{call_note,entry,clients,mailbox}.rs`
- `src/crates/platform/src/hooks/install/tests.rs`
- `src/crates/platform/src/delivery/{provider,targets}.rs`
- `src/crates/platform/src/client_features.rs`
- `src/crates/platform/src/os/mod.rs`
- `src/crates/platform/src/os/windows/{mod,process,files}.rs`
- `src/crates/host/src/{cli,messages}.rs`
- `src/crates/host/src/tools.rs`、`src/crates/host/src/tools/caller.rs`

实机联调没有再改上述源码。`src/apps/desktop/src-tauri/src/main.rs` 曾临时写入固定 Hook 所有者以便本机安装，联调后已恢复为 `canonical_executable = None`，没有提交。

## 实现要点

1. **Cursor Windows Hook**：按官方说明和本机已有 `hooks.json`，用 PowerShell 调用运算符 `& 'exe' --flag cursor`。只改 Cursor，不放开 TRAE / Kimi / CodeBuddy。
2. **扁平安装**：Windows 补丁按 `Layout::Handlers` 处理 Cursor，保留第三方 handler。
3. **发件身份**：Cursor 增加 `preToolUse` 调用记录；会话取 `conversation_id`；Windows 按同一应用目录向上走进程。
4. **收件**：继续走现有 `stop` → `followup_message`。空闲会话仍显示等待下一轮结束。
5. **Codex**：CLI 与 Desktop 共用队列和 MCP 线程元数据，但验收分开。
6. **会话目录**：Cursor 的 Windows 路径可以生成跳转目标。逐轮用量日志改读 `~/.agenthud/data/clients/cursor`。

## 自动化验证

工具链：默认 MSVC 缺少 `link.exe`，本次用 `stable-x86_64-pc-windows-gnu` 和 `C:\mingw64\bin`。

| 命令 | 结果 |
|---|---|
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-agents --lib -- --test-threads=2` | 765 通过，1 忽略 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-agents --test golden` | 通过 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-platform --lib -- --test-threads=2` | 694 通过，11 忽略 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-messaging --lib -- --test-threads=2` | 257 通过 |
| `pnpm run test:mcp` | 10 通过 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-host --lib` | 未能启动：`STATUS_ENTRYPOINT_NOT_FOUND` / `0xc0000139`。2026-12-24 23:28 复测仍失败，不记通过 |
| `pnpm run build:windows -- --debug`（GNU 工具链） | 生成 `target\debug\Agent HUD.exe` |

宿主测试失败不是通过。缺的是测试进程入口，旁边已有 `WebView2Loader.dll` 也不能让该测试二进制跑起来。

## 实机联调

为跑本分支代码，构建了 debug 包并复制到固定目录 `E:\agentgongztai\hud-m1-live\`。Open 默认入口仍不自动写客户端配置；本次是用户授权后的实机验证。

当前留下的配置状态：

- 正在运行的是 `E:\agentgongztai\hud-m1-live\Agent HUD.exe`，不是原来的 `E:\agentgongztai\Agent HUD\bin\agent-hud.exe`
- Cursor `hooks.json` 已写入本分支 Hook，CrossPet 第三方 handler 仍保留
- Cursor / Codex 的 `agent-hud` MCP 已指向 live 目录
- Codex `hooks.json` 已改到 live 程序；路径变化后 Codex 要求重新审查 Hook。CLI 测试用了 `--dangerously-bypass-hook-trust`
- 原配置备份在 `E:\agentgongztai\hud-m1-live-backup\`
- 有一条发给空闲 Cursor 会话的测试消息仍在等待该会话下一轮结束

### 通过

| 项 | 证据 |
|---|---|
| 本分支 Windows 包能启动，并装上 Cursor 扁平 Hook | `~\.cursor\hooks.json` 出现 `--completion-hook cursor`、`--call-note-hook cursor`，CrossPet 条目仍在 |
| Cursor / Codex MCP 能列出工具 | `cursor-agent mcp list-tools agent-hud` 列出 19 个工具；Codex CLI `list_sessions` 成功 |
| Codex CLI 可用完整路径调用 | `& 'C:\Program Files\WindowsApps\OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0\app\resources\codex.exe' --version` → `codex-cli 0.180.0-alpha.5.1` |
| Codex CLI 经 MCP 列出自己的会话 | 线程 `01a2a8a3-76e9-7d11-8626-2aeead028e68`，回信 `CODEX-CLI-LIST-OK n=8`，`self: true` |
| Codex Desktop 能被唤醒并执行回信 | 向空闲线程 `01a28493-079d-77c1-8a09-88b9d6472076` 发送 `m-982fe062225e`，返回 `Woke the thread in the Codex app`；Desktop 会话写入 `HUD-M1 DESKTOP-PING`，并调用 `send_message` 回复 `DESKTOP-REPLY-OK` |

### 失败 / 未闭环

| 项 | 结果 |
|---|---|
| Cursor 主动发给 Codex 并收到回信 | 未做成。本会话的 `agent-hud` MCP 发现失败；`cursor-agent status` 为未登录；当前 Cursor / worker 仍加载启动时的 13 条旧 Hook，没有跑到新装的 `preToolUse` / `stop` |
| Codex 发给 Cursor 并收到回信 | 未做成。CLI 向 `cursor:3a6f80da-4c34-4e9c-8746-b9e6b7311e35` 发送时，先因 HUD 未见 Cursor Hook 回报被拒绝。手工送入完整 `beforeSubmitPrompt` / `stop` 载荷后，HUD 记下 `hooks.at`，再次发送返回 `delivered: true` 且 `waitsForUser: true`，消息在等该空闲会话下一轮结束。这不是真实 Cursor 回合领取，也没有 Cursor 回信 |
| Codex Desktop 回信到达发件方 | Desktop 已发出 `DESKTOP-REPLY-OK`，HUD 返回 `delivered: true`。发件 CLI 线程随后出现 `turn_aborted` / `interrupted`。resume 后该线程明确说没有收到 `DESKTOP-REPLY-OK`，`get_replies` 为 `notKept` |
| PATH 上的独立 Codex CLI | `where.exe codex` 仍找不到。完整路径调用商店包内 CLI 成功，但不能把 PATH 阻塞写成已消失 |
| host 库测试 | 仍是 `0xc0000139`，不记通过 |

手工 Hook 载荷只用于确认“HUD 听到 Cursor Hook 之后，空闲会话会排队等轮末”。它不能代替真实 Cursor IDE 回合。

## 本机客户端

| 客户端 | 版本 / 位置 | 状态 |
|---|---|---|
| Cursor IDE | 3.36.4，`D:\cursor\Cursor.exe` | 已安装并在运行。Hook / MCP 已改到 live 目录 |
| Cursor Agent CLI | worker 自带 `cursor-agent` | `mcp list` 为 ready；`status` 为未登录，不能新开 CLI 回合 |
| Codex CLI（PATH） | 无 | `codex` 不在 PATH |
| Codex Desktop 商店版 | `OpenAI.Codex` 26.1218.6710.0 | 已安装并在运行 |
| Codex Desktop 内置 CLI | `...\resources\codex.exe`，`codex-cli 0.180.0-alpha.5.1` | 已用完整路径跑 `exec` |

## 未完成与阻塞

1. 需要正在运行的 Cursor IDE 重新加载新 Hook，并让一个真实 Cursor 会话调用 `send_message`、在 `stop` 领取回信。
2. Codex CLI 发件线程在 `exec` 结束后，回信排队回合被中断，发件方看不到明确回信。
3. `codex` 仍不在 PATH。
4. host 测试仍以 `0xc0000139` 退出。
5. MSVC 仍缺 `link.exe`。

A 批不记双向实机通过。

## 回滚

代码回到 `92c1d9a2` 并丢弃本分支改动。客户端配置用 `E:\agentgongztai\hud-m1-live-backup\` 覆盖回去，并重新启动原来的 `E:\agentgongztai\Agent HUD\bin\agent-hud.exe`。当前故意留着 live 配置，便于继续查 Cursor Hook 重载和 Codex 回信中断。

## 下一条可执行任务

让 Cursor IDE 重新加载 `~\.cursor\hooks.json` 后，用真实 Cursor 会话跑 A1 / A2。同时查 Codex CLI 在 `exec` 结束后回信回合被 `interrupted` 的原因。host 测试仍需先解决 `0xc0000139`。M2 之前不铺开 Web 工作台。
