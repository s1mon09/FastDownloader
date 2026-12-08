# 镜像下载加速平台

面向国内开发者的镜像下载加速平台。聚合主流编程语言、浏览器、编辑器与开发工具的官方源与国内镜像源，
通过 Cloudflare Workers 全球边缘网络提供**软件目录查询**与**代理下载加速**，
帮助开发者绕开访问缓慢的官方源。

提供两种使用形态：**Web 站点**（PWA，可安装）、以及供第三方集成的 **HTTP API**。

## 项目结构

本仓库为 monorepo，三部分各自独立构建、独立部署：

| 目录 | 说明 | 技术栈 |
| --- | --- | --- |
| [`workers/`](workers/) | 后端 API 与下载代理 | Cloudflare Workers · Hono · TypeScript · KV · RateLimit · Cron |
| [`web/`](web/) | Web 前端（可安装 PWA） | React 19 · React Router 7 · Vite · TypeScript |
| [`shared/`](shared/) | 目录与镜像源的字段结构参考副本，供前后端对齐数据结构 | JSON · TypeScript |
| [`scripts/`](scripts/) | 数据维护脚本（批量补充多平台下载 URL 与版本同步配置） | Node.js |

> 后端运行时实际读取的是 `workers/src/data/catalog.json` 与 `guides.json`；
> `shared/` 下为同结构的参考副本，修改字段时请两边保持一致。

首页 `web/src/pages/HomePage.tsx` 负责数据编排与交互状态；加载/错误等状态视图、分类侧栏、个人活动区已拆到 `web/src/components/home/`，排序与平台筛选偏好集中在 `web/src/pages/home/preferences.ts`。

## 快速开始

**环境要求**：Node.js ≥ 18.17（含 npm）。

```powershell
# 1. 安装依赖（后端与前端各自独立）
npm --prefix workers install
npm --prefix web install

# 2. 启动后端（http://localhost:8787）
#    该脚本已默认把 http://localhost:5173 与 :4173 加入 CORS 白名单
npm run dev:worker

# 3. 另开一个终端启动前端（http://localhost:5173）
npm run dev:web
```

前端默认直连 `http://localhost:8787`（见 `web/src/api.ts` 的 `API_BASE`），
跨域由后端的 `ALLOWED_ORIGINS` 放行，因此 `npm run dev:worker` 已经内置了本地白名单。
若需要其他来源（例如手机同网段访问），用环境变量覆盖：

```powershell
npm --prefix workers run dev -- --var ALLOWED_ORIGINS:http://localhost:5173,http://192.168.1.10:5173
```

需要完全按 `wrangler.toml` 的原始配置启动（不放行任何本地来源）时用 `npm run dev:worker:strict`。

## 根目录脚本

| 命令 | 说明 |
| --- | --- |
| `npm run dev:worker` | 启动后端本地开发服务器（wrangler dev），默认放行本地前端来源 |
| `npm run dev:worker:strict` | 同上，但不注入 `ALLOWED_ORIGINS`，按 `wrangler.toml` 原样启动 |
| `npm run dev:web` | 启动前端 Vite 开发服务器 |
| `npm run build:web` | 前端类型检查 + 生产构建 |
| `npm run deploy:worker` | 部署后端到 Cloudflare Workers |
| `npm run validate:catalog` | 离线校验目录字段与 shared/worker 双份一致性 |
| `npm run typecheck` | 双端 TypeScript 类型检查 |
| `npm run typecheck:worker` | 后端类型检查 |
| `npm run typecheck:web` | 前端类型检查（`tsc --noEmit`） |
| `npm test` | 双端单元与交互测试 |
| `npm run check` | 目录校验 + 双端类型检查 + 双端测试 |

## API 一览

