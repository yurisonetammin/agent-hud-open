# Windows 桌面空闲收件使用说明

## 哪些对话可以尝试唤醒

启用范围以 HUD 数据目录里的独立白名单为准。默认关闭。只对本机消息尝试。每个文件记录客户端绝对路径和原生会话 ID，ID 不带 HUD 的客户端前缀。TRAE 还要求核对完整窗口标题和已收到的消息标记。添加白名单意味着同意 HUD 针对这个对话提交一次固定的收件检查提示。可能产生一次额外的模型调用及费用。模型是否按请求明确回信仍由会话和客户端决定。

| 文件 | 目标 | 识别条件 |
|---|---|---|
| cursor-agent-wake.json | Cursor Agent 的 Cursor.exe | 原生 UUID、host-native 元数据、唯一前台对话标签的原生 ID，排除 IDE |
| zcode-agent-wake.json | ZCode.exe | sess_ 开头的原生 UUID，提交前通过应用的“复制会话 ID”核对两次 |
| workbuddy-agent-wake.json | WorkBuddy-app.exe | 原生 UUID，当日最近读取的对话、唯一的本地会话记录、可见标题和最后一条完整用户提示共同匹配，不适用于 CodeBuddy |
| trae-cn-agent-wake.json | Trae CN.exe 独立 Agent | 24 位小写十六进制会话 ID、完整窗口标题和该会话已收消息 ID。已在 3.4.44 验证 |
| trae-agent-wake.json | Trae.exe 独立 Agent | 国际版单独登记。沿用相同字段，未完成国际版实机验证 |

文件以 UTF-8 无 BOM 保存。以下仅为格式示例，示例 ID 和路径须换成本机测试会话及实际进程路径。

```json
{
  "executable": "E:\\ZHIPU\\ZCode\\ZCode.exe",
  "sessions": ["sess_00000000-0000-0000-0000-000000000000"]
}
```

WorkBuddy 5.13.2 实测系统 Windows PowerShell 只能看到窗口外壳，另需在相同 JSON 顶层配置 `powerShell7`，填已安装且受信任的 pwsh.exe 绝对路径。仅接受 Program Files 下 PowerShell/7 或 WindowsApps 内的安装。升级更换路径要重新确认，不能从 PATH 猜测。未配置时使用系统 Windows PowerShell。客户端和解释器的实际路径变动、UI 语言和布局变动均可能影响识别。

## TRAE CN 独立 Agent

使用独立 Agent 模式。若应用仅向 Windows 辅助功能暴露窗口外壳，可先正常退出应用，再以 `--mode agent --force-renderer-accessibility` 启动。首次在专用测试会话中正常完成一轮收件，用窗口里已出现的真实 HUD 消息 ID 填入 `received`。示例值均为占位符。

```json
{
  "executable": "E:\\Trae CN\\Trae CN.exe",
  "powerShell7": "C:\\Program Files\\PowerShell\\7\\pwsh.exe",
  "sessions": ["0123456789abcdef01234567"],
  "traeAnchors": {
    "0123456789abcdef01234567": {
      "title": "替换为该独立窗口的完整标题",
      "received": "m-0123456789ab"
    }
  }
}
```

保留目标会话选中。该模式可尝试恢复最小化窗口，并临时使用焦点、鼠标和剪贴板。有草稿、待审批、历史标记不可见或剪贴板无法安全恢复时，消息保留在队列中。若沙箱拒绝收件记录，先核实日志并由用户在客户端授权必要的目录。测试机授权范围为 HUD 数据目录下的 `hooks/inbox` 和 `hook-channel/prompts/trae--<会话 ID>`。前者由多种钩子共用。不要开启全局自动批准。撤销时移除对应会话与锚点，并在客户端撤销不再需要的目录权限。见[实测记录](windows-evidence/2026-12-29-trae-idle.zh-CN.md)。

## 使用限制与撤销

- 客户端需已登录、启用 MCP 和 Stop 钩子，并按自己的策略授权。目标窗口要处于可见、选中、输入框为空的状态，保持桌面解锁。不会创建或切换对话，不会批准工具权限。WorkBuddy 还要求当天能查到会话读取记录、会话文件不超过 16 MiB、最后一条完整用户提示至少 40 字符且仍在可见区域。
- ZCode 和 WorkBuddy 会临时将客户端置前、使用鼠标与系统剪贴板。使用专用对话，测试期间避免同时操作鼠标、剪贴板和输入框。支持有限的文本格式，其他格式跳过。仅在剪贴板仍是工具放入的内容时尝试恢复。剪贴板历史或同步工具可能记录会话 ID 和固定提示，执行中断时可能留下提示或菜单。需要时先检查草稿。Cursor 独立使用 UI Automation 的原生输入接口。
- 只向编辑器放固定检查提示，消息正文和领取仍走 HUD 原有队列与客户端自己的 Stop。收到 READY 仅说明唤醒轮次结束。核对原请求的唯一回信关系、目标会话和发件方实际收到的结果。条件不满足时保留原队列和期限，不自动重发。聊天列表中条件可用保持 reachable=null。
- 关闭时移除相应 sessions 条目或把该配置文件移出数据目录。已提交的模型调用和已入队的消息不会因此撤回。关闭不影响原有轮末领取。无需变更系统执行策略、信任配置或客户端数据库。
