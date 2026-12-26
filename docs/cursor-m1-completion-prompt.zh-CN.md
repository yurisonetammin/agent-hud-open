# Cursor 续开发指令 · M1 Windows Cursor IDE ↔ Codex

请直接在 `D:\projects\hud` 继续完成 M1。你负责实现、调试、回归测试、实机验收和证据更新。用中文汇报。先简述当前差距，随即动手写失败测试、修代码、复测。每解决一项继续下一项，直到 M1 全部满足，或剩余工作确实只能等待外部条件。不要停在分析、提示用户自行测试、单次通信成功或生成安装包。遇到失败先定位并修复可控原因，继续其他独立工作。

## 1. 先锁定范围和基线

1. 运行 `git worktree list`、`git status --short --branch`、`git log -5 --oneline`，检查适用的仓库说明和未提交改动。审查时 M1 分支为 `cursor/windows-cursor-codex-m1-112f`，HEAD 为 `59adb784`。若已有更新，在现有成果上继续。保留用户文件和未跟踪的任务书，禁止重置、覆盖、强推或改写其他工作区。
2. 首先阅读 [任务书](windows-workbench-plan.zh-CN.md) 第 8.1、8.2 的 M1 行、8.3 全部、8.4 的 T1/T2/T5/T6 及第 9 节。再读 [总提示词](cursor-windows-implementation-prompt.zh-CN.md) 第 3 节、[进度](windows-implementation-progress.zh-CN.md)、[实机记录](windows-evidence/m0-m1-cursor-codex.zh-CN.md)、[逐客户端表](windows-agent-delivery-tracker.zh-CN.csv) 的 A 批和 [Mac 对照表](windows-macos-parity-tracker.zh-CN.md)。以任务书原文校准编号，旧记录保留原意并追加纠正说明。
3. 本轮只做 M1 及直接阻碍它的构建、诊断、兼容和界面问题。分别验证 Cursor IDE、Codex CLI、Codex Desktop。保留现有 M2/M6 接口和其他客户端行为。不要转向外部适配器、全量 Agent、Web 服务或手机端开发。
4. M1 独立于 Web。任务书 A4 的 Web/手机端到端依赖 M3/M4，A5 的跨平台和发行验收与 M6/M8 有交集。完成现在可做的部分，逐项列明剩余依赖。分开报告「M1 本地首对」和「A 批完整验收」，不得将后者提前标绿。

## 2. 从已有证据继续

下列记录用于定位回归。新版本要用新的测试标识和消息 ID，禁止重发旧任务或改写旧回执。

| 既有证据 | 还要证明什么 |
|---|---|
| A1 Cursor 主动委派给 Desktop、CLI，已收到明确回信 | 新构建下 C1/C2 并行时只有发起会话领取，目标线程和执行轮次可追踪 |
| A2 Desktop 发出 `m-<redacted>`，Cursor 回 `m-<redacted>` | 工具、Hook、宿主重启后仍能分别定位、执行和回信 |
| A2-CLI-2 发出 `m-<redacted>`，Cursor 回 `m-<redacted>` | 原 CLI 已退出，Desktop 唤醒 CLI 创建的线程。独立 CLI、附带 CLI 和 Desktop 接续分别记录，CLI 原超时案例保留 |
| Project 转移后旧 ID 上的 `m-<redacted>` 未证实送达。向新 ID 发 `m-<redacted>` 并收到 `m-<redacted>` | 这是一次重新投递成功。仍需完成任务书 A3 的全部失败和恢复用例 |
| 旧记录 A4-IDLE 只证明空闲 Cursor 等待下一次合格 stop，出现过一小时超时 | 复核版本、策略、等待提示和撤回。任务书 A4 的 Web/手机仍单列 |

## 3. 按顺序修复并验证

### P0-1 让 M1 本身能稳定构建、启动和测试

