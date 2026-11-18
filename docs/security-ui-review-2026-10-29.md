# FastDownloader 安全与 UI 审查报告

审查基线：`6922bb75db8000f76b81b57faa90c0d2b42a28b5`。首轮修复已由 `dab0852` 推送并部署；更新状态澄清修复已由 `96b650a` 推送，补充提交的 CI、OSV 扫描、生产部署和部署后 smoke check 均成功。

## 已实施的安全修复

### 停止通过 HTTP 传输百度令牌

项目原先会把 `BAIDU_TOKEN` 放入 HTTP URL 查询参数并由 Worker、脚本自动提交。百度搜索资源平台当前官方普通收录示例确实使用 `http://data.zz.baidu.com/urls?site=...&token=...`；这种形式会将令牌暴露给网络路径和 URL 日志，不能用于保密凭据。[1]

已移除 Worker 与本地脚本的实际提交请求，代码不再读取或传递 `BAIDU_TOKEN`，并保留明确的禁用提示。IndexNow 提交仍可正常使用。若该令牌曾在生产环境配置或使用，必须在百度平台轮换/撤销，并从 Cloudflare Secret 中删除。普通收录可先改用 sitemap 或站长平台手动提交。[1]

### 逐跳限制下载重定向

下载代理和 GitHub 代理过去依赖 `fetch` 自动跟随重定向，只有首跳或最终响应才会被校验。现在两个路径都改为 `redirect: 'manual'`：每一跳都要求 HTTPS、域名白名单和最多 4 次跳转。URL 携带用户名/密码或指定非标准端口的形式也会被拒绝。

新增回归测试会模拟白名单源跳转至 `evil.example`，并断言仅会请求第一跳，未授权主机不会收到 Worker 请求。此项降低了允许下载源被错误配置或遭入侵时产生出站代理/SSRF 的风险。

### 收紧公开源健康探测

`GET /api/sources/:softwareId` 现在有独立的 `SOURCE_HEALTH_RATE_LIMIT` 绑定，配置为每 IP 每分钟 10 次；若绑定不存在或调用异常，接口返回 503 而不是无保护运行。请求的架构需为固定枚举，历史版本必须是服务端版本缓存已验证的资产；每次请求最多探测 6 个源，并发最多 3 个。

这会避免通过持续变化的 `arch` 或 `version` 制造缓存未命中，并限制匿名请求把 Worker 变成多目标探测放大器。对非缓存历史版本，源健康信息会返回 `unsupported_version`；下载功能不受此限制，因为健康探测仅为辅助信息。

### 收紧持续集成发布链

部署工作流中的 `actions/checkout` 和 `actions/setup-node` 已固定为完整提交 SHA，并复用仓库 CI 已采用的版本。Pages 发布不再在持有 Cloudflare 凭据的 job 中执行在线 `npx --yes`，而是安装 `workers/package-lock.json` 后使用锁定的 Wrangler `4.154.0`。

Worker 锁文件通过非强制 `npm audit fix` 升级了 Wrangler/Miniflare/undici 传递依赖；Worker 完整依赖审计现在为 **0 个漏洞**。Web 锁文件中的 `fast-uri` 与 `serialize-javascript` 也已安全升级。Web 仍有 4 个低危告警，来自 `vite-plugin-pwa` 的 `deepmerge` 传递依赖；npm 建议的自动修复需要把 PWA 插件降到不兼容的旧主版本，因此本次没有强制处理。CI 已改为阻断 Worker/Web 开发依赖中的高危和严重告警。

### 收紧默认 CORS 来源

默认信任列表现在只包含正式 `kodao.site`、`www.kodao.site` 和正式 Pages 域名；不再自动信任所有 `*.kodao.site` 或带 hash 的 Pages 预览域。测试和 README 说明，确有预览需求时可用 `ALLOWED_ORIGINS` 显式加入准确的预览 Origin。这样可避免未来新增或受控程度较低的子域自动获得浏览器来源信任。

## 已实施的 UI 与可访问性优化

首页搜索建议和搜索历史项现在同时支持鼠标和键盘激活；“清除历史”按钮也补齐了 `onClick`。结果区域的屏幕阅读器 live message 改为播报筛选后的可见结果数。

