# Windows 与 macOS 功能对照

**0.2.1 · 2026-12-29**　W02 新增 TRAE CN 独立 Agent 在最小化恢复及连续空闲条件下的关联回信实收证据。W06 新增从真实 Chrome 到已打开的 Codex Desktop 线程的[正文实收记录](windows-evidence/2026-12-29-local-queue.zh-CN.md)。W04 中 TRAE 历史无正文仍为 unread。W11 中跨重启恢复与撤回仍待实测。手机与远程设备另行排期。

对照同一提交的 Open 实现。没有 macOS 实机，下列「Mac 参照」来自本仓库代码和测试。反重力不在本次新增范围。

### 2026-12-27 消息能力复验

使用 [W02 路由对照测试](../src/crates/platform/tests/agent_delivery_parity.rs) 对照两个系统的现有会话收件路径。执行 `cargo test --locked -p agent-hud-platform --test agent_delivery_parity -- --nocapture`。排除反重力后，37 个品牌对应 40 个客户端键，两个系统共同支持 16 个收件键，另 24 个均无对应的内置收件路径。Codex Desktop 与 Codex 共享线程路由。此检查不能代替客户端安装、信任、实际唤醒和显式回信。

按[只读目录检查](external-adapters.zh-CN.md)核对本机 HUD，43 个键中排除反重力 3 个键，剩余 40 个与交付表逐项匹配。27 个声明发件，其中 16 个同时声明收件与回信。

| 目录能力 | 客户端键 |
|---|---|
| 发送、接收、回信 | claude、codex、codex-desktop、deepseek、cursor、zcode、codebuddy、workbuddy、opencode、kimi、pi、qoder、qoder-cn、qoder-work、trae、trae-cn |
| 仅发送 | copilot、hermes、qwen、devin、kilo、mimocode、omp、droid、goose、claude-desktop、kimi-desktop |
| 三项均未声明 | gemini、grok-cli、grok-bot、openclaw、alma、codebuddy-cn、glm、minimax、minimax-code、ark、teleagent、cline、roo-code |

实机四组往返参见[消息账本](windows-evidence/2026-12-27-m1-expanded.zh-CN.md)。Web 与手机状态仍按独立验收项记录。

状态用语：同等通过、等效方案通过、部分、受阻、未测。

2026-12-26 已接入 NSIS 安装登记，仅匹配固定路径的 Windows 安装版可取得 Hook 所有权。其他启动契约保留原验证状态。详见[复验记录](windows-evidence/2026-12-26-repair.zh-CN.md)。

| 编号 | 范围 | Mac 参照 | Windows 文件 | 用户行为 | 验证步骤 | 结果 | 剩余差距 |
|---|---|---|---|---|---|---|---|
| W01 | 平台差异扫描 | `os/macos` | `os/windows` | 列出空实现和条件编译 | 对照空实现、`Unsupported`、仅 POSIX 启动和前端开关 | 部分 | 扫描已写入本表；Mac 实机未跑 |
| W02 | Hook、MCP、收发 | 各客户端 Hook 启动 | `hooks.rs`、`hooks/windows.rs`、`files.rs` | 有文档契约的客户端能生成 Windows 处理程序 | 单元测试覆盖 TRAE PowerShell、Kimi/Droid cmd、Devin 正斜杠、Qwen args | 部分 | [四组实机结果](windows-evidence/2026-12-27-m1-expanded.zh-CN.md)。Cursor Agent 可按指定 ID 条件唤醒，OpenCode 观察器现已正确列入收件能力，ZCode 和 WorkBuddy 在可见、已选中的白名单对话中已自动触发轮末领取并回信，详见[条件与限制](windows-desktop-inbox.zh-CN.md)。[TRAE CN 独立 Agent](windows-evidence/2026-12-29-trae-idle.zh-CN.md) 已在获准长期保留的两处目录权限下连续空闲自动领取并回复。[本机工作台复测](windows-evidence/2026-12-29-local-queue.zh-CN.md)。国际版和多窗口隔离仍待实测。 |
| W03 | 审批与问题 | 各客户端 permission hook | CodeBuddy / Qwen / Devin / Droid 启动与品牌 ways | HUD 能回答这些客户端的审批 | 启动契约和品牌 ways 已接到 Windows；未对真实客户端发卡 | 部分 | 需 live 审批回合；Goose 仍无 Windows 启动 |
| W04 | 会话、历史、Token | Cursor stop 用量日志 | `cursor/mod.rs`、`navigation.rs` | 看到逐轮 Token，本地会话能打开 Windows 文件夹 | Cursor 源路径仍是 `~/.agenthud/data/clients/cursor`；`cursor_folder` 接受盘符路径 | 部分 | 已核对 Agent Window 原会话、工作目录和逐轮用量字段。完整历史与 macOS 实机仍待核对 |
| W05 | Claude Desktop | 桌面移交与 Project 定位 | `cookies.rs`、`secrets.rs` | 读桌面 Cookie / 打开 Project 线程 | Cookie 库只读解密；本机有 `Claude-Data` 与 Cookie 库 | 部分 | `claude://` 没有 open command；`OPENS_CLAUDE_PROJECTS` 仍为 false；后台任务移交未验证 |
| W06 | Codex 与终端 | 队列、Desktop 唤醒、终端定位 | `holder.rs`、`process.rs` | 认出锁文件持有者和终端宿主 | Restart Manager 能指出持有锁文件的另一进程；`cmd.exe` 计为终端宿主 | 部分 | 无 iTerm 式窗格定位；PATH 仍无 `codex`；不结束进程 |
| W07 | 账户、机器人、Gemini | Mac Gemini 与 Grok Bot 登录 | `grok/sign_in.rs` | 用 Bot 自己的登录读周额度 | 本机 `sand-secrets.json` 为 v10 AES-GCM；路径标 Unverified | 部分 | 未在同意后做真实额度请求；Windows Gemini 是 Chromium 配置，没有 Mac SwiftData 会话源 |
| W08 | 剪贴板和选取 | Mac 监听与标注 | `inspect/clipboard/windows.rs` | 气泡与选取 | host 库测试已启动；种类、DIB→PNG、剪贴板序号测试通过 | 部分 | 剪贴板实机气泡未跑 |
| W09 | 浏览器宿主 | Chromium 原生宿主 | `inspect/hosts/windows.rs` | 扩展通信 | 安装版按程序路径识别浏览器并保留异主注册值，已验证 Chrome 不会误判成 Chromium 或 Beta | 部分 | 已用 check-browser-relay.mjs 验证两种合法来源、非法来源和超限、截断帧。仍缺浏览器安装真实扩展后的完整操作、升级与卸载 |
| W10 | HUD 和桌面交互 | 托盘、快捷键、多屏 | `shell/windows_hotkey.rs` | 快捷键唤回剪贴板窗口 | host 库测试已跑通 Alt+Z 虚拟键映射 | 部分 | 设置全局快捷键仍走托盘；未做多屏实机 |
| W11 | 会话控制与生命周期 | 接管、归档、归还 | `ENDS_PROCESSES = false` | 不结束无关进程 | 锁持有者 pid 已接上；Windows 仍拒绝结束进程 | 部分 | 接管、归档与归还的完整实测仍缺失，需要结束进程的路径继续拒绝 |
| W12 | 发布与通用功能 | 安装升级卸载 | `main.rs` | 安装后能装 Hook | 已产出 debug NSIS `Agent HUD_0.1.2_x64-setup.exe`；未安装，避免碰到 live HUD | 部分 | 开发/便携构建继续拒绝自动写客户端配置；未做安装、升级、卸载实机 |