- 在 M1 复现 host 测试的 `0xc0000139 / STATUS_ENTRYPOINT_NOT_FOUND`。只读参考 `D:\projects\hud-m6` 的提交 `9a33e576`，用 `git show 9a33e576 -- src/crates/host` 检查 Windows Common Controls v6 清单、WebView2Loader 和测试二进制构建。若仍失败，移植必要的最小修复，核对 GNU/MSVC 条件和非 Windows 构建。不要整笔引入 M6 功能或借用其他工作区的测试结论。
- 记录源码提交、未提交差异、实际运行的 EXE 路径、哈希、HUD 数据目录和 MCP/Hook 指向。既往运行路径是 `D:\projects\hud-m1-live\Agent HUD.exe`，验证前重新确认。隔离测试避免双宿主、串用生产队列或新代码测试命中旧程序。
- 检查 `src/apps/desktop/src-tauri/src/main.rs`、`src/crates/host/src/{cli,service,messages}.rs` 及 `messages/own.rs`。按受信任安装路径处理 Hook 所有权，保持产品扩展和路径授权独立。开发版和便携版提供可诊断的状态和明确配置方法，禁止将任意当前 EXE 或开发路径永久列为可信。

### P0-2 修复 MCP 重连与发件身份

- 检查 `src/apps/mcp/src/host-tools.ts`、`src/crates/host/src/tools/caller.rs`、`src/crates/platform/src/hooks/call_note.rs` 和 `src/crates/platform/src/os/windows/{mod,process}.rs`。区分服务已配置、中继进程存在、工具已加载、主 HUD 正在监听、调用身份已确定、消息可实际领取这六个状态。
- 复现 HUD 未启动但中继仍在、HUD 重启、MCP 中继重启、Cursor Worker 工具缓存未刷新、授权被拒、工具关闭再开启。验证 `tools/list`、`list_sessions` 及实际 `send_message`。检查 `--client cursor` 和 `--client=cursor`、`MCP:send_message`、裸工具名配合 `mcp_server_name` 及历史命名。其他服务器同名工具不得被认领。连接失败给出具体中文原因和恢复路径，权限拒绝不得自动绕过。
- 优先依靠可信的线程、轮次和一次性调用记录。核对 Cursor 的 `conversation_id`、`generation_id`、项目和客户端，Codex 的 thread/turn 元数据。必要的进程关联必须校验同用户、应用边界、进程启动时间、过期时间和唯一匹配。覆盖 PID 复用、两窗口同名、同项目双会话、跨项目、父子会话、同时调用和过期记录。歧义时明确拒绝，禁止按标题、前台窗口、最近活跃时间猜测。
- 恢复后只对确定尚未受理且可安全重试的操作重试。发送结果不明时先对账，禁止盲目重发产生第二条任务。

### P0-3 保证领取、执行、回信全过程可核对

- 重点检查 `src/crates/agents/src/cursor/{hooks,brand,mod}.rs`、`src/crates/platform/src/hooks/{entry,completion,mailbox,windows,turn_log}.rs`、`platform/src/delivery/{targets,provider}.rs`、`messaging/src/{send,pick_up,follow_up,journal,outcome,maintain}.rs`。从现有消息所有者、队列、回执和投递策略扩展，避免建立第二套消息状态。
- 用真实脱敏载荷验证 `beforeSubmitPrompt → preToolUse/postToolUse → afterAgentResponse → stop` 的关联，以及事件缺失、迟到和乱序。只有正确目标、合法完成状态、仍有效的消息才能交给 `followup_message`。重复回调、并发 stop 或上轮迟到的 stop 不能额外取走下一条。
- 分开记录入队、领取、执行开始、真实输出、完成或失败、显式 `reply_to` 和发起方实际领取。以项目已有字段映射这些阶段。领取后未见执行或结果无法确认时保留真实状态和诊断，不能报告完成。核验增量正文、Token 和轮次绑定，排除上一轮输出及其他会话内容。验证新建 Codex 受管会话的首次审批、批准、拒绝和取消。
- 验证回信的原消息、参与双方、线程和权限。覆盖不存在或已失效的原消息、跨线程冒领、重复回信重放、相互无限续聊。保留合法多次回复的既有语义，按同一操作去重。禁止把普通输出、自动回执或日志文本计为显式回信。

### P0-4 用五条消息复现积压、换 ID、断线和崩溃

