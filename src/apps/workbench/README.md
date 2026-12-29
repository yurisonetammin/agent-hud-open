# @agent-hud/workbench

Agent HUD 浏览器工作台使用 React、TypeScript 和 Vite。默认只读。仅在本机开发宿主上显式授权后，才可向单个已打开的 Codex Desktop 会话排队发送文本。模拟页面始终只读。

本机开发宿主已接入 10 条基础读取路由。启用发送后另有 1 条提交、2 条操作回执路由。仍需实现桌面内置宿主、跨启动回执恢复、其他客户端发送、审批与暂存。局域网和远程设备配对另行排期。

## 连接本机 HUD

先启动正式数据模式的桌面 HUD。开发宿主通过引擎的 `--app-channel` 读取现有 HUD 的快照、目录与会话详情。它只监听 `127.0.0.1` 的临时 HTTPS 端口，启动 15 分钟后关闭。每次启动只授权一个目录，子目录单独计算。默认隐藏会话标题和历史正文。使用 `--history` 后，获准的浏览器能看到项目内会话标题及最近 100 条记录中的用户和助手文本，可能包含敏感内容。工具调用、工具结果、系统消息和开发者消息不参与投影。未读完的历史标为部分可用。

使用专用开发证书。服务端证书应受测试浏览器信任，且包含 IP 地址 `127.0.0.1`。通过 `--client` 指定该浏览器专用的自签名客户端公钥证书，浏览器单独保管对应私钥。服务端要求双向 TLS 并核对客户端证书指纹。勿将证书私钥放进仓库或关闭证书验证。

```powershell
$env:AGENTHUD_DATA_DIR = "$HOME\.agenthud\data"
pnpm --filter @agent-hud/workbench dev:local --project "E:\work\project" --engine "E:\tools\agent-hud-engine.exe" --cert "E:\certs\server.pem" --key "E:\certs\server.key" --client "E:\certs\client.pem"
```

在指定浏览器打开终端输出的地址。按 Ctrl+C 结束服务。开发构建使用单独的 `host/dist`，与模拟构建隔离。

| GET 路由（前缀 `/api/workbench/v1`） | 数据范围 |
|---|---|
| `/me`、`/projects`、`/sessions`、`/sessions/{sessionKey}` | 临时授权、项目和会话摘要。重复的原生会话 ID 不能安全定位，直接忽略 |
| `/sessions/{sessionKey}/history` | 仅显式授权后读取，返回前再次核对项目、来源、客户端和会话 |
| `/exchanges` | 需同时指定 `--history --exchanges`，并在桌面开启 HUD 工具和 Agent 消息。仅返回双方均在授权项目内的往来时间、状态、是否请求回复和回复关联。日志不保存正文。可用 `sessionKey` 过滤。跨项目的关联键会移除 |
| `/agents`、`/agents/{agentKey}/capabilities`、`/agents/{agentKey}/health` | 目录返回本机已知客户端及当前项目的会话数。静态能力来自目录，缺少心跳时健康为未知，不能据此判断在线或自动领取 |
| `/events` | 每 4 秒比较快照，只发送修订标识与需重读的资源名。没有持久事件回放 |

未接入的 GET 操作返回 501，未开启的写操作返回 405。测试命令 `test:local` 会在内存中生成一次性证书，默认仅读取指定项目的真实会话，不输出正文。需要 Node.js 26、OpenSSL 和已启动的 HUD。可设置 `OPENSSL` 指定程序路径。

```powershell
$env:HUD_WORKBENCH_PROJECT = "E:\work\project"
$env:AGENTHUD_ENGINE = "E:\tools\agent-hud-engine.exe"
$env:HUD_WORKBENCH_BROWSER = "1"
$env:PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
pnpm --filter @agent-hud/workbench test:local
```

## 本机单会话发送

仅在信任当前操作系统用户下的进程和 HUD 数据目录时使用。为上面的 `dev:local` 命令追加 `--history --send-codex <Codex Desktop 会话 UUID>`。该浏览器将能读取项目内其他可见会话的历史，并能向指定会话提交文本。此授权允许 Codex 按原有权限执行任务。勿向不可信浏览器授权。

- 宿主向 `AGENTHUD_DATA_DIR/workbench-grants` 写入以随机凭证摘要命名的短期授权，凭证本身仅在宿主内存和桌面 IPC 内使用。按 Ctrl+C 会移除授权。也可删除该次授权文件以阻止后续发送。桌面最长接受 15 分钟。关闭服务不会撤回已入队的消息。
- `POST /sessions/{sessionKey}/messages` 只接受文本，最多 8192 个 UTF-8 字节。使用同源请求、客户端证书、CSRF、强版本匹配和 UUID 幂等键。每次授权最多 50 个操作。浏览器只能排队，不支持抢占、插话、改模型或改权限。
- `GET /operations` 和 `GET /operations/{operationId}` 只列本次授权下仍可见的操作。每轮至多核对一条未决回执。发送结果不明时先查操作记录，勿自动重发。操作索引随宿主关闭而消失。已排队、已领取、已开始和实际回答分开展示。
- 真实浏览器验证用 `HUD_WORKBENCH_BROWSER=1`。可用 `HUD_WORKBENCH_TEST_INBOX=trae-cn` 或 `workbuddy` 断言对应项目的桌面唤醒配置。仅当另设 `HUD_WORKBENCH_TEST_SEND=1` 和 `HUD_WORKBENCH_TEST_CODEX=<目标会话 UUID>` 时，浏览器测试才会实际发送一条带时间标记的消息。

## 启动

开发和预览都只绑定 `127.0.0.1`。

