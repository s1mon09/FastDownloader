# 镜像下载加速平台

面向国内开发者的镜像下载加速平台。聚合主流编程语言、浏览器、编辑器与开发工具的官方源与国内镜像源，
通过 Cloudflare Workers 全球边缘网络提供**软件目录查询**、**代理下载加速**与**一键换源指南**，
帮助开发者绕开访问缓慢的官方源。

提供三种使用形态：**Web 站点**（PWA，可安装）、**桌面客户端**（Windows）、以及供第三方集成的 **HTTP API**。

## 项目结构

本仓库为 monorepo，四部分各自独立构建、独立部署：

| 目录 | 说明 | 技术栈 |
| --- | --- | --- |
| [`workers/`](workers/) | 后端 API 与下载代理 | Cloudflare Workers · Hono · TypeScript · KV · RateLimit · Cron |
| [`web/`](web/) | Web 前端（可安装 PWA） | React 19 · React Router 7 · Vite · TypeScript |
| [`desktop/`](desktop/) | Windows 桌面客户端 | .NET 8 · WPF · CommunityToolkit.Mvvm |
| [`shared/`](shared/) | 目录与指南的字段结构参考副本，供前后端对齐数据结构 | JSON · TypeScript |
| [`scripts/`](scripts/) | 数据维护脚本（批量补充多平台下载 URL 与版本同步配置） | Node.js |

> 后端运行时实际读取的是 `workers/src/data/catalog.json` 与 `guides.json`；
> `shared/` 下为同结构的参考副本，修改字段时请两边保持一致。

## 快速开始

**环境要求**：Node.js ≥ 18.17（含 npm）。桌面客户端额外需要 .NET 8 SDK，且仅支持 Windows。

```powershell
# 1. 安装依赖（后端与前端各自独立）
npm --prefix workers install
npm --prefix web install

# 2. 启动后端（http://localhost:8787）
npm run dev:worker

# 3. 另开一个终端启动前端（http://localhost:5173）
npm run dev:web
```

前端开发服务器会把 `/api` 与 `/download` 代理到 `http://localhost:8787`，因此本地无需处理跨域。

桌面客户端默认连接线上 API，可指向本地后端：

```powershell
dotnet run --project desktop
# 指向本地：$env:UPSTREAM_API="http://localhost:8787"; dotnet run --project desktop
```

## 根目录脚本

| 命令 | 说明 |
| --- | --- |
| `npm run dev:worker` | 启动后端本地开发服务器（wrangler dev） |
| `npm run dev:web` | 启动前端 Vite 开发服务器 |
| `npm run build:web` | 前端类型检查 + 生产构建 |
| `npm run deploy:worker` | 部署后端到 Cloudflare Workers |
| `npm run typecheck:worker` | 后端类型检查 |
| `npm run typecheck:web` | 前端类型检查（等价于构建） |
| `npm test` | 后端路由单元测试 |

## API 一览

本地地址 `http://localhost:8787`，生产地址 `https://api.kodao.site`。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/` | 服务信息与端点清单 |
| GET | `/api/health` | 健康检查（状态、版本、目录条目数） |
| GET | `/api/catalog` | 软件目录，支持 `?category=` 与 `?q=`（多关键词 AND、别名、相关度排序） |
| GET | `/api/catalog/:id` | 单个软件详情 |
| GET | `/api/catalog/:id/versions` | 历史版本列表（最多 10 个） |
| GET | `/api/guides` | 换源指南列表 |
| GET | `/api/guide/:manager` | 指定包管理器的完整换源配置（大小写不敏感） |
| GET | `/api/guide/:manager/commands` | 仅返回换源命令数组 |
| GET | `/api/stats` | 全局下载统计 |
| GET | `/api/stats/:id` | 指定软件下载统计 |
| GET | `/api/stats/top/ranked` | 下载量排行 Top 10 |
| GET | `/api/sync` | 同步状态查询 |
| POST | `/api/sync` | 触发全量同步（需 `Authorization: Bearer <SYNC_TOKEN>`） |
| POST | `/api/sync/:id` | 触发单个软件同步（同上鉴权） |
| GET | `/download/:softwareId` | 流式代理下载，支持 `?platform=windows\|macos\|linux` 与 HTTP Range |

## 部署

### 后端（Cloudflare Workers）

首次部署需创建 KV 命名空间，并把返回的 `id` 填入 [`workers/wrangler.toml`](workers/wrangler.toml)：

```powershell
npx wrangler kv namespace create CATALOG_CACHE
npx wrangler secret put SYNC_TOKEN      # 手动同步接口的鉴权令牌
npx wrangler secret put GITHUB_TOKEN    # 可选：提升 GitHub Releases 抓取速率限制
npm run deploy:worker
```

`workers/wrangler.toml` 中的 Cron Trigger 默认每天 03:00 UTC（北京时间 11:00）自动同步所有可同步软件。

### 前端（Cloudflare Pages）

构建命令 `npm run build`（工作目录 `web/`），产物目录 `dist/`。
生产环境的后端地址由 [`web/.env.production`](web/.env.production) 的 `VITE_API_BASE` 指定。

## 测试与质量检查

```powershell
npm test                    # 后端路由单元测试（vitest，无需启动 workerd）
npm run typecheck:worker    # 后端类型检查
npm run build:web           # 前端类型检查 + 构建
```

后端测试通过 `worker.fetch(request, env, ctx)` 直接驱动 Hono 应用，KV 等绑定以内存 mock 提供，
覆盖目录 / 指南 / 统计 / 同步鉴权 / CORS / 安全响应头等路由行为。

## 环境变量

| 位置 | 变量 | 说明 |
| --- | --- | --- |
| `workers/wrangler.toml` `[vars]` | `UPSTREAM_API` | 上游目录 API，留空时使用内置 `catalog.json` |
| `workers/wrangler.toml` `[vars]` | `ALLOWED_ORIGINS` | CORS 白名单（逗号分隔），留空时使用内置默认值 |
| Wrangler secret | `SYNC_TOKEN` | 手动触发 `/api/sync` 的 Bearer token |
| Wrangler secret | `GITHUB_TOKEN` | 可选，GitHub API token，提升抓取速率限制 |
| KV 绑定 | `CATALOG_CACHE` | 目录与统计缓存 |
| RateLimit 绑定 | `DOWNLOAD_RATE_LIMIT` | 下载接口限流（每 IP 每分钟 60 次） |
| `web/.env.production` | `VITE_API_BASE` | 前端使用的后端地址 |
| 系统环境变量 | `UPSTREAM_API` | 桌面客户端覆盖后端地址（仅允许 HTTPS 或 localhost） |

## 数据维护

`scripts/enrich-catalog.mjs` 用于批量为目录条目补充 `platformUrls`（多平台下载 URL 模板）与
`versionSync`（版本自动同步源配置）：

```powershell
node scripts/enrich-catalog.mjs
```

## 版本

各端版本号统一为 **1.3.0**。后端运行时版本由单一数据源
[`workers/src/version.ts`](workers/src/version.ts) 提供，桌面的版本号读取程序集元数据，
发版时请同步更新各 `package.json` 与 `MirrorDownloadClient.csproj`。

## 许可证

[MIT](LICENSE)