本地地址 `http://localhost:8787`，生产地址 `https://api.kodao.site`。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/` | 服务信息与端点清单 |
| GET | `/api/health` | 健康检查（状态、版本、原始目录条目数 `catalogCount`、公开可见数 `visibleCatalogCount`） |
| GET | `/api/catalog` | 软件目录，支持 `?category=` 与 `?q=`（多关键词 AND、别名、相关度排序） |
| GET | `/api/catalog/:id` | 单个软件详情 |
| GET | `/api/catalog/:id/versions` | 历史版本列表（最多 10 个） |
| GET | `/api/software/:id` | 面向开发者的稳定元数据（版本、下载地址、校验和、校验状态与端点） |
| GET | `/api/stats` | 全局下载统计 |
| GET | `/api/stats/:id` | 指定软件下载统计 |
| GET | `/api/stats/top/ranked` | 下载量排行 Top 10 |
| GET | `/api/sync` | 同步状态查询 |
| POST | `/api/sync` | 触发全量同步（需 `Authorization: Bearer <SYNC_TOKEN>`） |
| POST | `/api/sync/:id` | 触发单个软件同步（同上鉴权） |
| GET | `/download/:softwareId` | 流式代理下载，支持 `?platform=windows\|macos\|linux` 与 HTTP Range |

`/api/software/:id` 的每个平台对象包含 `commands.curl`、`commands.wget`、`commands.powershell` 和 `commands.verify`。这些命令已填入成品文件名与下载地址，可用于脚本/CI；`commands.verify` 在目录没有官方 SHA-256 时为 `null`，不要把未验证文件直接纳入自动发布流程。

## 部署

### 后端（Cloudflare Workers）

首次部署需创建 KV 命名空间，并把返回的 `id` 填入 [`workers/wrangler.toml`](workers/wrangler.toml)：

```powershell
npx wrangler kv namespace create CATALOG_CACHE
npx wrangler secret put SYNC_TOKEN      # 手动同步接口的鉴权令牌
npx wrangler secret put GITHUB_TOKEN    # 可选：提升 GitHub Releases 抓取速率限制
npm run deploy:worker
```

`workers/wrangler.toml` 中的 Cron Trigger 每 15 分钟推进一批软件同步。同步游标、健康状态与按条目保存的目录快照由 `SYNC_STORE` Durable Object 原子维护，避免并发同步整份覆盖；未绑定 DO 的本地/测试环境回退 KV。镜像服务端健康快照仍由定时任务记录，镜像历史 API 为 `GET /api/mirror-health`，状态页会展示最近 24 小时可用率、平均延迟、P95 延迟和连续失败次数。

### 前端（Cloudflare Pages）

构建命令 `npm run build`（工作目录 `web/`），产物目录 `dist/`。前端是可安装 PWA，Service Worker 会缓存目录、镜像状态和更新订阅，安装后可在断网时继续查看最近缓存的数据；顶栏安装入口标记为“离线加速包”。
生产环境的后端地址由 [`web/.env.production`](web/.env.production) 的 `VITE_API_BASE` 指定。

### GitHub Actions 自动部署

`.github/workflows/deploy.yml` 在 `main` 分支推送后执行：先跑目录校验、Worker 类型检查、双端测试与 Web 生产构建（`verify`），通过后并行发布前端与后端，最后由 `smoke` 任务检查线上 API 与站点。Web 构建产物由 `verify` 上传为 artifact，`deploy-web` 只下载该产物并发布，避免后端已上线而前端构建失败。前端默认发布到 Cloudflare Pages 项目 `mirror-download-station`，后端使用 `workers/wrangler.toml` 发布到 `api.kodao.site`。在 GitHub 仓库的 Settings → Secrets and variables → Actions 中配置 `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 两个 Secrets；如果 Pages 项目名称不是 `mirror-download-station`，再配置仓库变量 `CLOUDFLARE_PAGES_PROJECT` 覆盖默认值。Token 需要 Pages 编辑、Workers 编辑和读取账号权限。

非 `main` 分支推送与 Pull Request 运行 `.github/workflows/ci.yml`；`main` 的完整校验由部署工作流承担，避免同一提交重复执行。

## 测试与质量检查

```powershell
npm run check               # 目录一致性 + 双端类型检查 + 双端测试
npm test                    # 双端单元与交互测试（vitest，无需启动 workerd）
npm run typecheck           # 双端 TypeScript 类型检查
npm run build:web           # 前端生产构建（含预渲染）
```

后端测试通过 `worker.fetch(request, env, ctx)` 直接驱动 Hono 应用，KV 等绑定以内存 mock 提供，
覆盖目录 / 下载 / 统计 / 同步鉴权 / CORS / 安全响应头等路由行为。

## 环境变量

