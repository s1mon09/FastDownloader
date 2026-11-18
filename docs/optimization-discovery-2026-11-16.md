# FastDownloader 优化机会审查（2026-11-16）

审查基线：`efa7828`（`origin/main`）。本轮只读检查，没有改动业务代码。已确认 Workers 246 项测试、类型检查和 171 条目录校验通过；Web 54 项测试和生产构建通过。构建生成 171 个详情页及 73 个版本无关 slug 页面。通过不代表本文发现的边界路径已经覆盖。

## 先修会导致错下载或数据丢失的问题

### P1：移动设备启动批量下载时可能静默选择 Windows

首页在平台尚未确认时仍将 `currentPlatform` 传给批量队列；该值会有默认回退。批量队列把传入平台当成用户已选平台，如果软件支持它，就直接生成该平台链接。比如 iPhone 用户未完成系统选择便开始批量下载，可能拿到 Windows 安装包。单项下载流程会要求用户确认平台，因此两条流程行为不一致。[1] [16]

建议在平台未知时禁止开始批量队列并引导选择系统；另一种做法是队列第一步显式选目标系统，之后每行显示平台和架构。队列也应排除“暂不可用”软件，或在启动前要求用户选择已验证的备用/官网入口；目前此状态不阻止选中，队列仍把它显示为可下载。[1] [16]

### P1：同步并发时可能丢更新，快照写失败却推进游标

每次 `syncBatch` 都独立读取游标和整份目录快照，处理后分别写目录快照、游标和健康记录。若定时批次与带授权的手动同步重叠，它们可基于相同旧快照计算并由后写入者覆盖先写入者。另一条已证实的失败路径是：目录快照 `put` 异常被忽略，后续仍推进游标、更新重试和健康记录；服务端会记录成功，但该次目录更新没有发布，条目可能要等后续轮次再次处理。[2]

建议让批次与单条同步共用单一串行协调机制，或用带版本比较的事务式快照提交；目录快照提交成功后再推进游标和标记成功。写入失败应保留游标并显式反映在批次状态中。当前测试覆盖顺序批次和读取失败，但还需要并发批次、快照写失败、游标不推进的回归测试。

### P1：同步上游响应的超时不覆盖响应正文

同步器的超时定时器在 `fetch()` 返回响应头后就被清除；JSON、文本和校验和解析在后续阶段读取响应正文。若上游先快速返回响应头，随后无限期停顿正文，单个条目可能拖住整个批次或 Cron。前端 API 包装已经把正文读取纳入超时，但 Worker 同步抓取没有同等保护。[3]

建议把响应体消费放在同一个 AbortController 截止时间内，并限制允许读取的最大字节数；添加“响应头立即返回、正文永不结束”的测试，验证请求会在截止时间终止并按重试策略处理。

### P2：临时校验和抓取失败会清除仍有效的旧哈希

代码注释承诺版本未变且校验和临时抓取失败时保留旧值，但实际分支在没有新校验和时无条件删除 `checksums` 并清空 `sha256`。因此，同一版本发生一次上游短时故障，也可能让有效的完整性校验值消失。[4]

应区分两种情况：版本变化但没有取得新哈希时清除旧值；版本不变且校验和抓取失败时保留旧值。补充针对已有哈希、同版本临时失败的测试。

## 再修状态与缓存的一致性

### P2：健康等级按时间变化，但状态 ETag 不含时间边界

状态接口会依据数据年龄把同步或镜像状态判为过期，但 ETag 主要由数据时间戳与计数构成。数据本身没有变化、当前时间却跨过过期阈值时，客户端带旧 ETag 可能仍收到 304，继续展示旧的“正常”状态。[5]

建议将 freshness 等级/阈值时间桶纳入 ETag，或把 HTTP 缓存有效期限制在下一次状态边界之前；添加时间跨越 stale 阈值后旧 ETag 必须变化的测试。

### P2：目录 session 缓存只做 JSON 解析，没有做运行时形状校验

`readCachedCatalog()` 把解析值直接断言为 `SoftwareEntry[]`。若缓存中保存了有效 JSON 但 `data` 是对象或含畸形条目，首页会把坏值放进状态，后续列表 `.map()` 等操作会触发运行时异常；网络刷新无法保证在异常边界前修复状态。[6]