移动端下载弹窗改为使用 `100dvh` 安全高度和内部纵向滚动，复杂的软件版本、架构和下载源组合不会再裁切底部操作。批量下载固定条在窄屏可以换行，主下载操作获得完整一行空间，同时适配 iPhone 底部安全区。

全局样式新增 `prefers-reduced-motion`，用户启用系统“减少动态效果”后，页面会关闭平滑滚动和长动画。

## 稳定性加固（2026-10-30）

同步目录读取现在区分只读服务与写同步路径：目录、详情、下载等只读 API 在 KV 快照读取异常或快照内容畸形时回退到打包目录；全量、分批和单条同步仍执行严格读取，读取失败时继续尝试同步但跳过目录快照写回，避免用不完整目录覆盖 last-known-good 数据。历史版本缓存读取异常会转为缓存未命中并继续走原有上游/备用响应路径。

反馈与统计等非关键展示接口在 KV 暂时不可用时返回受控降级数据，不再让单个存储故障拖垮目录/状态页；反馈记录和下载统计写路径仍保持 best-effort/严格读取边界。报告 KV 中的 null、错误计数和异常身份字段会逐条过滤；镜像健康快照会跳过畸形主机或样本，保留同一快照里的其他有效镜像。

前端 API 请求超时现在覆盖完整响应正文，不只覆盖响应头；成功状态下遇到空/非法 JSON 会返回统一 `ApiError`，非 JSON HTTP 错误保留 HTTP 状态码，响应体超过 2 MiB 会被拒绝，降低坏代理或异常数据源造成页面长时间挂起及内存占用的风险。

实时更新流（SSE）在 KV 读取与浏览器渲染两侧都验证事件字段、日期和长度，畸形单条记录会被隔离；IndexNow 重试队列只接受本站首页/详情页 URL，统计快照中的无效日期、负数/小数计数和错误类型会归一化，避免损坏缓存继续传给外部提交端点。

## 后续安排（2026-11-02）

下载统计与失效上报的共享 KV 并发读改写风险已通过 SQLite-backed Durable Object 解决。DO 以同步事务维护计数和反馈身份集合；迁移前的 KV 写入由共享租约串行化，下载请求在迁移窗口进入 pending 区，反馈写入则返回可重试响应。两阶段迁移接口与回滚边界已记录在 [统计与反馈 DO 迁移运行手册](stats-reports-do-migration-runbook-2026-10-31.md)。代码和本地验证已完成；生产环境迁移及部署后的数据核对尚未执行，必须按运行手册先检查绑定、备份和迁移状态，再切换。

UI 后续可统一 Command Palette 与快捷键帮助弹窗的焦点陷阱/焦点恢复，处理首页标题与搜索框的 DOM/视觉顺序差异，并提高浅色主题辅助文字对比度。前端生产构建成功，但仍显示已有的 Node `MODULE_TYPELESS_PACKAGE_JSON` 警告；不要只为消除警告直接在根 `package.json` 加 `type: module`，应先审查现有脚本的 CommonJS 兼容性。

## 线上同步状态复核

2026-10-29 首轮提交 `dab0852` 与补充提交 `96b650a` 的 GitHub CI、OSV-Scanner、Deploy 和部署后 smoke check 均成功。补充部署后，线上目录 API 也已验证能分别返回 `syncType=static` 与自动同步类型。线上 `/api/health` 显示 `healthy=true`、`stale=false`、最近批次失败数为 0，且没有持久失败项。`/api/sync` 显示 118 个可自动同步条目全部完成，待处理、重试和持久失败均为 0。

同步接口同时报告过一条真实告警：VS Code `1.144.0` 的 Windows/macOS/Linux 下载分别约为 251/353/373 MB，而目录只有一个通用 `size=95 MB`。三个微软官方更新 URL 都返回 HTTP 200；根因是同步器把同一个非平台特定估算值与每个不同安装包比较，误把正常平台差异记成告警，并未导致版本同步失败。现已改为只有所有平台共用同一下载产物时才比较单一 `size`；独立多平台产物不再做无效比较。新增测试覆盖多平台大小差异不告警、单一产物明显偏差仍告警。历史告警会在后续批次刷新该健康度记录后消失，不会回写已经完成的历史批次。

