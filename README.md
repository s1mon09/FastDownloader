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
| `npm run deploy` | 本地一键发布：校验 → 构建 → Worker → Pages → 冒烟 → IndexNow |
| `npm run deploy:worker` | 只部署后端到 Cloudflare Workers（跳过校验） |
| `npm run ci` | 本地 CI：目录校验 + 双端类型检查 + 双端测试 + 前端生产构建 |
| `npm run ci:quick` | 本地 CI 快速版：不含构建，供 pre-push 钩子使用 |
| `npm run health` | 巡检线上 `/api/health` 与同步健康度，异常时退出码 1 |
| `npm run hooks:install` | 启用 `.githooks/pre-push`，推送前自动跑 `ci:quick` |
| `npm run validate:catalog` | 离线校验目录字段与 shared/worker 双份一致性 |
| `npm run mine:checksums` | 从官方清单/签名侧车挖掘 SHA-256（`--apply` 写回，`--verify` 实测） |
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

### 本地一键发布（默认通道）

GitHub Actions 免费分钟数用完后，仓库里的工作流已全部改为**仅手动触发**，
push 不再自动跑校验与部署。日常改用下面两条命令，效果与原来的 `ci.yml` / `deploy.yml` 对齐：

```powershell
npm run ci                 # 目录校验 + 双端类型检查 + 双端测试 + 生产构建（约 20 秒）
npm run deploy             # 校验 → 构建 → 发布 Worker → 发布 Pages → 冒烟 → IndexNow
npm run deploy -- --web-only     # 只改前端时用，跳过 Worker 发布
npm run deploy -- --worker-only  # 只改后端时用，跳过前端构建与 Pages
npm run deploy -- --skip-check   # 复用刚跑过的校验结果
npm run deploy -- --dry-run      # 只打印将执行的命令
```

`deploy` 的失败处理与工作流一致：任一环节非零退出立即中断，不会出现「Worker 发了、Pages 没发」的静默半成品；
冒烟失败会返回非零，IndexNow 失败只告警。发布顺序固定为 Worker 先、Pages 后。

凭据按优先级取：环境变量 → 仓库根目录 `.env.local`（已在 `.gitignore`）→ 本机 `wrangler login` 登录态。
需要无交互的 CI 式发布时，在 `.env.local` 写：

```dotenv
CLOUDFLARE_API_TOKEN=...
CLOUDFLARE_ACCOUNT_ID=...
# 可选，默认 mirror-download-station
CLOUDFLARE_PAGES_PROJECT=mirror-download-station
```

Token 需要 Pages 编辑、Workers 编辑和读取账号权限。确认当前身份：在 `workers/` 下执行 `npx wrangler whoami`。

推送前的最后一道门可以交给钩子（可选，不装也不影响发布）：

```powershell
npm run hooks:install      # 只改本仓库的 git config，不写全局
# 临时跳过：$env:SKIP_CI=1; git push
```

### GitHub Actions（备用，仅手动触发）

四个工作流都保留着，但触发条件已收窄为 `workflow_dispatch`，不会再随 push / PR / 定时任务消耗分钟数：

| 工作流 | 原触发 | 现在的替代 |
| --- | --- | --- |
| `ci.yml` | push（非 main）+ PR | `npm run ci` |
| `deploy.yml` | push main | `npm run deploy` |
| `osv-scanner.yml` | PR + push + 每周一 | `npm run ci:audit`（npm audit） |
| `sync-health-monitor.yml` | 每 6 小时 | `npm run health` |

配额恢复后，把对应 `on:` 块改回原来的触发条件即可，任务步骤本身没有改动。
定时巡检也可以挂到本机，避免再占用 Actions：

```cron
0 8 * * * cd /path/to/FastDownloader && /usr/bin/node scripts/check-health.mjs --quiet
```


## 测试与质量检查

