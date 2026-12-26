# Cursor Agent 完整开发提示词 · Agent HUD Windows

请在当前工作区直接实施以下开发任务。你是负责该项目的 Rust、Tauri、Windows 和 React 工程师。以可运行代码、可复现测试和逐客户端实测证据交付。用中文报告，遵守仓库现有代码风格、模块边界、国际化和测试规范。

## 1. 开始前读取

工作区为 `D:\projects\hud`。先检查当前分支、HEAD、工作区改动和适用的项目指令。调研基线为 `92c1d9a2`，不要切回旧提交。保留尚未跟踪的文档和用户已有改动。按顺序阅读以下本地文件。

1. [修订任务书](windows-workbench-plan.zh-CN.md)，先读第 8 节，再读第 1–7、9–10 节。第 8 节决定当前范围、顺序与完成标准。
2. [逐客户端验收表](windows-agent-delivery-tracker.zh-CN.csv)，这是必须逐行更新的交付清单。
3. [接口草案](windows-workbench.openapi.json)，现有 24 个操作为设计基线。第 8.4 节的 3 个目录接口待实现时同步补入。
4. [平台差异调研](windows-agents-0.1.2.zh-CN.md)、[旧能力矩阵](windows-agent-matrix-0.1.2.csv)、[历史行为账本](parity/README.md)、[标准 Hook](standard-hooks.md) 和 [Agent 消息](agent-messages.md)。这些提供基线和参考，不能覆盖本次新目标。

先输出一段简短的差距和当前批次目标，随后立即修改代码并运行测试。不要停在调研、计划、原型或占位实现。不要重写整个项目。已有功能先复用，新增需求用小步可回归的改动完成。阶段结束自动衔接下一项可执行工作。遇到外部依赖先记录证据、继续其他独立工作。

## 2. 交付目标与优先级

1. **P0 先打通 Windows Cursor IDE ↔ Codex。** 两个方向各主动发起一次实际任务，各自获得显式回信。Codex CLI 与 Desktop 分开验收。这里的 Cursor 是本地 Cursor IDE 的指定 Agent 会话。
2. **建立能持续扩展的 Agent 接入机制。** 先从首对真实通道提取共性，保留现有内置适配，新增版本化外部适配协议、SDK、模板和管理页面。
3. **完成电脑 Web 工作台与局域网手机控制。** 先向 Cursor 与 Codex 真实发消息并看到回答，再覆盖全部目标。保留旧手机用量分享。
4. **覆盖列表内除反重力外的所有 Agent。** 每个都应能主动给其他 Agent 发任务、接收指定会话的消息、执行、显式回信、从 Web 和手机交互。目标包含当前缺少 MCP、只有日志、只有账户或暂无 Windows 数据源的条目。
5. **Windows 对齐同一提交的 macOS Open 全部用户可见功能。** 从首个阶段开始建立并持续维护对照表，完成第 8.6 节 W01–W12 和扫描发现的额外差距。桌面、审批、统计、浏览器和安装体验均在范围内。

范围按 `agent::ALL`、`brand::ALL`、`split` 和实际设置页联合核准。基线为 37 个品牌、40 个客户端键。Claude Desktop、Codex Desktop、Kimi Code Desktop 分别有单独行。同一键的 IDE、CLI、商店或地区版本仍分别验证。后续发现新增条目就加入清单。排除 `antigravity`、`antigravity-ide`、`antigravity-cli` 的新增适配，不移除其既有功能和测试，不借其实现 Gemini。

## 3. 第一轮就要执行的工程任务

### 3.1 先复现链路，建立基线

- 读取 `src/apps/desktop/src-tauri/src/main.rs`、`src/crates/host/src/{lib,extension,service,messages}.rs` 和 `src/crates/host/src/messages/own.rs`。查清宿主启动、安装路径、MCP 中继、监听器和唯一发送器的所有权。分别处理产品扩展注入与受信任的 canonical_executable。不要让便携版、开发目录或任意提供的 EXE 自动写第三方配置。
- 先用临时 HOME、AppData、测试夹具和独立数据目录复现 Cursor 在 Windows 缺失收件与身份匹配的原因，写会失败的回归测试，再实现。确保测试不会覆盖用户真实配置、读取无关项目或给真实会话发测试任务。
- 检查当前 Cursor 和 Codex 实际版本及支持的 Hook、MCP、队列或插件协议。涉及外部版本差异优先核对官方接口说明，在证据文件记录版本、依据和可复现结果。无法核实的实现明确标为实验或受阻。

### 3.2 实现 Cursor Windows 通道