之后的 Git 同步批次暴露了一项真实版本混用：配置把 Git for Windows tag `v2.56.0.windows.4` 当成全平台版本，导致 macOS/Linux 链接仍停留在 `2.54.0`。Git 官方安装页标示核心版本为 `2.56.0`；Git for Windows 说明 `.windows.N` 是 Windows 发行迭代后缀；kernel.org 上的 `git-2.56.0.tar.gz` 也已验证可下载。[9] [10] [11] 同步器现在支持可选 `releaseTagExtract`，从 Windows tag 提取核心版本 `2.56.0`，保留 GitHub 匹配到的精确 Windows 安装包，同时让 macOS/Linux 源码 URL 随版本更新；新增集成测试覆盖 tag、资产和两个源码链接的一致性。

目录共 143 条，其中 25 条 `syncType=static` 是明确设为人工维护、不参与自动同步的条目，并不是更新失败。它们此前因没有 `lastSyncedAt` 而在最近更新页显示“同步 / 时间未知”，容易造成误解。本轮已让目录 API 返回最小同步类型字段，更新页改为标注“人工维护”；新增 Worker 与 Web 回归测试覆盖这种区分。

## 首轮修复验证（2026-10-29）

以下检查均在最终工作树通过：

- `workers/`: `npm run typecheck` 通过。
- `workers/`: `npm run validate:catalog` 与 `npm test` 通过，7 个测试文件、233 个测试；包含 Git Windows tag 归一化、多平台大小误报修复、KV 故障降级与畸形快照隔离、SSE/IndexNow 数据边界、单产物异常告警、目录同步类型、重定向、源健康限流和 CORS 来源回归用例。
- `web/`: `npm test` 通过，9 个测试文件、48 个测试；新增 API 正文超时、非法 JSON、HTTP 错误、超大响应与畸形 SSE 事件覆盖。
- `web/`: `npm run build` 通过；生成 PWA、143 个详情页、73 个 slug 别名页和 sitemap。
- `node --check scripts/indexnow.mjs`、`git diff --check`、不安全百度端点/运行时令牌引用静态检索均通过。
- Worker 完整依赖审计及生产依赖审计均为 0 个漏洞；Worker/Web 的高危门槛和生产依赖审计通过；Web 的全部严重度审计仍报告 4 个低危传递依赖问题，故未称其为零漏洞。
- GitHub Actions 工作流通过 Prettier YAML 解析与格式检查，并通过固定 SHA、锁定 Wrangler 等关键步骤断言。

## Durable Object 架构与最新验证（2026-11-02）

下载统计与失效上报现由 `AggregateStore` Durable Object 使用 SQLite 同步事务原子更新。受保护的 `prepare` / `commit` 迁移流程采用两阶段状态切换；下载在迁移期间先写入 pending 计数，seed 时与旧 KV 快照合并，反馈写入在迁移期间明确暂停。legacy KV 写入也由同一个 DO 租约协调，避免迁移边界出现并发读改写丢失。完整的操作步骤、生产前检查、切换后验证和回滚边界见 [迁移运行手册](stats-reports-do-migration-runbook-2026-10-31.md)；架构取舍见 [并发写入架构评估](stats-reports-concurrency-architecture-evaluation-2026-10-30.md)。

远端 `main` 的目录扩充、统计/反馈 isolate 缓存和状态摘要缓存策略已与 DO 重构整合。统计与反馈快照使用 30 秒 isolate 缓存，并在本实例成功写入后失效；revision 检查避免较早开始的并发读取在写入后重新缓存旧快照；迁移专用快照读取绕过展示缓存。缓存不会提供跨 Worker isolate 的即时失效，因此生产前仍应确认短暂陈旧展示符合预期；原子写入本身不受缓存影响。

