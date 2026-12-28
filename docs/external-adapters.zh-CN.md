# 外部适配器

M2 增加版本化外部适配协议。内置驱动、手动 custom-agent Hook 和事件订阅插件保持原样。事件上报本身不提供发件身份。

## 清单

见 `src/crates/adapters/schema/adapter-manifest.schema.json`。`id` 必须是 `custom-<slug>`，不能占用内置客户端、品牌或拆分键。

导入只登记清单，不启动程序。设置页核准权限后才能启用。启用时宿主拉起本地进程，经 stdin/stdout 交换带版本的 JSON 行。握手声明的能力必须是清单的子集。

## 从空目录接入演示适配器

```powershell
node src/tooling/scaffold-adapter.mjs custom-demo .\custom-demo
```

脚手架生成 manifest.json、adapter.mjs 和 README.md。清单记录当前 Node 和脚本的绝对路径，可直接导入。目录移动后请更新路径。已有同名文件时会拒绝覆盖。在 **Settings → Experimental → External adapters** 填清单路径，依次 Import、Approve、Enable。

启用后，`list_sessions` 能看到 `custom-demo` 的 `demo-1`。其他已接入会话可以向它 `send_message`。演示适配器在要求回信时会发出带 `replyTo` 的明确回信。Disable 或 Uninstall 会停进程并撤回路由。HUD 重启后会按登记重新拉起仍为 enabled 的适配器。

2026-12-25 在隔离 M2 HUD 上做过一次实机往返，证据见 `docs/windows-evidence/m2-live-adapter.zh-CN.md`。

JavaScript 参考实现：`src/crates/adapters/examples/custom-demo/adapter.mjs`。

## 失败处理

重复 ID、内置 ID、路径穿越、协议不兼容、未核准启用、握手越权声明、超时和进程退出都会拒绝或隔离该适配器，不影响其他客户端。

## 更新与回退

建议保留每个版本的独立目录。在清单路径输入新版本的 manifest.json，对同一 ID 点更新，检查入口和权限后重新核准并启用。点撤销恢复上一个版本的登记，也需重新核准。回退不会恢复被原地覆盖或删除的脚本和程序。测试按钮使用一次性进程检查未启用的适配器，保持其原有启用状态。事件序号在单个进程中应严格递增。

## 同时接入多个示例

Rust 和 Node 示例均按适配器隔离会话。请求标识仅能重放同一方法和相同参数，复用标识更换操作或参数会被拒绝。进程内缓存不提供跨重启幂等保证。运行 `cargo test --locked -p agent-hud-adapters --test lifecycle` 复核 Rust 示例。保留默认示例的 `demo-1`，其他脚手架在会话 ID 里带适配器名，例如 `custom-ping-1` 和 `custom-pong-1`。在仓库根目录运行下列测试，生成器会在临时目录里建立两个示例，并用真实 Node 子进程检查双向回信、重复请求、会话隔离、禁用与卸载。

```powershell
cargo test --locked -p agent-hud-adapters --test lifecycle two_scaffolds_route_explicit_replies_and_uninstall_independently
```

### 只读检查本地 HUD

Node 模板只在同一进程内复用同一操作和完全相同参数的回执。重复使用请求 ID 改变操作、正文、会话、消息 ID 或回信关联会被拒绝。取消后不能再拿原请求当作新发送。生产适配器需要自行持久化去重记录和状态，才能在重启后继续保证幂等。

`src/tooling/live-adapter-check.mjs` 只查询目录和已存在的消息记录。旧版脚本尝试从本地工具管道启动适配器，当前宿主只允许在设置窗口完成导入、核准、启用和卸载。检查脚本不会冒用列表里的其他会话发件。先按上面的流程启用示例，并从自己的专用测试会话发送要求回信的消息。

```powershell
$env:AGENTHUD_DATA_DIR = Join-Path $HOME '.agenthud/data'
$env:AGENTHUD_ENGINE = (Resolve-Path './bin/m1-live/agent-hud-engine.exe').Path
node src/tooling/live-adapter-check.mjs
```

若 HUD 在其他位置，请使用该实例的数据目录及引擎路径。给命令追加已启用的 `manifest.json` 路径和原始消息 ID 可核对显式回信。结果中的 `queued` 只代表已入队，实际执行须另查收件记录。
