# FastDownloader 统计与反馈并发写入架构评估

评估日期：2026-10-30
代码基线：`560582c`（`main`）

## 结论

建议将 **SQLite-backed Durable Objects 作为统计与反馈的权威写入存储**，而不是仅把现有 KV 更新搬进 Queues。Durable Objects 能把冲突更新路由到同一对象，并在同步 SQLite 事务中一次性完成读取、去重和计数；Cloudflare 将强一致协调与避免竞争列为其适用场景。[1] [2]

Queues 可以缓冲突发并批量处理下载统计，但它本身不提供原子计数，也不保证恰好一次或消息顺序。要避免重复和丢计数，仍需在消费者端以 Durable Object 或其他事务数据库做幂等更新。因此，**当前规模优先直写 Durable Objects；只有当下载流量突发或需要离线缓冲时，再为下载统计增加 Queue**。用户反馈需要在 HTTP 响应中返回最新计数、重复状态和是否达阈值，不适合异步排队后立即返回。

## 当前实现中的竞争与语义

`workers/src/statsStore.ts` 将所有软件统计聚合进一个 `stats:v2` KV key。每次成功代理或重定向下载后，`recordDownload()` 先读取整份对象，在内存里给总数和单软件计数加一，再写回同一 key。下载响应通过 `waitUntil()` 异步记录，不阻塞安装包传输。两个 Worker 实例并发读取相同旧值时，后写入的一方可能覆盖前一方，所以总下载数和单软件数都会少计。

`workers/src/reportStore.ts` 把全部软件的反馈也读改写到一个 `reports:v1` key。它不仅更新计数，还要原子地判断 reporter/device 是否重复、检查版本是否改变、重置或保留历史计数，再返回 `hidden` 和 `duplicate`。这类操作若并发读改写，可能发生重复身份同时通过检查，或两个反馈互相覆盖。当前 KV 写入异常还会被吞掉，接口仍返回成功结果，意味着存储故障时可能出现用户看到“已成功”但数据没有持久化的情况。

线上公开统计当前显示 852 次下载、131 个有记录的软件；反馈摘要有 4 条软件记录，累计计数很少。这是现有总量快照，不是每日流量或峰值请求率，不能据此作正式容量承诺。目录接口带 5 分钟边缘缓存，而下载计数写发生在每次成功代理/重定向上；反馈上报还经过来源校验、PoW、限流和服务端探测。

## 两种方案在本项目中的适配

### Durable Objects：直接解决并发读改写

SQLite-backed Durable Object 的存储有强一致性；Cloudflare 运行时通过输入/输出门控避免储存操作交错造成的竞态。多个相关 SQL 写入可放在 `transactionSync()` 中：同步回调成功则提交，抛错则回滚。[2] [3] 新的 DO namespace 应使用 SQLite 存储。[1]

统计可以由 `StatsDO` 暴露 `increment(softwareId)`：在事务中对软件行执行 `downloads = downloads + 1`，并更新该存储分片的总量和时间。避免重新序列化整个目录统计 JSON。反馈由 `ReportsDO` 暴露 `recordReport(...)`：在一个事务中检查 reporter/device 唯一键、处理版本重置、更新计数并生成响应结果。建议用 SQL 唯一约束表达身份去重，而不是继续把身份数组作为一个大 JSON 值读改写。反馈写入失败时应返回可重试的 503，而不是沿用当前“吞掉写入失败但返回成功”的行为。

最简单的首期实现是每类数据一个对象（StatsDO 与 ReportsDO），部署和读取都简单，且当前流量快照很小；它可以消除同一对象内的 KV 读改写竞态。但单个全局 DO 会把该类的所有流量串行化，Cloudflare 明确建议不要让一个全局 DO 承接持续增长的全部请求。[1] 因此，统计应在上线前设定分片策略或清晰的扩容门槛。可选做法是按 `softwareId` 的稳定哈希路由到 8–16 个 StatsDO 分片；每个软件始终落在同一分片，各分片内部原子递增。全局总量和 Top 榜在读取时并行汇总这些分片，单软件详情只读一个分片。分片数必须成为有版本的配置，改变路由规则时要有迁移方案。反馈写入很稀疏，且目录状态需要读取完整反馈快照；首期单独一个 ReportsDO 更简单，若将来成为热点，再按软件分片并维护只读投影。

### Queues：缓冲与批处理，不是原子性本身

Queues 适合把下载事件从用户请求中解耦，consumer 可按最多 100 条或最多等待 60 秒组成批次（默认批次大小为 10，默认等待 5 秒）。批处理能减少 consumer 调用次数、缓冲短时突发，但 Queue 的计费按消息操作而不是按批次数。[4] [5] [6]