DO 重构提交时的验证结果：Workers 测试 8 个文件、244 个测试全部通过，`npm run typecheck` 通过；前端测试 9 个文件、48 个测试全部通过，`npm run build` 通过并生成 155 个详情页、73 个 slug 别名页和 sitemap。Wrangler `types` 已重新生成并包含 `AGGREGATE_STORE` SQLite Durable Object binding。隔离的本地 Wrangler runtime 成功加载该 binding；健康、目录、统计、只读同步、反馈汇总等 smoke checks 均返回预期响应，`test:local` 为 10/10 通过。此处仅验证本地实现，未执行生产迁移、部署或线上数据写入。

## 硬件诊断工具目录扩充与验证（2026-11-02）

目录新增 CPU-Z 3.01、HWMonitor 1.68、LibreHardwareMonitor 0.9.6 和 Fan Control 284 四项 Windows 硬件信息/传感器/风扇控制工具。CPU-Z 与 HWMonitor 使用官方 CPUID 下载主机的静态版本维护；LibreHardwareMonitor 与 Fan Control 从官方 GitHub Releases 匹配正式版及精确资产 URL。Catalog 两份 JSON 保持一致，共 159 条。版本、来源、授权说明及每项是否通过代理验证记录在 [硬件工具来源核验记录](hardware-tools-research-2026-11-02.md)。

GitHub Release 安装包会跳转到 `release-assets.githubusercontent.com`，下载白名单只增加该精确主机；HTTPS、端口限制和逐跳重定向校验继续生效。GPU-Z、HWiNFO、MSI Afterburner、CrystalDiskInfo 与 CrystalDiskMark 未加入目录：分别因官方二进制链接无法确认、官方源在 Worker 出口返回 403、下载 URL 为可能过期的签名链接，或 SourceForge 重定向链被 Worker 拒绝。未为此扩大下载域名通配规则。

本轮最终验证：Workers **245 项测试通过**、类型检查通过、目录校验通过（159 条）；前端 **48 项测试通过**、生产构建通过，生成 159 个详情页、73 个 slug 别名页和 sitemap。隔离的本地 Wrangler 对四个新增下载地址分别进行 1 KiB Range 请求，全部返回 HTTP 206。生产部署尚未执行。

## 首页主功能可见性优化（2026-11-04）

拉取 `origin/main` 后，首页检查发现运行状态明细、热门排行、本机活动区均排在软件目录之前；Hero 又重复占用说明和统计空间，导致搜索结果、分类及下载操作被推到首屏以下。现调整为标题/搜索/设备推荐摘要/快捷操作/软件目录优先展示，将收藏、最近浏览、热门排行和详细运行状态移到目录之后，并从分类侧栏移除重复的页面快捷导航。当前目录包含 171 款软件和 13 个分类；桌面端可从目录左侧看到全部分类，手机端先显示“全部软件”和常用分类，其他类别以明确的“更多分类”按钮展开，不再依赖容易忽略的横向滑动。通过 URL 打开的折叠类别会自动展开。

首页新增响应式快捷操作：本机适配筛选、SHA-256 校验筛选、批量下载、随机发现可用软件，以及最近更新、下载历史、GitHub 加速和镜像状态直达。设备档案改为摘要 + 可展开设置；系统未识别时，“设置本机系统”会直接展开选择器，不会把未知状态默认当作 Windows。顶部仍保留原有命令面板、键盘快捷键和搜索建议功能。

本轮验证：`web/` 的 11 个测试文件、52 项测试通过；TypeScript/生产构建通过，SEO 预渲染生成 171 个详情页、73 个 slug 别名页和 sitemap。构建仍报告已有的 `MODULE_TYPELESS_PACKAGE_JSON` 性能提示，未改动根 ESM 配置。该改动尚未部署生产。

## 搜索补充的官方优化依据

Cloudflare 文档建议将 KV 用于配置、路由元数据和低写入数据；同一个 key 限制为每秒 1 次写入，免费计划每天 1,000 次不同 key 写入，超过计划额度后后续操作会失败。[2] [3] [4] 这与项目把每次下载或反馈都变成共享 KV 读改写不匹配。

