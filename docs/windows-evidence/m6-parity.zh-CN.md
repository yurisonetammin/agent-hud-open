# M6 Windows / macOS 对齐证据

记录时间：2026-12-25 13:11（Asia/Shanghai）  
工作区：`E:\agentgongztai\hud-m6`  
分支：`cursor/windows-m6-parity-99dd`  
起点：`347b1f25`（`cursor/windows-m2-adapters-f87c`）

未改 `E:\agentgongztai\hud`、`E:\agentgongztai\hud-m2`，也未改 live Hook / MCP。

## 本机只读核对

| 项 | 结果 |
|---|---|
| OS | Windows NT 10.0.26300 |
| Grok Bot | `%APPDATA%\Grok Bot\sand-secrets.json` 存在；`version` 为 1；token blob 以 `v10` 开头，payload 长度不是 16 的倍数，符合 Windows AES-GCM |
| Claude Desktop | `%LOCALAPPDATA%\Claude-Data\claude_pzs8sxrjxfjjc\` 有 `config.json`、`Local State`、`Network\Cookies` |
| Cursor 协议 | `HKCU\Software\Classes\cursor\shell\open\command` 指向 `D:\cursor\Cursor.exe --open-url` |
| Claude 协议 | 有 URL Protocol，但没有 `shell\open\command` |
| TRAE CN | `%USERPROFILE%\.trae-cn\hooks.json` 存在 |
| Gemini | `%LOCALAPPDATA%\Google\Gemini\Gemini.exe` 存在；配置是 Chromium 配置，不是 Mac SwiftData |
| Git Bash | `C:\Program Files\Git\bin\bash.exe` 存在 |
| Hermes | PATH 上有 `hermes.exe` |
| comctl32 | 无清单进程加载 System32 `comctl32.dll` 时，`TaskDialogIndirect` 为 NULL；WinSxS Common Controls 6.0 导出该入口 |

没有读取或记录 token、Cookie 或会话正文。

## 自动化

| 命令 | 结果 |
|---|---|
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-agents --lib --offline` | 765 通过，1 忽略 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-agents --test golden --offline` | 通过 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-platform --lib --offline` | 699 通过，11 忽略 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-messaging --lib --offline` | 258 通过 |
| `cargo +stable-x86_64-pc-windows-gnu check -p agent-hud-host --offline` | 通过 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-host --lib --offline` | 120 通过 |
| `pnpm run test:installer` | 10 通过 |
| `pnpm run build:windows -- --debug` | 产出 `target/debug/Agent HUD.exe` |
| `pnpm run build:windows -- --debug --bundle` | 产出 `target/debug/bundle/nsis/Agent HUD_0.1.2_x64-setup.exe`（199.10 MiB，SHA256 `f05b2229dec3f34055fd6dcc23ff1a47fa1223d4c2a0de9523fdc7f39af5647f`） |

host 测试先前 `0xc0000139` 的原因：测试二进制导入 `TaskDialogIndirect`，但没有 Common Controls v6 清单，加载器绑到 System32 的 comctl32 v5。`src/crates/host/build.rs` 现在给 Windows 测试二进制嵌入该清单，并把 `WebView2Loader.dll` 放到输出目录旁。

安装包只产出，没有运行 setup，避免碰到正在使用的 live HUD。

## GitHub 检查

2026-12-25 13:11（Asia/Shanghai）再查 PR #3：head 仍是 `0d9bac81` 时，check run 与 workflow run 都是 0。仓库是 fork，但同一仓库内分支的 PR 也没有跑起来。Actions 页面写着 “There are no workflow runs yet.” 需要仓库所有者在 GitHub 打开该 fork 的 Actions。

## 明确未做

- 没有把任何新 Hook 启动改成 Verified
- 没有改 live 客户端配置，没有发真实模型任务
- 没有写第三方数据库
- 没有模拟键盘输入
- 没有为 Gemini 伪造 Mac 缓存读取器，也没有走 Antigravity
- 没有在用户同意后读取 Grok Bot 额度
- 没有 Mac 实机对照
- 没有安装 debug NSIS