## M6 扫描到的空实现

实施前 Windows 仍为空或直接拒绝的项目：

- `inspect/clipboard/windows.rs` 全部返回空
- `inspect/hosts/windows.rs` 不登记宿主
- `shell/windows.rs` 不持有剪贴板快捷键
- `file_holder_pid`、`terminal_of`、`terminal_io`、`process_stamp`、`small_file` 为空
- `app_cookie` 返回 Unsupported
- `open_folder_in_app` / `open_url_in_app` / `default_browser` 为空
- TRAE、Kimi、CodeBuddy、Qwen、Devin、Droid、Hermes 的 Windows Hook 启动为 POSIX_ONLY 或 Unsupported
- Grok Bot Windows 登录路径为 Unsupported
- Cursor 本地会话文件夹只认 `/` 开头的路径

Antigravity 的 POSIX_ONLY 与既有功能未改。Goose 仍无 Windows 启动契约。

## M2 相关补充

任务书把 M2 定为统一适配机制，W01–W12 属于 M6。本批从 `cursor/windows-m2-adapters-f87c` 拉出，没有把 Windows/macOS 对齐标成完成。外部适配器在 Windows 上用同一套 stdio 协议运行；隔离 M2 HUD 已完成一次真实 import/enable/list/send/reply。Mac 实机未测。

## M1 相关补充

- Cursor Windows Hook 启动契约：官方文档写明桌面端经 PowerShell 执行。本轮真实 Worker 回合已把 `payload.json` 管道送给 live 程序。产品安装门闩仍保持未验证，避免 Open 构建自动改用户 Hook。
- Codex CLI 与 Desktop 必须分开报。本机只有商店版 Desktop 及其内置 CLI。Desktop 已回 `A1-DESKTOP-OK` 并发出 A2，Cursor 已回 Desktop。CLI 线程在 `exec` 退出后由应用唤醒并回了 `A1-CLI-OK`。原 A2-CLI 过期未领取。新的 A2-CLI-2 已由 Cursor 真实 `stop` 领取，Cursor 已回 `完成`，CLI 拉起的线程已收到该回信。
- A3 已按重发闭环：`961b58bb` 在 13:56 转入 Project 后换成 `bc-1f8689a8`。发给旧 id 的排队消息没有搬走。14:26:55 新 id 领取 `A3-TO-C2`，并用 `reply_to` 回了 `A3-C2-OK`。本会话已在 14:27:48 领取该回信。旧 id 上被用户移除的 `A3-TO-B2` 没有确认送达，不记领取。
- A4 不记即时唤醒通过：空闲 Cursor 没有受支持的唤醒，消息只等下一轮 `stop`。`reachable` 仍为 null。`A4-IDLE-2` 已过期 untaken。14:26 发给 idle 的 `bc-1f8689a8` 的消息也没有唤醒它。