本项目已选择 Durable Objects 对精确统计与反馈进行有序原子聚合，并通过受保护的两阶段流程从 KV 迁移；Queues 的缓冲/批处理仍是可选替代方案，但当前设计不依赖异步消费者，因此不会引入反馈或下载计数的消费延迟。Analytics Engine 继续适用于下载趋势、镜像质量等高基数时序分析，不替代需要准确累计的业务计数。官方限制包括每次 Worker invocation 最多写 250 个 Analytics Engine data points，数据保留期为 3 个月。[5] [7]

GitHub 官方建议对 Actions 使用完整提交 SHA 或 workflow dependency lockfile，并在使用前审查 Action 源码。[8] 本次部署和 CI 工作流已采用完整 SHA 固定。

## 同步与状态体验复核（2026-11-16）

`main` 已同步到 `6a54dd3`，包含首页状态面板、同步异常提示与紧凑状态摘要等 6 个新提交。复核发现 Worker 锁定的 Hono `4.13.13` 命中一项中危生产依赖公告；项目使用全局通配符中间件，已在原 semver 范围内将 lockfile 更新至 `4.13.18`。另修复了重试队列被提示为链接待复核、无效同步时间戳误判为新鲜、compact 状态仍构造未返回事件列表，以及一项随 14 天反馈有效期过期的固定日期测试样本。

修复后 Workers **246/246 项测试通过**、类型检查与 171 条目录校验通过；Web **54/54 项测试通过**、生产构建通过；Workers/Web 生产依赖审计均为 **0 个已知漏洞**。详细问题分析、URI 解码边界及官方来源见 [同步与状态体验复核报告](sync-stability-review-2026-11-16.md)。本轮验证未执行生产部署或生产同步任务。

## 优化机会审查（2026-11-16）

只读审查确认了新的优化方向：批量下载在设备平台未确认时可能使用默认平台；同步批次缺少并发提交保护，快照写入失败仍可能推进游标；上游同步超时未覆盖响应体；同版本校验和临时抓取失败会清空已有值。另发现目录缓存形状校验、状态 ETag freshness、PWA 预渲染与预缓存清单、详情页 SEO 哈希承诺、macOS 架构元数据、批量队列异常项和命令面板焦点管理等可改进点。源码证据、风险分级及建议顺序见 [优化机会审查报告](optimization-discovery-2026-11-16.md)。本轮 Workers 246 项测试、Web 54 项测试、类型检查、目录校验和生产构建通过；未改动业务代码、未部署或推送。

## 浏览器隐私自查工具（2026-11-19）

新增 `/privacy-check` 本地自查页，展示浏览器/操作系统类别、语言时区、屏幕与硬件粗略信息、字体和 Canvas/WebGL 特征，并扩展到 webdriver、可枚举插件、PDF 查看器、网络类型提示和显示/输入媒体能力。用户可再单独同意运行高级扫描，读取浏览器若支持时提供的 UA-CH 高熵架构/设备/版本值，并用 OfflineAudioContext 本地生成音频渲染摘要；不请求麦克风、不录音、不发起站点 API 请求。扫描结果只留在内存，报告可手动下载，并可一次导入最多 8 份旧报告逐份比较字段，不上传或保存持久身份标识。UA-CH 高熵字段受浏览器支持和 Permissions Policy 控制，可能返回缺省值；OfflineAudioContext 离线生成 AudioBuffer 而不播放到设备硬件。[15] [16] W3C 指纹缓解指南建议限制不必要的熵和功能可用范围，因此高级检测默认关闭并要求额外用户同意。[17]

网络检查另设同意勾选和明确按钮；触发后浏览器向 Google STUN 服务器协商，STUN 服务可看到连接的公网出口地址。本页跳过本项目 RUM 与后端健康探测，直接打开时不创建 RUM 测量器，并在静态路由 HTML 中移除了 API preconnect、DNS-prefetch 和 RSS/JSON Feed API 发现标签。

实现不把 `connect-src stun:` 误当成 WebRTC 访问控制：MDN 列出的 `connect-src` 接口不包括 WebRTC；CSP 的 WebRTC 专用指令仍是 Working Draft，Chromium 跟踪项显示尚未实现。[12] [13] [14] 因此这页只能通过显式用户操作控制本页正常流程，不声称 CSP 能强制阻止恶意脚本。页面也披露 Cloudflare Pages 后台可能进行边缘注入式 Web Analytics，仓库无法确认仪表盘开关状态。此功能用于用户本地比较浏览器环境，不识别个人身份、不追踪跨站活动。