1. 在隔离环境向同一 Cursor 会话按序发送 5 条带唯一序号的任务，同时保持另一会话活跃。另做一次交错发给两个目标的实验。逐条记录投递顺序、轮次、领取次数、结果和回信，确认无错投、覆盖、静默丢失和重复执行。
2. 复核 `completion.rs` 现有每次 stop 一条、HUD 连续上限 4、客户端实际 `loop_limit` 和消息期限。按真实配置测试上限前、边界及边界后。默认条件下第 5 条应保持可解释的等待，等用户新回合结束后再领取，或进入有证据的取消/超时状态。禁止删除上限、伪造 stop、把多项任务拼成一条或提前标记领取。超时边界用可控时钟复现。
3. 验证空闲 Cursor 的受支持精确写入能力，记录客户端版本和依据。没有可靠接口时维持 `reachable` 的真实语义，在现有 HUD 与工具结果中说明下一次可领取条件、等待原因、截止时间和撤回操作。若找到受支持通道，必须证明命中指定已有会话、不会新建或串投，并覆盖取消和重连。打开窗口不能作为已送达证据。
4. 重现会话转入 Project、旧 ID 消失和重新出现。无可信映射时保留旧投递记录，明确提示目标失效或等待确认。只有原消息确认未被领取且不可再交付后，才允许用户显式选择新目标重发，保留新旧关联。状态不明时先对账，禁止自动猜测新 ID 或把历史未送达改成已完成。
5. 针对入队后、领取中、交给客户端但回执未落盘、执行结束未回信、回信入队未领取这五个时点做故障注入。分别重启测试 HUD、MCP、目标客户端，覆盖管道断开和重复事件。恢复后核对原 ID、领取记录和执行证据。外部执行结果无法证明时标明待核实，禁止自动重复执行。测试取消与领取竞争、过期与迟到 stop、禁用品牌/工具/Hook、重新启用及旧消息重放。

### P1 安装、升级与兼容

- 检查 `src/crates/agents/src/hooks/windows.rs` 和 `src/crates/platform/src/hooks/install*`。覆盖 Cursor 扁平 `Layout::Handlers`、版本字段、第三方规则、中文、空格、单引号、工作目录、超时、退出码、stdin/stdout、重复安装、更新、用户中途修改和精确卸载。Codex 使用自己的配置布局。不得覆盖用户修改或放开其他品牌共享开关。
- 在隔离安装环境分别检查安装包和便携版，包含首次启动、关闭设置、升级、卸载、重启后重新发现。检查配置差异、遗留路径和原配置恢复。用同源夹具回归 macOS/Linux，区分跨平台夹具与真机结果。无环境的实机项单独列缺口。
- 保留现有远程授权、`phone_continues` 和设备撤销限制。能做的策略回归先做。Web/手机的真实投递、断网对账、撤销后不可重放交给 M3/M4 联调，未完成时保留待验。

## 4. 实机验收脚本

先跑隔离测试。真实测试仅使用已有明确授权范围内的专用会话、测试项目和额度。核对当前授权，不重复申请已授予事项。未获授权的真实发送、改配置、替换运行程序、安装卸载或付费调用集中列出，继续不依赖授权的工作。不停止用户正在工作的会话，不向无关目标发消息。禁止模拟键盘、直接写第三方数据库、编辑消息日志伪造结果或用其他模型冒充目标。

准备两个 Cursor 会话 C1、C2 和两个 Codex 线程 X1、X2。为每次运行生成独立 run_id 和随机校验值。使用无副作用的小任务，例如“计算两个给定整数的和，使用 HUD 的 send_message，并以收到的原消息 ID 作为 reply_to，回传 run_id、序号和结果。收到结果后无需再回复”。由发起方核对正确值。每个方向都先发新任务。

| 剧本 | 操作与通过标准 |
|---|---|
| A1-D / A1-C | C1 和 C2 同时打开，C1 经真实工具主动发给 X1。X1 正确执行并显式回复，只有 C1 实际领取。Desktop 和 CLI 分别执行 |
| A2-D / A2-C | X1、X2 并发，X2 独立主动发给 C2。C2 经正确 stop 领取、执行并显式回复，只有 X2 收到。验证 C1、X1 均无误收。禁止把 A1 的回信复用为 A2 |
| A3 | 逐项列出工具停用、品牌禁用、Hook 关闭、身份歧义、取消、超时、重复事件、崩溃重放、换 ID、五条积压和重启结果。对高风险故障使用隔离进程。核心重启与重连补真实链路复测 |
| A4 | 分开记录空闲能力研究、Web、手机。给 C1 与 X1 的远程操作均需关联真实轮次，验证断网查询和设备撤销。依赖未就绪时保留未完成 |
| A5 | 安装包、便携版、CLI、Desktop、macOS、Linux、设置关闭、升级与卸载逐项列证据或缺口 |

