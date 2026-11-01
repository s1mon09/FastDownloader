# FastDownloader 统计与反馈 Durable Object 迁移运行手册

日期：2026-10-31
适用服务：`workers/` 中的 Cloudflare Worker
数据范围：下载统计（`stats:v2` / 旧版 stats keys）与失效反馈（`reports:v1`）

## 当前实现

`AggregateStore` 是 SQLite-backed Durable Object。下载统计的总量与软件计数在同一 `transactionSync()` 内递增；反馈的 reporter/device 去重、版本重置与计数更新也在一个同步事务内完成。事件 API 与现有 `/api/stats`、`/api/report` JSON 响应保持兼容。

新代码部署后，存储默认仍处于 `legacy` 模式，兼容现有 KV 数据。新版本的 legacy 读改写通过同一个 DO 租约串行化；迁移进入 `migrating` 后，新下载事件暂存在 DO pending，反馈写入暂停并返回 HTTP 503 与 `Retry-After: 3`。导入与切换在一个 DO SQLite 事务内完成，失败时事务回滚且迁移仍保持暂停，可在检查原因后重试。

## 首次生产迁移前的必做检查

1. 先在 staging 部署并验证本版本 Worker、DO SQLite 绑定和完整迁移流程；本地 `wrangler dev --local` 只能验证本地运行时，不证明生产绑定/权限/迁移注册已配置正确。
2. 检查 Cloudflare 账户中该 Worker 已登记的 Durable Object class migration tag。`wrangler.toml` 新增 `v1` / `AggregateStore`；仓库本身无法证明账户 registry 中不存在相同 tag。若 tag 已被使用，必须先设计新 tag/迁移方案，不能覆盖或复用。
3. 等待 Worker 新版本的全局发布完成，并确认旧版本请求已排空。旧版本没有 DO 租约，无法被新版本的 migration status 观察；不能在仍有旧版写者时切换。
4. 从独立的安全管理环境保管 `SYNC_TOKEN`。迁移端点只接受 `Authorization: Bearer <SYNC_TOKEN>`；不要把令牌放入 URL、日志或客户端代码。
5. 记录切换前的 `/api/stats` 总量、若干软件计数，以及 `/api/report` 反馈记录，作为导入后对账基线。

## 两阶段切换

先进入准备阶段：

```sh
curl -i -X POST 'https://api.kodao.site/api/storage/migration/prepare' \
  -H "Authorization: Bearer $SYNC_TOKEN"
```

通常返回 `202` 和 `phase: migrating`。若已经是 `active`，说明已切换；不要再次导入旧 KV。准备后可用同一 Bearer 令牌读取状态：

```sh
curl -fsS 'https://api.kodao.site/api/storage/migration' \
  -H "Authorization: Bearer $SYNC_TOKEN"
```

`liveLegacyWriters` 必须为 `0`。DO 会从最后一个受协调 legacy writer 释放时重新开始至少 60 秒的排空窗口，以等待 KV 最终一致性传播。若租约过期，DO 也会清除该租约并重新开始排空窗口；这不是旧版 Worker 写入已经停止的证明，仍须遵守上面的版本排空步骤。

Legacy lease 是新版本间的协调锁，不是 Cloudflare KV 的 fencing/CAS 令牌。若一个写者在租期后仍可能继续执行，KV 无法拒绝该迟到写入；如 lease 曾过期、写入请求超时或 Worker 发布仍有不确定的旧实例，不要只依靠计时器完成切换。先确认对应请求已终止、排空所有旧版本，再从最后一次可能的 legacy 写入完成后等待 KV 传播窗口并执行对账。代码会在已观察到的 lease 释放/过期时重置排空计时，但无法检测不使用 DO lease 的旧 Worker。

完成窗口后提交：

```sh
curl -i -X POST 'https://api.kodao.site/api/storage/migration/commit' \
  -H "Authorization: Bearer $SYNC_TOKEN"
```

提交端点读取当前 KV 的统计和反馈快照，并由 Durable Object 原子合并迁移期的下载 pending 计数、导入反馈、清除 pending 并切到 `active`。若返回 `425`，按状态和 `Retry-After` 等待后重试；若返回 `409`/`503`，迁移不会自动恢复到 legacy，请检查错误、保留写入暂停状态并修复后重试。不要通过重复手工写 KV 来“补数”。

## 切换后验证

- 确认迁移状态为 `active`，并对账总下载数、重点软件下载数和反馈样本。
- 检查 `/api/stats`、`/api/stats/:id`、`/api/stats/top/ranked`、`GET /api/report`、目录的 `reportCount`/`unavailable`。
- 监控 `[aggregate-store]`、`[stats]` 和 `[reports]` 错误；观察反馈端 503 与下载事件持久化错误。
- 切换完成后，旧 KV key 暂不删除，留作人工核对与恢复依据；本实现不会在迁移成功后自动清理旧 KV 数据。

## 回滚与保留边界

`active` 是单向数据路径切换：不能直接把 Worker 回滚到只读写 `stats:v2` / `reports:v1` 的旧代码，否则旧版本会在过期 KV 快照上继续写入，与 DO 的新数据分叉。若部署必须回滚，应回滚到兼容 `AGGREGATE_STORE` 的 DO-aware Worker；如需停用 DO，先制定反向迁移与写入暂停方案、从 DO 导出/对账后再切换，不能直接删除 namespace 或 SQLite 数据。

DO 中统计与反馈采用惰性 TTL（分别沿用约 30 天/180 天的空闲过期语义），在读取/写入时清理，不保证无访问期间立即物理删除。反馈 reporter hash 和设备标识属于伪名数据；应纳入站点隐私告知与存储保留审查。

## 验证记录（本次代码变更）

- Worker 类型检查、目录数据校验、完整单元测试和高危/严重依赖审计通过。
- Wrangler `deploy --dry-run` 能解析 `AGGREGATE_STORE` SQLite Durable Object 绑定。
- 本地 Wrangler/SQLite 实例健康检查成功，授权的 migration prepare 返回 `202`。本次未访问、未切换或修改 Cloudflare 生产数据。