验证结果：Web **67 项测试通过**，TypeScript 检查和生产构建通过；隐私页以独立懒加载 chunk 输出，预渲染为 `noindex` 页面，未部署生产。

## 研究版权限透明度与公开依赖公告检查（2026-11-19）

在本地工作树扩展权限透明度：仅通过 Permissions API 查询当前页面的定位、相机、麦克风和通知权限状态，并显示安全上下文标志；不调用 `getCurrentPosition`、`getUserMedia` 或权限申请 API，不读取坐标/影像/音频，也不触发授权弹窗。浏览器不支持某项查询或拒绝查询时明确显示不可读取。该功能用于说明浏览器当前授权面，不构成用户定位、0day 检测或安全认证。

本地 `npm audit` 发现 Web 完整依赖树 14 项公开公告（2 中危、12 高危），Worker 完整依赖树 5 项高危；受影响项来自 Vite/Vitest/PWA/Workbox 等开发与构建工具链。Web 与 Worker 的 `npm audit --omit=dev` 均为 0 项生产依赖公告。当前锁定的 `picomatch@4.0.7` 命中 GHSA-fc5q-39xc-vjpf 公告（受影响范围 `<=4.0.7`）。这些是公开已知公告，不是 0day 利用测试，也不表示已经发生攻击。[18]

未自动升级依赖：npm 给出的整体强制修复方案包含主版本变化；`npm audit fix --dry-run` 在本地 npm 中以 `Cannot read properties of null (reading 'edgesOut')` 失败。需要另行评估升级 Vite/Vitest/PWA 工具链并完整验证，避免未经审查地降级或改写锁文件。当前验证：Web **69 项测试通过**、TypeScript/生产构建通过、预渲染页仍为 `noindex` 且不包含 API 源链接。此段仅为研究工作树修改，没有提交、推送或部署。

## References

[1]: https://ziyuan.baidu.com/college/courseinfo?id=267&page=2 "百度普通收录官方 API 推送说明"
[2]: https://developers.cloudflare.com/workers/platform/storage-options/ "Cloudflare Workers 存储产品选择"
[3]: https://developers.cloudflare.com/workers/platform/pricing/ "Cloudflare Workers 与 KV 定价"
[4]: https://developers.cloudflare.com/kv/platform/limits/ "Cloudflare Workers KV 限制"
[5]: https://developers.cloudflare.com/queues/ "Cloudflare Queues"
[7]: https://developers.cloudflare.com/analytics/analytics-engine/limits/ "Cloudflare Analytics Engine 限制"
[8]: https://docs.github.com/en/actions/reference/security/secure-use "GitHub Actions 安全使用指南"
[9]: https://git-scm.com/install/ "Git 官方安装页及核心版本"
[10]: https://gitforwindows.org/versioning.html "Git for Windows 版本规则"
[11]: https://www.kernel.org/pub/software/scm/git/git-2.56.0.tar.gz "Git 2.56.0 官方源码包"
[12]: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/connect-src "MDN CSP connect-src 指令"
[13]: https://www.w3.org/TR/CSP3/#directive-webrtc "W3C Content Security Policy Level 3 Working Draft"
[14]: https://issuetracker.google.com/issues/580343321 "Chromium WebRTC CSP 指令实现跟踪"
[15]: https://developer.mozilla.org/en-US/docs/Web/API/NavigatorUAData/getHighEntropyValues "MDN NavigatorUAData getHighEntropyValues"
[16]: https://developer.mozilla.org/en-US/docs/Web/API/OfflineAudioContext "MDN OfflineAudioContext"
[17]: https://www.w3.org/TR/fingerprinting-guidance/ "W3C 浏览器指纹缓解指南"
[18]: https://github.com/advisories/GHSA-fc5q-39xc-vjpf "GitHub Advisory：picomatch ReDoS"