- 先查 `src/crates/agents/src/cursor/{hooks,brand,mod}.rs`、`src/crates/agents/src/brand/hooked.rs` 和 `src/crates/agents/src/hooks/windows.rs`。基线中 Cursor 使用 POSIX_ONLY，共享 STOP 和 Hook 安装描述也有限制。新增 Cursor 专属 Windows 声明与配置处理，不能一并打开其他品牌。
- 根据该版本实际启动契约支持 Cursor 的扁平 handlers、版本字段、参数引号、路径、超时、stdin/stdout、退出码、安装、更新和撤销。保留第三方规则，不把嵌套客户端格式套给 Cursor。复用 `platform/src/hooks/{entry,completion,windows,origins}.rs` 的记录、管道和领取逻辑。
- 关联 conversation_id、generation_id、工作区和真实会话。验证 beforeSubmitPrompt、postToolUse、afterAgentResponse、stop。只有完成状态和正确的目标能领取对应任务，验证 followup_message、重复 stop、循环上限、异常状态与撤销。补充 Windows 对话输出与逐轮用量采集，不能把上轮文字算作本轮回答。
- 检查 `src/apps/mcp/src/host-tools.ts`、`src/crates/host/src/tools/caller.rs`、`src/crates/platform/src/os/windows/{mod,process}.rs`。Windows app_ancestors 当前为空。先实测 MCP 和 Hook 的进程关系。优先使用可信会话级证据，必要时补同一用户、同一应用范围内的进程关联，校验启动时间和进程复用。多会话歧义直接拒绝并解释，不通过标题、当前窗口、最近时间或客户端名字推断。
- 保留空闲与轮末的区别。仅有 stop 入口的会话要真实显示“等待下一次轮末”。继续寻找可精确寻址的合法空闲控制方式，未验证前不开放即时发送。Web 受控延迟投递必须在最终领取前验证设备和授权。不能只改布尔开关放宽 phone_continues、takes_the_persons_words 或 hook_reachable。

### 3.3 实现 Codex 双向收发

- 复用本地的 LocalClients、SessionStarts、NativeCodexTransport、MCP Messaging、原生队列、持久化回执及受管控制器。区分客户端键、session、thread、turn、request 和 exchange。核对 Codex 首轮审批进入正确的 Requests 实例。
- 首先跑通 Cursor C1 主动调用 list_sessions 和 send_message 发给 Codex X1。按用户回复偏好请求明确回信。保存消息 M1、目标线程和执行轮次，Codex 通过 send_message(reply_to=M1) 回 M2，原发件会话按策略收取，必要时调用 get_replies。
- 再由 Codex X2 独立主动发 M3 给 Cursor C2。核实 C2 实际领取、产生新回答并 reply_to=M3 返回 M4。用第二个窗口和同项目同名会话验证不串线。不可把 M2 同时计作反向主动发起。
- 区分“已受理、排队、领取、开始、执行完成、已回信、失败、结果未知”。必须验证真实客户端收件和回信。普通模型回答、入队、命令退出成功、读取历史和模拟测试不代表已完成端到端通信。复用现有往返上限，避免自动回复循环。
- 优先完成任务书 A1–A3 及自动化，随后接入 A4–A5。遇到测试账户或用户授权阻塞时，保留待验证项并推进其他可独立执行的阶段，不能偷换成 Claude 与 Codex。

## 4. 实施统一适配器、Web 和手机

### 4.1 新 Agent 接入

按任务书 S1–S6 实施。复用现有品牌、引擎、策略、目标和驱动。统一能力查询供设置、MCP、Web、手机使用。客户端版本、安装状态、身份、项目、设备权限和当前轮次共同决定可用动作。目录和执行时使用同一判断，拒绝未知能力。

提供清单 Schema、协议协商、本地进程托管、身份校验、事件、去重、重连、故障隔离、禁用、迁移、卸载和 SDK。新增 Agent 可用模板和清单接入，避免逐个修改 Web 页面和通用路由。保留旧 custom-xxx 事件、标准 Hook 和订阅插件，不能把普通事件上报当作可信写入身份。

交付一个可运行的演示适配器和一个真实参考适配器。在隔离目录从零导入，完成双向委派、显式回信、Web 续聊、手机撤权、升级、卸载。测试重复 ID、越权声明、异常输入、进程卡死、版本不兼容及用户配置保留。

### 4.2 产品扩展与工作台

- 按第 3 节实现 WorkbenchExtension，在宿主准备就绪后接受请求。保留唯一消息所有者和旧 PhoneShare。复用 Runtime、ConversationSink、Exchanges、Requests 和 SessionActions。锁内只做轻量工作，慢设备不阻塞 HUD。
- 桌面、浏览器和 Agent 分别使用 By::Here、By::Remote、By::Agent。本机浏览器也按远程处理。拆分原有写死的用户发送来源和内部 request_id。按设备绑定幂等键、操作记录、目标与回执，重启先对账，未知结果禁止自动重发。保护延迟队列、接管、恢复和审批。
- 实现独立响应式前端，包含 Agent 目录、项目、会话、历史、输入、新建、模型选项、工具摘要、实时进度、审批、往来、未送达、诊断和设备管理。桌面多栏、手机单会话布局。复用纯组件，浏览器不得调用通用 Tauri 命令或访问任意本地路径。
- 扩充 OpenAPI 和前端类型，覆盖第 7 和 8.4 节。支持按项目和设备过滤、SSE 通知、补读、分页、操作恢复与明确不可用原因。实现真实后端和资源打包。禁止把示例数据作为生产回退。

