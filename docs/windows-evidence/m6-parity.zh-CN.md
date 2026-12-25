# M6 Windows / macOS 对齐证据

记录时间：2026-12-25 上午（Asia/Shanghai）  
工作区：`E:\agentgongztai\hud-m6`  
分支：`cursor/windows-m6-parity-99dd`  
起点：`80c5cc2b`（`cursor/windows-m2-adapters-f87c`）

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

没有读取或记录 token、Cookie 或会话正文。

## 自动化

| 命令 | 结果 |
|---|---|
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-agents --lib --offline` | 765 通过，1 忽略 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-agents --test golden --offline` | 通过 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-platform --lib --offline` | 696 通过，11 忽略 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-messaging --lib --offline` | 258 通过 |
| `cargo +stable-x86_64-pc-windows-gnu check -p agent-hud-host --offline` | 通过 |
| `cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-host --lib --offline` | 失败：`0xc0000139` / `STATUS_ENTRYPOINT_NOT_FOUND`，不记通过 |

## GitHub 检查

2026-12-25 11:42（Asia/Shanghai）复查时，PR #3 的 head `55bc2d1e` 上还没有 check run。本条只补这一句，用来再推一次，让 GitHub Actions 有机会启动。

## 明确未做

- 没有把任何新 Hook 启动改成 Verified
- 没有改 live 客户端配置，没有发真实模型任务
- 没有写第三方数据库
- 没有模拟键盘输入
- 没有为 Gemini 伪造 Mac 缓存读取器，也没有走 Antigravity
