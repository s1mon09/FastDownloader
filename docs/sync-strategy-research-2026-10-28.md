# FastDownloader 同步策略研究（2026-10-28）

## 生产网页实测

- `https://kodao.site/` 首页可正常加载，状态摘要显示同步最近批次成功，未发现前端控制台错误。
- `https://kodao.site/status` 可正常加载；服务端历史中存在大量 403/超时镜像样本，页面总体显示降级，但 `/api/status-summary` 的 `sync.persistentFailures` 已为空。
- 状态页资源请求曾观察到两次 `/api/health`；已在 `web/src/api.ts` 增加 5 秒 TTL 和并发请求复用。
- `/api/status-summary` 当前将镜像问题与目录同步问题共同压缩为 `overall=degraded`，后续可增加影响域字段，避免用户误解为整个下载站故障。

## 官方依据

1. Cloudflare Workers Limits: 免费计划每次 Worker invocation 的 subrequests 上限为 50；KV 读写、Fetch 和重定向都计入；付费计划默认 10,000。\n   https://developers.cloudflare.com/workers/platform/limits/
2. Cloudflare Cron Triggers: Cron 运行 UTC；触发器变更可能需要最多 15 分钟传播；可在 Cron Events/Observability 查看历史；也可由 Workflows 的 schedule 替代。\n   https://developers.cloudflare.com/workers/configuration/cron-triggers/
3. GitHub REST API Best Practices: 使用认证请求、ETag/If-None-Match 条件请求；避免高并发轮询；遇到限流按 Retry-After 或指数退避。\n   https://docs.github.com/en/rest/guides/best-practices-for-using-the-rest-api
4. Cloudflare KV: 适合读多写少和缓存；跨边缘最终一致，更新在其他位置可能延迟 60 秒以上；不适合需要原子读写事务的场景。\n   https://developers.cloudflare.com/kv/concepts/how-kv-works/
5. Cloudflare Workflows: 支持持久化步骤、自动重试、睡眠/恢复；Workflows 仍继承 subrequest 限制，免费计划单实例为 50，因此应按软件拆分步骤或实例，不能直接把大批量任务整体搬入。\n   https://developers.cloudflare.com/workflows/\n   https://developers.cloudflare.com/workflows/reference/limits/
6. GitHub Actions schedule: 定时任务可能因整点高负载延迟或丢弃；仅在默认分支运行，公开仓库 60 天无活动可能自动禁用。\n   https://docs.github.com/en/actions/using-workflows/events-that-trigger-workflows#schedule

## 重构结论

短期：保留 Cron 小批次，加入 GitHub API ETag/If-None-Match 与 per-resource 缓存，减少 GitHub API 配额和响应体。

中期：将同步器拆成 `load cursor -> fetch metadata -> resolve assets/checksum -> validate -> persist`，每个软件单独记录状态；把镜像探测从目录同步 invocation 完全隔离。

长期：若需要自动重试、暂停/恢复和失败步骤重跑，评估 Cloudflare Workflows；不要直接复制现有批处理逻辑，否则仍会触发单实例 subrequest 限制。
