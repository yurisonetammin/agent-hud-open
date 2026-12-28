# 2026-12-27 Windows 晚间验收

本次在本地 0.2.0 工作区增量测试，基线为 `3c8df04f`。其余四组结果见[先前的独立发件和回信记录](2026-12-27-m1-expanded.zh-CN.md)。下述测试使用指定测试对话，未修改生产账本。

## M1 第五组

TRAE CN 3.4.44 使用独立 Agent 窗口，与指定的 Codex 测试线程通信。TRAE IDE 无测试样本。国际版只验证了中继握手和隔离的 Hook 入口。

首轮使用的主程序 SHA-256 为 `0A3C6A25276ABDFB9B36FBCD32712C795CD47907158A44BC35640924C2F288DA`。已备份 TRAE CN 原 MCP、Hook 文件并将 agent-hud 接入本地编译版，保留其他工具与钩子。

| 用例 | 发件及原消息 | 回信 ID | 原对话证据 |
|---|---|---|---|
| T23 | TRAE CN 无目录授权 | 没有发送成功 | 沙箱拒绝写入 Hook，HUD 无法确认来源，匿名发送被拒绝 |
| T24 | TRAE CN → Codex `m-a6c7b266301c` | `m-8fd4e4182057` | TRAE 收到 874，界面与后续 Stop 输出一致。旧构建账本仅记录 started，未确认消费 |
| T25 | Codex → TRAE CN `m-a3ed589c4ae8` | `m-5c6163f20b01` | Codex 完成记录为 775，回信关联原请求，回程有原生 turn 和 answered |

测试临时授权仅涉及 HUD 数据目录下的 `hooks/inbox` 和当前 TRAE 对话的 `hook-channel/prompts/trae--<session-id>`。测试员启动一次 READY 轮，随后两条由 Stop 自动领取，循环计数为 0、1、2。未打开全局自动批准。测试后恢复原权限文件并核对哈希。未验证无授权下后台空闲推送。

### 连续领取

一次 Stop 可同时完成前一条并领取下一条。旧版仅看最新 observation，后续领取或工具事件会覆盖原消息 ID。现在按来源、会话、前次交接 ID、连续的原生循环计数和活动标志保存本轮至多四个已完成 ID。PostToolUse 可沿用交接，新用户输入切断关联。仅结算已启动、无进一步回信要求、确实返回原发件人的那一条。不得推断正文或虚构 turn，不回填旧消息。

### 修复后实机复验

22 时 07 分启动新编译的 0.2.0，本地程序为 `bin/m1-live/Agent HUD.exe`，SHA-256 为 `AD808332C1453B38EAC8DF8AAAEBA46602C267F005E5C614ED6EB091A63C1856`。原桌面快捷方式指向该程序。仅对同一测试会话再次临时允许上述两个目录，22 时 10 分 50 秒撤销后逐字节校验权限文件哈希一致，读写目录列表为空。

| 发件方向 | 请求 ID | 唯一明确回信 ID | 验证 |
|---|---|---|---|
| T28 TRAE CN Agent → Codex | `m-a7668d23c7e6` | `m-773c1c7f3609` | 原 TRAE 会话显示 777，Stop 计数 1，回程 started 且 answered 为真。TRAE 不提供原生回程 turn |
| T29 Codex → TRAE CN Agent | `m-70239f98d9e0` | `m-68c1b1889a31` | 原 Codex 线程 task_complete 显示 801，回程有 turn 且 answered 为真。原生队列仍保留 queued 投递标签 |

T28 回信和 T29 请求都入队后，由测试员发起一次 READY 轮。第二次连续 Stop 保留两个 ID，工具调用没有覆盖前一条回执。用原核验脚本重查前四组的 18 条及新增的 2 条，五组共 20 条均通过。未计入旧版 T24、T25。此统计覆盖不同时间和构建的真实样本，不代表同一二进制已跑完全部客户端矩阵。

```powershell
$env:AGENTHUD_DATA_DIR = Join-Path $HOME '.agenthud/data'
node src/apps/mcp/test/verify-message-pairs.mjs m-a7668d23c7e6 m-70239f98d9e0
node src/apps/mcp/test/windows-hud-smoke.mjs "./bin/m1-live/Agent HUD.exe"
node src/apps/mcp/test/windows-hud-live.mjs "./bin/m1-live/Agent HUD.exe"
node src/tooling/check-browser-relay.mjs "./bin/m1-live/Agent HUD.exe"
```

五个 Rust 包（adapters、host、platform、messaging、core）的库和集成测试共 1452 项通过、11 项跳过，Clippy 警告视为错误通过。隔离测试覆盖五种 Stop 入口的双会话、过期、取消与领取后重启，TRAE 两个入口另验多进程连续回执。七个在线 MCP 入口均列出 19 个工具。尚缺真实多会话并发故障、无人工启动轮、Web 与手机端、跨系统安装升级等证据。

## M2 和 M6

Rust 与 Node 外部适配器示例按实例隔离会话，保留默认示例兼容。相同请求标识重放时检查方法和参数。生命周期测试使用两个独立进程，覆盖显式回信、冲突、禁用和卸载。进程重启后的业务去重仍需适配器自行持久化。

W02 分开记录 Agent 和 IDE。W09 通过原生消息帧探针检查浏览器来源、截断输入和大小上限。探针不发起截图、编辑或写入会话。浏览器实装扩展、实际截取、安装升级和卸载仍需另验。

## M3 只读工作台

独立工作区 `../hud-web-zcode`，分支 `feat/zcode-workbench-base`。首版独立复跑协议、契约、类型检查、构建、72 项 Node 和 12 项 Chrome 浏览器测试。发现 401/403 响应体为 JSON null 时抛 TypeError 的问题，已修复错误体读取并限制 GET 同源、拒绝重定向。第一轮修复后通过 73 项 Node 和 12 项浏览器测试。

向原 ZCode 会话派发返修 `m-440ef04cb916`，已领取。范围包括登录态失效清空、过期请求不得回填、跨源重定向、异常列表与历史数据、浏览器回归和说明文档。真实宿主、写操作和手机验收不在本阶段通过范围内。