CLI 优先检测 PATH、已知安装目录和 Desktop 附带程序，记录版本、启动方式、线程归属、应答时 CLI 是否仍在运行、实际由谁领取。单独保留 CLI 退出后 Desktop 接续案例。缺少独立 CLI 或无法证明其直接收件时写明限制，禁止合并统计。所有成功案例都必须核对非目标会话未收到消息。

## 5. 自动化与构建

先核对本机 Rust、Node、pnpm 和仓库锁文件。按实际环境执行以下 PowerShell 命令，逐条检查退出码。若沿用既往 GNU 环境，使用进程级设置。还要执行新增回归、相关前端和安装器测试，核对仓库要求的检查命令。依赖或工具链失败时修复可控问题再重跑。

```powershell
Set-Location -LiteralPath 'D:\projects\hud'
git status --short --branch
git rev-parse HEAD
rustup toolchain list
$env:Path = "C:\mingw64\bin;" + $env:Path
$env:RUSTUP_TOOLCHAIN = 'stable-x86_64-pc-windows-gnu'
cargo test --locked -p agent-hud-host --lib -- --test-threads=1
cargo test --locked -p agent-hud-agents -p agent-hud-platform -p agent-hud-messaging --lib --tests --no-fail-fast -- --test-threads=2
pnpm run test:mcp
pnpm run test:installer
pnpm run check
pnpm run build:windows -- --debug
git diff --check
git status --short
```

每个缺陷至少留下一项可复现回归。记录修复前失败原因、修复后结果、跳过项和未跑项。构建完成后核对新 EXE 哈希，使用该构建复测。不得把 M6 既有的 437 项测试、历史回执、模拟 Hook、工具数或打包成功作为本轮 M1 实机通过证据。

## 6. 持续执行和最终交付

每轮执行「选最高优先级未完成项 → 复现 → 最小修复 → 定向回归 → 关联回归 → 更新证据 → 继续下一项」。同类问题继续排查根因。若遇外部限制，记录精确原因和最短恢复步骤，然后继续其他项。不要用百分比代替验收。

在 `docs/windows-evidence/` 新增 M1 复验记录并从原记录链接。更新 `docs/windows-implementation-progress.zh-CN.md`、`docs/windows-agent-delivery-tracker.zh-CN.csv` 中 A 批三行和 `docs/windows-macos-parity-tracker.zh-CN.md` 相关项。保留历史失败记录，证据脱敏，禁止提交敏感正文、凭据和完整私人路径。

每个实机用例用一行记录以下字段。

```text
run_id | 剧本 | 构建提交及 EXE 哈希 | 客户端版本/模式 | 发起项目与会话 | 目标项目与会话 | 原消息 ID | 领取时间 | 执行轮次及结果校验 | 回信 ID | reply_to | 发起方领取时间 | 非目标检查 | 结论 | 证据路径
```

完成报告必须明确以下内容。

1. M1 本地首对是否通过。逐项核对两个方向、Desktop/CLI 分项、真实身份、执行与回信、并发隔离、失联和重启。直接收件未验证或关键可靠性存在缺口时列为部分通过或受阻。
2. A1–A5 分项状态，并逐条列出五条积压消息最终去向。说明空闲收件实际支持范围、仍需用户操作的场景及外部依赖。不得把 A3 单次重发或 A4 空闲测试算作整个剧本通过。
3. 修改文件、缺陷根因、关键测试命令与通过/失败/跳过数量、真实运行版本、配置变化和回滚方式。
4. 对 M2/M6 后续集成列出相关文件、可能冲突和复测命令，不主动合并、变基、推送或替换其他工作区。所有未通过项给出下一条可执行操作，仍可本地解决的必须继续做完。

现在从 M1 宿主测试和真实运行版本核对开始。若该项已经修好，直接进入 MCP 重连、身份隔离和五条积压回归，持续推进到上述验收条件满足。
