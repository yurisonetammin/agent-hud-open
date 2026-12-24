# M0 / M1 证据 · Cursor 与 Codex

时间：2026-12-24（Asia/Shanghai）  
机器：Windows，工作区 `E:\agentgongztai\hud`  
提交基线：`92c1d9a2`

本文只记录版本、路径和命令结果，不含会话正文、令牌或用户 Hook 全文。

## 只读诊断

```text
git rev-parse HEAD
92c1d9a23fb4203088ea9fab48b0041aed7e6b81

cursor --version
3.36.4

Cursor.exe
D:\cursor\Cursor.exe
ProductVersion 3.36.4

Codex Store
OpenAI.Codex 26.1218.6710.0
内置 CLI: ...\app\resources\codex.exe
codex-cli 0.180.0-alpha.5.1

PATH 上的 codex
未找到
```

Cursor 进程：多个 `D:\cursor\Cursor.exe`，子进程 `--type=gpu-process` / `renderer` / `utility`，共同父进程为主窗口进程。Hook 与 MCP 若从不同 helper 启动，需要走到同一应用目录才能会合。

用户配置（只确认存在与形态，未修改）：

- `C:\Users\T1986\.cursor\hooks.json` 存在，handler 为扁平列表，命令形如 `& '…' '…'`
- `C:\Users\T1986\.cursor\mcp.json` 存在，含 `agent-hud`，参数为 `--mcp --client cursor`
- `C:\Users\T1986\.codex` 存在

官方依据： [Cursor Hooks](https://cursor.com/docs/hooks) 写明 Windows 桌面端通过 PowerShell 运行 hook 命令，并用 stdin 传入 JSON。`stop` 可返回 `followup_message`。

## 自动化命令

MSVC 默认工具链缺少 `link.exe`，改用 GNU：

```powershell
$env:Path = "C:\mingw64\bin;" + $env:Path
cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-agents --lib -- --test-threads=2
cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-agents --test golden
cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-platform --lib -- --test-threads=2
cargo +stable-x86_64-pc-windows-gnu test --locked -p agent-hud-messaging --lib -- --test-threads=2
pnpm install --offline --frozen-lockfile
pnpm run test:mcp
```

结果见 `docs/windows-implementation-progress.zh-CN.md`。

宿主库测试已编译，但测试程序启动失败：找不到 `WebView2Loader.dll`。这不是把失败记成通过。

## 明确未做

- 未改用户 Cursor / Codex 配置
- 未向真实会话发送 `send_message`
- 未把 Codex Desktop 的结果记成 CLI 通过
- 未把模拟测试记成实机通过
