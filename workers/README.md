# mirror-download-platform (Cloudflare Workers)

镜像下载加速平台后端，基于 Cloudflare Workers + Hono 框架，提供软件目录查询、代理下载、换源指南三类 API。

## 目录结构

```
workers/
├── src/
│   ├── index.ts          # 应用入口：Hono 实例、CORS、路由挂载
│   ├── types.ts          # 共享类型定义（SoftwareEntry / GuideEntry / Env）
│   └── routes/
│       ├── catalog.ts    # GET /api/catalog、GET /api/catalog/:id
│       ├── download.ts   # GET /download/:softwareId
│       ├── guide.ts      # GET /api/guide/:manager
│       └── health.ts     # GET /api/health
├── wrangler.toml         # Wrangler 配置（KV 绑定、环境变量、兼容日期）
├── tsconfig.json         # TypeScript 配置（ES2022、workers-types）
└── package.json
```

## API 路由一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| GET | `/api/catalog` | 获取软件目录，支持 `?category=` 与 `?q=` |
| GET | `/api/catalog/:id` | 获取指定软件详情 |
| GET | `/api/guide/:manager` | 获取包管理器换源指南 |
| GET | `/download/:softwareId` | 流式代理下载 |

> 当前为骨架阶段，路由处理函数返回占位响应，具体逻辑在后续任务中实现。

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

在 `wrangler.toml` 的 `[vars]` 中设置 `UPSTREAM_API`，或在 Cloudflare Dashboard 配置生产环境变量。未配置时回退到 `shared/catalog.json` 内置目录。

### 4. 本地开发

```powershell
npm run dev
```

默认监听 `http://localhost:8787`。

### 5. 生成类型

```powershell
npm run types
```

生成 `worker-configuration.d.ts`，包含 `Env` 绑定的类型声明。

### 6. 部署

```powershell
npm run deploy
```

## 技术栈

- 运行时：Cloudflare Workers
- Web 框架：[Hono](https://hono.dev/)
- 语言：TypeScript（ES2022）
- 缓存：Cloudflare KV（`CATALOG_CACHE`）
- 构建/部署：Wrangler v4
