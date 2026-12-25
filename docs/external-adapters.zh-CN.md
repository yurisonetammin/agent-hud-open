# 外部适配器

M2 增加版本化外部适配协议。内置驱动、手动 custom-agent Hook 和事件订阅插件保持原样。事件上报本身不提供发件身份。

## 清单

见 `src/crates/adapters/schema/adapter-manifest.schema.json`。`id` 必须是 `custom-<slug>`，不能占用内置客户端、品牌或拆分键。

导入只登记清单，不启动程序。设置页核准权限后才能启用。启用时宿主拉起本地进程，经 stdin/stdout 交换带版本的 JSON 行。握手声明的能力必须是清单的子集。

## 从空目录接入演示适配器

```powershell
node src/tooling/scaffold-adapter.mjs custom-demo .\custom-demo
```

把 `executable` 改成 `agent-hud-adapter-demo` 的路径，或改成 `node` 并在 `args` 里写 `adapter.mjs`。然后在 **Settings → Experimental → External adapters** 填清单路径，依次 Import、Approve、Enable。

启用后，`list_sessions` 能看到 `custom-demo` 的 `demo-1`。其他已接入会话可以向它 `send_message`。演示适配器在要求回信时会发出带 `replyTo` 的明确回信。Disable 或 Uninstall 会停进程并撤回路由。HUD 重启后会按登记重新拉起仍为 enabled 的适配器。

2026-12-25 在隔离 M2 HUD 上做过一次实机往返，证据见 `docs/windows-evidence/m2-live-adapter.zh-CN.md`。

TypeScript 参考实现：`src/crates/adapters/examples/custom-demo/adapter.mjs`。

## 失败处理

重复 ID、内置 ID、路径穿越、协议不兼容、未核准启用、握手越权声明、超时和进程退出都会拒绝或隔离该适配器，不影响其他客户端。
