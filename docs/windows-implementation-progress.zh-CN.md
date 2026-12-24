# Windows 实施进度 · M0 / M1

当前分支：`cursor/windows-cursor-codex-m1-112f`  
基线提交：`92c1d9a2`（Agent HUD Open 0.1.2）  
记录时间：2026-12-24 22:28 之后（Asia/Shanghai）  
范围：只做 M0 基线与 M1 Cursor ↔ Codex 双向通道。未改用户真实客户端配置，未向真实会话发任务。

用户原先未跟踪的任务书、验收表和 OpenAPI 草案保持原样，没有纳入本次代码提交。

## 当前批次目标

Windows 上 Cursor IDE 与 Codex 要能各自主动发任务，并收到对方的明确回信。Codex CLI 与 Codex Desktop 分开记录。本轮先补齐 Windows Hook、发件身份、会话定位、领取、执行、回信和多会话隔离；真实双向联调仍待用户授权。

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

## 实现要点

1. **Cursor Windows Hook**：按官方说明和本机已有 `hooks.json`，用 PowerShell 调用运算符 `& 'exe' --flag cursor`。只改 Cursor，不放开 TRAE / Kimi / CodeBuddy。启动标为未验证，因为还没有在真实 Cursor 回合里跑过 Agent HUD 自己的 Hook。
2. **扁平安装**：Windows 补丁按 `Layout::Handlers` 处理 Cursor，保留第三方 handler，支持带空格和单引号的路径，重复安装不叠加，卸载只去掉自己的条目。`target` 目录里的程序不能当固定 Hook 所有者。
3. **发件身份**：Cursor 增加 `preToolUse` 调用记录；会话取 `conversation_id`；Windows 按同一应用目录向上走进程，并核对用户和启动时间。两个会话同时在跑且无法唯一确定时拒绝，不按标题或最近窗口猜测。
4. **收件**：继续走现有 `stop` → `followup_message`。空闲会话仍显示等待下一轮结束，没有开放即时唤醒。
5. **Codex**：CLI 与 Desktop 共用队列和 MCP 线程元数据，但验收分开。消息宿主的 `SessionStarts` 现在绑定 `with_codex_requests`。本机商店版 Desktop 内置 CLI 为 `0.180.0-alpha.5.1`，高于队列所需的 0.149.0。
6. **会话目录**：Cursor 的 Windows 路径（盘符、UNC）可以生成跳转目标。逐轮用量日志改读 `~/.agenthud/data/clients/cursor`。

## 验证结果

工具链：默认 MSVC 缺少 `link.exe`，本次用 `stable-x86_64-pc-windows-gnu` 和 `C:\mingw64\bin`。

| 命令 | 结果 |
|---|---|
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-agents --lib -- --test-threads=2` | 765 通过，1 忽略 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-agents --test golden` | 通过 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-platform --lib -- --test-threads=2` | 694 通过，11 忽略 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-messaging --lib -- --test-threads=2` | 257 通过 |
| `pnpm run test:mcp` | 10 通过 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-host --lib` | 未能启动：测试程序缺少 `WebView2Loader.dll`（`STATUS_ENTRYPOINT_NOT_FOUND` / `0xc0000135`） |

新增回归覆盖：Cursor PowerShell 安装/卸载、第三方 Hook 保留、`target` 路径拒绝、`conversation_id` 调用记录、Windows 进程祖先、单会话 Cursor 发件、双会话歧义拒绝、Codex 审批接线编译。

## 本机客户端（只读）

| 客户端 | 版本 / 位置 | 状态 |
|---|---|---|
| Cursor IDE | 3.36.4，`D:\cursor\Cursor.exe` | 已安装并在运行。用户 `~\.cursor\hooks.json` 与 `mcp.json` 未改 |
| Codex CLI（PATH） | 无 | `codex` 不在 PATH |
| Codex Desktop 商店版 | `OpenAI.Codex` 26.1218.6710.0 | 已安装并在运行 |
| Codex Desktop 内置 CLI | `...\resources\codex.exe`，`codex-cli 0.180.0-alpha.5.1` | 只读查到版本 |

## 未完成与阻塞

真实 A1 / A2 需要同时满足：

1. 用户授权改 Cursor / Codex 的 Hook 与 MCP 配置，或在隔离配置目录里启用。
2. 用户授权向真实 Cursor、Codex CLI、Codex Desktop 会话发任务并消耗额度。
3. 本机构建出可运行的 Agent HUD，并完成 Hook 监听。当前 Open 入口没有 `canonical_executable`，便携/开发目录不会自动写第三方配置。
4. Codex CLI 需单独安装或把商店包内的 `codex.exe` 纳入 PATH 后再验，不能拿 Desktop 结果代替。

在这些条件具备前，A 批保持「模拟通过 / 待验」，不记实机通过。

## 回滚

回到 `92c1d9a2` 并丢弃本分支改动即可。本次没有改用户的 Cursor / Codex 配置，无需恢复第三方文件。

## 下一条可执行任务

在用户授权后，用隔离目录或明确同意的测试会话跑 A1（Cursor → Codex CLI、Cursor → Codex Desktop）和 A2（反向主动发起）。同时补 host 测试运行所需的 `WebView2Loader.dll`。M2 之前不铺开 Web 工作台。