读取缓存时应验证时间戳、数组形状和条目的关键字段；不符合时删除缓存并回源。测试覆盖 `data: {}`、`data: null`、坏条目和未来时间戳。

### P2：预渲染在 Service Worker 清单生成后改写首页

Web 构建先运行 Vite/Workbox，再运行 SEO prerender。后处理脚本会在生成 Service Worker 后改写 `dist/index.html` 的 ItemList，并生成多个详情页；这意味着 Workbox 的首页 revision 对应的不是最终 HTML，生成的 SEO 页面也不在预缓存清单。刚刚构建的产物中，预缓存只包含 `index.html` 和 `404.html` 两个 HTML 项，首页实际 MD5 与清单 revision 不同。[7] [14] [15]

建议调整构建顺序或在预渲染后重建/补充 Workbox manifest，让最终 HTML 与 revision 一致，并明确哪些详情/静态页需要离线预缓存。验证离线深链接和只更新 catalog 后 Service Worker 是否识别新首页内容。

## 软件目录内容与页面承诺

### P2：平台标签没有充分表达 CPU 架构和产物类型

MySQL 的 macOS URL 明确为 `macos13-arm64.dmg`，但该条目只声明 macOS 平台且未配置架构 URL，因此 Intel Mac 也会得到 ARM64 包。PostgreSQL 的 Linux 地址是 `postgresql-16.1.tar.gz` 源码归档，却与 Windows `.exe` 和 macOS `.dmg` 安装器并列展示；若产品定位是普通用户安装软件下载，需要明确标为源码包或提供合适的二进制/发行版安装入口。[8]

建议目录模型同时描述操作系统、CPU 架构和产物类型（安装器、便携包、源码、滚动通道），并让目录校验器在下载 URL 明显含 `arm64`、`x64` 等标识时要求相应架构声明。对于只提供源码的系统，不应与安装包混用同一下载预期。

### P2：详情页 SEO 元描述对所有软件都声称附有 SHA-256

当前目录只有 20/171 个条目提供至少一个 SHA-256；但 prerender 生成每个详情页的 SEO description 时，无条件写“附官方 SHA-256 校验与官方直链”。这会对没有校验和的 151 个条目作出不准确承诺，用户从搜索结果进入时也可能先看到错误信息。[9]

建议按该条目的实际哈希字段动态生成元描述；缺少校验和时改为“官方来源/镜像下载”，有哈希时才提及 SHA-256，并明确它覆盖哪些平台。

### P2：滚动下载入口搭配静态版本号可能失去可追溯性

Windsurf 的版本显示固定为 `1.0.0`，同步策略为 `static`，但下载 URL 是厂商的 `download-redirect`，没有明确版本号。若该端点指向当前稳定版，页面展示值便不能用于确认实际文件。由于本轮未请求并验证重定向终点，这属于高概率治理风险而非已证实的当前错版本。[10]

建议先核实实际下载链和厂商版本元数据。若其为滚动稳定版，界面应显示“稳定通道/最新版”，并记录最近核验时间；若要显示固定版本号，就应保存能对应到该版本的不可变资产地址。

## 移动端与可访问性

### P2：命令面板标记为模态框，但焦点可以逃逸

命令面板声明 `aria-modal="true"`，打开时聚焦搜索框，但没有 Tab 焦点循环，也没有关闭后把焦点还给打开按钮的处理。键盘用户按 Tab 可进入背景页面，焦点离开输入框后 Escape 也不再触发面板关闭。这与其模态语义不符。[11] [18]

建议使用具备焦点约束能力的原生 `<dialog>`，或实现焦点陷阱、背景 inert 和焦点恢复，并补键盘测试。

### P2/P3：iPhone 首页有输入缩放和小触控目标风险

手机断点把搜索框字号设为 15px；iPhone 上聚焦小字号输入框可能触发浏览器页面自动放大，应以实机复现确认。快捷操作最小高度为 34px，部分筛选和批量按钮也较紧凑，触屏上可能难以精准点按。[12] [17]

建议把手机输入字号调至至少 16px，并在粗指针设备上把高频按钮触控区扩大到约 44px；同时清理重复断点覆盖，避免桌面样式和窄屏覆盖相互漂移。

另有两项低优先级导航体验：从外部直达详情页时，“返回”调用 `navigate(-1)` 可能离开网站；家族版本选择用 `replaceState` 修改 URL，却没有监听 `popstate`，因此历史导航不能还原成员选择。可改成带首页/目录回退目标，并使用 React Router 状态管理 variant 参数。[13] [19]

