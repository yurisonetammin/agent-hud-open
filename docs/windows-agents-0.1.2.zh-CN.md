# Agent HUD Open 0.1.2 的 Windows 智能体与 macOS 功能对照

调研对象为本地提交 `92c1d9a2`，合入上游 `v0.7.17`，桌面程序为 `bin/Agent HUD.exe`。macOS 一栏使用同一提交的代码和跨平台测试。本文不统计本机装了几个客户端，也不将私有发行版的功能计入 Open。

**Windows 有 30 个可读取本地会话的条目，其中 11 个有向已有会话投递消息的实现。9 个同时具备内置 MCP 配置和收件通道。** 如果只挑一对先做双向联调，建议选 Codex 和 Claude Code。两者都能从 MCP 请求或进程环境直接辨认发件人，收件可分别走 Codex 队列和 Claude 插件。

[下载逐项能力表 CSV](windows-agent-matrix-0.1.2.csv) · [注册表](../src/crates/agents/src/agent.rs#L56) · [按系统计算设置项](../src/crates/platform/src/client_features.rs#L62) · [按系统判断收件](../src/crates/platform/src/delivery/targets.rs#L299)

## 一、数量为什么不同

| 统计口径 | Windows | macOS | 如何理解 |
|---|---:|---:|---|
| 共享注册表中的 ID | 38 | 38 | 包含不同地区版本、纯额度服务和平台专属项目 |
| 有本地会话数据源 | 30 | 31 | `sources.on(os)` 有至少一个数据源。Mac 多 Gemini Desktop |
| 状态能力 `Status` | 30 | 33 | Mac 还能通过 Hook 感知 TRAE 和 TRAE CN。读取文件可能只能得到最后状态 |
| 有 Hook 启动方式 | 8 | 18 | 包含尚未实机验证的启动方式，不含独立插件和观察器 |
| 有请求应答通道 `Answer` | 10 | 14 | 至少一种请求可答，审批、提问、计划各有条件 |
| 内置 MCP 客户端配置 | 13 | 13 | 能生成这个客户端的接入配置，不保证能认出发件人 |
| 可向已有会话投递 | 11 | 16 | 按 `takes_messages_on` 计算，包含轮末投递 |
| 同时有内置 MCP 配置和收件通道 | 9 | 13 | 两类能力取交集，仍须满足插件、版本、身份和在线条件 |
| 可由另一个 Agent 新建会话的目标 | 5 | 5 | Claude Code、Codex、DeepSeek Harness、Antigravity、Kimi |
| 仅允许用户发起新会话的额外目标 | 2 | 2 | Pi、OpenCode，具体入口取决于宿主界面 |

**按产品数量再算一次。** 38 个 ID 去掉 Mac 专属 Gemini Desktop，Windows 还涉及 37 项。其中 30 项有会话数据源，7 项只涉及发现、额度或工具接入。合并 Qoder、Qoder CN、QoderWork 后，30 个会话条目对应 28 个产品组，11 个收件条目对应 9 个产品组。上表保留分开的 ID，因为接入方向不同。

中文 README 的 29 行按产品展示，包含 Gemini 和 TRAE，合并了 Qoder 的三个版本，且未单列 TeleAgent。按其口径算 Windows 会话条目为 29 − 2 + 2 + 1 = 30。设置层还有 43 个能力键，来自 38 个 ID 加上 Claude Desktop、Codex Desktop、Antigravity IDE、Antigravity CLI 和 Kimi Desktop 的拆分。它们会共享会话与账号。见 [拆分规则](../src/crates/agents/src/split.rs) 和 [中文概览](../README.zh-CN.md#L110)。

## 二、本地 Open 版能用到哪一步

**最影响使用的是自动安装受限。** 本地程序从 [main.rs](../src/apps/desktop/src-tauri/src/main.rs#L4) 调用 `run_with_context(..., None)`。[宿主默认选项](../src/crates/host/src/lib.rs#L58) 没有提供 `canonical_executable`，因此[启动时](../src/crates/host/src/lib.rs#L235)不会执行 `delegate_hook_owner`。同一份 Open 源码编译到 Mac 也有这层限制。把便携包换成同一源码的安装包不会改变该入口。

| 操作 | 本地构建的结果 |
|---|---|
| 读日志、数据库、账户数据和统计 | 走各自的数据源，通常不依赖统一 Hook 安装器。客户端须有数据，额度另需有效登录或密钥 |
| 设置页一键添加 MCP | [设置页](../src/crates/host/src/mcp_clients.rs#L106)要求固定路径和完整组件。本构建缺少前者。可在客户端手动配置 MCP |
| 直接运行 MCP | [命令行入口](../src/crates/host/src/cli.rs#L4)可独立启动。实测 EXE 报告 0.1.2，并列出 19 个工具，其中 7 个与会话协作有关 |
| 自动安装普通 Hook 和 Pi、OpenCode 等观察器 | [统一安装器](../src/crates/platform/src/hooks/clients.rs#L121)需要安装上下文。仅打开总开关无法完成安装。已有观察器是否可用取决于它实际连接的目录与版本 |
| 权限和提问卡片 | [监听器](../src/crates/platform/src/hooks/mod.rs#L162)在安装失败时回滚，DeepSeek 与 Antigravity 的部分请求观察器也随它启动。受管会话自己的控制通道和 Claude 插件回答部分问题另走独立路径 |
| 向已有会话写消息 | Open 有[独立的本地投递服务](../src/crates/host/src/messages.rs#L61)。Codex 队列、[Claude 插件](../src/crates/host/src/claude_plugin.rs)、[Harness 插件](../src/crates/host/src/deepseek_plugin.rs)及受管通道各有前提。不要仅凭菜单项判断已连接 |
| 自定义 Agent | 可手动保存注册信息，自动安装要求固定回调程序。实时事件和请求还要有监听器。标准事件订阅插件独立启动 |

因此，**11 是平台实现上限**。其中 5 个依赖轮末 Hook，2 个依赖观察器，剩余 4 个有独立的插件、队列或受管路径。没有逐台启动客户端、登录和发送消息，无法给出这台机器当前可直接互聊的数量。

## 三、Windows 逐项能力

“发”指该 Agent 作为发件人调用 HUD 的 MCP 消息工具。“收”指 HUD 向这个 Agent 的**已有会话**放入新提示。读取聊天记录、展示完成提醒、批准工具请求和发送新提示是四件不同的事。下表列出平台实现，实际使用还受上一节限制。表中“无”表示缺少项目内置的对应通道。

### 3.1 有收件实现的 11 项

| Agent | 发 | 收 | 谁能新建该类会话 | 数据、交互和主要条件 |
|---|---|---|---|---|
| Claude Code | 会话环境变量 | 插件空闲投递，支持的版本可在运行中追加 | Agent、用户 | 会话、Token、额度、审批、提问和计划。插件须加载。桌面空白对话可能要等本人首轮完成。受管模式可选模型与思考强度 |
| Codex | 线程元数据 | 原生队列，空闲执行 | Agent、用户 | 会话、Token、额度、审批和提问。自装 CLI 的共享队列要求 0.149.0 起。普通队列不能打断当前轮，只有持有该轮的受管进程能操作它 |
| DeepSeek Harness | 插件记录调用者 | 插件队列，可追加、停止 | Agent、用户 | 会话、Token、余额、审批及提问。新建由插件宿主执行。装了收件插件但未加载 MCP 时可能只收不回 |
| Antigravity | 会话元数据 | 受管 CLI 或开启的语言服务 | Agent、用户 | 会话、Token、额度。受管 ACP 限 HUD 自己启动的会话，最低版本 1.5.22，Windows 标为待验证。桌面和 IDE 交互另需开启语言服务，项目会提示风险。单轮运行不具备持续控制 |
| Pi | 观察器记录调用 | 已打开会话的观察器邮箱 | 仅用户 | 会话、Token、状态。需要观察器在线，ChatGPT 登录的额度归入 Codex |
| OpenCode | 观察器或会话元数据 | 已打开会话的观察器邮箱 | 仅用户 | 会话、Token、OpenCode Go 额度。OpenCode 2 提供 `ai.opencode/sessionID` 时有明确发件路径，旧版依赖观察器 |
| ZCode | Hook 或调用记录 | 轮末 | 无 | 会话、Token、额度读取器、审批和提问。Windows Hook 启动方式已有实机验证标记 |
| WorkBuddy | Hook 或调用记录 | 轮末 | 无 | 会话、Token、额度、审批。Windows Hook 使用 Git Bash，启动方式已有实机验证标记 |
| Qoder | Hook 关联进程 | 轮末 | 无 | 会话、额度、审批。Token 取决于客户端记录。Windows 启动方式已有实机验证标记，空闲 CLI 不能像 Mac 一样唤醒 |
| Qoder CN | 无内置发件配置 | 轮末 | 无 | 会话、额度、审批。Windows Hook 标为待验证，不能按国际版推定支持发件 |
| QoderWork | 无内置发件配置 | 轮末 | 无 | 会话、额度、审批。Windows Hook 标为待验证，无 CLI 空闲唤醒 |

轮末投递需要客户端结束一轮，空闲时可能一直排队。若当前没有进行中的轮次，通常要有人在客户端再开一轮。插件或观察器接收也需要目标会话在线或满足相应唤醒条件。支持新建的目标还受工作目录、信任设置和安装情况限制。子 Agent 不能直接调用新建。

实现依据见 [Claude](../src/crates/agents/src/claude/brand.rs)、[Codex](../src/crates/agents/src/codex/brand.rs)、[DeepSeek](../src/crates/agents/src/deepseek/brand.rs)、[Antigravity](../src/crates/agents/src/antigravity/brand.rs)、[Pi](../src/crates/agents/src/pi/brand.rs)、[OpenCode](../src/crates/agents/src/opencode/brand.rs)、[Qoder](../src/crates/agents/src/qoder/brand.rs)、[WorkBuddy](../src/crates/agents/src/buddy/brand.rs) 和 [ZCode](../src/crates/agents/src/zcode/brand.rs)。

### 3.2 有 MCP 接入、Windows 缺少已有会话收件的 4 项

| Agent | Windows 能做什么 | 发出消息的判断 | Mac 增量 |
|---|---|---|---|
| Cursor | 读本地数据库、会话与额度。有工具配置。缺少 stop Hook，不能靠它取得每轮 Token | 缺少标准 Hook 身份证据，待实测 | 增加轮末收件和每轮 Token 记录 |
| TRAE | 发现安装、额度与工具配置。对话存储封闭，缺少 Windows Hook，无法从日志还原会话 | 同上 | 可通过 Hook 获得会话状态、轮末收件，仍缺完整 Token |
| TRAE CN | 独立区域配置、额度与工具配置，和 TRAE 一样无本地会话读取器 | 同上 | 增加 Hook 状态和轮末收件 |
| Kimi Code | 读会话、Token 和额度。Kimi Code 桌面端或 `kimi web` 已开启时，可经 KAP 成为 `start_session` 目标 | 同上。别人能新建 Kimi 会话不能证明 Kimi 本身能发件 | 增加轮末收件，具备条件时可经 KAP 唤醒空闲会话 |

[消息文档](agent-messages.md#L162)将这组描述为 Windows 可发不可收。但 [MCP 中继](../src/apps/mcp/src/host-tools.ts#L82)只直接识别部分客户端的元数据或环境变量，[宿主](../src/crates/host/src/tools/caller.rs#L13)再查插件、观察器和 Hook 进程记录。Windows 没有这四项的标准 Hook，且[不向上遍历应用包进程](../src/crates/platform/src/os/windows/mod.rs#L49)。[消息服务](../src/crates/messaging/src/lib.rs#L284)在找不到发件会话时拒绝发送及新建。故将它们列为“有 MCP 配置、发件身份待验证”，不能承诺可单向发件。

Kimi 还有一个易混点。[品牌声明](../src/crates/agents/src/kimi/brand.rs)有 KAP 的 Idle 和 Start，但[实际可达判断](../src/crates/messaging/src/listing.rs#L296)先检查本系统能否启动 Hook，再看 KAP。Windows 已有会话会被判为不可达。新建走[另一条路径](../src/crates/messaging/src/start.rs#L17)。

### 3.3 其余 17 个有会话数据源的条目

下列条目都没有内置的 Agent 间发件、收件或新建会话通道。表中“额度”指已有读取器，仍可能受账号类型、密钥、授权和数据文件限制。文件状态只能反映客户端写入的数据。

| Agent | Windows 可读取或处理 | 边界与差异 |
|---|---|---|
| Grok CLI | 会话、调用用量和 xAI 点数 | 读取本地会话和日志 |
| Grok Bot | Bot 缓存、会话、周额度和可得的用量 | Windows 未支持直接用 Bot 自身登录态读取，依赖缓存或匹配的 Cursor 账号。合并账户可能缺每日 Token |
| GitHub Copilot CLI | 会话、Token、额度和可选审批 | Windows 审批 Hook 待验证。批准工具操作不会给 Copilot 新发一轮提示 |
| OpenClaw | 本地 Agent 会话和用量 | 无专属额度读取器 |
| Hermes Agent | 会话、用量、额度 | Windows 只有文件状态。Mac 多完成等 Hook 报告 |
| Alma | 本地聊天数据库、会话与用量 | 当前适配器只读，不能给 Alma 会话发任务 |
| CodeBuddy | 会话、Token 和账号额度读取器 | Mac 额外有轮末收件和审批。两平台均无独立的内置 MCP 客户端配置 |
| Qwen Code | 会话、用量 | Mac 多审批和状态 Hook。归档操作与聊天投递分开 |
| Devin | 本地 CLI 会话、用量、缓存额度 | Mac 多审批和状态 Hook |
| Kilo Code | 会话、用量、只记录轮次的观察器 | 虽复用 OpenCode 部分实现，没有消息邮箱 |
| MiMo Code | 会话、用量、只记录轮次的观察器 | 同样没有 OpenCode 的收件能力 |
| TeleAgent | 本地会话和文件状态 | 共享 OpenCode 系列读取代码，未声明交互通道 |
| Oh My Pi | 会话、用量、只记录轮次的观察器 | 与 Pi 的观察器能力不同 |
| Factory Droid | 会话、用量、Factory API Key 对应额度 | Mac 有待验证的审批 Hook，Windows 无该通道 |
| Cline | CLI 和多个编辑器目录中的会话、用量、账号额度 | 按来源合并读取，未接入消息通道 |
| Roo Code | 多个编辑器目录中的任务、会话与用量 | 无专属额度读取器 |
| Goose | 本地会话和用量 | 两个平台均未声明可用的 Hook 启动方式 |

### 3.4 另外 5 个账户条目和 1 个 Mac 专属条目

| 条目 | 用途 |
|---|---|
| CodeBuddy CN | 安装识别和账户额度，未配置会话数据源 |
| GLM | GLM Coding Plan 套餐额度 |
| MiniMax | 通过 API Key 读取 Coding Plan 额度 |
| MiniMax Code | 独立桌面客户端的登录信息、套餐窗口和可得余额，与 MiniMax 套餐分开 |
| 火山方舟 | 套餐额度 |
| Gemini Desktop | 仅 Mac。按本地缓存 ID 列出会话并跳转，可选辅助功能读取额度和提示 Task 授权。无内置互发消息，代码模式归 Antigravity |

组数复核为 11 + 4 + 17 + 5 + 1 = 38。前两组中 TRAE 两版没有本地会话数据源，因此 Windows 的会话条目为 11 + 2 + 17 = 30。

## 四、实际收发消息时怎么判断

1. **发件端先接入 MCP。** [内置列表](../src/crates/platform/src/hud_tools/mod.rs#L32)有 13 个配置模板。以 Codex 为例，可在客户端把命令设为本项目下 `bin/Agent HUD.exe` 的绝对路径，参数分别为 `--mcp` 和 `--client=codex`。Claude 对应 `--client=claudeCode`。客户端名称只能说明程序类型，不能代替会话身份。
2. **辨认发件会话。** Claude 读取 `CLAUDE_CODE_SESSION_ID`，Codex 读取线程元数据，Antigravity 读取 conversation ID，OpenCode 2 可传 session ID。DeepSeek 查插件，Pi 和 OpenCode 可查观察器。其他客户端主要依赖 Hook 与进程对应关系。若同进程有多个候选且无法唯一确定正在运行的会话，就会拒绝发送。
3. **检查目标。** 用 `list_sessions` 查看 `reachable`、原因、`steerable` 和 `startFolders`。true 表示有可用迹象，false 表示当前不可达，null 表示仍要等待或到投递时确认。用 `hud_sessions` 看到历史会话不能保证它能接收消息。
4. **选发送方式。** `send_message` 默认排队。运行中追加指令需要目标声明支持、当前轮可接收且策略允许。普通 Codex 队列不具备这一能力。新任务用 `start_session`，目标枚举只有 5 项。模型查询 `list_models` 又是另一张名单，仅有 Claude、Codex、Antigravity、DeepSeek。
5. **确认结果。** `list_sent_messages` 查投递记录。若返回 `replies: pickUp`，通过 `get_replies` 拉取回复。排队、已交付、对方完成工作、对方发回消息是不同状态。即使投递成功，也不保证对方自动回信。`archive_sessions` 只提出归档请求，由用户确认。

当前代码用[各品牌开关](../src/crates/agents/src/brand/agents.rs)及[消息偏好](../src/crates/messaging/src/preferences.rs#L116)控制跨 Agent 行为，缺省允许，旧版 `agentMessages` 总开关不再决定全部行为。Claude 和 DeepSeek 还各有消息开关。[路由代码](../src/crates/agents/src/access/route.rs#L46)默认包含 agy 和 KAP，Antigravity 语言服务单独选择。默认包含某条路由只表示允许尝试，仍需要相应程序、服务和版本。

## 五、Windows 与 Mac 的实际差距

| 领域 | Windows | macOS |
|---|---|---|
| 已有会话收件 | 11 项。ZCode、WorkBuddy、Qoder 三个版本仅轮末 | 16 项。额外有 Cursor、TRAE、TRAE CN、CodeBuddy、Kimi。Qoder 与 Qoder CN 的交互式 CLI 还可在有等待 Hook 时空闲唤醒 |
| 审批及状态 Hook | 8 项有启动方式。其中 ZCode、WorkBuddy、Qoder 标为已实机验证，Claude、Codex、Copilot、Qoder CN、QoderWork 标为待验证 | 共 18 项。比 Windows 多上面 5 项以及 Antigravity、Hermes、Qwen Code、Devin、Droid。额外有审批的是 CodeBuddy、Qwen、Devin、Droid |
| Claude Desktop | 可读本地数据、识别进程。缺少桌面 Cookie 额度回退，不能把后台任务转入桌面或精确跳转 Project 线程 | 支持这些额外途径。普通本地会话链接和 Project 链接有所区别 |
| Codex 与终端 | 有共享队列、桌面和 Store 应用发现。无法从守护进程端口识别对应终端，不具备 iTerm2 定位 | 支持更多终端定位。精确跳转窗格仍要求匹配的宿主和来源记录 |
| Cursor、Grok、Antigravity | Cursor 缺逐轮 Hook Token，Grok Bot 无自身登录态读取。Antigravity 无 CLI 状态栏回调，额度需其他读取途径。回到应用主要为前置窗口 | 增加对应读取途径。Antigravity 可打开所在目录，不保证定位具体对话 |
| Gemini Desktop | 无对应 Windows 数据源和辅助功能读取 | 有 SwiftData 缓存、会话跳转和可选辅助功能读取 |
| DeepSeek 返回会话 | 能生成带会话 ID 的 `dsh://` 链接，依赖客户端注册及处理 | 默认使用应用链接。Windows 构造了更具体的链接，是否真能跳到该会话仍需 Harness 验证 |
| 剪贴板与浏览器选取 | 剪贴板气泡、唤回快捷键、浏览器扩展原生宿主均缺实现。仍可截取 HUD 自己的 WebView | 有剪贴板监听、选取与标注流程，支持 Chromium 系浏览器的原生宿主 |
| 桌面交互 | WebView2、DPI 与多屏适配、托盘、模拟刘海和边缘模式。缺少 Mac 的全局设置快捷键 | AppKit 非激活面板、原生刘海适配、全局快捷键。不能把 Windows 的多屏或焦点功能概括成全部缺失 |
| 手机、Web 与云端 | Open 有局域网配对及额度、Token 分享 | 同一份 Open 代码的分享范围相同。完整版的 Web 工作台、手机会话控制、iCloud Remote 不随本仓库默认入口提供 |

关键代码可直接对照 [Windows 平台常量](../src/crates/platform/src/os/windows/mod.rs#L49)、[Mac 平台常量](../src/crates/platform/src/os/macos/mod.rs#L39)、[Windows 进程检查](../src/crates/platform/src/os/windows/process.rs#L139)、[凭据读取](../src/crates/platform/src/os/windows/secrets.rs)、[Grok 登录](../src/crates/agents/src/grok/sign_in.rs)、[Cursor 数据源](../src/crates/agents/src/cursor/mod.rs#L18)、[Gemini 数据源](../src/crates/agents/src/gemini/mod.rs)、[跳转测试](../src/crates/platform/src/navigation/tests.rs)、[Windows 剪贴板](../src/crates/host/src/inspect/clipboard/windows.rs)、[浏览器原生宿主](../src/crates/host/src/inspect/hosts/windows.rs)、[全局快捷键](../src/crates/host/src/shell/windows.rs)、[Open 分享范围](../src/crates/share/src/lib.rs)和[产品扩展接口](../src/crates/host/src/extension.rs#L109)。

## 六、接入新的 Agent

| 需求 | 方案 | 能达到的范围 |
|---|---|---|
| 把 HUD 事件交给自己的系统 | 设置 → 实验性 → 自定义插件，使用本地命令或 HTTP 订阅 | 可接收会话、轮次、额度、消息投递和请求事件。需明确授权内容。插件输出不能批准请求或改写消息 |
| 新客户端主动上报状态 | 设置 → 实验性 → 自定义智能体 → 高级手动配置，登记 `custom-xxx` | 本地进程通过 `Agent HUD.exe hook custom-xxx` 用标准输入提交单个 JSON 事件。必须有监听器，Open 默认入口无法保证这一步 |
| 新客户端支持 Claude Code 格式的 Hook | 选择程序和独立配置目录，使用自动安装 | 能接收兼容回调并回答部分请求。安装要求固定宿主，当前 Open 默认入口会遇到 `No fixed hook owner` |
| 新客户端需要双向会话或开新任务 | 增加内置适配器，复用已有插件、队列、观察器或协议 | 需要实现发件身份、目标定位、交付、回执和实际启动能力，仅注册名字或安装通用 MCP 无法补齐 |

手动接入可上报创建、开始、完成、失败、中断、限额、等待、压缩、结束等事件。请求可用 `session.request.opened` 提交权限、提问或计划，调用方必须核对返回的请求 ID 和决定。无输出或退出码为零都不能视为批准。自定义事件不导入历史，也不通过上报的用量更新账单。手动 ID 仅用于注册匹配，不能证明调用进程身份。详见 [事件协议](standard-hooks.md#L123)、[登记与分发](../src/crates/platform/src/hooks/custom.rs#L86)、[请求校验](../src/crates/platform/src/hooks/custom/request.rs)。

### 如果准备继续开发

1. **先解决 Open 的宿主接入。** 给稳定安装位置提供可审核的固定程序路径，保留便携版的限制。将“运行监听器”和“写入第三方设置”分开，允许只启用自定义事件。测试关闭监听、路径变更和卸载恢复。
2. **优先补 Kimi 和 Cursor。** Kimi 已有 KAP 新建能力，应单独验证无 Hook 时能否安全投递到指定空闲会话。Cursor 恢复 Windows Hook 可以同时改善轮末收件和 Token 统计。随后验证 TRAE 两版和 CodeBuddy。每个客户端都需验证真实启动参数、退出码、进程归属与回调格式。
3. **给新 Agent 建最小只读适配。** 在 [agents](../src/crates/agents/src/) 新增目录，在 [Agent](../src/crates/agents/src/agent.rs) 和 [Brand](../src/crates/agents/src/brand/mod.rs) 登记。按系统列出发现位置、数据源和能力，先做会话 ID、去重、增量读取、状态与额度测试。
4. **按目标增加交互。** 发件需在 [MCP 配置](../src/crates/platform/src/hud_tools/mod.rs)、[中继](../src/apps/mcp/src/host-tools.ts)及[调用者识别](../src/crates/host/src/tools/caller.rs)建立可信映射。收件需接入 [Provider](../src/crates/platform/src/delivery/provider.rs)、目标可达性和具体投递器。新建还要更新 [MCP 参数枚举](../src/crates/messaging/src/tools.rs#L35)及目录、信任和启动检查。
5. **端到端验收。** 分别测试两个并行会话能否准确辨认发件人、空闲与运行中收件、被拒绝与离线、重复投递、重启恢复，以及回复能否关联原消息。先验证目标会话 ID，再验证消息回执，最后验证对方实际产生下一轮。

## 七、验证记录与边界

- 在 Windows x64 GNU 工具链上重新编译当前提交。遍历 38 个 Agent 和 38 个 Brand，对照 Windows 设置层的 `live / answer / talk / tools` 和两个系统的 `takes_messages_on`，断言全部通过。CSV 的来源数表示路径模板数量。通道列中的 `(P)` 仅限用户，`(O)` 限自己启动的会话。未填额度读取器的条目可能使用共享账户。
- 运行 `cargo test --locked --offline -p agent-hud-platform -p agent-hud-agents -p agent-hud-messaging --lib --no-fail-fast -- --test-threads=2`。三个库分别通过 690、763、257 项，共 1,710 项通过，12 项跳过。首轮默认并发时 Codex 项目目录后台读取测试超过 20 秒，降低并发后全套通过，未修改测试或源码。
- Claude、DeepSeek 插件测试共 71 项通过。MCP 测试初次缺少依赖，使用本地锁文件及离线缓存在隔离副本中安装，10 项全部通过，含 Windows 父进程转交和 OpenCode 2 调用身份。
- 对本地 EXE 只调用 MCP 初始化和工具列表。得到 12 个 HUD 工具及 7 个会话工具。中继可能使用上次缓存的工具清单，因此只证明接口可列出。没有调用发送、启动或归档，没有修改客户端设置，也没有在 Mac 机器上联调。
- 文档存在版本差异。[旧平台表](platforms.md)以 0.6.5 为主，[旧回调文档](client-hooks.md#L52)仍称 Windows 无回调适配，当前已存在 [Windows 命名管道实现](../src/crates/platform/src/hooks/windows.rs)。一些旧文档仍称 OpenCode 2 只能收件、跨 Agent 全局开关默认关闭。本文优先采用当前代码与测试，并将缺少实机验证的地方单列。
