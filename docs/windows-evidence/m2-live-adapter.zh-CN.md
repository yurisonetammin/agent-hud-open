# M2 实机适配器往返

时间：2026-12-25 11:05–11:08（Asia/Shanghai）  
M2 进程：`E:\agentgongztai\hud-m2-live\Agent HUD.exe`  
隔离数据：`E:\agentgongztai\hud-m2-live-data`  
M1 live 仍在跑：`E:\agentgongztai\hud-m1-live\Agent HUD.exe`  
未改 `E:\agentgongztai\hud`，未改 Cursor Hook / Codex MCP。启动 M2 时设置了 `AGENTHUD_LEAVE_CLIENTS=1`，避免 launch check 改客户端插件。

## 步骤与结果

1. 隔离目录写入 `settings.agentMessages=true`。M2 HUD 起来后 `host_tools` 列出消息工具。
2. `custom_agents` `import`：`custom-demo` 状态 `imported`，没有启动进程。
3. `approve`：状态 `approved`。
4. `enable`：状态 `enabled`。真实进程 `agent-hud-adapter-demo.exe` pid 10300。
5. `list_sessions` 出现 `client=custom-demo`、`id=demo-1`、标题 `Demo session`。
6. Codex 会话 `01a2a8a8-3b98-7e31-8d33-3d6a11414bd3` 调用 `send_message`，`to=demo-1`，`require_reply=true`。返回 `delivered: true`。没有手写回执。
7. 日志 `messaging/messages.json`：
   - `m-81942c0cf42e`：codex → custom-demo / demo-1，`state=queued`，`asked=true`，`repliedBy=m-1016cbd0d12c`
   - `m-1016cbd0d12c`：custom-demo / demo-1 → 同一 Codex 会话，`replyTo=m-81942c0cf42e`，`state=queued`，原因 `Woke the thread in the Codex app`

回信由演示适配器进程发出，宿主按 `replyTo` 记入日志。回信投递唤醒了该 Codex 线程，这是真实投递结果，不是测试替身。

核对后已停止 M2 HUD。Cursor `hooks.json` 仍指向 `hud-m1-live`。Codex `mcp_servers.agent-hud` 仍指向 `hud-m1-live\Agent HUD.exe`。
