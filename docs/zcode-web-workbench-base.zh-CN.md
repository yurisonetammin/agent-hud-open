# ZCode 任务书 · M3 本机 Web 工作台基础

## 交付目标

在 Windows 的普通浏览器里启动独立工作台。打开后可以找到项目，切换 Agent 和会话，阅读历史，追踪消息和回信，辨认待处理和失败原因。即使没有正在运行的 HUD 或任何已安装的 Agent，演示模式也能完整走通。本期交付前端、只读协议与可替换的数据源，供宿主随后联调。真实发信、审批执行、设备配对和 LAN 另行验收。

依据 [总任务书](windows-workbench-plan.zh-CN.md) 第 3、4、5、7、8.4 节及 [OpenAPI](windows-workbench.openapi.json)。本任务对应 M3 的第一部分，不能勾选 M1、M2、M3 全部完成或 W01–W12 已对齐。

## 协作边界

- 当前主工作区在修复 M1，请在独立分支和干净目录开发。先用 git status、git worktree list 确认位置。若身处主工作区，且目标分支和目录都不存在，从本地 HEAD 执行 `git worktree add -b feat/zcode-workbench-base ../hud-web-zcode HEAD`。先读完本任务书，未提交的任务说明不会自动进入新目录。已有专用目录时检查归属再复用。不要清空、覆盖、暂存他人的改动或强制切换分支。
- 主改 `src/apps/workbench/`，协议改 `src/packages/protocol/src/workbench.ts` 和该包 package.json 的子路径导出，补充 OpenAPI、文档和本应用的测试。仅在需要时更新 pnpm-lock.yaml，检查无无关升级。根 pnpm-workspace.yaml 已覆盖 src/apps/*。不改共享 locales、桌面入口、Rust、MCP、真实用户配置、数据目录、发布脚本及现有进度账本。
- 参考 src/apps/desktop 的 Vite、TS 配置与 catalog 依赖。复用 @agent-hud/ui 中经核实可在普通浏览器使用的组件与样式，独立 React 入口。不得依赖 Tauri、Node 文件系统、私有数据库、engine-client 或桌面全局对象。浏览器产物单独放 dist，开发和预览均仅绑定 127.0.0.1。禁止提交构建产物、用户消息和身份信息。

## 按顺序实现

### 1. 先锁定契约

1. 读取规范实际的 servers、paths、参数、枚举和分页结构。保留原有 24 个操作及兼容性，在 /api/workbench/v1 下补充 GET /agents、GET /agents/{agentKey}/capabilities、GET /agents/{agentKey}/health。沿用已有项目参数、权限与错误格式。记录这三项仍待宿主实现。对原有对象只做可选增量，保留 operationId。给出生成类型和检查漂移的可重复命令，生成文件不得手改。
2. 能力覆盖发现、历史、Agent 发件/收件/回信、用户发送、新建、轮末、空闲、追加、中断、审批、文件、Web 与手机。区分未知、不可用、需授权、等待轮末和仅限本机桌面唤醒，显示原因、证据时间和版本。不能从安装、在线、挂钩或 MCP 握手推断可收发。未授权项目不能返回数据。未知键安全降级。Agent 列表来自宿主而非页面硬编码，反重力不纳入本次收发目标。
3. 将 API 访问封装为类型化只读接口，提供同源 HTTP 与内存模拟两套实现。分离项目、适配器实例、原生会话、引擎和宿主 sessionKey。只使用不透明键请求资源。区分 operationId、messageId、replyTo 和轮次，回执与模型正文分开。按规范映射字段，不能依赖示例中的固定 ID。

### 2. 实现可直接运行的页面

- 桌面左侧项目树和 Agent 筛选，展示无会话 Agent、状态和时间。中间会话标题与历史，支持分页上翻保持位置、定位最新、复制纯文本。右侧显示操作、往来、待审批和未送达，列表选择定位到相关项目和会话。无合法关联的回执独立展示。窄屏改用列表、会话和详情抽屉，返回保留位置。保留键盘焦点、可见焦点、可读对比度、中文和英文文案。
- 演示入口明确显示“模拟数据”，通过独立启动脚本进入，绝不连接宿主。提供 Cursor Agent、Codex、ZCode、WorkBuddy、OpenCode、一个无会话示例和一个未知外部适配器。用合成数据展示同名项目、不同实例同原生 ID、等待轮末、空闲受限、回信链、拒绝和过期。模型回复只来自历史或明确 replyTo。输入、批准、取消、重投等写操作禁用并解释原因。
- HTTP 入口只请求同源相对地址，先确认 /me 和授权范围，随后按需读取项目、Agent、会话、历史、操作、往来、请求和未送达。服务离线、路由未实现或 401/403 时显示对应状态，不能回退为演示成功。禁止任意代理、透传令牌、路径或环境变量。撤权后清除内存和界面数据，禁止本地保存消息、密钥或静默重放。
- 按规范接入 /events。模拟重复、乱序、断开、游标失效和重连，按事件身份去重，失效时刷新已授权快照。切换项目和会话时取消旧加载及订阅，延迟响应不能覆盖新页面。服务端不支持续传时明确重新同步。渲染纯文本，阻止脚本、原始 HTML、远程图片和 file 链接。

### 3. 验收和交接

应用包命名为 @agent-hud/workbench。提供以下脚本，使用仓库指定 pnpm 版本，写入该应用 README。首轮新增依赖需在独立目录更新锁文件，以下为干净复验。

```powershell
pnpm install --frozen-lockfile
pnpm --filter @agent-hud/protocol typecheck
pnpm --filter @agent-hud/workbench check:contract
pnpm --filter @agent-hud/workbench typecheck
pnpm --filter @agent-hud/workbench test
pnpm --filter @agent-hud/workbench build
node src/tooling/check-package-boundary.mjs
node src/tooling/check-file-size.mjs
git diff --check
pnpm --filter @agent-hud/workbench dev:mock
```

| 验收场景 | 通过条件 |
|---|---|
| 协议与适配 | 校验全部引用、操作唯一性、旧接口兼容和示例，增加未知 Agent 只改模拟数据，页面可读，能力默认关闭 |
| 路由隔离 | 两实例同原生 ID 不串话，先选慢 A 再选快 B，迟到结果和事件无法污染 B |
| 状态语义 | 排队、已领取、模型输出、明确回信、失败和过期分开，重复事件不新增行，断线重连无重复请求执行 |
| 权限与渲染 | 401、403、离线、空项目、分页、错误重试可复现，撤权清空，恶意文本不执行、不发外部请求，浏览器无业务写请求 |
| 实际浏览器 | 1440×900 与 390×844 各走一遍项目切换、阅读历史、查看回信和未送达，无横向溢出、控制台异常或 Tauri 依赖 |

提交改动清单、启动地址、测试数字、浏览器截图路径、失败日志摘要、尚缺的宿主接口和联调步骤。截图仅含模拟数据。把模拟验收、HTTP 模拟服务验收和真实宿主验收分栏，未运行标记未验证。不要合并、发布、替换本机 HUD 或向真实 Agent 发消息。