Queues 默认至少一次投递，极少数情况下同一消息会重复；并且不保证按发送顺序投递。consumer 默认可自动扩容，配置允许多个并发 invocation。因此，不能再让 consumer 并行执行 KV 读改写，否则仍会发生丢计数；必须在事务存储里执行幂等更新。[4] [5] [7] 推荐的队列版至少需要一个稳定事件 ID、consumer 幂等收据、原子增量、逐条 ack/retry、DLQ 与队列积压监控。若消息已入队而 consumer 写入成功后崩溃，重投消息必须被事件 ID 去重。

下载统计在业务上可以接受几秒延迟，因此 Queue 可作为未来的缓冲层；但入队失败、达到队列限制或消息过期仍是需要处理的故障路径。Cloudflare 文档指出，`waitUntil()` 中 Queue `send()` 的错误不会返回给已经结束的 HTTP 响应，必须明确监控或设计补偿。[5] 反馈接口则必须同步计算 `count/hidden/duplicate` 并马上返回，Queue-only 会使返回值暂时不准；若采用队列只能先返回“已接收、稍后生效”的新 API 语义，或仍同步调用 DO，这会增加复杂度，不建议。

## 成本与运维边界

若 Cloudflare 账户使用 Workers Free，Durable Objects SQLite 目前包含每日 100,000 次请求、100,000 行写入、500 万行读取和总计 5 GB 存储；超出任一免费额度后，该类操作会失败，而不是无限继续计费。DO 写入量需按实际 SQL 行数和索引更新量评估。[3]

Queues Free 包含每日 10,000 次操作，消息保留 24 小时。小于 64 KB 的消息通常一次写入、一次读取、一次删除，约 3 次操作；因此粗略上限约 3,333 条成功消费消息/天，重试会额外增加读取操作。[6] [8] 这使 Queue 的免费操作预算明显比 DO 请求额度更容易受高下载量影响。具体账户是否为 Free、DO/Queues 的当前用量与账单需在 Cloudflare Dashboard 核实；本评估不假定账户套餐。

两种方案都要求改 Wrangler 配置、Env 类型、Worker 测试和生产部署流程。DO 需要声明 binding 与 SQLite class，并在部署时创建 namespace；Cloudflare 当前文档提供 `exports` 声明方式，也有既有迁移流程。[9] Queue 还需要创建队列、生产者 binding、consumer 配置、重试/DLQ，以及单独监控消息积压。对于现有低量统计，Queue 增加的组件多于它带来的收益。

## 建议的迁移步骤

1. 先明确统计口径与保留期。当前路由在每个成功代理/重定向请求记录一次；若客户端重试或分段下载产生多个成功请求，它们会被分别计数。DO 能防并发覆盖，但不会自动把多个 HTTP 请求识别成一次“用户下载”。此外，KV 的 `stats:v2` 是最后一次写后 30 天无更新才过期，`reports:v1` 是最后一次写后 180 天无更新才过期；DO 不会自动继承 KV TTL，需要决定是否保留该空闲过期行为，或改成明确的滚动保留/永久计数策略。
2. 新增 SQLite-backed DO 与单元测试，先保留现有 API 的 JSON 响应契约。为统计设计原子 SQL 更新；为反馈设计事务、唯一身份键与版本重置。明确 DO 暂时不可用时下载仍成功但统计失败需告警；反馈则返回 503，以免谎报持久化成功。
3. 迁移 KV 基线时避免“读旧快照”和“新写入”并发造成重复或遗漏。建议采用短暂切换窗口：暂停旧写、读取并导入 `stats:v2` 与 `reports:v1`、切换新写入到 DO，再核对总数和抽样软件；或实现带迁移水位/事件 ID 的双写对账。不要无水位地同时把整份 KV 快照与新事件相加。
4. 先在测试环境或预发布 Worker 验证并发增量（同一 softwareId 同时发起大量写入）、反馈 reporter/device 重复竞争、版本变化重置、坏输入、DO 错误响应和部署回滚。上线后看一段时间对账与错误指标，再删除旧 KV 写路径。
5. 初次上线不引入 Queue。若后续下载峰值需要缓冲，再只给下载统计增加 Queue，采用事件 ID 幂等消费到 StatsDO，并设置小批次、短等待、DLQ、积压告警与重放流程。反馈继续同步写 ReportsDO。

## References

[1]: https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/ "Rules of Durable Objects"
[2]: https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/ "SQLite-backed Durable Object Storage"
[3]: https://developers.cloudflare.com/durable-objects/platform/pricing/ "Durable Objects Pricing"
[4]: https://developers.cloudflare.com/queues/reference/delivery-guarantees/ "Queues Delivery Guarantees"
[5]: https://developers.cloudflare.com/queues/reference/how-queues-works/ "How Cloudflare Queues Works"
[6]: https://developers.cloudflare.com/queues/configuration/batching-retries/ "Queues Batching, Retries and Delays"
[7]: https://developers.cloudflare.com/queues/configuration/consumer-concurrency/ "Queues Consumer Concurrency"
[8]: https://developers.cloudflare.com/queues/platform/pricing/ "Queues Pricing"
[9]: https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/ "Durable Object Class Exports and Migrations"
