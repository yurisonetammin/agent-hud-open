# Windows 实施进度 · M1、M2、M6

**0.2.1 · 2026-12-29**　工作台宿主与桌面收件改动已合入 main（`9fbd3d77`）。[后续实收确认](windows-evidence/2026-12-29-local-queue.zh-CN.md)覆盖浏览器测试标记及 TR29I 回信。下面的排队状态是历史快照。当前范围及验收要求见[任务书](windows-workbench-plan.zh-CN.md)，新增用例仍按客户端逐项验收。

### 0.2.1 Windows x64 发布检查

合并后使用冻结依赖和 Windows GNU 工具链，执行 `pnpm run check`、`pnpm run lint`、工作台契约检查与独立构建，全部通过。工作台契约含 27 个操作、40 个结构及 28 个示例。下表为本地测试结果，跳过项未计入通过数。

| 测试 | 通过 | 跳过 | 失败 |
|---|---:|---:|---:|
| Rust 工作区 · `test:core` | 2374 | 13 | 0 |
| 独立 ACP · `test:acp` | 46 | 0 | 0 |
| Node · `test:node` | 466 | 1 | 0 |
| 工作台 Node · `@agent-hud/workbench test` | 101 | 0 | 0 |
| Chrome · `test:browser --workers=1` | 32 | 0 | 0 |
| 合计 | 3019 | 14 | 0 |