```powershell
npm run ci                  # 本地 CI 全量（校验 + 类型检查 + 测试 + 生产构建）
npm run ci:quick            # 不含构建，推送前用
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
| `.env.local`（已忽略） | `CLOUDFLARE_API_TOKEN` | `npm run deploy` 发布 Pages 与 Workers |
| `.env.local`（已忽略） | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 账号 ID |
| `.env.local` / 环境变量 | `CLOUDFLARE_PAGES_PROJECT` | 可选，默认 `mirror-download-station` |

## 数据维护

`scripts/enrich-catalog.mjs` 用于批量为目录条目补充 `platformUrls`（多平台下载 URL 模板）与
`versionSync`（版本自动同步源配置）：

```powershell
node scripts/enrich-catalog.mjs
```

### 校验和挖掘（mine:checksums）

GitHub Releases 的 `SHA256SUMS` / `*.sha256` 由线上同步自动推断，无需配置；但大量
厂商只在自己的发布页提供校验和，人工逐条找不可持续。`scripts/mine-checksums.mjs`
按证据强度依次尝试：

1. 条目已配置的 `versionSync.checksum`（官方清单，最权威）
2. **GitHub Release 资产的 `digest`**：GitHub 在接收上传时算好的 SHA-256，比解析
   校验和文件更可信；一次 `releases/tags/{tag}` 请求同时拿到资产名与摘要
3. API 资产清单里的官方校验和文件（`*.zip.sha256.txt` 等）——老 Release 的资产
   没有 `digest`，但往往带校验和文件，复用同一个响应不额外消耗配额
4. GitHub Release 页面的校验和文件与汇总清单（走 `releases/expanded_assets`，
   不消耗 API 配额，要求资产 tag 与目录版本一致）
5. 厂商机器可读清单：`go.dev` JSON、`nodejs.org` 的 `SHASUMS256.txt`、
   Mozilla 的 `SHA256SUMS`、Flutter 的 `releases_*.json`
6. 安装包同目录侧车：`.sigstore`（取 `messageDigest`，Python 官方只发这个）、
   `.sha256`、`.sha256sum`；探不到时回退到上游原站（国内镜像不同步校验和文件）
7. 同目录汇总清单：`SHA256SUMS` / `sha256sums.txt` / `checksums.txt`（VirtualBox、
   GIMP 这类只在目录里放一个清单）

清单里的文件名必须与安装包文件名完全一致才会采用，不会拿「清单第一行」凑数。

GitHub API 匿名配额是 60 次/小时且按出口 IP 计，批量跑时建议带上令牌：

```powershell
$env:GITHUB_TOKEN = "ghp_..."   # 5000 次/小时，全量扫一遍约 110 次请求
npm run mine:checksums -- --api-only
```

`--api-only` 只查 API 摘要（最快、最省），不带令牌时会自动按 450ms 间隔节流，
配额耗尽则本轮的后续条目退回其它来源，不会卡死。

```powershell
npm run mine:checksums                      # 只报告，不写回
npm run mine:checksums -- --only=go-1.24.4,node-v24.18.0
npm run mine:checksums -- --apply            # 写回 catalog.json 与 shared 镜像
npm run mine:checksums -- --only=jq-1.8.2 --include-has --verify
npm run mine:checksums -- --only=node-v24.18.0 --platform=windows --verify
npm run mine:checksums -- --json=report.json            # 先出报告
npm run mine:checksums -- --from=report.json --apply    # 审阅后写回
npm run mine:checksums -- --api-only --json=api.json    # 只查 GitHub 摘要（配令牌）
```

`--verify` 会真的下载安装包重算 SHA-256 再对比，是唯一能证明「用户拿到的校验值
一定对得上」的方式，但受网络与体积限制，建议配合 `--only` 抽查，或对新接入的
厂商跑一次。`--strict` 在出现实测不一致时返回非零退出码。

> 同步器在版本号未变时保留已有校验和；版本号变更后旧哈希必然失效，会整体清空，
> 由下一次同步或重新运行本脚本补齐。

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

### 版本回退保护与 allowRollback

纯数字版本被上游回报为更低版本时，同步会拒绝写入并报 `Refusing version rollback`，防止上游抖动把目录降级。
个别渠道型条目是例外：上游可能短暂把更高版本标为 Stable 再修正——Chrome for Testing 的
`channels.Stable` 就曾把 Beta 的 `160.0.8195.19` 当作稳定版发布，随后回退到 `159.0.8154.59`。
这类回退会让条目永久卡在更高版本，而 ChromeDriver 的主版本必须与本机 Chrome 一致，等于给用户一个用不了的驱动。

这类条目可显式加 `"allowRollback": true` 接受回退，回退仍会写进同步结果与 `/api/health` 的 warning，
不会被静默吞掉。目前只有 `chromedriver` 使用该开关。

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
