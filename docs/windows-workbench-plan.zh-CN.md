# Windows 版开发任务书 · Cursor 与 Codex 优先、全 Agent 工作台及 macOS 功能对齐

**执行入口**　[Cursor 完整提示词](cursor-windows-implementation-prompt.zh-CN.md) · [逐客户端验收表](windows-agent-delivery-tracker.zh-CN.csv) · [第 8 节任务与里程碑](#8-开发任务书与执行顺序修订版)

**0.2.1 执行基线（2026-12-29）**　以合入 main 的 Windows 消息、外部适配器和本机工作台代码为准。先读下方交付表和第 8 节，再按[逐客户端验收表](windows-agent-delivery-tracker.zh-CN.csv)和[平台差距表](windows-macos-parity-tracker.zh-CN.md)选择未完成项。每条链路单独验收。反重力全系列不列入新增适配和对齐范围。

原设计基于 Agent HUD Open 0.1.2（`92c1d9a2`，上游 v0.7.17）。第 1–7 节保留原始调研、目标架构和备选方案，第 10 节保留历史测试。实现状态发生变化时以下表为准。0.2.1 的本地桌面安装包不含可直接启动的完整 Web 服务。

[接口草案，OpenAPI 3.1.1](windows-workbench.openapi.json) · [Windows 逐客户端分析](windows-agents-0.1.2.zh-CN.md) · [可筛选能力表](windows-agent-matrix-0.1.2.csv)

## 0.2.1 交付范围及下一轮执行要求

### 当前可用能力

| 方向 | 已有证据 | 仍待完成 |
|---|---|---|
| M1 · Cursor Agent ↔ Codex | 独立 Agent 实机发件与关联回复，指定 ID 条件唤醒，Stop 防重复领取。见[首批实测](windows-evidence/2026-12-27-m1-expanded.zh-CN.md) | 并行两组会话、草稿与焦点保护、失败恢复和 Web 写入。IDE 与 CLI 分列 |
| M1 · TRAE Agent ↔ Codex | 中国版独立 Agent 主动发件，TR29F、G、I 自动领取并回复。Codex 实收 646、651、815。TR29F 覆盖最小化恢复。见[空闲测试](windows-evidence/2026-12-29-trae-idle.zh-CN.md) | 验证国际版、多窗口同名、历史锚点失效、无障碍入口不可用、撤权及升级。禁止按窗口标题单独判定身份 |
| M1 · WorkBuddy、OpenCode、ZCode | WorkBuddy 已验证指定桌面会话空闲领取和关联回信，OpenCode 在观察器在线时收发，ZCode 有早期实测记录 | WorkBuddy 补多会话和忙碌回信消费，OpenCode 补关闭、重连与重放。暂停 ZCode 实机调用，不重投已取消消息 |
| M2 · 接入机制 | 已有清单、脚手架、设置页、健康检查、显式回复、更新回退及独立进程隔离测试。工作台按项目和会话展示能力 | 从全新目录经设置页完成导入到卸载，在真实工作台验证全程，无需改通用消息路由。逐个核对外部适配器的持久去重 |
| M3 · 本机 Web 工作台 | 开发宿主支持 10 条读取路由和按需开放的 3 条消息与操作路由。真实 Chrome 提交的 WB-1798532896888 已由目标 Codex Desktop 会话收到 | 仍缺内置宿主、跨重启回执恢复、轮次及回答对应、Cursor 与其他 Agent 发送、完整历史、审批与未送达操作 |
| M6 · 平台对齐 | Windows 与 macOS 收件路由对照通过。已验证部分本机 Hook、桌面唤醒、浏览器宿主和队列 | 逐项更新 W01–W12。运行路由对照后仍需验证真实客户端、权限、升级卸载和系统交互 |

**本轮边界。** 本机浏览器继续按 `By::Remote` 执行，不借用桌面用户或 Agent 身份。远程设备、手机、配对及移动浏览器暂缓，从本轮 M1、M2、M3、M6 验收分母中移除。保留原始需求供单独恢复排期。ZCode 保留历史证据，不消耗额度。未覆盖的桌面用例仍记为待验。

### 下一轮工作顺序和退出条件

1. **先补 A1–A3 的实机证据。** 为两组独立 Agent 窗口和两条 Codex 会话分别建立唯一测试标记。正反方向必须独立发起，记录目标、客户端版本、会话键、原消息 ID、领取时间、轮次、回复 ID、原会话实收时间。并发时验证另一会话未收到正文。无回应时核对队列、Hook 和审批状态，不自动补发。草稿、审批弹窗、标题碰撞或目标未选中时检查输入框未被覆盖。
2. **验证空闲与恢复。** 分别测试空闲、运行中、最小化、客户端退出、HUD 重启、重复 Stop、过期、撤回和撤权。每个操作最多一次真实领取。TRAE CN 仅使用用户认可的共用 Hook 收件目录和指定会话目录。新增会话、版本或区域不能继承测试授权。对照[桌面收件条件](windows-desktop-inbox.zh-CN.md)更新失败提示。
3. **补齐 A4 的本机部分。** 先做 Codex 的持久操作索引和真实 turn ID 关联，再接 Cursor Agent。授权按浏览器、项目、会话和动作隔离。相同幂等键和内容只复用原操作，换内容拒绝，旧版本拒绝，断线先查回执。断网重连、窗口关闭和重启后仍应能找到原操作。收到模型回答后才能显示执行结果。过期和撤权后禁止新提交，已进入客户端队列的消息要显示真实可撤回性。
4. **M2 先用两个新示例验收。** 按[接入指南](external-adapters.zh-CN.md)生成两个独立示例，分别授权、发现和双向回复。覆盖同名原生 ID、重复请求、崩溃、进程挂起、更新、回退、禁用和卸载。移除一个示例后，另一个仍能收发。不得把静态声明、安装成功或 MCP 握手当作可用性证据。完成后按 A–F 批迁移其余客户端。
5. **M6 同步推进。** 优先 W02 收发和 W06 Codex 定位，随后 W03 审批、W04 历史与用量、W11 生命周期。W01 平台扫描和 W12 安装升级贯穿每轮。W05、W07–W10 逐项留存客户端版本、环境、触发步骤和真实差距。每轮复跑跨平台路由对照，单独记录 Mac 和 Linux 实际回归结果。
6. **A5 与发布回归。** 在干净账户验证安装、覆盖旧版本、保留第三方 Hook、禁用和卸载。便携包解压后单独验证桌面及辅助程序。切换前备份绑定，切换后核对快捷方式、主程序版本、引擎、MCP、ACP、DLL 和实时目录。已有 MCP 进程与新启动的中继分开核验。确认安装包、便携包和校验文件后再清理编译缓存。

### 本机 Web 接口清单

| 授权 | 请求 | 验收要求 |
|---|---|---|
| 本机客户端证书和单项目 | GET /me、/projects、/sessions、/sessions/{sessionKey}、/agents、/agents/{agentKey}/capabilities、/agents/{agentKey}/health、/events | 仅回环 HTTPS，核对证书指纹和来源，浏览器使用不透明键。未授权历史时隐藏标题与正文。无法核实心跳时返回未知 |
| 增加历史读取 | GET /sessions/{sessionKey}/history | 复核项目、来源、客户端与会话。未实现正文读取的 TRAE 会话显示 unread，禁止从其他会话或工具调用推断正文 |
| 增加往来读取 | GET /exchanges | 仅展示项目内双方都可见的往来元数据与回复关联，不泄露跨项目键和正文 |
| 历史读取及指定 Codex Desktop 会话写入 | POST /sessions/{sessionKey}/messages、GET /operations、GET /operations/{operationId} | 默认关闭。最长 15 分钟，最多 50 个操作，文本最长 8192 字节。复核 CSRF、If-Match、幂等键和桌面授权。仅对已打开队列生效，禁止接管、插话或改变权限 |

接口前缀统一为 `/api/workbench/v1`。现有 27 项契约中尚有 14 项未接入本机开发宿主。详见[启动方法](../src/apps/workbench/README.md)和[实测记录](windows-evidence/2026-12-29-local-queue.zh-CN.md)。测试报告须分别记录浏览器受理、客户端排队、领取、开始执行、明确回信和原会话消费。无证据时保留最后确认的状态。

## 1. 推荐决策

**在 Windows 桌面进程内增加可关闭的工作台服务，电脑和手机共享一套响应式网页。** 保留现有采集、审批、MCP、会话控制和局域网用量分享。Web 独立提供静态资源、浏览器登录、项目授权和有限的业务 API，向宿主借用同一套发送器。用户退出托盘程序，服务随之停止。

当前 [Windows 桌面入口](../src/apps/desktop/src-tauri/src/main.rs#L4) 调用 `run_with_context(..., None)`。[宿主](../src/crates/host/src/lib.rs#L58) 提供了两个独立的接入点。传入 ProductExtension 可使用工作台菜单、生命周期和数据回调。单独提供经确认的 `HostOptions.canonical_executable` 才能委托固定程序安装 Hook，并满足一键配置 MCP 的路径检查。现有 [ProductExtension](../src/crates/host/src/extension.rs) 定义了 Local、Tailscale、Remote 等枚举，默认 open_web 会报不可用。仓库里没有可以直接打开的完整产品工作台。开发自有实现即可，不依赖私有发行版。

优先让 Windows 上的 Cursor IDE 和 Codex 分别主动发起一次委托，双方都能收到并明确回信。随后用电脑和手机 Web 页面向两者发送任务、查看真实输出、恢复原操作和处理审批。其余客户端逐项通过同样的通用测试。

| 需要定下的事 | 推荐方案 | 理由与代价 |
|---|---|---|
| 工作台在哪里运行 | 桌面进程内单实例，新增 Rust 工作台库和浏览器前端 | 直接共享消息所有者和审批队列，避免第二个采集器。桌面退出或电脑休眠期间不提供控制 |
| 手机端 | 首版支持 iOS Safari、Android Chrome，按浏览器授权 | 一套 UI 覆盖手机和 PC。首版不承诺后台常驻、原生推送或官方 iPhone App 兼容 |
| 传输 | 同源 HTTPS、JSON 请求、SSE 变更通知，网络恢复后补读 | 收发和审批有明确响应。无需为第一版维护双向长连接协议 |
| 原有手机协议 | 现有 `/v1` 只读能力保持原样，Web 使用独立端口和 `/api/workbench/v1` | 旧设备不会因升级自动获得对话或写权限，现有配对不被重置 |
| 首批目标 | Cursor IDE 与 Codex CLI、Desktop 分别验证 | 先解决 Windows Hook 与发件身份，再接 Web 和手机。之后覆盖验收表 B–F 所有客户端 |
| 扩展范围 | 先做本机与同一局域网。保留未来增加原生客户端的接口 | 公网中继、iCloud、Tailscale、订阅系统、独立常驻 Windows 服务另行估算 |

### 实际能力分层

1. **目录可见**。当前 Windows 有 30 个会话数据源条目。能展示标题和用量的客户端，未必能还原正文。必须显示“仅统计”“记录已删除”“正文暂不可读”等具体原因。
2. **Agent 互发**。11 项有向已有会话投递的实现，9 项同时有内置 MCP 配置。MCP 创建目标为 Claude、Codex、DeepSeek、Antigravity、Kimi 五项。安装状态、会话身份、目标是否在线和实际策略会进一步缩小范围。
3. **用户操作**。[桌面候选规则](../src/crates/platform/src/brand/mod.rs#L99)要求 TurnEnd、Idle、Start 三项同时满足，Windows 对应下表前四项加 Pi、OpenCode，共 6 项。[手机续聊规则](../src/crates/platform/src/brand/mod.rs#L113)排除仅依靠 Hook 或观察器收件的客户端，剩 4 项。它是适配器候选规则，尚未接成浏览器服务。手机新建要另外查 `offers_by(By::Remote)`，不能用续聊数量推导。
4. **远程控制策略**。所有浏览器统一走 `By::Remote`。首批覆盖 Cursor 与 Codex，验证每种通道能否在最终投递前复核权限和撤销。当前手机候选规则会排除 Cursor，必须开发可验证的远程通道和按动作评估的能力策略，不能全局放宽。其余客户端同样逐个验收。

| 客户端 | 发起 Agent 消息的身份 | 已有会话怎样接收 | 实施重点 |
|---|---|---|---|
| Claude Code | 中继环境里的会话 ID | 插件，或 HUD 已持有的受管会话 | 验证插件加载、空白会话等待首轮、权限与计划、运行中追加及归还 |
| Codex | 线程与轮次元数据 | 共享队列，受管写入另走活跃控制器 | 严格区分 session、thread、turn。自装 CLI 队列最低 0.149.0。普通队列不展示打断或插话 |
| DeepSeek Harness | 插件记录的调用会话 | 插件邮箱 | 分开检测插件在线、MCP 工具加载、请求观察器在线。仅安装插件时允许显示“可收，不能自动回信” |
| Antigravity | 调用元数据 conversation ID | HUD 启动的 agy ACP，或用户明确开启的语言服务 | 仅说明现有基线。本次排除，保留旧功能 |
| Pi、OpenCode | 观察器，OpenCode 2 还可带元数据 | 已打开会话的观察器邮箱 | 验证观察器心跳、进程和会话匹配。可保留桌面人工新建，MCP 不开放这两个新建目标 |
| ZCode、WorkBuddy、Qoder | 调用记录或 Hook 进程 | 当前轮结束时 | 展示等待下一轮的原因，不能直接承诺空闲唤醒。Windows 分别验证 process、Git Bash、命令参数 |
| Qoder CN、QoderWork | 无内置 MCP 发件配置 | 轮末 Hook，待实机验证 | 补独立发件身份和回信能力，不借用 Qoder 身份 |
| Cursor、TRAE 两版、Kimi | 有工具配置，但 Windows 调用身份缺少常规 Hook 证据 | Windows 现有收件判断不通过 | 分别补身份和 Hook 启动适配。Kimi 可经 KAP 新建，已有会话要单独验证。缺少身份时拒绝投递 |
| Alma、OpenClaw、Hermes 等 | 尚无内置收发适配 | 按源展示只读信息 | 每个新增客户端都要确认厂商提供的会话寻址、写入和结果接口。没有写入入口时记录阻塞，探索授权受管方式并单列验证 |

## 2. 源码复用清单

| 现有模块 | 能直接利用的能力 | 仍需开发 |
|---|---|---|
| [宿主扩展接口](../src/crates/host/src/extension.rs) 和 [启动流程](../src/crates/host/src/service.rs#L94) | 初始化、快照观察、读取、答复、会话动作、托盘 Web 入口、退出、对话订阅 | 新建 WorkbenchExtension 实现，补充面向远程用户的类型化命令接口和就绪通知 |
| [核心本地查询](../src/crates/runtime/src/request.rs#L9) | sessions、session_directory、session_entry、session_detail、session_transcript、statistics、quota_history | 只准许固定查询和参数，字段脱敏、分页与项目过滤。不能将 Runtime.request 暴露成通用网络入口 |
| [历史正文](../src/crates/core/src/conversation/older.rs#L39) | 按 source、id、before 回看历史，能区分 here、gone、unread 和未知会话 | 保留翻页边界，转换为浏览器消息。此路径过滤掉非文本 Item，不能用它还原全部工具记录 |
| [增量读取](../src/crates/core/src/conversation/native.rs) 和 [批次协议](../src/crates/core/src/conversation_feed.rs) | TurnStarted、Item、TurnEnded、工具详情、位置和时间 | 实现 ConversationSink，聚合、去重、脱敏、断档标记和变更通知 |
| [现有发送器](../src/crates/host/src/messages/own.rs) 和 [消息宿主](../src/crates/host/src/messages.rs) | LocalClients、SessionStarts、ACP、KAP、插件目录、原生 Codex 传输、维护任务 | 向工作台借用这套对象，抽出可传入远程来源、稳定请求 ID、可选控制参数的用户路径 |
| [Agent 互发](../src/crates/messaging/src/lib.rs#L186) 和 [调用身份](../src/crates/host/src/tools/caller.rs) | 发件确认、排队、对话链、回复拉取、超时处理及现有日志 | 接入 Exchanges 观察、未送达视图和状态解释。浏览器不得自己提交 caller |
| [已有会话投递](../src/crates/platform/src/delivery/sending.rs) 和 [新建会话](../src/crates/platform/src/delivery/starts/start.rs) | 会话互斥、请求指纹、回执落盘、撤回、工作区和模型验证 | 增加设备幂等索引、只读新建回执查询、跨重启对账、远程接管约束 |
| [审批](../src/crates/core/src/dispatch.rs#L21) 和 [会话操作](../src/crates/host/src/session_actions/mod.rs#L99) | answer_request、票据校验、归档、恢复、接管、归还 | 绑定设备权限与卡片版本，限制高风险动作，处理电脑和手机并发操作 |
| [LAN](../src/crates/lan/src/lib.rs) 和 [分享服务](../src/crates/share/src/share/worker.rs#L127) | 网络地址、Windows 防火墙诊断、配对经验、事件游标、额度和用量投影 | 浏览器证书、静态资源、Cookie、设备级授权、项目过滤、独立撤销。现有原生客户端保留原服务 |
| [界面](../src/packages/app/src/sessions/SessionTranscript.tsx)、[审批组件](../src/packages/hud/src/permissions/)、[协议类型](../src/packages/protocol/src/) | 组件样式、会话摘要、格式化、图标、国际化、提问卡片的视图和交互规则 | 抽离纯 UI，重写浏览器数据层、布局、消息列表、输入框、设备管理。Tauri 命令和文件路径不得进入 Web 包 |
| [安装检查](../src/crates/host/src/launch_check.rs)、[Hook 安装](../src/crates/platform/src/hooks/install.rs#L104)、[MCP 安装](../src/crates/host/src/mcp_clients.rs#L103) | 客户端发现、配置补丁、已有插件及版本检查 | Windows 安装来源认定、显式启用流程、卸载恢复、逐客户端真实收发验证 |

## 3. 推荐架构和代码落点

```text
桌面设置 / 托盘                           PC 浏览器 / 手机浏览器
  │ 启用、批准设备、撤销、诊断                         │ 同源 HTTPS、SSE
  └───────────── WorkbenchExtension ───────────┘
                         │
             设备授权 / 项目过滤 / 幂等索引
                ┌────────┼──────────┐
           目录和对话      用户命令      审批、会话操作
                │          │             │
         Runtime / Feed   AgentMessages   Requests / SessionActions
                            │
Agent 原生 MCP ── 身份识别 ──┤
                 LocalClients / SessionStarts
                 插件、队列、Hook、观察器、ACP、KAP

原有 PhoneShare → LanServer<SyncRecord> → 原有手机配对及用量分享
```

### 建议新增与修改的文件

| 落点 | 改动 |
|---|---|
| 新增 `src/crates/workbench/` | 不依赖 Tauri。放 HTTP 路由、浏览器会话、权限策略、DTO、操作索引、对话投影和 SSE。定义窄接口 WorkbenchHost，测试用假宿主 |
| 新增 `src/apps/desktop/src-tauri/src/workbench/` | 实现 ProductExtension，连接 WorkbenchHost、资源、桌面确认和退出。Windows 安装路径、凭据与网卡判断放 `windows.rs` |
| 修改 [桌面入口](../src/apps/desktop/src-tauri/src/main.rs) | 用 run_with_options 注入 Some(extension) 和独立 HostOptions。默认不开 LAN。无扩展时原有构建仍可用 |
| 修改 [host/extension.rs](../src/crates/host/src/extension.rs) 与 [host/service.rs](../src/crates/host/src/service.rs#L144) | 增加默认空实现的 ready 回调，传受限的命令对象。启动时先建消息和会话所有者，随后才让 Web 接受业务请求 |
| 新增 `src/crates/host/src/messages/remote.rs` | 用 Weak 引用调用 AgentMessages 和 SessionActions。做目标解析、远程来源、归档和接管检查、收发和回执查询 |
| 修改 [messaging/user.rs](../src/crates/messaging/src/user.rs) 与 [user/start.rs](../src/crates/messaging/src/user/start.rs) | 抽取可参数化的准备、投递、完成阶段。保留桌面原有入口、行为和测试 |
| 新增 `src/apps/workbench/`、`src/packages/protocol/src/workbench.ts` | React + TypeScript + Vite 独立浏览器入口、HTTP 客户端、事件与页面。更新 package exports，按需新增纯 UI 包 |
| 修改 [桌面 React 入口](../src/apps/desktop/src/main.tsx)、[扩展页](../src/packages/app/src/extension.ts)、[打包配置](../src/apps/desktop/src-tauri/tauri.conf.json) | 注入设备和共享页面，托盘仅展示已启用的 Local 路由。构建时打包独立 Web dist，不能发布桌面 dist、开发服务器或任意本地目录 |

服务端建议用独立 Rust HTTP 框架，例如 Axum 加现有 Tokio、Rustls 技术栈。当前锁文件未含 Axum，需要新选版本并做 Windows GNU、MSVC 构建验证。HTTP 处理只做认证、校验和分发。耗时的客户端调用进入有界工作线程池，严禁在网络异步执行线程中长时间等待同步锁。

### 四个必须先解决的接线问题

- **启动顺序。** 当前 `product.start` 早于 AgentMessages 和 SessionActions。HostContext 有查询和回答，却没有可直接发送的用户命令。建议让 start 只初始化资源，ready 才绑定监听。关闭时先拒绝新命令、终止 SSE、等待有界在途任务，再释放宿主。演示模式使用假数据并禁止局域网和真实发送。
- **发送器唯一。** 保留 `ProductExtension::delivery() = None`，沿用 own_delivery。单独增加可选 exchange_sink 回调，在构造 Messaging 时接入 `keeping`。不要为 Web 另建 LocalClients 或抢占 receipts 目录。核查 [own.rs](../src/crates/host/src/messages/own.rs#L50) 配有 Codex 请求队列，但 [messages.rs](../src/crates/host/src/messages.rs#L104) 又创建 SessionStarts。新受管启动必须确认实际使用的实例也绑定 [with_codex_requests](../src/crates/platform/src/delivery/starts/mod.rs#L156)，否则新建后可能收不到首轮审批。
- **锁与回调。** [observe_snapshot](../src/crates/host/src/backend.rs#L61) 只交换 Arc 并唤醒后台线程。[Exchanges::changed](../src/crates/messaging/src/exchanges.rs#L66) 在消息锁内执行，只投递到有界队列，不能回调宿主。慢设备不得阻塞 HUD。队列满标记缺口并触发重新投影。
- **本地权限。** [native_request](../src/crates/host/src/requests.rs#L65) 的 extension 分支目前转发方法名和参数。新增配对批准、证书配置、设备撤销前，宿主必须限定主设置窗口及明确方法，不能只在 React 隐藏按钮。联网接口独立定义，永不透传这条通用命令。

## 4. 让消息真正形成闭环

### 4.1 将三种身份分开

[现有访问策略](../src/crates/agents/src/access.rs#L20) 已区分三种操作来源，沿用这些定义。

| 谁发起 | 宿主来源 | 应走的路径 | 答案在哪里 |
|---|---|---|---|
| 电脑桌面原有输入框 | By::Here | 保留 user_send 兼容入口 | 客户端会话新一轮 |
| 手机或电脑网页中的用户 | By::Remote | 新增远程用户入口，PromptForm::Own，经同一组 send_as、start_as | 先查投递回执，再读对应 turn 和对话增量 |
| 另一个 Agent | By::Agent | 保留 MCP → caller → Messaging → 现有投递器 | 原消息、reply_to、回复链或 get_replies。对方写了一段输出不代表已经回信 |

[用户路径](../src/crates/messaging/src/user.rs#L157)当前固定 By::Here，内部生成 request_id，只做 Enqueue，返回的摘要不含完整回执，也不走 Agent 间消息日志。仅把现有方法包一层 HTTP 会导致断线重发无法可靠去重，也会把远程用户记作本机用户。应按以下顺序改造。

1. 创建服务端上下文，携带来源、设备、授权版本、操作 UUID、允许的动作和目录。外部 JSON 不接受 by、caller、session 原生路径、进程 ID、命令行或者权限开关。
2. 提取 user_sessions、user_client_off、reachable、message_choices、offers_by、start_as、send_as 中的来源参数。用户输入的模型、思考强度与权限只能来自本轮服务端选项。保留客户端版本、工作区信任和品牌开关检查。在服务端拒绝未支持的选项，不悄悄降级到别的模型、目录或会话。
3. 使用独立的 sessionKey 映射到 source、原生会话 ID、可选 thread ID、项目、父会话。不能对传入 ID 简单截断前缀。列表与发送调用共用同一套判定，发送前再查一次。未知、归档、未授权和无法归属项目的会话默认不可写。
4. [SessionActions::ready](../src/crates/host/src/session_actions/mod.rs#L125)可能恢复归档，[seize.rs](../src/crates/platform/src/delivery/seize.rs#L103)可能自动接管或在当前轮后再接管。首版远程发送禁止隐式恢复和接管。把该约束传入最终发送与等待重放逻辑，检测到需要接管时返回 requiresTakeover。用户明确授权后才可执行管理操作。不要通过 act("ready") 固定走 By::Here。
5. 将现有 [as_user](../src/crates/host/src/messages.rs#L261) 的长时间持锁改为短锁准备、锁外投递、短锁提交。复用 [MCP 消息处理](../src/crates/host/src/messages.rs#L179) 的分段方式。单会话内有序，跨会话限并发，不能让一条慢 Codex 调用阻塞另一项目审批。
6. 首版给用户提供发送及新建。第二阶段增加运行中追加、停止、撤回、受管模型切换和会话管理。以 [message_choices](../src/crates/platform/src/delivery/choices.rs#L46)、实时 owner、expectedTurnId 和当前请求状态共同判断。停止只作用于用户看到的那一轮，不能停止客户端进程来冒充取消。

### 4.2 从点击发送到读到回复

| 环节 | 请求与结果 | 失败处理 |
|---|---|---|
| 打开会话 | 获取 sessionKey、etag、capabilities、当前 turn 和可选项 | 不可达返回原因。未知状态显示待确认，禁止自动试发真实提示 |
| 提交 | 浏览器为一次意图生成 UUID，携带 Idempotency-Key、If-Match 和 CSRF 令牌 | 同键同内容返回原操作，同键不同内容 409。先校验当前权限和已存在的幂等记录，再对全新意图校验版本 |
| 受理 | 本地事务持久化 operationId、设备、目标、请求摘要、稳定内部 UUID 和状态，再返回 202 | 落盘失败不能调用客户端。受理只表示进入宿主队列 |
| 投递 | 按 [SendRequest](../src/crates/platform/src/delivery/mod.rs#L199) 构造 Enqueue 或精确控制请求。新建从授权后的 offerId 还原目录，调用 start_as | 发送复用同一 request_id。新建校验要求 UUID。用 deviceId + 幂等键映射到全局内部 UUID，防止不同设备碰撞 |
| 查询 | 普通消息查 [receipt](../src/crates/platform/src/delivery/sending.rs#L317)。新建增加只读 start_receipt，复用现有回执解析 | 不允许通过再次调用启动函数做轮询。已有新建回执读写的指纹逻辑仍保留 |
| 回显 | SSE 提醒重读 operation 与 history。用确定的 session、turn 或客户端关联字段绑定 | 没有可信 turn 时只显示会话新内容，不凭最近时间猜测归属。回复未确认时清晰标注 |
| 恢复 | 断网、刷新、重启后先查原操作。若无客户端回执且无法证明尚未执行，进入 uncertain | 不自动重发。若仅受理后尚未发出且未存正文，标记未发出并要求用户重新确认，不能把旧草稿静默执行 |

**分别记录投递和执行。** [底层回执](../src/crates/platform/src/delivery/mod.rs#L173)包括 waiting、queued、taken、started、steered、refused、cancelRequested、cancelled、expired、uncertain、failed、interrupted。工作台额外标记 accepted 和管理操作 done。模型执行另用 turn 的 running、completed、interrupted、failed 或 limited。没有 turn 证据时不能把 started 翻译为“任务完成”。

撤回使用 [LocalClients::cancel](../src/crates/platform/src/delivery/sending.rs#L335)。一旦客户端已经取走任务，撤回并不保证阻止执行。Agent 消息等待用户处理时，复用 [held](../src/crates/host/src/messages/held.rs) 和 [held_act](../src/crates/messaging/src/held/act.rs#L202)，仅开放当下允许的 queue、cancel、steer、takeOver、newSession。转新会话保留原消息关联，不带原历史，仍以 Agent 原身份检查。涉及跨项目、重新接管或改变权限时，首版仅在电脑确认。

### 4.3 设备授权必须覆盖后续动作

- 不仅检查 HTTP 入口。在工作线程开始、准备写入客户端、排队后恢复、自动接管和用户确认后都要复核授权版本。对 [延迟投递](../src/crates/platform/src/delivery/seize.rs) 增加可撤销的操作关联。不能拦住后续重放的通道，首版不允许远程长期排队。
- 若任务已交给客户端，设备撤销只阻止后续控制和读取。客户端仍可能完成手上的操作，桌面须显示这条边界。
- 发送权能驱动 Agent 运行工具。项目过滤只约束工作台可见和可选的对象，不能替代 Agent 自身的工作区隔离。远程创建默认采用明确审阅的权限等级，禁用免审批、永久放行和需要额外授权的模式。缺少可信权限信息时仅只读。
- [offers_by](../src/crates/platform/src/delivery/starts/offers.rs#L65) 会生成最近目录、Harness 工作区和独立任务选项。[独立 Claude 任务](../src/crates/platform/src/delivery/starts/start.rs#L171) 可能修改工作区信任。首版仅允许桌面已选目录的短期 offerId，禁用空目录独立任务。重检实际目录、重解析点、大小写和目录边界。

### 4.4 Agent 本身怎样真正互发

1. 保留现有 [MCP 工具](../src/crates/messaging/src/tools.rs)、[中继身份提取](../src/apps/mcp/src/host-tools.ts#L82) 和 [宿主匹配](../src/crates/host/src/tools/caller.rs)。工具安装、识别发件会话、目标可接收、对方能回信分别检测。对无法唯一匹配的并行会话拒绝发送。
2. 打通 Windows 固定安装路径。安装器记录受认可路径，启动验证当前 EXE 与该位置一致，检查附带的 engine、MCP、ACP 程序。保留 target、便携及路径异常时的限制。把诊断与修改配置分开，复查 [启动自动处理](../src/crates/host/src/launch_check.rs) 和既有偏好，启用前显示受影响客户端，禁用或卸载时仅移除本应用写入的配置。
3. 在设置页按客户端显示四列“读取会话／识别发件／接收提示／处理请求”。加上最近心跳、通道、版本、失败原因和修复按钮。无消耗检查只查配置、进程、MCP 初始化和接入记录。真实双向探测需要用户发起并说明会消耗额度。
4. Cursor 向 Codex 送出带回复要求的任务，保存原消息 ID。Codex 回信引用原 ID。网页用 [Exchange](../src/crates/messaging/src/exchanges.rs) 的 from、to、reply_to、replied_by、turn 建立时间线。回复方式为 pickUp 时仍由原发件会话调用 get_replies，页面只展示经授权的关联。保留原有连续往返限制和未送达处理。
5. 先验证 Cursor 的身份和 Windows 轮末投递。Kimi 独立验证 KAP 空闲定向收件。TRAE 两版和 CodeBuddy 等分别补可靠的进程关联、参数转义、Hook 回传和真实轮末领取，再调整能力声明。

### 4.5 建议用来联调的两条样例

| 顺序 | 手机用户发给 Codex | Cursor IDE 委托 Codex |
|---|---|---|
| 1 | 选定项目和会话，读 options，核对 send 与当前版本 | Cursor 调 list_sessions 选定目标，只有需要选择模型时才调 list_models |
| 2 | 提交“请汇总刚才的测试结果”，生成操作 O1，走远程用户身份 | Cursor 调 send_message，传 to、text，在“按需回复”策略下加 require_reply=true。目标为现有 Codex 会话，保留消息 ID M1 |
| 3 | 查 O1 从 queued 到 started，对应轮次 T1。需要审批时只处理 T1 的有效卡片 | Cursor 通过 list_sent_messages 查 M1 投递情况。Codex 轮次 T2 完成时如未明确回信，页面仍标记“未回复” |
| 4 | 在对话页读到 T1 的模型回答，显示执行结果。重连仍可从 O1 找到 T1 | Codex 调 send_message，传 reply_to=M1 和回复文本，生成 M2。若需主动领取，Cursor 调 get_replies(id=M1)。页面把 M1、T2、M2 关联起来 |

表中的 O1、T1 和 M1 等均为示意标识。MCP 工具组随设置改变，停用消息或关闭请求回复时，界面和验收应体现用户实际选择。不能靠工作台代发一条消息把“未回复”改成“已回复”。

## 5. 对话、审批与浏览器界面

### 历史与实时数据

- 历史入口使用 session_transcript。底层按段读取，普通文件初始跨度 2 MiB，可扩大至 32 MiB，数据库一段 400 行。API 的 limit 是页面展示条数，不可直接作为底层字节游标。用服务端游标保存段号、页内位置与授权版本，禁止浏览器传路径。大日志应将已授权的定位信息复制出 Backend 锁，再交给有界线程读取。
- 近期增量接入 [ConversationFeed](../src/crates/core/src/conversation/native.rs#L29)。现有宿主约每 2 秒轮询一次，候选为近 7 天活动记录，普通新文件通常从最后 2 MiB 附近读起，单次扫描有 8 MiB 预算。可承诺按记录刷新，不能承诺逐 Token 流式输出。原日志不存在或适配器不解析的内容无法恢复。
- 默认仅为授权项目保留近期投影。插入时以 source、session、段代号、turn、item 和顺序去重。重写、截断、切换分段要失效旧游标。ConversationSink 的 deliver 出错应返回错误，避免位置先前移。当前 Feed::poll 使用进程内游标，不能仅实现 positions() 就假定重启续读。先用幂等回放和历史补页，实测有缺口再加持久断点。
- 严格分开 Agent 间消息、用户提示、客户端回答和工具输出。默认共享纯文本、必要操作摘要和文件名。过滤 Thinking、原始 detail、环境变量、完整路径与命令输出。文件变更只显示实际采集到的记录，不能自动开放任意文件读取。未授权对端的会话关系和预览不下发。
- [Exchanges::changed](../src/crates/messaging/src/exchanges.rs#L66) 可能重复通知，且正文只在首次出现时提供。记录状态更新时不得用空值覆盖已有正文。发生缺口可重建元数据，无法恢复的正文显示“未保留”。

### 审批

以 [Requests::views](../src/crates/core/src/requests/views.rs#L152) 生成受限卡片，校验设备、项目、会话、请求 ID、当前版本、有效期及允许动作。服务端把 requestKey 反查回原票据，通过 [answer_request](../src/crates/core/src/dispatch.rs#L21) 提交，保留 Claude Desktop 特殊回答和 Codex 审阅者校验。HostContext.answer 当前标记为 phone，新增 Web 审计记录应另存设备和浏览器来源。

[checked](../src/crates/core/src/requests/answer.rs#L10) 只是预检。对同一票据的版本检查和最终领取需串行，特别要覆盖 Claude 在移除卡片前先发送答案的路径。桌面与 Web 同时答复，只有一次能产生副作用。卡片变更返回 412，已处理或超时返回 409 或 410。若正文被遮盖到无法判断风险，要求回到电脑处理。对设备可见的问题选项使用临时键映射，经核心重新校验，不允许客户端指定任意工具或回答目标。

### 页面设计

| 电脑 | 手机 | 必做交互 |
|---|---|---|
| 左侧项目与会话树 | 首屏项目列表，切换“待处理” | 标明来源、运行状态、最后更新、只读原因和未处理数量 |
| 中间对话和输入区 | 单会话全屏，底部输入栏适配软键盘 | 查看历史、定位最新、提交后保留操作号，断线时显示“待确认” |
| 右侧轮次、请求和消息关系 | 详情抽屉，分“请求、进度、往来” | 区分系统回执和模型输出，展示队列位置或等待原因，有证据才显示文件和工具详情 |
| 桌面原生设置页 | 设备页只显示当前权限和退出 | 在电脑生成邀请、核准设备、选择项目和权限、撤销、停用网络 |

首版不缓存离线会话，不由 Service Worker 在后台重放写操作。静态包不加载外部脚本。消息以纯文本或受限 Markdown 渲染，禁止原始 HTML、自动远程图片、file 链接和脚本 URL。列表虚拟化、历史上翻保持位置。恢复前台后先同步状态再开放操作。

## 6. 局域网手机控制

### 6.1 现有网络服务能复用到哪一步

当前 [PhoneShare](../src/crates/share/src/lib.rs) 只发布额度和 Token 用量。[worker.rs](../src/crates/share/src/share/worker.rs#L127) 给 LanServer 传入空扩展。底层 [协议](local-network.md) 已有 HTTPS、一次性邀请、Bearer、全量和增量快照、SSE、WebSocket，以及按会话筛选的机制。协议出现 conversation 或 prompt 路径，不代表 Open 已经实现这些数据和写操作。

现有 [server::Extension](../src/crates/lan/src/server.rs#L30) 在 Bearer 验证后执行，[HTTP 适配器](../src/crates/lan/src/server/connection.rs#L150) 主要返回 JSON。没有完整的匿名静态页面、浏览器登录 Cookie 和任意响应头处理。现有凭据也没有项目授权和单设备精细撤销接口。把控制路由直接挂到旧 token 上会改变原配对的权限范围。

**保留原生手机分享，另开浏览器监听。** 本次扩展的 shares_with_phones 返回 false。复用 lan::addresses、凭据存储适配、二维码生成思路和网络诊断。按需把内部诊断封装成公共只读函数。现有 SnapshotCache 可用于相同可见范围的投影，首版建议 Web 独立保存授权版本和短期变更序号，避免把完整快照、删除 ID 或其他项目的变化发给所有设备。

### 6.2 先解决手机证书信任

[现有证书](../src/crates/lan/src/identity/certificate.rs#L67) 包含 agenthud-{device}.local 的 DNS 名。配对客户端可按邀请中的指纹验证证书。手机浏览器在加载前就要校验证书，页面 JavaScript 无法替浏览器完成原生配对验证。用 IP 访问时证书还应有对应的 IP 标识。[TLS 服务身份规范](https://www.rfc-editor.org/rfc/rfc9525.html)

**第一周先用一台 iPhone 与一台 Android 验证以下流程。**

1. 开发环境只开回环地址，使用隔离测试证书和测试浏览器。发布环境为浏览器工作台设置固定 HTTPS 名称及端口，桌面端显示访问地址、证书名称、到期日和诊断结果。
2. 有受控域名的网络，优先使用已受信任的证书和局域网 DNS，将名称指向电脑的专用网卡地址。局域网内不需要公网入站。安装时检查证书名称、有效期、私钥权限及实际解析结果，轮换后重新检查。
3. 纯离线家庭网络，可选在可信渠道分发本地 CA 公钥并签发匹配局域网名称的证书。CA 私钥独立保管，工作台只需服务器证书与对应私钥。界面提供核对指纹、配置、移除说明。iOS 手动安装根证书还要单独启用 TLS 信任。[Apple 证书说明](https://support.apple.com/en-us/102390)
4. 手机不接受安装信任证书且没有受信任域名时，说明浏览器路线的限制。保留原只读分享，另评估具备证书固定能力的自有移动端。不要要求用户略过证书警告，不提供明文 LAN 控制。跨浏览器配对是排期中的第一项技术验证。

### 6.3 从扫码到撤销

PC 浏览器使用同一套授权。用户从托盘打开工作台，浏览器用短时邀请建立待确认会话，电脑设置页核准。只开本机时使用回环监听，证书须与该访问名称匹配。开启 LAN 时优先让电脑和手机都访问同一可信域名。切换访问名称时重新配对，避免跨来源转移 Cookie。

1. 默认关闭。电脑选择一张专用 Wi-Fi 或有线网卡，选择允许项目及权限。只绑定选定 IPv4 地址，拒绝公共网络、其他接口和未经允许的网段。原 [nearby](../src/crates/lan/src/os/mod.rs) 也接受特定叠加网络，不能单独代表本方案的同网段限制。地址或网络类别变化时暂停服务并提示重新核对。
2. 在 Windows 设置页生成单次邀请，建议有效期 5 分钟。二维码示意为 `https://hud.example.test:8443/#invite=…`，实际显示配置好的域名。前端读取片段后立即清除，POST 兑换短期配对 Cookie。禁止把邀请或长期凭据放入查询参数和日志。
3. 电脑和手机显示同一核对码。电脑确认设备、授权项目和具体权限后，手机用临时 Cookie 一次性兑换正式会话。未经确认不返回任何项目。配对流程校验 Host、Origin、JSON 类型、尝试频率和超时。扫码只证明用户持有邀请，设备名称不作身份依据。
4. 正式会话使用独立随机凭据、服务端保存摘要，Cookie 设为 Secure、HttpOnly、SameSite=Strict、Path=/，不设置 Domain。业务写操作再校验 X-CSRF-Token、精确 Origin、Host 和 JSON 类型。禁止跨域通配、跨站嵌入与通用代理。加 CSP、Referrer-Policy 和对话数据 no-store。参考 [OWASP 会话管理](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) 和 [CSRF 防护](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)。
5. 每个浏览器独立权限。建议默认只选 list，另选 read、send、start、decide、interrupt、manage、exchanges、held。正文、审批和消息往来均按需授权。设备不能自行扩大权限。管理、恢复、接管和未送达重定向在第二阶段上线。
6. 建议空闲 30 分钟锁定，最长 12 小时重新授权。SSE 心跳不延长用户活跃时间。电脑撤销时提升授权版本、关闭该设备流、拒绝后续操作、清除未执行请求和缓存。Windows 防火墙仅提示用户在专用网络放行，规则限制程序、端口和本地子网。关闭功能释放监听，不改系统全局策略。

浏览器凭据用独立主机名，不能依赖端口隔离同主机上的 Cookie。旧服务继续只认其原生授权头。工作台只接受自己的设备会话，同时检查目标主机及端口。配对确认和退出等无正文的请求也需检查来源，带正文的写请求只接受 JSON。

还需防止远程指令通过已授权 Agent 间接扩大范围。首版优先使用权限受限的专用会话，明确告知桌面所有者该会话能调用的本地工具和跨项目 MCP 能力。对要求严格项目隔离的设备，只开放已限制工具和文件访问范围的会话。若无法确认，保留只读。需要进一步限制委托时，在 MCP 入口为该会话增加独立的出站目标策略，并按发件会话验证，不能靠浏览器隐藏其他项目。

### 6.4 事件、断线与恢复

使用同源 Cookie 加 EventSource。其构造器提供 URL 和 withCredentials 选项，原生浏览器接口无法像普通 fetch 一样任意设置 Bearer 头。[MDN EventSource](https://developer.mozilla.org/en-US/docs/Web/API/EventSource/EventSource)

- 服务端按设备可见范围生成 revision。先取列表及版本，再以 since 订阅。分页游标、历史页 before、对象 ETag 和 SSE revision 互不混用。流只包含资源类型、可见的会话键和变更版本，正文按需读取。
- 每 20–30 秒心跳。断线后带 Last-Event-ID 恢复，超过缓冲区、服务重启或授权改变发 reset。重新拉取目录、活动会话、待处理请求和自己的操作列表。主动撤销先断流，后续请求返回 401。
- SSE 不可用时只轮询只读资源，前台建议 5 秒起，后台暂停。用同一幂等键核对超时请求，禁止离线自动重发。提供每设备连接数、请求频率、正文大小和队列长度上限。

## 7. 接口与持久化

配套 [OpenAPI 3.1.1 草案](windows-workbench.openapi.json) 有 23 个路径、24 个操作，均是建议新增的工作台接口。第 8.4 节另列 3 个待扩展的 Agent 目录接口，当前 JSON 尚未包含。下表省略前缀 `/api/workbench/v1`。桌面批准设备、证书管理、启用监听只走受限的原生设置页。

| 分组 | 方法和路由 | 要点 |
|---|---|---|
| 配对和身份 | POST /pair，GET /pair/status，POST /pair/confirm，GET /me，POST /logout | 配对会话和业务会话分开，正式凭据不交给 JS |
| 查询 | GET /projects、/sessions、/sessions/{sessionKey}、/sessions/{sessionKey}/history、/sessions/{sessionKey}/options、/start-offers | 只返回授权范围，未授权对象与不存在统一 404 |
| 提交 | POST /sessions、/sessions/{sessionKey}/messages、/sessions/{sessionKey}/control、/sessions/{sessionKey}/actions | 分为新建、普通消息、运行中控制和管理。成功受理返回 202 |
| 操作 | GET /operations、/operations/{operationId}，POST /operations/{operationId}/cancel | 只能看自己仍有权访问的操作。撤回后继续查询原操作 |
| 审批 | GET /requests，POST /requests/{requestKey}/decision | 显示有效票据，提交一次可验证的决定 |
| 往来 | GET /exchanges、/held，POST /held/{messageKey}/actions | 双方都要在授权范围内。按动作叠加 send、start 或 manage 权限 |
| 更新 | GET /events | 发送 revision、reset、revoked。单次资源请求错误使用带 correlationId 的结构化响应 |

### 请求示例

以下仅是拟议格式。真实请求由浏览器带上安全 Cookie，前端读取当前会话的 etag 以及 /me 返回的防伪令牌。

```http
POST /api/workbench/v1/sessions/s_42/messages HTTP/1.1
Content-Type: application/json
X-CSRF-Token: <当前会话令牌>
Idempotency-Key: 6c6c697c-3a13-44b2-82d0-123456789abc
If-Match: "v17"

{"text":"请总结刚才的测试结果。"}
```

```json
{
  "operationId":"op_710",
  "kind":"send",
  "state":"accepted",
  "sessionKey":"s_42",
  "updatedAt":"2026-12-24T10:00:00Z",
  "etag":"\"r1\""
}
```

规则建议为同键冲突 409、卡片结束 410、版本过期 412、正文超限 413、客户端不支持 422、限流 429、宿主忙或未就绪 503。已交给客户端但结果不明时返回同一个操作的 uncertain 状态，不伪装为可安全重试的失败。

### 数据表建议

沿用仓库的 rusqlite，新增独立 workbench.sqlite，不修改 Agent 自身数据库或复用核心用量库做写队列。原生回执和 MCP 日志是投递事实来源，工作台数据库保存关联、权限和查询投影。

| 表 | 关键字段与约束 |
|---|---|
| devices、grants | device_id、token_digest、scope、project_id、grant_version、expires_at、revoked_at。临时邀请单独保存，使用即失效 |
| sessions_map、start_offers | 不透明会话键映射到 source、session_id、thread_id、project_id。目录选项再绑定设备、授权版本和有效期 |
| operations | UNIQUE(device_id, idempotency_key)，另有全局唯一内部 request_id、payload_digest、目标、授权版本、投递状态、turn_id 与时间。默认不存提示正文 |
| turns、items、source_positions | 按源、会话、分段、轮次和位置去重。投影与位置同事务提交。首版可仅内存保存正文，失效后从原日志补读 |
| exchanges、audit | exchange_id、from、to、reply_to、关联轮次和状态。审计只记设备、动作、对象键、时间和结果，不记凭据、提示或工具原始参数 |

建议首版让临时操作结果保留 7 天，审计 30 天。密钥使用 Windows 现有凭据适配方式，数据库和备份仅当前 Windows 账户可读。清理操作时保留足够长的去重记录，不能在仍允许重试时先删除请求身份。禁用、撤销授权和删除历史应是三个独立动作。

## 8. 开发任务书与执行顺序（修订版）

### 8.1 范围和完成口径

**第一优先级是 Cursor Agent ↔ Codex。** TRAE 同样以独立 Agent 为准。最终目标为 Windows 对齐同一提交的 macOS Open 功能，除反重力外的全部 Agent 可以双向协作并在 Web 工作台工作，新接入的 Agent 也走同一套机制。既有只读分享继续工作。其余章节涉及“首版”“暂时只读”的处理均为过渡状态。任何一项未达标都要在验收表中保留。

**当前验收范围（2026-12-29）**　M1、M2、M6 和 Web 工作台均暂缓远程设备、局域网手机控制、配对与移动浏览器实测。下文含这些功能的混合验收项仍需通过本机部分，保留项目隔离、授权与撤销、去重、消息收发、空闲自动领取、回信关联、真实客户端与桌面浏览器验证。远程部分另列后续阶段，不能计入已通过项。ZCode 暂停实机调用，保留未验证记录。

- 以 [Agent 注册表](../src/crates/agents/src/agent.rs)、[品牌注册表](../src/crates/agents/src/brand/mod.rs)、[客户端拆分](../src/crates/agents/src/split.rs) 和 [设置页名单](../src/packages/app/src/settings/brands/agent-items.ts) 的并集核对范围。不能仅枚举本机安装项、日志源或有 MCP 的客户端。基线有 38 个注册 ID，扣除反重力后 37 个。43 个设置键扣除其 3 个键后为 40 个。额外拆分 Claude、Codex、Kimi 的桌面客户端。一个键涉及不同引擎时继续按引擎、版本和安装方式保留子测试。
- 排除品牌 `antigravity` 和拆分键 `antigravity-ide`、`antigravity-cli`。不新增其适配、Web 控制或代理入口，不用其替代 Gemini。保留原有实现、用户配置、历史和回归测试。通用改动不得导致其现有功能退化。
- 使用 [逐客户端验收表](windows-agent-delivery-tracker.zh-CN.csv) 记录实际进度。每行前三项基线取自品牌级代码，不能当作具体引擎已通过的证明。字段可用“待验、开发中、模拟通过、实机通过、受阻”。记录模式、Windows 版本、客户端版本、测试时间、脱敏证据路径、失败原因与下一步。动态安装的新 Agent 自动生成附加验收记录，不必手改这张基线表。
- 区分原生已有会话、用户明确创建的 HUD 受管会话和仅统计三种情况。受管会话须标注来源、模型、数据保留和费用，不能声称已接管原生历史。一个条目可同时存在多种模式，分别计数。对于原生产品缺少受支持写入协议的情形，保留未完成项和证据，同时探索经授权的插件、CLI、API 或官方网关。禁止暗中改用其他模型、直接写第三方数据库、模拟按键或假造发送成功。
- 面向全部 37 个品牌的通用收发不以 Codex 为必经中转。对任意两种允许互发的适配器，路由层应按目标身份分发。外部客户端未安装、未登录、缺少测试账户、未获授权或厂商没有可用接口时，记录阻塞，继续所有可独立推进的工作。受阻、仅显示、仅配置、模拟通过均不计入实机通过。

### 8.2 M0–M8 里程碑

M3 可独立先行交付的基础范围见 [ZCode 工作台任务书](zcode-web-workbench-base.zh-CN.md) 和 [启动提示词](zcode-web-workbench-prompt.zh-CN.md)。真实宿主投递与手机控制另按下表验收。

| 阶段 | 交付内容 | 通过条件 |
|---|---|---|
| M0 基线与诊断 | 核对工作区、记录基线测试，列出客户端路径、版本、安装状态、Hook、MCP 和当前策略。梳理唯一消息所有者和同一提交 Mac 行为 | 诊断默认只读，测试使用隔离目录。建立 W01–W12、A–F 和新增适配器的证据目录 |
| M1 五组双向通信 | 以 Codex 为一端，分别连接 Cursor Agent Window、ZCode、WorkBuddy、OpenCode 和 TRAE Agent。Cursor 和 TRAE 均用独立 Agent 窗口验收，IDE 单列。TRAE 国际版与中国版分别记录。保留原 A–F 批次编号 | 每对独立双向发起，核对身份、投递、执行、reply_to 和发件人收到结果。区分轮末领取和空闲唤醒，覆盖多会话、失联与重启，CLI 和 Desktop 分开报告 |
| M2 统一适配机制 | 从首对提取能力查询和适配器契约，保留现有驱动。实现开发模板、外部适配器、配置迁移和一致性测试 | 干净环境按文档添加演示 Agent，无需修改 Web 或通用消息路由即可发现、收发、回信和卸载 |
| M3 本机 Web 工作台 | 实现宿主 ready、浏览器服务、项目树、会话、历史、操作、回执、往来、审批及未送达视图。先覆盖 Cursor 和 Codex | 从浏览器分别发给两者，看到对应会话真实结果。刷新、断线、重复提交不重复执行。Cursor 轮末和空闲能力分开验收 |
| M4 手机与控制 | 同源 HTTPS、私有网卡、扫码、桌面确认、按设备和项目授权、撤销、恢复。接入追加、中断、撤回、会话管理和审批 | Safari 与 Android Chrome 实测。撤权阻断待投递任务，审批仅生效一次。停止服务后旧 PhoneShare 仍可用 |
| M5 全量适配 | 按 B–F 批次将全部剩余客户端接入适配器、消息、Web 和手机，具体见验收表 | 每批提交真实成功率、阻塞项、版本及回归结果。一个区域版或引擎通过不代表其他版通过 |
| M6 Windows 与 Mac 对齐 | 按 W01–W12 逐项开发。M1 起同步处理各批的 macOS 差距，桌面和浏览器功能可独立进行 | 每项有 Mac 参照、Windows 实现、可复现实测与差距说明，不以平台名称不同自动豁免 |
| M7 组合验证 | 全量协议路由、适配器一致性、跨项目隔离、进程重启、并发、慢设备和升级测试 | 覆盖所有目标键、至少一条非 Codex 的跨品牌真实往返，以及全部可用引擎的 Web 和手机证据 |
| M8 发布 | Windows 打包、安装覆盖升级、卸载恢复、开关、迁移和回滚演练，更新中文用户与开发者文档 | 提交可复现构建、测试和验收差距清单。仅已验证功能启用，未完成项目不得宣称全面对齐 |

**排期更新。** 原四客户端估算已失效。M0 结束后分别按基础设施、逐客户端适配、桌面对齐、测试设备准备和维护成本估算。M1 实测后按通道类型重新估算 B–F。可先发布明确标注覆盖范围的阶段版本，全量目标保持跟踪。没有外部客户端测试条件时，先提交可运行的自动化、诊断工具和复测步骤。

### 8.3 A 批首要任务及验收剧本

1. **先写失败测试。** 对照 [Cursor Hook](../src/crates/agents/src/cursor/hooks.rs) 的 `POSIX_ONLY`、[Cursor 品牌](../src/crates/agents/src/cursor/brand.rs) 引用的 [共享 STOP 和 FITTINGS_WITH_TOOLS](../src/crates/agents/src/brand/hooked.rs)、[Windows 配置渲染](../src/crates/agents/src/hooks/windows.rs) 和 [目标判定](../src/crates/platform/src/delivery/targets.rs)。同时覆盖能力声明、安装补丁、事件、身份和实际领取。不能只改 `hook_reachable` 或把共享 POSIX 开关全局放开。
2. **Windows 安装和回调。** 按真实版本核实 Cursor 的 Windows 启动格式、参数、工作目录、stdin、stdout、超时与退出码。适配 `Layout::Handlers` 扁平事件，检查当前配置处理器对嵌套组的假设。保留版本、第三方 Hook 和用户修改，测试路径含空格、单引号、中文、重复安装与精确卸载。区分工具可用、Hook 可用和实际轨迹可见。固定 EXE 所有权与产品扩展分别接线，不将开发目录自动登记为可信路径。
3. **发件身份。** [MCP 中继](../src/apps/mcp/src/host-tools.ts) 对 Codex 读取线程和轮次元数据。[宿主调用者](../src/crates/host/src/tools/caller.rs) 可匹配最近的 Hook 进程，但 [Windows app_ancestors](../src/crates/platform/src/os/windows/mod.rs#L51) 当前返回空列表。验证 Cursor 的 MCP 和 Hook 是否由不同辅助进程启动。优先使用可验证的会话级元数据或一次性调用记录，进程匹配需校验同用户、应用边界、进程启动时间及唯一活跃会话。不得按最近打开、标题或全局唯一窗口猜测。两会话并行、PID 复用或来源冲突时拒绝不确定操作。
4. **收件和执行。** 复用 [Hook 入口](../src/crates/platform/src/hooks/entry.rs)、[轮末领取](../src/crates/platform/src/hooks/completion.rs) 和 [Windows 管道](../src/crates/platform/src/hooks/windows.rs)。按 conversation_id、generation_id 处理 beforeSubmitPrompt、postToolUse、afterAgentResponse 和完成状态的 stop。验证 `followup_message` 只交给目标、重复 stop 不重复领取、循环上限生效。补 Cursor Windows 增量正文和逐轮用量来源，避免跨会话、跨轮次误读。Codex 复用队列与受管控制器，检查新建会话首轮审批接线。
5. **区分轮末和空闲。** 轮末 Hook 只能在合适的下一次 stop 领取。对闲置目标明确显示等待原因、截止时间及撤回路径。调查受支持的精确空闲写入入口，未核实前禁用即时唤醒。远程写入另需通过设备授权、受控延迟领取和撤销验证，保持现有安全边界，不能简单删除 `phone_continues` 限制。授权失效后无法阻止延迟领取的通道不得开放远程排队。

| 剧本 | 最少证据 |
|---|---|
| A1 Cursor 主动发给 Codex | Cursor C1 与 C2 同开，选 C1 经真实工具调用发给 Codex X1。记录原消息 M1、目标线程、轮次 T1，Codex 用 reply_to=M1 明确回复 M2，只有 C1 收到或按策略领取 |
| A2 Codex 主动发给 Cursor | X1 和 X2 并发，X2 独立发起 M3 给 C2。确认正确 stop 实际领取并产生输出，C2 用 reply_to=M3 回复 M4，只有 X2 收到。不得用 A1 的回信替代此测试 |
| A3 失败与恢复 | 停用工具、禁用品牌、关闭 Hook、身份歧义、取消、超时、重复事件、崩溃前后重放。记录拒绝原因和状态，不能伪造完成 |
| A4 本机 Web | 分别向 C1 与 X1 发送，断网后查原操作与真实轮次，已撤销的授权不可重放。无受支持的空闲写入时把该用例单列为未完成。手机另排 |
| A5 兼容 | 检查安装包和便携版、CLI 和 Desktop、Mac 和 Linux 既有行为、设置关闭、升级与卸载清理。保留用户已有配置 |

**2026-12-27 扩围。** A1、A2 对五组分别执行，新增 [TRAE Agent 记录](windows-evidence/2026-12-27-trae-agent.zh-CN.md)，A3–A5 仍逐项保留。通过标准包括原会话收到回信、错误会话未领取、重复事件未产生第二条回信。首配信任和每次收发的审批分开记录。设置关闭、应用未运行、当前会话不可见或缺少官方空闲入口时显示等待条件和期限。严禁借另一会话身份发件，禁止伪造回执和自动重发状态不明的消息。详见[扩围验收记录](windows-evidence/2026-12-27-m1-expanded.zh-CN.md)。

### 8.4 全列表验收和 Web 契约

每个客户端执行以下检查。表内的“重点开发与核验”仅列该项特殊难点，以下通用要求适用于每一行。

| 编号 | 必验行为 |
|---|---|
| T1 身份 | 独立确认客户端、引擎、项目、会话和轮次。检测安装、版本、可达性、工具注册和策略，支持中文不可用原因 |
| T2 Agent 收发 | 目标作为发件人主动委派、作为收件人接受明确任务，各完成一次原请求、执行结果、显式回信与领取。分别覆盖排队、取消、超时、重启和防循环 |
| T3 Web 工作 | 可发现与选择 Agent，查看项目、会话和历史，输入任务、提交、追踪、显示真实回答、继续对话。处理忙碌、脱机、限流、异常和恢复。新建、选择模型、工具、文件、审批、中断等按能力逐项测试 |
| T4 手机工作（暂缓） | 后续与桌面 Web 使用同一 API 和权限校验，验证小屏输入、批准或拒绝、睡眠重连、撤销后不可写。本机验收不计此项 |
| T5 隔离 | 并行两个会话、跨项目、子会话、同名不同来源、过期游标和已失效回信，确认无错投、无越权、无二次执行 |
| T6 跨平台 | 同源日志夹具比较 Windows 与 Mac 输出，对客户端登录、原生窗口和真实收发补实机证据。缺少原生平台时标明测试缺口 |

A–F 的具体名单以 CSV 为准。A 先解通首对。B 复用插件、观察器或受管驱动。C 解决 Hook 和各地区版本。D 补当前只有状态、审批或观察能力的客户端。E 核验独立客户端、Bot 与编辑器扩展。F 覆盖缺少 Windows 会话源、账户型和平台专属条目。对 F 同步开展接口可行性验证，避免最后才发现依赖外部供应商。GLM、MiniMax、火山方舟若只有模型调用能力，需另建可持续执行、保存上下文、调用协作工具与回信的受管 Agent。只包装一次文本生成不算达标。

**接口增量进度。** [OpenAPI 契约](windows-workbench.openapi.json) 已由 24 项扩为 27 项，包含下表三条只读路由、生成类型和模拟数据。本机开发宿主已接入目录、会话能力和有限健康信息。规范里的 `x-host-status: pending` 仍适用于待接入的桌面内置宿主。完整心跳、证据时效和动态安装后的状态刷新仍待核验。安装、导入、授权和密钥配置只走桌面设置页。

| Agent 路由 | 目标返回与权限 |
|---|---|
| GET /agents | 仅列设备有权在指定项目使用的品牌、客户端键、引擎、版本、运行模式、安装状态和可用性。无会话时也能选择合法的新建目标。仅有 list 权限时不下发账户和本地路径 |
| GET /agents/{agentKey}/capabilities | 按项目和可选 sessionKey 返回读取、Agent 发件、Agent 收件、回信、用户发送、新建、轮末、空闲、追加、中断、审批、历史、文件、Web 与手机可用性。包含原因、证据新鲜度和版本 |
| GET /agents/{agentKey}/health | 授权范围内的心跳、通道、失败原因和修复提示。隐藏进程环境、命令、密钥和本地绝对路径 |

对 Session、StartOffer、Receipt、Exchange、Event 增加兼容的 agentKey、engine、mode、能力版本和状态变更引用。不同对象只传必要字段。会话映射同时绑定 adapterInstance、项目、原生 ID 和引擎。旧客户端继续使用原接口。Agent 发件只接受宿主验证的调用身份，禁止新增浏览器冒充任意 Agent 的接口。

**组合测试。** 对 40 个初始客户端键生成有向路由用例，排除相同键后有 1,560 种组合。对不允许的组合断言明确拒绝，其余验证请求、投递、回信和幂等。加测同客户端双会话。协议模拟覆盖与实机覆盖分开统计，逐客户端至少验证一次真实主动发送和真实接收。不能用路由测试数量代替真实可用率。

### 8.5 新 Agent 接入机制

交付两条路径。需要深度平台集成的客户端沿用 Rust 内置驱动。通用客户端可安装本地外部适配器，通过版本化协议接入，无需逐个修改 Web、MCP 工具和核心路由。现有 [自定义 Hook](../src/crates/platform/src/hooks/custom.rs)、[标准事件协议](standard-hooks.md) 和事件订阅插件要继续可用。事件上报本身不提供发件身份或写入授权。

| 工作包 | 必须交付 |
|---|---|
| S1 统一目录 | 复用品牌、引擎、Provider、策略及客户端拆分。构建只读能力视图，合并内置和已核准的外部描述。从同一视图生成设置页、MCP 允许目标、Web 选项和诊断。逐步替换 [工具定义](../src/crates/messaging/src/tools.rs) 中需要随客户端扩展的硬编码枚举，测试客户端只看到被允许的目标 |
| S2 协议与 SDK | 给出 manifest JSON Schema、协议版本协商、错误码、兼容范围及 Rust 或 TypeScript 示例。描述稳定 ID、供应方、版本、系统、引擎、可执行文件、入口参数、声明能力、权限、数据范围和健康检查。禁止覆盖内置 ID 或注册冒名别名 |
| S3 运行时 | 优先由宿主启动最小权限本地子进程并经 stdio 交换带版本的 JSON 消息。有独立进程需求时才用限当前用户的 Windows 管道。绑定进程实例、随机会话凭据、授权项目和短期操作标识。声明能力必须经握手、实际探测和策略裁剪 |
| S4 消息与事件 | 定义 initialize、health、listSessions、history、start、send、receipt、cancel、control、decide、shutdown 和事件订阅。事件至少包括会话、轮次、消息、请求、能力变化、断线和序号。另定义适配器主动委派与 replyTo 的入站校验。支持超时、去重、重放、退避、队列上限与崩溃隔离 |
| S5 操作界面 | 在 [自定义 Agent 设置](../src/packages/app/src/settings/CustomAgents.tsx) 增加导入、权限预览、测试、启用、诊断、更新、回退、禁用和卸载。登记不执行未知程序，执行前展示来源和权限。更新改变入口或扩大权限时重新确认。禁用后撤销凭据、停止路由、处理在途消息并保留用户自选历史 |
| S6 开发者交付 | 提供模板、脚手架命令、开发手册、模拟适配器、协议一致性测试和一个可真实收发的参考适配器。完成从空目录注册到 Web 对话、与 Codex 主动互发、局域网访问、重启、升级及卸载的全过程测试 |

建议的验收演练为创建 `custom-demo`，只导入清单和适配器文件，设置页能够预览权限并核准。启动后完成主动发件、接收指定会话、显式回信、Web 续聊和手机撤权。替换为旧版本、重复 ID、错误能力声明、恶意路径或无响应进程时应拒绝或隔离。原用户手工 Hook 和订阅插件仍按原约定工作。

### 8.6 Windows 对齐 macOS 的独立工作清单

参照本仓库相同提交下的 macOS Open 实现、测试和可获得的实机行为。使用 [差距报告](windows-agents-0.1.2.zh-CN.md) 和 [历史对照账本](parity/README.md) 辅助查漏。历史账本比较的是早期 Swift 参考实现，不能直接充当当前 Windows 验收结果。Web、全量互发和手机控制按本任务书额外开发。私有发行版独有且没有本地实现证据的能力单独标为待核实。

| 编号 | 对齐范围 | Windows 实施和验收 |
|---|---|---|
| W01 | 平台全面差异扫描 | 对比 [Windows](../src/crates/platform/src/os/windows/mod.rs) 与 [macOS](../src/crates/platform/src/os/macos/mod.rs)，搜索平台分支、空实现、Unsupported、Unverified、仅 Unix 测试和前端条件显示。生成可维护的逐行为差异表，每项记录参照、对应实现、测试、状态和责任模块 |
| W02 | Hook、MCP、收发 | 优先补 Cursor、TRAE 两版、CodeBuddy、Kimi，检查 Qoder 两版等待唤醒和 Hermes 生命周期。按客户端核实启动器、进程身份、回执和卸载 |
| W03 | 审批与问题 | 补 CodeBuddy、Qwen、Devin、Droid 等请求能力。覆盖权限、问题、计划、超时、重复提交、停用开关、桌面与手机同时操作 |
| W04 | 会话、历史、Token 和统计 | 补 Cursor 每轮数据、正文与去重。检查多个数据根、历史翻页、时区、费用、额度窗口、图表和清理行为，使用相同夹具比较结果 |
| W05 | Claude Desktop | 核实账户授权后的额度读取、后台任务向桌面移交、Project 线程定位和会话归还。不能定位时仅显示“打开应用” |
| W06 | Codex 和终端 | 验证 CLI、桌面、商店应用、终端和线程关联，尽量通过受支持的 Windows Terminal 或客户端入口定位正确窗口或会话。分开报告前置应用、定位终端、精确跳转 |
| W07 | 账户、机器人与 Gemini | 补 Grok Bot 自有授权和用量，核实 Gemini 原生会话、返回、额度及 Task 请求。缺少对应 Windows 客户端时记录可用替代及缺口。维护 DeepSeek 精确跳转 |
| W08 | 剪贴板和选取 | 实现 [剪贴板适配](../src/crates/host/src/inspect/clipboard/windows.rs)、气泡、唤回、选择与标注。文本、图像、文件、来源应用、隐私排除、关闭监听及多屏测试 |
| W09 | 浏览器宿主 | 补 [原生消息宿主](../src/crates/host/src/inspect/hosts/windows.rs) 和已支持的 Chromium 浏览器注册，验证签名或扩展 ID 白名单、来源、消息大小、升级卸载和截图选取 |
| W10 | HUD 和桌面交互 | 对照托盘、全局快捷键、焦点、非激活浮窗、模拟刘海、边缘、提醒、主题、拖放、多屏、缩放、全屏、开机启动、无障碍与休眠恢复，保留 Windows 已有优势 |
| W11 | 会话控制与生命周期 | 检查归档、恢复、进程归属、接管、归还、取消、关闭与重启。平台无相同系统机制时用等效用户流程，禁止终止无关进程 |
| W12 | 发布与通用功能 | 核对设置、国际化、快捷操作、统计诊断、浏览器扩展、手机旧分享、数据迁移、安装升级与卸载。Windows 10 和 11 验证发行包，同时回归 Mac 与 Linux 共用代码 |

每条行为分别标记“同等通过、等效方案通过、部分、受阻、未测”。等效方案须在相同用户任务上得到等价结果并提供证据。没有 Mac 环境时先用同一份脱敏输入和现有断言比对，原生交互保留待实测。发现其他差距即追加编号，不受上表限制。

### 提交和发布约束

1. 先提交接口草案、脱敏固定样例和模拟宿主，前端独立联调。为新 Rust crate 和 Web app 登记工作区、依赖边界和测试路径。补充根脚本的构建顺序，先构建浏览器资源并校验清单，随后嵌入桌面资源。缺包时菜单显示不可用，不能落到任意磁盘目录。
2. 第二批仅改宿主接线与原有用户调用的内部实现，旧桌面、MCP 和用量分享先通过回归。第三批注入默认关闭的扩展并开只读。之后按客户端、来源、项目和动作逐个打开写入。在新功能关闭的构建中仍测试无扩展路径。
3. 统一运行时可用条件为“已发布的适配能力 ∩ 当前客户端版本与在线状态 ∩ 桌面策略 ∩ 设备项目与权限 ∩ 当前会话或请求允许的动作”。目录只返回交集和不可用原因，操作执行前重算。安装 MCP 工具不能自动授予手机控制权。

## 9. 验收与回滚

### 关键场景

| 测试 | 期望结果 |
|---|---|
| Windows 10、11，GNU 和 MSVC 构建检查，实际发布安装包进行覆盖升级、双开、卸载，路径含中文和空格 | 仅安装实例可登记受信任路径。第二实例不另建监听或队列。卸载保留用户手改的客户端配置 |
| 关闭工作台、仅回环、只读 LAN、开放选定写操作，分别与旧 PhoneShare 同时运行 | 端口和凭据隔离，旧手机 token 不能访问 Web，Web 凭据不能代替旧 token。关闭后原有功能无变化 |
| 手机扫描失效码、重复兑换、电脑拒绝、手机锁屏恢复、网络切到公共 Wi-Fi、电脑休眠再唤醒 | 未批准前零业务数据。恢复先核对会话和网络。公共网络停止监听，重新批准前不能操作 |
| 设备 A 只看甲项目，B 只看乙项目。交换会话键、历史游标、审批卡片、事件版本、往来和未送达 ID | 互不可见，包含标题、路径、摘要、计数、跨项目消息关系和 SSE。伪造来源、额外字段、越权模型及权限选择全部拒绝 |
| 同一幂等键并发提交 20 次，覆盖发送和新建。模拟受理前、写到客户端后、收到回执前断电 | 每次意图至多调用一次真实写入。可核实时关联同一个操作，无法核实时标为未知。同键异内容返回冲突 |
| 队列阻塞后撤销设备、缩小项目范围、客户端被其他进程接管、目录变成重解析点 | 尚未交付的操作不得继续，界面说明原因。已交付的操作注明无法保证撤回，设备无权再查 |
| Cursor 与 Codex 各开两会话并发发送，目标处于空闲、忙碌、离线、归档、需要接管等状态 | 无串线或静默接管。每条可核对的回复关联原始目标和轮次。普通模型输出不会被算作 Agent 的回信 |
| Cursor 委派 Codex，Codex 明确回复，再反向测试。关闭发件工具、停用收件插件、模拟身份不唯一 | 明确区分已投递、等回信、已回复、未送达、发件人不明，失效通道不会被报告为可用 |
| 电脑和两台手机同时审批，卡片内容变更或超时，同时产生下一轮请求 | 只有一次有效回答，客户端只收到一次。陈旧决定无法作用于新卡片，旧轮次停止请求不能打断新轮次 |
| 历史超过 2 MiB、32 MiB，距今超过 7 天，多段 SQLite 和文本日志，截断、删除、重启、重复推送 | 历史上翻无重复和错序，缺口明确提示，工具内容按可恢复范围展示。无权限后清空当前视图 |
| iOS Safari、Android Chrome、Windows Edge 或 Chrome。360 像素宽、横屏、中文输入法、键盘展开、后台再返回 | 输入和批准按钮可见，组合输入不误发送。刷新找回原操作，网络恢复不自动执行旧草稿，审批界面能看到风险详情 |
| 事件慢消费者、SSE 失效、超长正文、磁盘满、证书过期、端口占用 | 慢端不拖慢 HUD。只读轮询可恢复，写请求在落盘失败时拒绝。证书问题不降级为明文，端口问题不影响托盘启动 |

建议用本地模拟数据先设性能目标。1,000 个会话、每页 50 条、两台手机同时在线时，预热后目录与操作查询 P95 低于 300 毫秒，受理 P95 低于 500 毫秒，常规新增日志到前台显示 P95 低于 5 秒。单独记录底层扫描、排队、模型等待和浏览器刷新耗时。目标不包含模型推理时间。工作台关闭时不创建监听，不额外轮询项目正文。

### 回滚

- 桌面提供“暂停远程写入”“停止局域网”“撤销全部 Web 设备”三个独立操作。暂停后仍须阻断宿主内尚未递交的请求，保留已受理操作的对账信息。
- 停止扩展时关闭流和监听，取消未交付操作，释放资源。保留独立工作台库和审计，升级前备份并记录 schema 版本。数据库升级失败只禁用工作台，不能损坏原消息日志或影响 HUD 启动。
- 降级可恢复原有无扩展入口，原 PhoneShare 身份和客户端历史保持不动。若用户另行禁用 MCP 或 Hook，按安装时记录的具体条目撤销，校验文件仍为本程序写入的版本，遇用户修改时保留并提示。

## 10. 原始 0.1.2 调研的验证边界

本次阅读了本地桌面、宿主、采集、消息、投递、请求、协议和网络代码，并针对现有模块执行测试。以下结果只代表基线代码。新接口未实现，未经 Windows 安装包、真机浏览器、真实模型账户或实际局域网联调。

- Windows GNU 工具链离线执行 `cargo test --locked --offline -p agent-hud-lan -p agent-hud-share --no-fail-fast -- --test-threads=2`。LAN 31 项通过，1 项依赖 macOS Swift 客户端而跳过。Share 17 项通过。合计 48 项通过、0 项失败。
- 同环境执行 `cargo test --locked --offline -p agent-hud-messaging -p agent-hud-platform --lib --no-fail-fast -- --test-threads=2`。消息模块 257 项通过，平台模块 690 项通过、11 项跳过。覆盖回复关联、未送达操作、撤回、受管投递和 Windows 进程处理。跳过项包含需登录或消耗模型额度的真实客户端测试及本机诊断。
- 当前工作区没有安装 MCP 的 Node 依赖，直接运行时找不到 @modelcontextprotocol/client。在临时目录取同一提交的 MCP 和内部依赖，按锁文件离线安装后执行 `node --test src/apps/mcp/test/*.test.mjs`。10 项通过，含 Claude 环境身份、Codex 元数据和 Windows 启动器标识转发。测试使用模拟宿主。
- **上述测试合计 1,005 项通过、12 项跳过、0 项失败。** [接口文件](windows-workbench.openapi.json) 已通过 `uvx --from openapi-spec-validator openapi-spec-validator docs/windows-workbench.openapi.json` 校验。第 7 节的请求、回执 JSON 也分别通过 Message 和 Receipt 模式校验。权限、并发和副作用仍需集成测试。
- 实施时将工作台模拟和浏览器用例接到 [根脚本](../package.json) 的 `pnpm run check`、`pnpm run test`、`pnpm run test:browser`，增加 Windows 安装包烟测和两部实体手机的验收记录。真实模型调用由测试用户明确发起，单独统计消耗。
