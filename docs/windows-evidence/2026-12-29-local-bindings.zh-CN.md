# Windows 重编译、收发与本机工作台复测

## 构建与切换

在 Windows GNU 调试环境，用 `pnpm run build:windows --debug` 运行标准桌面构建。本机已显式启用[自动更新](../windows-local-update.zh-CN.md)。构建工具已同步到本地 main，以下功能实测使用 feat/windows-workbench-host。没有发布或推送。

- 多轮构建后验证固定入口、五个文件散列、隔离环境 MCP 和钩子测试及实际桌面 IPC。最后一次桌面 PID 为 21456，程序 SHA-256 前 12 位为 `120aee47e1c5`，目录 43 项。连续两次改动源码后的自动切换均成功。
- 复查 Cursor、WorkBuddy、ZCode、TRAE CN、Qoder CN、Codex、Claude Code、OpenCode、Qoder、Pi 共 10 个客户端、15 份现有配置。实机进程确认 Codex、TRAE CN、WorkBuddy 使用固定入口。中继保留原进程，重连后才会加载新的中继二进制。其余仅验证配置。未向 ZCode 发消息，未修改反重力。
- 首次试运行遇到 Windows PowerShell 模块路径缺失以及向 JSON 管道写入 BOM 的问题，验证过失败回滚。已改用系统模块、直接的 UTF-8 子进程请求及 120 秒冷启动检查。应用启动后可能晚于桌面出现才开放 IPC。

## M1

- WorkBuddy 5.13.2 独立客户端，指定测试会话可见且空闲。第一轮 WB29C 发送 `m-25ab94aae226`，发送控件受透明窗口影响，调试时使用过辅助功能调用。实际收到 `m-d5ac3ca22682`，答案 813，关联正确。这轮不计为全自动。
- 已补充系统鼠标命中窗口、原发送控件、前台、输入内容和当前会话校验。新编译包 WB29D 仅经 MCP 入队 `m-4b1ad8b62197`。约 26 秒后由 WorkBuddy 领取，约 35 秒后产生回信 `m-3e8e1e65b66e`。对应 replyTo 与 repliedBy 互相匹配。未操作输入框。Codex 忙时回信排队，不能凭关联字段声称 Codex 已消费第二条正文。尚不覆盖不可见、输入框有草稿等情况。
- TRAE CN 独立 Agent 的 TR29A 由 TRAE 发起。一次 UserPromptSubmit 钩子取消，随后实际收到 `m-96769ed32b7b`。Codex 回信 `m-a51d9f428253`，内容为 743。由测试员在同一对话启动 READY 检查，10:57:33 记录 takenAt 与 startedAt，状态变为 started。窗口实际显示该回复及 TRAE 的正确复述。
- 测试期间按批准范围只临时开放 hooks/inbox 及当前 TRAE 会话的 prompts 子目录，两次测试窗口结束分别恢复原文件并核对 SHA-256。未开放整个数据目录。无授权时钩子仍可能受沙箱影响。UI Automation 本轮只看到 13 个元素，没有可验证的编辑框。TRAE 的空闲自动领取、无临时授权的稳定收件仍未通过。

## M2、M6 和 Web 工作台

- 消息、宿主、平台、适配器四个 Rust 包共 1109 项通过、11 项忽略。包含现有适配器与跨平台投递对照测试，未新增 macOS 实机证据。根 test:ts 367 项通过、1 项跳过，其中包含 7 项重编译切换与配置安全测试。
- 工作台 95 项 Node 测试和 26 项 Chrome 模拟场景通过。真实桌面与 Chrome 的本地双向 TLS 联调通过 10 条 GET，授权项目样本包含 2 个会话、43 项 Agent 目录、6 条双方均可见的消息往来及 2 条回复关联。历史仍为部分可用。新增 /exchanges 需显式 --history --exchanges。仅展示元数据，过滤跨项目、重复会话及不可见关联。未实现写入和正式回执，未做手机端测试。

原有里程碑仍按其余本机验收项继续跟踪，见[任务书](../windows-workbench-plan.zh-CN.md)。