- 发布构建使用 `pnpm run build:windows --bundle`。检查桌面 PE 产品版本 0.2.1、NSIS CRC、LZMA 数据流和五个核心文件。便携 ZIP 解压后核对八个文件，另跑 Hook 并发、过期、撤回、重启和 MCP 初始化测试。ZCode 仅使用隔离测试数据。
- 使用 `pnpm run windows:live deploy release` 切换本机程序并核对 10 个客户端的 15 份配置。实际启动后返回 43 项目录。真实 Chrome 通过回环双向 TLS 验证 10 条只读路由、项目限制、写入拒绝和未实现接口提示。此次发布复测未再次发送生产会话消息。
- [安装包、便携包和 SHA-256 校验文件](https://github.com/yurisonetammin/agent-hud-open/releases/tag/v0.2.1)供下载校验。未在干净系统执行完整安装、升级及卸载流程。手机、跨平台实机等范围见[任务书](windows-workbench-plan.zh-CN.md)。

### 先前开发记录

**2026-12-29 本机队列**　[单会话提交、回执查询与桌面收件回归](windows-evidence/2026-12-29-local-queue.zh-CN.md)。真实 Chrome 向已打开的 Codex Desktop 会话提交成功，回执为 queued。最终包复核 TRAE CN 与 WorkBuddy 的按会话唤醒配置，TRAE 再次自动领取并生成关联回信。M1、M2、M6 和工作台均有未完成项。

**2026-12-29 下午**　[TRAE CN 独立 Agent 空闲实测](windows-evidence/2026-12-29-trae-idle.zh-CN.md)。重编译后连续两轮自动领取并回复，含窗口最小化恢复。仅限已登记、已选中且具备两处目录权限的会话。

**2026-12-29 实测**　[重编译切换、WorkBuddy 空闲领取、TRAE 和工作台往来](windows-evidence/2026-12-29-local-bindings.zh-CN.md)。已验证 10 个客户端的 15 份配置，独立 WorkBuddy 完成一轮空闲自动领取与关联回信。真实工作台已接入 10 条本机只读接口。

**2026-12-29**　按[当前验收范围](windows-workbench-plan.zh-CN.md#81-范围和完成口径)，远程设备和手机端另行排期，M1、M2、M6 及工作台保留其余验收项。Cursor 和 TRAE 测独立 Agent。ZCode 暂停实机调用。Windows 本地重编译接入[自动切换和配置检查](windows-local-update.zh-CN.md)。

**2026-12-28 晚间**　[合并基线、TRAE 进程归属、适配器与真实工作台联调](windows-evidence/2026-12-28-local-host.zh-CN.md)。合并基线为 `be0e8d27`。后续工作在独立分支验证，真实 HUD 和 Chrome 已联调 9 条只读接口。M1、M2、M6、M3 均保留未验收项。

**2026-12-28**　[ZCode 工作台第一阶段验收与修复](windows-evidence/2026-12-28-zcode-workbench.zh-CN.md)。独立工作区已修复 5 项重连与授权问题，87 项 Node、26 项 Chrome 和原始失败用例复跑通过。仅通过只读前端模拟验收，真实宿主待联调。

**2026-12-27 晚间**　[TRAE Agent 实机、ZCode 返修和 M2、M6 回归](windows-evidence/2026-12-27-trae-agent.zh-CN.md)。M1 增至五组。中国版独立 Agent 在临时目录授权下完成两向收发，启动轮由测试员触发，已撤销临时授权。国际版只测中继和隔离环境。

**2026-12-27 更新**　[四组通信、适配器隔离测试与 Windows 能力校正](windows-evidence/2026-12-27-m1-expanded.zh-CN.md)。当前基于 main 的 3c8df04f 本地构建。四组已有双向真实回信，ZCode 和 WorkBuddy 通过[指定桌面对话的空闲唤醒](windows-desktop-inbox.zh-CN.md)自动触发轮末领取，任意会话后台收件和 A3–A5 尚未整体验收。工作台基础已拆出 [ZCode 任务书](zcode-web-workbench-base.zh-CN.md) 和 [提示词](zcode-web-workbench-prompt.zh-CN.md)。以下为历史记录。

**2026-12-26 更新**　[查看本次修复与验证结果](windows-evidence/2026-12-26-repair.zh-CN.md)。下方保留之前的测试基线。

当前分支：`cursor/windows-m6-parity-99dd`  
基线提交：`14979848`（`cursor/windows-m2-adapters-f87c`）  
记录时间：2026-12-25 13:11（Asia/Shanghai）  
范围：M6 Windows 对齐同一提交的 macOS Open 功能，按 W01–W12 实施。

未改 `E:\agentgongztai\hud`、`E:\agentgongztai\hud-m2`，也未改 live Hook / MCP。

## M6 当前批次

对照 macOS 空实现、条件编译和未验证能力后，补上 Windows 剪贴板、浏览器宿主、快捷键、Cookie 只读解密、进程/终端归属，以及有官方文档的 Hook 启动契约。新契约一律标 Unverified，不把能力开关直接打开。

### M6 已改文件

- `src/crates/host/src/inspect/clipboard/windows.rs`
- `src/crates/host/src/inspect/hosts/{windows.rs,../hosts.rs}`
- `src/crates/host/src/shell/{windows.rs,windows_hotkey.rs}`
- `src/crates/host/{build.rs,windows.manifest}`
- `src/crates/platform/src/os/windows/{mod,apps,cookies,files,holder,process,secrets}.rs`
- `src/crates/agents/src/{trae,kimi,buddy,qwen,devin,droid,hermes,qoder,grok,cursor}/`
- `docs/windows-macos-parity-tracker.zh-CN.md`、`docs/windows-evidence/m6-parity.zh-CN.md`

### M6 验证

| 命令 | 结果 |
|---|---|
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-agents --lib --offline` | 765 通过，1 忽略 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-agents --test golden --offline` | 通过 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-platform --lib --offline` | 699 通过，11 忽略 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-messaging --lib --offline` | 258 通过 |
| `cargo +stable-x86_64-pc-windows-gnu check -p agent-hud-host --offline` | 通过 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-host --lib --offline` | 120 通过 |
| `pnpm run test:installer` | 10 通过 |
| `pnpm run build:windows -- --debug` | 产出 `target/debug/Agent HUD.exe` |
| `pnpm run build:windows -- --debug --bundle` | 产出 debug NSIS，未安装 |

### M6 阻塞

1. 新 Hook 启动未做 live 客户端回合，保持 Unverified。live Hook 需要已暂停的 M1 配置，本轮未改。
2. Grok Bot 登录读取需要用户同意，本轮没有发额度请求。
3. Windows Gemini 没有 Mac 会话缓存。
4. Claude `claude://` 没有 open command，Project 精确跳转仍关闭。
5. A3/A4、PATH 上的 `codex` 仍未完成。
6. 无 Mac 实机，不能做并排对照。
7. 安装包只做到产出 debug NSIS，没有安装到本机。

### M6 回滚

丢掉本分支，回到 `cursor/windows-m2-adapters-f87c`。不要动 M1 live 配置。

### M6 下一条

在隔离配置里对 TRAE / Kimi / CodeBuddy 做一次真实 Hook 回合，再决定是否把对应启动改为 Verified。live 回合仍依赖已暂停的 M1 配置，不能在本轮改 Hook/MCP。

---

# Windows 实施进度 · M0 / M1 / M2

当前分支：`cursor/windows-m2-adapters-f87c`  
基线提交：`476cdc49`（来自 `cursor/windows-cursor-codex-m1-112f` 的 M1 收口）  
记录时间：2026-12-25 下午（Asia/Shanghai）  
范围：M2 统一适配机制。任务书第 8.2 节把 Windows/macOS 对齐放在 M6，把 Web 工作台放在 M3。本批不铺开 37 个客户端，也不做 Web 工作台。

M1 工作区 `E:\agentgongztai\hud` 未改。本批在 `E:\agentgongztai\hud-m2` 实施，未改 live Cursor/Codex Hook 或 MCP 配置。


## M2 当前批次

从首对通道抽出能力目录和外部适配器契约，保留现有内置驱动。导入清单不启动程序；核准并启用后，演示适配器可被 `list_sessions` 发现、接收 `send_message`、发出带 `replyTo` 的明确回信，并可卸载。

### M2 已改文件

- 新增 `src/crates/adapters/`
- `src/crates/messaging/src/{adapter,deliver,extras,lib,listing,outcome,pass,reach,send,start,wake,tests}.rs`
- `src/crates/host/src/{adapters,lib,messages,requests}.rs`
- `src/packages/app/src/settings/{CustomAgents,ExperimentalPane,ExternalAdapters}.tsx`
- `docs/external-adapters.zh-CN.md`、`src/tooling/scaffold-adapter.mjs`

### M2 验证

| 命令 | 结果 |
|---|---|
| `cargo +stable-x86_64-pc-windows-gnu test -p agent-hud-adapters --offline` | 6 通过 |
| `cargo +stable-x86_64-pc-windows-gnu test -p agent-hud-messaging --offline --lib` | 258 通过 |
| `cargo +stable-x86_64-pc-windows-gnu test -p agent-hud-platform --offline --lib` | 695 通过，11 忽略 |
| `cargo +stable-x86_64-pc-windows-gnu check -p agent-hud-host --offline --tests` | 通过 |
| 隔离 M2 HUD 实机往返 | 通过。见 `docs/windows-evidence/m2-live-adapter.zh-CN.md` |

实机：独立 M2 HUD 完成 import / approve / enable；`list_sessions` 看到 `demo-1`；Codex 会话发出消息且 `delivered: true`；演示适配器以 `replyTo=m-81942c0cf42e` 回信 `m-1016cbd0d12c`。回信投递唤醒了该 Codex 线程。

阻塞：Web/手机属 M3/M4。M1 已收口：A1、A2 和重发给 `bc-1f8689a8` 的 A3 已闭环；A4 仍无空闲即时唤醒。

2026-12-25 下午（Asia/Shanghai）再推一次仅文档提交，用来确认本仓库的 GitHub Actions 是否会在 PR #2 上启动。本次不改代码，也不改 `E:\agentgongztai\hud` 或 `hud-m6`。

### M2 回滚

丢掉本分支，回到 `cursor/windows-cursor-codex-m1-112f`。不要动 M1 live 配置。

### M2 下一条

M3 本机 Web 工作台。

---

# Windows 实施进度 · M0 / M1

当前分支：`cursor/windows-cursor-codex-m1-112f`  
基线提交：`92c1d9a2`（Agent HUD Open 0.1.2）  
记录时间：2026-12-25 14:30 前后（Asia/Shanghai）  
范围：M0 基线与 M1 Cursor ↔ Codex 双向通道。用户已授权改 Hook / MCP 并发真实测试任务。

用户原先未跟踪的任务书、验收表和 OpenAPI 草案保持原样，没有纳入本次代码提交。

## 当前批次目标

Windows 上 Cursor IDE 与 Codex 要能各自主动发任务，并收到对方的明确回信。Codex CLI 与 Codex Desktop 分开记录。

本轮继续查用户报告的实机阻塞，并做真实双向发送。Cursor 收件仍取决于回合结束后的 `stop` → `followup_message`。A1、A2 已闭环。第二个本地会话 `961b58bb-a926-4504-800e-91ddd69d7868` 在 13:56:28 被转到 Project 后，换成 `bc-1f8689a8-2dec-44d4-ac9d-1cbd5fbfe8e1`。发给旧 id 的排队消息没有跟着搬走。用户批准后，本会话只向新 id 重发了 `HUD-M1 A3-TO-C2`。14:26:55 `bc-1f8689a8` 领取了 `m-d52ad268bf58`，并用 `reply_to` 回了 `A3-C2-OK`。14:27:48 本会话真实 `stop` 领取了这条回信。A3 按这次重发记闭环。A4 仍确认：空闲 Cursor 没有受支持的唤醒，消息只等下一轮 `stop`，`reachable` 保持 null。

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

本轮另改 `src/crates/platform/src/hooks/call_note.rs`：Cursor 3.36 Agent Worker 的真实载荷把工具写成 `MCP:send_message` / `send_message`，服务器名在 `mcp_server_name`。旧解析只认 `mcp__agent-hud__send_message`，所以真实 `preToolUse` 没有留下调用记录。

`src/apps/desktop/src-tauri/src/main.rs` 曾临时写入固定 Hook 所有者以便本机安装，联调后已恢复为 `canonical_executable = None`，没有提交。

## 实现要点

1. **Cursor Windows Hook**：按官方说明和本机已有 `hooks.json`，用 PowerShell 调用运算符 `& 'exe' --flag cursor`。只改 Cursor，不放开 TRAE / Kimi / CodeBuddy。
2. **扁平安装**：Windows 补丁按 `Layout::Handlers` 处理 Cursor，保留第三方 handler。扁平布局不写 `matcher`，因此本机 `preToolUse` 会对每个工具触发。
3. **发件身份**：Cursor 增加 `preToolUse` 调用记录；会话取 `conversation_id`；Windows 按同一应用目录向上走进程。本轮补上 Worker 的 `MCP:<tool>` + `mcp_server_name`。
4. **收件**：继续走现有 `stop` → `followup_message`。空闲会话仍显示等待下一轮结束。官方文档没有提供空闲 Cursor 会话的即时唤醒通道。
5. **Codex**：CLI 与 Desktop 共用队列和 MCP 线程元数据，但验收分开。
6. **会话目录**：Cursor 的 Windows 路径可以生成跳转目标。逐轮用量日志改读 `~/.agenthud/data/clients/cursor`。Worker 会话不在 `state.vscdb` 的 `composerHeaders` 里，只能靠真实 Hook 观察进入 HUD。

## 自动化验证

工具链：默认 MSVC 缺少 `link.exe`，本次用 `stable-x86_64-pc-windows-gnu` 和 `C:\mingw64\bin`。

| 命令 | 结果 |
|---|---|
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-agents --lib cursor::hooks` | 4 通过 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-platform --lib -- --test-threads=2` | 695 通过，11 忽略。含新增的 Windows Cursor `MCP:send_message` 调用记录测试 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-messaging --lib -- --test-threads=2` | 此前 257 通过 |
| `pnpm run test:mcp` | 此前 10 通过 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-host --lib` | 未能启动：`STATUS_ENTRYPOINT_NOT_FOUND` / `0xc0000139`。不记通过 |
| `pnpm run build:windows -- --debug`（GNU 工具链） | 生成 `target\debug\Agent HUD.exe`，已替换 live 目录并重启 |

宿主测试失败不是通过。缺的是测试进程入口，旁边已有 `WebView2Loader.dll` 也不能让该测试二进制跑起来。

## 实机联调

为跑本分支代码，构建了 debug 包并复制到固定目录 `E:\agentgongztai\hud-m1-live\`。Open 默认入口仍不自动写客户端配置；本次是用户授权后的实机验证。

当前留下的配置状态：

- 正在运行的是 `E:\agentgongztai\hud-m1-live\Agent HUD.exe`，不是原来的 `E:\agentgongztai\Agent HUD\bin\agent-hud.exe`
- Cursor `hooks.json` 已写入本分支 Hook，CrossPet 第三方 handler 仍保留
- Cursor / Codex 的 `agent-hud` MCP 已指向 live 目录
- Codex `hooks.json` 已改到 live 程序；路径变化后 Codex 要求重新审查 Hook。CLI 测试用了 `--dangerously-bypass-hook-trust`
- 原配置备份在 `E:\agentgongztai\hud-m1-live-backup\`
- 机器隔夜离线后，2026-12-25 10:00 重新连上。Cursor 再次加载 20 条用户 Hook。主 HUD 当时没在跑，已重新启动 live 程序
- 本会话 MCP 已恢复。`list_sessions` 认出自己，并对 `m-25560969b59a` 发出真实 `send_message` 回信 `完成`，消息 id `m-08d184a90ebc`
- 原 `A2-CLI` `m-4dc0b19911f9` 已过期未领取。Codex CLI 另发了 `HUD-M1 A2-CLI-2`，消息 `m-3a99d6638f72`
- 2026-12-25 10:06 真实 `stop` 把 `A2-CLI-2` 交给本会话。本会话用 `send_message` 回了 `完成`，消息 id `m-72c3dd36def3`。CLI 拉起的线程 `01a2aaf0-8d5c-7540-b49a-bc2466cc43dc` 收到该回信并结束该轮
- 发给空闲 Cursor 会话的旧测试消息仍是过期未领取。没有把 `reachable` 写成 true
- 2026-12-25 10:12 向空闲会话 `cursor:3a6f80da-4c34-4e9c-8746-b9e6b7311e35` 发出 `HUD-M1 A4-IDLE-2`，消息 `m-17b5eee91098`。该会话仍是 idle，`reachable` 仍为 null。消息进入该会话自己的队列，没有进入本会话队列
- A3 仍只有本会话在跑。`cursor-agent status` 为未登录；`cursor-agent -p` 返回 Authentication required。HUD `start_session` 不能新建 Cursor 会话
- 2026-12-25 13:42 复查时主 HUD 没在听，已重新启动 live 程序。两个 Cursor 窗口日志都写着 Loaded 20 user hook(s)。MCP `list_sessions` 随后可用
- 用户打开的第二个会话 `cursor:961b58bb-a926-4504-800e-91ddd69d7868` 在 13:40 被 Hook 看到后转为 idle，`reachable` 为 null
- 13:44 本会话向它发出 `HUD-M1 A3-TO-B`，消息 `m-4ad4fb93765a`。发件方被记成本会话。该消息只出现在 `cursor--961b58bb-...` 队列。本会话队列和其他正在跑的 Cursor 会话都没有这条消息
- 13:53:20 `961b58bb` 的真实 `stop` 领取了 `m-4ad4fb93765a`。队列只剩空的 `m-4ad4fb93765a.claim`。消息状态变成 `started`，`answered` 仍是 false
- 13:57 起 HUD 看到新会话 `cursor:bc-1f8689a8-2dec-44d4-ac9d-1cbd5fbfe8e1`，工作区同为 `E:\agentgongztai\Agent HUD`。该会话结束语写明它收到了 `HUD-M1 A3-TO-B`，但 `reply_to=m-4ad4fb93765a` 被拒绝，理由是当前会话不是领取方。它随后向本会话发出不带 `reply_to` 的 `完成`，消息 `m-04e028d24383`，只进入本会话队列。2026-12-25 14:07:51 本会话真实 `stop` 领取了这条消息，队列留下 `m-04e028d24383.claim`，状态变成 `started`
- 14:00 本会话再发 `HUD-M1 A3-TO-C` 给 `bc-1f8689a8`，消息 `m-411bd837269e`；发 `HUD-M1 A3-TO-B2` 给 `961b58bb`，消息 `m-208557155df3`。两条消息各自只出现在目标队列
- 14:11:22 `bc-1f8689a8` 结束被要求结束的那一轮后，真实 `stop` 领取了 `m-411bd837269e`。14:12:43 该会话用 `reply_to=m-411bd837269e` 回了 `A3-C-OK`，消息 `m-49835e6f4e8f`，只进入本会话队列。14:14:37 本会话真实 `stop` 领取了这条回信，正文就是 `A3-C-OK`
- `961b58bb` 仍是 idle，`reachable` 仍为 null。`m-208557155df3` 仍在该会话队列，没有领取，也没有回信
- 13:56:28 引擎日志写明 `transfer local/961b58bb-a926-4504-800e-91ddd69d7868 -> cloud: 148 blobs`。随后出现的 `bc-1f8689a8` 是同一段对话的新 id。旧 id 最后一次 Hook 停在 13:56:30
- 14:00 发给旧 id 的 `m-208557155df3` 没有改投到新 id。`bc-1f8689a8` 后来的 `stop` 没有领取它
- 14:26:06.879 本会话只向 `bc-1f8689a8` 重发 `HUD-M1 A3-TO-C2`，消息 `m-d52ad268bf58`。当时该会话刚在 14:26:06.375 结束上一轮，所以这一次 `stop` 没有领到
- 14:26:55.114 `bc-1f8689a8` 的真实 `stop` 领取了 `m-d52ad268bf58`。14:27:07.767 该会话用 `reply_to=m-d52ad268bf58` 回了 `A3-C2-OK`，消息 `m-b1b857a77f7d`，只进入本会话队列。旧 id 队列没有这两条消息
- 14:27:48.347 本会话真实 `stop` 领取了 `m-b1b857a77f7d`，正文就是 `A3-C2-OK`
- 14:29:11 HUD 通知 `m-4544e2655f99` 写明用户已移除 `m-208557155df3`，没有确认是否送到。该消息现为 `uncertain` / `mayHaveRun`。旧 id 队列文件仍在，`takenAt` 仍空。没有把它记成已领取，也没有重发

### 本轮四项阻塞

1. **Hook 是否加载**：2026-12-24 23:31（Asia/Shanghai）Cursor 窗口日志写明 `Loaded 20 user hook(s)`，步骤包含 `preToolUse`。同一时刻 Agent Worker 重载后的配置含 `--completion-hook cursor` 与 `--call-note-hook cursor`。真实回合里 Worker 用 PowerShell 把 `payload.json` 管道送给 live 程序。
2. **Worker 会话身份**：当前工作会话 `conversation_id` / `session_id` 为 `bc-70167d40-593f-58bf-aadc-608fb656112f`，`generation_id` 为 `1683611b-85b4-4946-b501-836e5454246a`，`workspace_roots` / cwd 为 `E:\agentgongztai\hud`。进程链是 Hook → Worker `node.exe` 25128 → `Cursor.exe` 21324 → 主窗口 `Cursor.exe` 22520。Worker MCP 为 `Agent HUD.exe --mcp --client=cursor`，父进程同为 25128。
3. **51 条 composerHeaders 只剩两条旧会话**：读取库是 `%APPDATA%\Cursor\User\globalStorage\state.vscdb`。51 条里 6 条草稿；46 条没有 `name` 也没有 `conversationCheckpointLastUpdatedAt`，被现有过滤器丢掉。剩下 5 条有名字或 checkpoint，其中 2 条超过 30 天。30 天内 3 条，HUD 历史再按展示窗口留下 2 条旧 IDE 会话。`cursorDiskKV` 的 `composerData:` 有 83 条，未命名会话在那里也没有名字。当前 Worker 会话根本不在 `composerHeaders`。增量 watermark 不是这次变少的原因。
4. **真实双向**：见下一节。没有把模拟回执或手工 Hook 载荷记成成功，也没有由本轮代码把 `reachable` 写成 true。

### 通过

| 项 | 证据 |
|---|---|
| Cursor 已加载最新 Hook | 窗口日志 20 条用户 Hook，含 `preToolUse`；Worker 日志写出 live 命令 |
| 真实 Hook 回调 | inbox 持续写入 `cursor:bc-70167d40-593f-58bf-aadc-608fb656112f`，`turnId=1683611b-85b4-4946-b501-836e5454246a` |
| 本会话 MCP 曾列出工具并识别自己 | `list_sessions` 返回 `self: true`，id 为上述 Cursor 会话 |
| A1 Desktop：Cursor 发给 Codex Desktop，Desktop 明确回信，Cursor 已收到 | 消息 `m-8f4bedc1b355`；Desktop 回 `A1-DESKTOP-OK`。2026-12-25 00:00 真实 `stop` 后，本会话收到该回信；队列文件变成 `m-aee8c8dfbad3.claim` |
| A1 CLI：Cursor 发给 CLI 拉起的线程，该线程明确回信，Cursor 已收到 | 线程 `01a2a8af-2145-7da2-ad28-af1fe758489b` 回 `A1-CLI-OK`。2026-12-25 00:06 真实 `stop` 后本会话收到该回信；新 `generation_id=e0e0105f-8658-5ed8-be2b-261a2f0acde8`；队列文件变成 `m-6f8fda243774.claim` |
| A2 Desktop：Desktop 向本 Cursor 会话发出任务，Cursor 已在 `stop` 收到 | 消息 `m-25560969b59a`。2026-12-25 00:18 真实 `stop` 后本会话收到 `HUD-M1 A2-DESKTOP-PING`；新 `generation_id=78ff42cf-78d9-5f54-b6ed-21cd94d77d70`；队列文件变成 `m-25560969b59a.claim` |
| A2 Desktop 发送确认已由 Cursor `stop` 领取 | 消息 `m-32ee82351b20`。2026-12-25 00:29 真实 `stop` 后本会话收到 `A2-DESKTOP-SENT`；新 `generation_id=af987c6a-6e03-58cc-b4f8-c5c676e419f2`；队列文件变成 `m-32ee82351b20.claim` |
| 隔夜重连后本会话 MCP 恢复，并已回 A2 Desktop | 2026-12-25 10:02 `list_sessions` 返回 `self: true`。`send_message` `reply_to=m-25560969b59a` 返回 `delivered: true`。回信 `m-08d184a90ebc` 已进入 Desktop 线程并完成该轮 |
| A2 CLI：CLI 向本 Cursor 会话发出 `HUD-M1 A2-CLI` | 线程 `01a2a8b1-c486-7600-bc5e-f5e46155e283`；消息 `m-4dc0b19911f9` 曾进入本会话队列 |
| A2 CLI-2：CLI 向本 Cursor 会话发出 `HUD-M1 A2-CLI-2`，Cursor 已领取并回信 | 线程 `01a2aaf0-8d5c-7540-b49a-bc2466cc43dc` 发出 `m-3a99d6638f72`。2026-12-25 10:06 真实 `stop` 后本会话收到该任务；队列文件变成 `m-3a99d6638f72.claim`。`send_message` `reply_to=m-3a99d6638f72` 返回 `delivered: true`。回信 `m-72c3dd36def3` 进入该 CLI 拉起的线程，回合 `01a2aaf4-10f4-7612-9a74-8a42389a8b60` 已完成 |
| Codex CLI 可用完整路径调用 | 商店包内 `codex-cli 0.180.0-alpha.5.1` |
| 调用记录解析已按真实 Worker 载荷修补 | 单元测试通过；用真实字段形状回放后，live 程序写下 `cursor:bc-70167...` 的 `send_message` 记录 |

### 失败 / 未闭环

| 项 | 结果 |
|---|---|
| A2 CLI 原消息 | `m-4dc0b19911f9` 在 00:37 过期，claim 为 `untaken`。没有把它记成已领取 |
| A3：重发给转移后的新 id | 旧 id `961b58bb` 在 13:56 转入 Project 后换成 `bc-1f8689a8`。发给旧 id 的排队消息没有搬走。用户批准后只向新 id 重发 `A3-TO-C2`。14:26:55 新 id 领取 `m-d52ad268bf58`，并用 `reply_to` 回了 `A3-C2-OK`。14:27:48 本会话领取该回信。旧 id 队列没有这条重发消息。A3 按这次重发记闭环 |
| A4：空闲 Cursor 收件 | 空闲 Cursor 没有受支持的即时唤醒。消息只等下一轮 `stop`。空闲会话 `reachable` 仍为 null。`m-17b5eee91098` 已过期 untaken，随后被取消。14:26 发给当时已 idle 的 `bc-1f8689a8` 的 `A3-TO-C2` 也没有唤醒它，要等下一轮结束才领取。没有把 `reachable` 写成 true |
| PATH 上的独立 Codex CLI | `where.exe codex` 仍找不到 |
| host 库测试 | 仍是 `0xc0000139`，不记通过 |

## 各通道的真实限制

| 通道 | 能做什么 | 不能做什么 |
|---|---|---|
| Cursor `stop` + `followup_message` | 正在跑的回合结束时，把排队消息作为下一条输入交给该会话 | 每次 `stop` 只交一条；HUD 对 Cursor 连续 follow-up 上限是 4；不能插入进行中的回合；空闲会话不会因此自己开始新一轮 |
| Cursor `preToolUse` 调用记录 | 标明即将调用 `send_message` / `start_session` 的会话 | 不负责收件，也不唤醒空闲会话 |
| Cursor MCP | 会话能发现工具时，可主动 `send_message` | 调用本身不带会话；发现失败时本会话发不出 |
| `cursor://` 深链 | macOS 代码里有应用跳转 | Windows 上仍标未验证，本轮没有用它唤醒会话 |
| Codex Desktop 队列 / 唤醒 | 空闲且应用开着时，可作为新一轮进去 | 与 CLI 不是同一条验收 |
| Codex CLI `exec` | 完整路径可跑一轮并调用 MCP | `exec` 结束后进程退出；随后排队回合可能被应用接手，不能把 Desktop 结果记成 CLI 仍在线 |

官方 [Cursor Hooks](https://cursor.com/docs/hooks) 只把 `followup_message` 定义在 `stop` / `subagentStop` 且 `status` 为 `completed` 时。默认 `loop_limit` 为 5。HUD 自己把 Cursor 连续 follow-up 上限设为 4，好让最后一次 continuation 的 `stop` 仍能报到。没有查到受支持的空闲唤醒接口，也没有一次交多条消息的官方字段。

## 本机客户端

| 客户端 | 版本 / 位置 | 状态 |
|---|---|---|
| Cursor IDE | 3.36.4，`D:\cursor\Cursor.exe` | 已安装并在运行。窗口日志已加载 20 条用户 Hook |
| Cursor Agent Worker | `cursor-agent-worker-e4354ae2c4` | 本会话实际执行面。载荷里的 `cursor_version` 为 `1.0.0` |
| Cursor Agent CLI | worker 自带 `cursor-agent` | 2026-12-25 10:12 `status` 仍为未登录。`cursor-agent -p` 返回 Authentication required，不能新开 CLI 回合 |
| Codex CLI（PATH） | 无 | `codex` 不在 PATH |
| Codex Desktop 商店版 | `OpenAI.Codex` 26.1218.6710.0 | 已安装并在运行 |
| Codex Desktop 内置 CLI | `...\resources\codex.exe`，`codex-cli 0.180.0-alpha.5.1` | 已用完整路径跑 `exec` |

## 未完成与阻塞

1. A3 已按重发给 `bc-1f8689a8` 的 `A3-TO-C2` 闭环。旧 id 上被用户移除的 `m-208557155df3` 没有确认送达，不记领取。
2. 空闲 Cursor 会话没有受支持的即时唤醒。消息继续等下一轮 `stop`。`reachable` 保持 null。
3. 主 HUD 再次停下后需要重新启动，MCP 才能真正发消息。
4. `codex` 仍不在 PATH。
5. host 测试仍以 `0xc0000139` 退出。
6. MSVC 仍缺 `link.exe`。

A1、A2，以及重发给 `bc-1f8689a8` 的 A3，已经闭环。A4 不记即时唤醒通过：空闲 Cursor 只能等下一轮 `stop`。

## 回滚

代码回到 `92c1d9a2` 并丢弃本分支改动。客户端配置用 `E:\agentgongztai\hud-m1-live-backup\` 覆盖回去，并重新启动原来的 `E:\agentgongztai\Agent HUD\bin\agent-hud.exe`。当前故意留着 live 配置，便于继续核对已记录的实机结果。

## 下一条可执行任务

M1 本轮收口到此。A1、A2 和重发给 `bc-1f8689a8` 的 A3 已闭环。空闲 Cursor 收件继续按现有 `stop` 限制记录，不把 `reachable` 写成 true。host 测试仍需先解决 `0xc0000139`。本轮不开始 M2 或 M6，也不铺开 Web 工作台。
