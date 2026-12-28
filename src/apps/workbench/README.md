# @agent-hud/workbench

Agent HUD 的浏览器工作台（Windows M3 第一阶段）。一个独立的 React + TypeScript + Vite 应用，**只读**：读取项目、会话、历史、系统回执、往来、待审批与未送达消息，以及宿主对每个 Agent 的能力判断。所有写操作（发送、追加、中断、审批、重投、取消、新建）都保持禁用，并在界面上说明原因。

本阶段不代表 M3 整体验收：宿主侧尚未实现 `/api/workbench/v1` 的任何路由（包括本次新增的三条只读路由），真实宿主联调尚未进行。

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
pnpm --filter @agent-hud/workbench test             # Node 内置测试运行器，87 项
pnpm --filter @agent-hud/workbench build
pnpm --filter @agent-hud/workbench test:browser     # Playwright，真实浏览器，26 项
node src/tooling/check-package-boundary.mjs
node src/tooling/check-file-size.mjs
pnpm --filter @agent-hud/workbench exec prettier --check src test contract vite.config.ts
git diff --check
```

契约改动后重新生成类型：`pnpm --filter @agent-hud/workbench generate:contract`。

浏览器测试不下载浏览器：使用本机已安装的 Chrome 或 Edge，或由 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指定可执行文件。截图写入 `test-results/shots/`（已被 git 忽略）。

## 目录

- `contract/` — OpenAPI 契约的校验、类型生成、基线兼容与示例检查。
- `src/api/` — 只读客户端：请求路径、错误语义、事件流、应答结构校验。
- `src/state/` — 状态：启动、选择、分页、通知去重、重连与重新同步、撤权清空。
- `src/text/` — 中英文案、状态语义、逐字纯文本渲染、相对时间。
- `src/ui/` — 页面：三栏外壳（窄屏单面板切换）、项目与 Agent 列表、正文、只读写入区、右侧五个标签页。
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

尚未覆盖：真实宿主上的这些情形（宿主还没有实现 `/api/workbench/v1` 的任何路由）。