### 4.3 局域网手机控制

默认关闭控制入口。使用用户选定的私有网络接口、可信 HTTPS、同源页面、短期一次性扫码邀请、电脑确认、独立设备会话和项目权限，落实 CSRF 防护、来源校验、限流与日志脱敏。禁止继承旧手机 token 的写权限。拒绝越权访问和跨项目委派。撤销时断流并在尚未提交客户端的最后一步拦截。已交付任务明确提示撤销边界。

验证手机 Safari、Android Chrome、电脑浏览器、屏幕锁定与网络切换、断线恢复、同一审批并发、多设备退出、旧配对兼容。无真实设备时提交浏览器测试与真机复测步骤，保留真机待验。

## 5. 扩到所有 Agent，并对齐 macOS

- 依验收表 A–F 逐行交付，全部执行 T1–T6。对不同会话检查真实主动发件、定向接收、委派、执行、显式回信和 Web 续聊与手机操作。验证至少一对不经 Codex 的直接往返。为所有目标键生成有向组合测试，分别验证允许和拒绝。模拟与实机覆盖分开统计。
- 先使用产品实际支持的 Hook、插件、队列、观察器、CLI、API 或网关。对仅有额度读取的服务，验证授权后新增独立受管 Agent，具备上下文、工具协作和回信。区分原生会话与受管会话。无法访问原生客户端时不能宣称已接管。无可用接口时保留具体阻塞证据及下一步，严禁借其他品牌身份、写第三方数据库、模拟点击或伪造数据。
- 逐项完成 W01–W12。扫描当前提交 Windows 和 Mac 的条件编译、空实现、能力标志、前端开关和平台测试。建立 `docs/windows-macos-parity-tracker.zh-CN.md`，每项记录 Mac 参照、Windows 文件、用户行为、验证步骤、结果和剩余差距。支持等效的 Windows 原生方式，必须验证同等用户结果。
- 特别覆盖 Hook、审批、进程归属、会话跳转、Claude Desktop、Codex 终端、Cursor 用量、账户与统计、剪贴板气泡、浏览器原生宿主、选取和标注、快捷键、焦点、多屏 DPI、托盘、唤醒、设置、安装升级与卸载。不得因旧调研未列出而漏掉新发现的差距。没有 Mac 实机时区分代码比对、夹具通过与原生实测。

## 6. 测试、证据与持续执行

根据修改范围先运行目标测试，再做阶段回归。核实当前工作区的工具链和根脚本。必要时按锁文件准备依赖，不无故更新版本。建议的命令包括以下各项。

```powershell
git status --short
git rev-parse --short HEAD
cargo test --locked -p agent-hud-agents -p agent-hud-platform -p agent-hud-messaging --lib --no-fail-fast
cargo test --locked -p agent-hud-lan -p agent-hud-share --no-fail-fast
pnpm run test:mcp
pnpm run test:plugins
pnpm run check:clients
pnpm run check:platform
pnpm run check:packages
pnpm run check
pnpm run test
pnpm run test:browser
pnpm run build:windows
```

增加宿主、适配器、工作台的针对性测试和 Windows 安装包烟测。测试工作区依赖缺失、资源未打包或工具链不匹配时，诊断后修复可控问题并复测。不要删除断言、跳过失败用例或把既有测试数量当作本次验证。

普通代码修改、测试和本地构建持续执行。未经明确授权，不修改真实第三方客户端配置、不发送真实任务、不消耗模型额度、不向局域网开放监听、不修改系统证书和防火墙、不发布或推送。已有相应授权时仅在约定的测试项目和设备范围执行。需要外部确认的项目集中列出，同时完成不依赖它们的工作。

每轮维护 `docs/windows-implementation-progress.zh-CN.md`、客户端验收 CSV、Mac 差距清单及证据目录。记录当前提交、已改文件、通过与失败命令、复现步骤、可回滚方式、尚未验证的客户端、外部阻塞和下一条可执行任务。不要提交敏感日志或会话正文。接续执行时先读进度和实际差异，再从未完成的最高优先级继续。

**现在从 M0 和 M1 开始。首轮必须产出与 Cursor ↔ Codex 相关的代码、失败场景回归测试和可复现结果。** 不要先开发大面积 UI，不要把仅做了文档或注册开关作为阶段完成。若某条真实路径确实无法验证，明确缺少的证据并立即推进可执行的其他工作。
