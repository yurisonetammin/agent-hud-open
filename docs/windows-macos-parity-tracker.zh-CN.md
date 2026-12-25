# Windows 与 macOS 功能对照

对照同一提交的 Open 实现。没有 macOS 实机，下列「Mac 参照」来自本仓库代码和测试。反重力不在本次新增范围。

状态用语：同等通过、等效方案通过、部分、受阻、未测。

| 编号 | 范围 | Mac 参照 | Windows 文件 | 用户行为 | 验证步骤 | 结果 | 剩余差距 |
|---|---|---|---|---|---|---|---|
| W01 | 平台差异扫描 | `os/macos` | `os/windows` | 列出空实现和条件编译 | 对照 `app_ancestors`、Hook 启动、数据目录 | 部分 | 已补 Windows 应用目录祖先；其余 W03–W12 仍待扫 |
| W02 | Hook、MCP、收发 | Cursor POSIX Hook + 调用记录 | `cursor/hooks.rs`、`hooks/windows.rs`、`call_note.rs`、`caller.rs` | Cursor 能装 Hook、认出发件会话、在 stop 领取消息 | 真实 Worker 回合已跑到 Windows Hook；调用记录已按 `MCP:<tool>` 修补 | 部分 | A1、A2 已闭环；A3 已按重发给转移后新 id `bc-1f8689a8` 的 A3-TO-C2 闭环；旧 id 排队消息没有搬走；空闲 Cursor 无即时唤醒，reachable 仍为 null；原 A2-CLI 过期未领取；TRAE / Kimi 仍无 Windows 启动 |
| W03 | 审批与问题 | 各客户端 permission hook | 现有 Windows 审批适配 | HUD 回答审批 | 未在本轮改 | 未测 | CodeBuddy / Qwen / Devin / Droid 等仍按原计划 |
| W04 | 会话、历史、Token | Cursor stop 用量日志 | `cursor/mod.rs` Windows 源 | 看到逐轮 Token | 源路径改为 `~/.agenthud/data/clients/cursor` | 部分 | 需真实 Cursor stop 写出日志后核对 |
| W05 | Claude Desktop | 桌面移交与 Project 定位 | 现有 Windows 发现 | 打开正确会话 | 未在本轮改 | 未测 | 仍缺桌面额度回退和精确跳转 |
| W06 | Codex 与终端 | 队列、Desktop 唤醒、终端定位 | `delivery/codex`、`os/windows/codex.rs` | CLI 与 Desktop 分开收消息 | Desktop 与 CLI 都已收到 Cursor 消息并回信或发往 Cursor | 部分 | PATH 仍无 `codex`；CLI 线程在 exec 退出后由应用唤醒；无 iTerm 式定位 |
| W07 | 账户、机器人、Gemini | Mac Gemini 与 Grok Bot 登录 | 现有 Windows 读取 | 额度与会话 | 未在本轮改 | 未测 | Gemini 无 Windows 数据源 |
| W08 | 剪贴板和选取 | Mac 监听与标注 | `inspect/clipboard/windows.rs` | 气泡与选取 | 未在本轮改 | 未测 | 仍缺完整实现 |
| W09 | 浏览器宿主 | Chromium 原生宿主 | `inspect/hosts/windows.rs` | 扩展通信 | 未在本轮改 | 未测 | 仍缺完整实现 |
| W10 | HUD 和桌面交互 | 托盘、快捷键、多屏 | 现有 Windows HUD | 边缘 HUD 可用 | 未在本轮改 | 未测 | 全局设置快捷键等仍待对 |
| W11 | 会话控制与生命周期 | 接管、归档、归还 | 现有 delivery | 不结束无关进程 | 未在本轮改 | 未测 | Windows 仍不结束进程 |
| W12 | 发布与通用功能 | 安装升级卸载 | Open 入口无固定 Hook 程序 | 安装后能装 Hook | 确认 `main.rs` 仍 `canonical_executable = None` | 部分 | 开发/便携构建继续拒绝自动写客户端配置 |

## M2 相关补充

任务书把 M2 定为统一适配机制，W01–W12 属于 M6。本批没有把 Windows/macOS 对齐标成完成。外部适配器在 Windows 上用同一套 stdio 协议运行；隔离 M2 HUD 已完成一次真实 import/enable/list/send/reply。Mac 实机未测。W01–W12 各行仍保持 M1 结束时的状态。

## M1 相关补充

- Cursor Windows Hook 启动契约：官方文档写明桌面端经 PowerShell 执行。本轮真实 Worker 回合已把 `payload.json` 管道送给 live 程序。产品安装门闩仍保持未验证，避免 Open 构建自动改用户 Hook。
- Codex CLI 与 Desktop 必须分开报。本机只有商店版 Desktop 及其内置 CLI。Desktop 已回 `A1-DESKTOP-OK` 并发出 A2，Cursor 已回 Desktop。CLI 线程在 `exec` 退出后由应用唤醒并回了 `A1-CLI-OK`。原 A2-CLI 过期未领取。新的 A2-CLI-2 已由 Cursor 真实 `stop` 领取，Cursor 已回 `完成`，CLI 拉起的线程已收到该回信。
- A3 已按重发闭环：`961b58bb` 在 13:56 转入 Project 后换成 `bc-1f8689a8`。发给旧 id 的排队消息没有搬走。14:26:55 新 id 领取 `A3-TO-C2`，并用 `reply_to` 回了 `A3-C2-OK`。本会话已在 14:27:48 领取该回信。旧 id 上被用户移除的 `A3-TO-B2` 没有确认送达，不记领取。
- A4 不记即时唤醒通过：空闲 Cursor 没有受支持的唤醒，消息只等下一轮 `stop`。`reachable` 仍为 null。`A4-IDLE-2` 已过期 untaken。14:26 发给 idle 的 `bc-1f8689a8` 的消息也没有唤醒它。


