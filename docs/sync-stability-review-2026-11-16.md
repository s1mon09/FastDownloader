# FastDownloader 同步与状态体验复核（2026-11-16）

本次将 `main` 快进同步到 `6a54dd3`，相对先前同步点 `1c67313` 新增 6 个提交。更新重点是首页同步状态卡、异常提示条、持续失败与链接警告的区分，以及首页用的紧凑状态摘要接口。

## 发现与修复

Worker 生产依赖原锁定 Hono `4.13.13`。`npm audit --omit=dev` 报告一项中危 Hono 问题，受影响范围包含 `4.13.13`；其中一项涉及通配符中间件在特定路由/编码换行路径下未执行，修复版本从 `4.13.16` 起可用。[1] [2] 本项目使用全局 `app.use('*')`，但未使用 `mount()`；因此 mount 专属公告不直接对应当前路由，通配符路由公告则值得修复。已在既有 `^4.12.30` semver 范围内把锁文件升级至 `4.13.18`，未改动 `package.json`。升级后 Worker 与 Web 的生产依赖审计均为 0 个已知漏洞。

Worker 测试曾因固定的 `lastReported: 2026-10-30` 失败。反馈有效期默认 14 天，而这条固定样本在本次复核日已超期；生产逻辑正确地将其列为 inactive，失败原因是测试样本随日期老化。现将样本设为相对当前时间，避免之后再次自然失效。

首页 `SyncAlertBar` 把“只有重试队列、没有失效链接警告”的情况显示为“下载链接待复核”，容易让用户误以为链接仍可下载。现将持续失败/等待重试作为同步异常，只有 `lastBatchWarnings` 才使用链接待复核文案，并增加两项前端回归测试。

状态摘要此前只检查 `Date.parse(lastBatchAt) > staleThreshold`。当 KV 内的 JSON 合法、时间字符串却不可解析时，比较结果会是 `NaN`，从而错误地显示为未停滞。现在无效、缺失或未来时间均按 stale 处理，并增加路由级测试。首页 `compact=1` 原先虽然省掉 7 日趋势和事件响应体，仍会先构造、排序事件数组再将其丢弃；现已在 compact 路径跳过这部分工作。

## 尚需留意的边界

版本 URL 匹配器为处理文件名中的 `%20`，会对整条 URL 调用 `decodeURIComponent`。该函数也会解码 URI 保留分隔符；RFC 3986 建议先划分 URI 组件再解码，因为解码保留字符可能改变 URI 解释。[3] MDN 说明 `decodeURI` 会解码空格等内容、同时保留作为 URI 语法的分隔符。[4] 目前这个函数只用于版本一致性启发式检查，不用于发起下载或授权；本次没有发现可直接利用的下载绕过。后续可考虑只解码 pathname/文件名，或改用保留分隔符的处理方式，并覆盖 `%20`、`%2F`、`%3F`、`%23` 与非法转义样本。

状态摘要通过 `ETag` 和 `Cache-Control: public, max-age=30, stale-while-revalidate=60` 提供缓存语义。Cloudflare CDN 文档说明，在缓存规则未禁用 stale serving 时，`stale-while-revalidate` 可在后台重验证期间继续返回过期副本，`ETag`/`If-None-Match` 可避免完整重取。[5] 运营配置若加入 `no-cache`、`must-revalidate` 或相冲突的共享缓存规则，应重新验证首页状态接口的缓存表现。

## 验证结果

修复后 Workers 全部测试 **246/246** 通过，TypeScript 类型检查、171 条目录校验和生产依赖审计通过。Web 全部测试 **54/54** 通过，TypeScript 与生产构建通过；SEO 预渲染生成 171 个软件详情页、73 个 slug 别名页、4 个静态页及 sitemap。构建仍输出已有的根 `package.json` `MODULE_TYPELESS_PACKAGE_JSON` 提示，未为消除此提示而更改模块模式。所有新变更均通过 `git diff --check`。

本次只验证本地源码和构建，没有触发生产部署或生产同步任务。

## References

[1]: https://github.com/advisories/GHSA-4m76-xfj5-7975 "Hono mount 路由前缀中间件绕过公告"
[2]: https://github.com/advisories/GHSA-h7mg-cq63-vhpq "Hono RegExpRouter 通配符中间件绕过公告"
[3]: https://www.rfc-editor.org/rfc/rfc3986 "RFC 3986 URI 通用语法"
[4]: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/decodeURI "MDN decodeURI"
[5]: https://developers.cloudflare.com/cache/concepts/revalidation/ "Cloudflare 缓存重验证"
