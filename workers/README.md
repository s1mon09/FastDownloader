# mirror-download-platform (Cloudflare Workers)

镜像下载加速平台后端，基于 Cloudflare Workers + Hono，提供软件目录查询、代理下载、换源指南与下载统计四类 API。

## 目录结构

```
workers/
├── src/
│   ├── index.ts          # 应用入口：Hono 实例、CORS、安全响应头、路由挂载、Cron
│   ├── version.ts        # 版本号单一数据源（根路由与健康检查共用）
│   ├── types.ts          # 共享类型定义（SoftwareEntry / GuideEntry / Env）
│   ├── sync.ts           # 版本同步器（GitHub Releases / JSON API / 静态）
│   ├── statsStore.ts     # 下载统计存储（单 key 聚合，含旧数据自愈迁移）
│   ├── data/
│   │   ├── catalog.json  # 内置软件目录（未配置上游时的兜底数据）
│   │   └── guides.json   # 换源指南数据
│   └── routes/
│       ├── catalog.ts    # /api/catalog、/api/catalog/:id、/api/catalog/:id/versions
│       ├── download.ts   # /download/:softwareId 流式代理下载
│       ├── guide.ts      # /api/guide(s)
│       ├── health.ts     # /api/health
│       ├── stats.ts      # /api/stats
│       └── sync.ts       # /api/sync
├── test/routes.spec.ts   # 路由单元测试（vitest）
├── scripts/test-local.mjs# 本地冒烟测试（需先启动 wrangler dev）
├── vitest.config.mts     # 单元测试配置
├── wrangler.toml         # Wrangler 配置（KV 绑定、限流绑定、环境变量、Cron）
├── tsconfig.json         # TypeScript 配置（ES2022、workers-types）
└── package.json
```

## API 路由一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/` | 服务信息与端点清单 |
| GET | `/api/health` | 健康检查（状态、版本、原始条目数 `catalogCount`、公开可见数 `visibleCatalogCount`） |
| GET | `/api/catalog` | 获取软件目录，支持 `?category=` 与 `?q=` |
| GET | `/api/catalog/:id` | 获取指定软件详情 |
| GET | `/api/catalog/:id/versions` | 历史版本列表（最多 10 个） |
| GET | `/api/guides` | 换源指南列表 |
| GET | `/api/guide/:manager` | 获取包管理器换源指南（大小写不敏感） |
| GET | `/api/guide/:manager/commands` | 仅返回换源命令数组 |
| GET | `/api/stats` | 全局下载统计 |
| GET | `/api/stats/:id` | 指定软件下载统计 |
| GET | `/api/stats/top/ranked` | 下载量排行 Top 10 |
| GET | `/api/sync` | 同步状态查询 |
| POST | `/api/sync` | 触发全量同步（需 `Authorization: Bearer <SYNC_TOKEN>`） |
| POST | `/api/sync/:id` | 触发单个软件同步（同上鉴权） |
| GET | `/download/:softwareId` | 流式代理下载，支持 `?platform=` 与 Range 请求 |

## 开发流程

### 1. 安装依赖

```powershell
npm install
```

### 2. 配置 KV 命名空间

首次部署前需创建 KV 命名空间，并将返回的 `id` 填入 `wrangler.toml`：

```powershell
npx wrangler kv namespace create CATALOG_CACHE
```

本地开发无需真实 KV，`wrangler dev` 会自动使用本地存储。

### 3. 配置上游 API（可选）

在 `wrangler.toml` 的 `[vars]` 中设置 `UPSTREAM_API`，或在 Cloudflare Dashboard 配置生产环境变量。
未配置时回退到内置目录 `src/data/catalog.json`。

CORS 白名单通过 `[vars]` 中的 `ALLOWED_ORIGINS`（逗号分隔）覆盖，留空时使用代码内置的默认值。

### 4. 本地开发

```powershell
npm run dev
```

默认监听 `http://localhost:8787`。

### 5. 测试

单元测试无需启动 workerd，直接以内存 mock 的绑定驱动路由：

```powershell
npm test          # 单次运行
npm run test:watch
npm run typecheck # tsc --noEmit
```

端到端冒烟测试需先启动 `npm run dev`，再对运行中的实例发起真实请求：

```powershell
node scripts/test-local.mjs http://127.0.0.1:8787
```

### 6. 生成类型

```powershell
npm run types
```

生成 `worker-configuration.d.ts`，包含 `Env` 绑定的类型声明。

### 7. 部署

```powershell
npm run deploy
```

部署前请配置密钥：

```powershell
npx wrangler secret put SYNC_TOKEN      # 手动同步接口鉴权
npx wrangler secret put GITHUB_TOKEN    # 可选，提升 GitHub API 速率限制
```

## 技术栈

- 运行时：Cloudflare Workers
- Web 框架：[Hono](https://hono.dev/)
- 语言：TypeScript（ES2022）
- 缓存：Cloudflare KV（`CATALOG_CACHE`）
- 限流：原生 RateLimit binding（`DOWNLOAD_RATE_LIMIT`）
- 定时任务：Cron Trigger（默认每天 03:00 UTC 自动同步版本）
- 测试：Vitest
- 构建/部署：Wrangler v4