## 建议实施顺序

先修批量下载平台确认、不可用项拦截和目录架构/产物声明，避免用户拿错文件；随后处理同步器的原子提交、正文超时和校验和保留，这是减少静默数据错误的核心。第三步补缓存形状检查、状态 ETag freshness 和 PWA 最终产物清单。最后做命令面板焦点、iPhone 输入字号、触控目标和详情页返回行为，再为这些交互补回归测试。

本轮没有修改业务代码、部署或推送。Workers 与 Web 现有测试和构建均通过；构建输出还保留一条 `MODULE_TYPELESS_PACKAGE_JSON` 性能提示，属于低优先级清理项，不影响本次测试通过结论。

## References

[1]: https://github.com/s1mon09/FastDownloader/blob/efa7828/web/src/pages/HomePage.tsx#L210-L255 "FastDownloader 首页设备状态与批量下载调用"
[2]: https://github.com/s1mon09/FastDownloader/blob/efa7828/workers/src/sync.ts#L1671-L1805 "FastDownloader 分批同步、快照与游标持久化"
[3]: https://github.com/s1mon09/FastDownloader/blob/efa7828/workers/src/sync.ts#L363-L411 "FastDownloader 上游抓取超时与重试"
[4]: https://github.com/s1mon09/FastDownloader/blob/efa7828/workers/src/sync.ts#L1446-L1459 "FastDownloader 校验和合并逻辑"
[5]: https://github.com/s1mon09/FastDownloader/blob/efa7828/workers/src/routes/statusSummary.ts#L80-L83 "FastDownloader 状态过期判定"
[6]: https://github.com/s1mon09/FastDownloader/blob/efa7828/web/src/catalogCache.ts#L13-L23 "FastDownloader sessionStorage 目录缓存读取"
[7]: https://github.com/s1mon09/FastDownloader/blob/efa7828/scripts/prerender-seo.mjs#L307-L341 "FastDownloader SEO 页面与首页 ItemList 后处理"
[8]: https://github.com/s1mon09/FastDownloader/blob/efa7828/workers/src/data/catalog.json#L1079-L1128 "FastDownloader MySQL 与 PostgreSQL 目录数据"
[9]: https://github.com/s1mon09/FastDownloader/blob/efa7828/scripts/prerender-seo.mjs#L200-L245 "FastDownloader 详情页 SEO 元数据生成"
[10]: https://github.com/s1mon09/FastDownloader/blob/efa7828/workers/src/data/catalog.json#L1488-L1511 "FastDownloader Windsurf 目录与滚动下载入口"
[11]: https://github.com/s1mon09/FastDownloader/blob/efa7828/web/src/components/CommandPalette.tsx#L63-L80 "FastDownloader 命令面板焦点初始化"
[12]: https://github.com/s1mon09/FastDownloader/blob/efa7828/web/src/styles.css#L10600-L10615 "FastDownloader 首页快捷操作触控尺寸"
[13]: https://github.com/s1mon09/FastDownloader/blob/efa7828/web/src/pages/SoftwareDetailPage.tsx#L189-L203 "FastDownloader 家族版本 URL 状态"
[14]: https://github.com/s1mon09/FastDownloader/blob/efa7828/web/package.json#L6-L9 "FastDownloader Web 构建顺序"
[15]: https://github.com/s1mon09/FastDownloader/blob/efa7828/web/vite.config.ts#L75-L90 "FastDownloader PWA Workbox 配置"
[16]: https://github.com/s1mon09/FastDownloader/blob/efa7828/web/src/components/BatchDownloadQueue.tsx#L23-L53 "FastDownloader 批量下载平台解析"
[17]: https://github.com/s1mon09/FastDownloader/blob/efa7828/web/src/styles.css#L10682-L10694 "FastDownloader iPhone 搜索框字号"
[18]: https://github.com/s1mon09/FastDownloader/blob/efa7828/web/src/components/CommandPalette.tsx#L185-L225 "FastDownloader 命令面板键盘和模态语义"
[19]: https://github.com/s1mon09/FastDownloader/blob/efa7828/web/src/pages/SoftwareDetailPage.tsx#L385-L402 "FastDownloader 详情页返回导航"
