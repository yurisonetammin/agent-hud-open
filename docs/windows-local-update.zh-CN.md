# Windows 本地重编译与 Agent 路径

在 Windows 主工作区或已包含本脚本的关联工作区执行一次 `pnpm run windows:live enable`。开关保存在仓库的 Git 本地配置，各工作区共享。之后运行 `pnpm run build:windows` 或 `pnpm run build:windows --debug`。沿用现有 Rust、Bun、pnpm 和 Tauri 构建环境。不会发版、更新安装注册表或更改其他电脑。

## 切换过程

1. 桌面构建成功后，将桌面程序、引擎、MCP、ACP 和 WebView2 加载器暂存到主工作区的 `bin/m1-live` 下。对比 SHA-256，在临时用户目录运行钩子和 MCP 握手测试。隔离测试不向真实会话投递。
2. 只处理已经配置的 HUD 启动路径，包含现有 MCP 命令和可识别的 HUD 钩子。兼容旧的两段式客户端参数。保留启停、权限、第三方工具和其他设置。跳过反重力。配置备份位于 `%USERPROFILE%\.agenthud\backups\windows-live`，其中可能有凭据，不要上传。
3. 仅允许替换本地目标目录的桌面实例。保留现有 stdio 中继及 Agent 进程。按文件备份变化部分到 `.previous-<批次>`，核对安装后的文件，启动桌面并通过本地通道查询 Agent 目录。切换失败时尝试恢复文件和原桌面。配置有并发编辑时保留外部更改，按错误提示核对备份。
4. 以后请使用指向主工作区 `bin\m1-live\Agent HUD.exe` 的本地编译版快捷方式。另一个安装版可能重新登记它自己的路径。已经启动的客户端可能缓存旧的 MCP 列表，重连对应服务或重启该客户端后再验证。路径一致不保证客户端具备空闲唤醒或自动回复能力。

## 命令

- `pnpm run windows:live check` 检查固定入口是否存在、已识别的绑定是否一致。不会启动客户端。
- `pnpm run windows:live bind` 将现有配置重新指向已部署的入口。
- `pnpm run windows:live deploy debug` 手动部署同一次构建的完整调试产物。正式构建用 `release`。沿用构建时的目标目录和工具链变量，避免混用其他构建生成的资源。
- `pnpm run windows:live disable` 关闭之后的自动切换。一次性跳过可在该次构建环境中设置 `AGENTHUD_SKIP_LIVE=1`。

CI、仅引擎、打包安装程序、打印计划、原始 Cargo 命令和未包含本脚本的旧分支不触发切换。不要并发向同一目标目录编译。自动部署失败会返回非零退出码。遇到锁冲突应先确认是否另有部署运行。
