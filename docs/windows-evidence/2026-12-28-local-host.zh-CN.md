# Windows 本地宿主与消息归属联调

## 合并范围

GitHub main 已合入 [be0e8d27](https://github.com/yurisonetammin/agent-hud-open/commit/be0e8d275a81e735bf0f50b39eb0e3c836803b9d)。合并后的 Windows GNU 工作区测试通过 2367 项，忽略 13 项。ACP 通过 46 项，根 Node 通过 459 项、跳过 1 项，工作台 Node 通过 87 项，浏览器通过 32 项（含工作台 26 项）。共 2991 项通过，14 项跳过或忽略。另通过构建、边界检查、Clippy 和隔离 Windows 冒烟测试。版本保持 0.2.0，未发布。

以下工作基于这个提交，位于 `feat/windows-workbench-host`。不计入上述合并测试。

该分支 Windows GNU 工作区测试通过 2369 项，忽略 13 项。调整平台文件位置后单独复跑平台库，710 项通过、11 项忽略。适配器生命周期单独复跑 9 项通过。单独复跑的用例与全量测试重叠。工作区 Clippy、格式、边界、文件大小、功能对齐账本检查通过。开发构建开启桌面自定义协议，未制作新安装包。

## M1　TRAE Agent

独立 Agent 的工具调用会把实参放在 `tool_input.args`。TRAE 与 TRAE CN 的钩子只为 HUD 指定的发送与新建工具记录调用。记录按会话与工具调用编号隔离，匹配时核对实参。多个会话同时命中同一调用时不指定发件人。结束事件核对工具、会话与调用编号，不能删除另一个会话的记录。

Windows 优先通过现有每用户命名管道交给 HUD。接收端从管道取得实际客户端进程号，按当前用户及进程创建时间检查父进程。回调中填写的父进程号不参与归属。旧 HUD 没有返回确认时仍尝试原来的私有记录目录。管道和目录都不可用时不能依靠这条路径确认发件人。

隔离测试覆盖真实 Windows 管道连接、伪造的载荷进程号、非 HUD 工具、两会话相同调用编号、同参冲突和清理。没有给 TRAE 新增目录权限，没有打开自动批准。仍需在升级钩子后用真实独立 Agent 重跑无目录授权的两向消息。上一批临时授权并手动启动 READY 轮的结果见[实机记录](2026-12-27-trae-agent.zh-CN.md)。这些结果不能证明无人干预的空闲唤醒。

新编译的 Windows 可执行文件通过 `src/apps/mcp/test/windows-hud-smoke.mjs`。其中 TRAE 和 TRAE CN 均通过两个会话使用相同工具编号的独立进程测试，依次结束调用后只清理各自记录。Cursor、Codex、ZCode、WorkBuddy、OpenCode、TRAE 和 TRAE CN 的 MCP 入口均完成初始化，每个入口列出 12 个工具。

## M2　外部适配器

统一目录新增 `delivery`、`idleRoute` 和 `callNote`。外部适配器只有在启用且完成授权和能力协商后才能显示受管收件，不能继承与其引擎同名的原生权限。禁用时恢复无收件能力，卸载后从目录移除。旧桌面缺少字段时检查脚本输出未知。九项适配器生命周期测试覆盖示例进程、能力变化、冲突、更新、禁用与卸载。第三方产品实际接入和跨进程重启的业务去重仍需逐个验证。

## M6　W02 原生消息路径

在 Windows 测试进程中分别对 Windows 和 macOS 的声明求值，核对目录与消息路由、轮末与空闲处理方式、调用归属。排除反重力后共 40 个客户端标识。这个数字包含不同客户端形态，不能作为独立产品或在线会话数。

| 两个平台的原生收件声明 | 客户端标识 |
|---|---|
| 均有，共 16 个 | claude、codex、codex-desktop、deepseek、cursor、zcode、codebuddy、workbuddy、opencode、kimi、pi、qoder、qoder-cn、qoder-work、trae、trae-cn |
| 均缺，共 24 个 | claude-desktop、gemini、grok-cli、grok-bot、copilot、openclaw、hermes、alma、codebuddy-cn、qwen、kimi-desktop、devin、glm、minimax、minimax-code、ark、kilo、mimocode、teleagent、omp、droid、cline、roo-code、goose |

可运行 `cargo test -p agent-hud-platform --test agent_delivery_parity -- --nocapture` 复核。实际安装、权限、在线、自动领取和回信需要各客户端的证据。本轮未在 macOS 真机执行，也未完成 M6 其余系统集成验收。

## M3　真实桌面数据与 Chrome

参见[本机运行说明](../../src/apps/workbench/README.md)。开发宿主通过现有桌面 IPC 读取数据，仅监听回环 HTTPS，使用专用客户端证书，临时授权限一个目录。没有新建消息服务。实测桌面端为已有 0.2.0，缺少本分支新增的目录字段时保留未知。

通过 `test:local` 验证身份、项目、会话列表、会话详情、历史、Agent 列表、能力、健康、事件流共 9 条接口。Chrome 使用临时双向 TLS 打开真实项目、会话和历史。晚间样本返回 43 条目录记录和 3 个项目内会话，被选会话显示 4 条文本，历史为部分可用。数量随快照变化。检查仅记录数量和状态。无客户端证书、错误主机端口、错误来源、跨项目和写请求均被拒绝，未实现的操作列表返回 501。

工作台本地测试 94 项，模拟浏览器测试 26 项。故障注入仍主要由模拟服务验证。开发宿主尚未内置到桌面或安装包，未开放写入、正式设备配对或手机访问。后续需要在正式宿主接入授权和撤销、真实操作和往来记录、审批、暂存、心跳以及可恢复事件流。