| 位置 | 变量 | 说明 |
| --- | --- | --- |
| `workers/wrangler.toml` `[vars]` | `UPSTREAM_API` | 上游目录 API，留空时使用内置 `catalog.json` |
| `workers/wrangler.toml` `[vars]` | `ALLOWED_ORIGINS` | CORS 白名单（逗号分隔），留空时仅允许正式前端域；需要访问 Pages 预览环境时，显式添加对应完整 Origin |
| Wrangler secret | `SYNC_TOKEN` | 手动触发 `/api/sync` 的 Bearer token |
| Wrangler secret | `GITHUB_TOKEN` | 可选，GitHub API token，提升抓取速率限制 |
| KV 绑定 | `CATALOG_CACHE` | 目录与统计缓存 |
| RateLimit 绑定 | `DOWNLOAD_RATE_LIMIT` | 下载接口限流（每 IP 每分钟 60 次） |
| RateLimit 绑定 | `SOURCE_HEALTH_RATE_LIMIT` | 下载源健康探测限流（每 IP 每分钟 10 次，绑定异常时拒绝请求） |
| `web/.env.production` | `VITE_API_BASE` | 前端使用的后端地址 |
| GitHub Actions Secret | `CLOUDFLARE_API_TOKEN` | 自动部署 Cloudflare Pages 与 Workers |
| GitHub Actions Secret | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 账号 ID |
| GitHub Actions Variable | `CLOUDFLARE_PAGES_PROJECT` | 可选，默认 `mirror-download-station` |

## 数据维护

`scripts/enrich-catalog.mjs` 用于批量为目录条目补充 `platformUrls`（多平台下载 URL 模板）与
`versionSync`（版本自动同步源配置）：

```powershell
node scripts/enrich-catalog.mjs
```

### 版本自动同步配置（versionSync）

每个条目通过 `versionSync` 声明版本来源，Worker 定时同步后更新版本号与各平台下载地址：

| type | 适用场景 | 关键字段 |
| --- | --- | --- |
| `github-releases` | 安装包挂在 GitHub Releases 的开源项目 | `repo`、`assetMatch`（各平台资产正则）；tag 与二进制版本不一致时用 `versionRegex` 从资产名提取 |
| `json-api` | 提供 JSON 版本接口 | `url`、`jsonPath.version`、`pick`；一次返回多平台时用 `platformPick` |
| `text` | 页面/文本中可直接匹配版本号 | `url`、`regex`、`highest` |
| `html-assets` | 官网只有下载页，文件名含构建号/日期，无法由版本号推导 | `url`、`versionRegex`、`assets`（各平台的页面与链接正则） |
| `redirect` | 下载链接永远指向 latest，跳转目标地址含版本号 | `url`、`versionRegex` |
| `static` | 没有稳定版本源，目录人工维护 | — |

例如官网把 Linux 下载单独放在另一页时，`html-assets` 可为单个平台指定页面：

```json
{
  "type": "html-assets",
  "url": "https://www.virtualbox.org/wiki/Downloads",
  "versionRegex": "VirtualBox\\s+(\\d+\\.\\d+\\.\\d+)",
  "assets": {
    "windows": { "regex": "https://download\\.virtualbox\\.org/virtualbox/[^\"']+-Win\\.exe" },
    "linux": {
      "url": "https://www.virtualbox.org/wiki/Linux_Downloads",
      "regex": "https://download\\.virtualbox\\.org/virtualbox/[^\"']+-Linux_amd64\\.run"
    }
  }
}
```

部分仓库的 tag 只描述发行渠道、与安装包内版本号不一致（如 Dragonwell 的
`dragonwell-extended-21.0.13.1.14+2_jdk-21.0.13.1-ga`），此时用 `versionRegex`
从 `assetMatch` 命中的资产文件名中提取真实版本：

```json
{
  "type": "github-releases",
  "repo": "dragonwell-project/dragonwell21",
  "assetMatch": {
    "windows": "^Alibaba_Dragonwell_Extended_[\\d.]+_x64_windows\\.zip$"
  },
  "versionRegex": "Alibaba_Dragonwell_Extended_([\\d.]+)_x64_windows\\.zip$"
}
```

新增或修改条目后建议依次执行：

```powershell
npm run validate:catalog --prefix workers
npm run check:catalog -- --only=<id> --sync
npm test
npm run build:web
```

## 版本

前后端按组件独立发布，避免将前端版本误当作 API 版本：

- 前端显示版本来自 `web/package.json`，由 `web/src/components/Layout.tsx` 导入；当前为 **1.11.1**。
- Workers API 运行时版本来自 `workers/src/version.ts`；当前为 **1.5.0**，并与根目录、`workers/` 的包元数据保持一致。
- `/api/health` 的 `catalogCount` 是目录原始条目总数（包含隐藏的家族成员），`visibleCatalogCount` 排除隐藏成员，与公开目录列表口径一致。

发布某一组件时更新对应版本；更新 Workers 时同步 `workers/src/version.ts` 与其包元数据。

## 许可证

[MIT](LICENSE)