| 命令 | 地址 | 数据源 |
| --- | --- | --- |
| `pnpm --filter @agent-hud/workbench dev:mock` | <http://127.0.0.1:1431> | 内存模拟数据（演示入口，页面带「模拟数据」标记） |
| `pnpm --filter @agent-hud/workbench dev:http-mock` | 构建后打印 `http://127.0.0.1:<端口>`（随机空闲端口） | 宿主构建 + 本机回环模拟服务（HTTP + SSE） |
| `pnpm --filter @agent-hud/workbench dev` | <http://127.0.0.1:1430> | 同源 HTTP（需要宿主提供 `/api/workbench/v1`；没有则清晰报错，不会回退到模拟数据） |
| `pnpm --filter @agent-hud/workbench build` | 产物在 `dist/` | 宿主构建（不含任何模拟数据） |
| `pnpm --filter @agent-hud/workbench build:mock` | 产物在 `dist/` | 演示构建 |
| `pnpm --filter @agent-hud/workbench preview` / `preview:mock` | <http://127.0.0.1:1430> / <http://127.0.0.1:1431> | 预览 `dist/`（先运行对应的 `build`） |

同一套界面通过 `WorkbenchApi` 接口接两种数据源：同源 HTTP 客户端（`src/api/http.ts`）和内存模拟（`src/mock/`）。模拟代码只经由 `--mode mock` 的虚拟模块进入构建，宿主构建的产物里不含模拟数据（浏览器测试会检查）。

## 检查

```sh
pnpm install --frozen-lockfile
pnpm --filter @agent-hud/protocol typecheck
pnpm --filter @agent-hud/workbench check:contract   # OpenAPI ↔ 类型 ↔ 基线 的漂移检查
pnpm --filter @agent-hud/workbench typecheck
pnpm --filter @agent-hud/workbench test             # Node 内置测试运行器，94 项
pnpm --filter @agent-hud/workbench build
pnpm --filter @agent-hud/workbench test:browser     # Playwright，真实浏览器，26 项
node src/tooling/check-package-boundary.mjs
node src/tooling/check-file-size.mjs
pnpm --filter @agent-hud/workbench exec prettier --check src test contract "host/*.ts" vite.config.ts
git diff --check
```

契约改动后重新生成类型：`pnpm --filter @agent-hud/workbench generate:contract`。

浏览器测试不下载浏览器：使用本机已安装的 Chrome 或 Edge，或由 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指定可执行文件。截图写入 `test-results/shots/`（已被 git 忽略）。

## 目录

- `contract/` — OpenAPI 契约的校验、类型生成、基线兼容与示例检查。
- `src/api/` — 只读客户端：请求路径、错误语义、事件流、应答结构校验。
- `src/state/` — 状态：启动、选择、分页、通知去重、重连与重新同步、撤权清空。
- `src/text/` — 中英文案、状态语义、逐字纯文本渲染、相对时间。
- `src/ui/` 包含三栏外壳、项目与 Agent 列表、正文、按授权显示的发送区和右侧五个标签页。
- `src/mock/` — 合成数据、内存数据源、回环 HTTP 模拟服务。

## 约定

- 正文逐字渲染：不解析 Markdown，不输出 HTML，不加载图片；只有绝对 http(s) 地址原样做成链接（文字即地址），`javascript:`、`file:`、`data:` 保持为文本。
- 能力只来自宿主：未列出的能力按不可用处理；安装、在线、握手成功都不代表能收发。
- 回执是宿主对一次投递的记录，不是模型回复；只有 `replyTo` 指向某条消息的消息才算它的回信。
- 浏览器一律用 `sessionKey` 请求；原生 ID、适配器实例只用于辨认，不同实例可以相同。
- 401/403 出现在任何读取上都立即结束访问并清空已读内容；宿主撤回授权（`revoked`）同样清空；宿主不可达时保留已读内容并提示。

## 宿主应答出错时

所有请求都是同源 GET，`redirect: "error"`，包括事件流。事件流用 fetch 逐段读取而不是 `EventSource`，因为 `EventSource` 会跟随重定向，把别的服务器的通知当成宿主的。

| 宿主的应答 | 页面的表现 |
| --- | --- |
| 401/403，正文是 `null`、空或 HTML（启动时或已加载后） | 立即结束访问：已读内容、详情全部清空，迟到的应答和已在途的通知不会让内容重新出现，之后不再发任何请求 |
| 探测 `/me`（事件流断开后）得到 401/403 | 同上 |
| 仅 `/events` 返回 401 或 403，`/me` 仍可读取 | 立即清空页面，停止重试和轮询。旧连接不能再触发刷新 |
| 重连时 `/me` 的设备、权限或项目范围改变 | 先清空选中项、历史与缓存，再按新授权加载。项目列表仅显示授权项目 |
| 重连时 `/me` 返回 200 但结构错误 | 清空旧授权和已读内容，提示数据格式错误，允许手动重试 |
| 事件流的媒体类型错误 | 忽略正文，按断线处理。仅接受 `text/event-stream`，允许大小写差异和字符集参数 |
| 任一 GET 或 `/events` 被重定向到别的地址 | 不跟随；另一个地址收不到请求；不回退到演示数据；已读内容保留并在该部分提示失败 |
| 200 但正文是 `null` 或结构与规范不符 | 该部分显示「宿主返回的数据与约定的格式不符」并带位置（如 `$.items[0].text`）和重试；不崩溃，其他部分照常，不显示别的会话的旧内容 |

表中故障注入用例目前使用 HTTP 模拟服务。真实桌面联调范围以 `host/live-check.ts` 为准。
