import { Hono } from 'hono';
import type { Env, SoftwareEntry } from '../types';
import { APP_VERSION } from '../version';
import catalogData from '../data/catalog.json';
import { getSyncState, derivePersistentFailures } from '../sync';
import { githubLimitedUntil, isGitHubLimited } from '../githubLimit';

/**
 * 健康检查路由
 *
 * 挂载于 `/api/health`：
 * - GET /   返回服务状态、版本信息、软件目录数量、定时同步健康度
 *
 * 定时同步停滞（stale）不会改变 HTTP 状态码或顶层 status，避免影响基础存活探测；
 * 通过 sync.healthy / sync.stale 字段暴露给监控系统解析告警。
 */
const health = new Hono<{ Bindings: Env }>();

/** 定时同步超过该时长未运行即视为停滞（cron 每 15 分钟一次，留足冗余） */
const STALE_MS = 35 * 60 * 1000;

health.get('/', async (c) => {
  const catalog = catalogData as SoftwareEntry[];
  // 同步状态：一次读取游标/健康度/失败记录（DO 内原子返回）
  const syncState = await getSyncState(c.env);
  const syncHealth = syncState.health;
  const stale =
    !syncHealth?.lastBatchAt
    || Date.now() - new Date(syncHealth.lastBatchAt).getTime() > STALE_MS;
  // 持续失效条目从连续失败记录实时派生（手动修复后立即反映）
  const persistentFailures = derivePersistentFailures(syncState.failures);

  // 前端每 60 秒探活一次，外部监控拨测通常也是分钟级：给边缘 15 秒缓存，
  // 既能把重复探活挡在 DO 之前（本接口要读取完整同步状态），
  // 15 秒的滞后对状态徽章和告警判定都可忽略。
  c.header('Cache-Control', 'public, max-age=15, stale-while-revalidate=30');

  return c.json({
    status: 'ok',
    version: APP_VERSION,
    uptime: 'n/a',
    upstreamConfigured: Boolean(c.env.UPSTREAM_API),
    catalogCount: catalog.length,
    // 家族条目（如 OpenJDK 的各版本成员）在公开目录中隐藏；同时单独报告可见数，
    // 避免 health 的原始条目数与 /api/catalog 的公开列表数产生口径混淆。
    visibleCatalogCount: catalog.filter((item) => !item.hidden).length,
    features: [
      'catalog',
      'download-proxy',
      'range-support',
      'kv-cache',
      'download-stats',
      'top-ranking',
    ],
    // 定时同步健康度：供外部监控/拨测解析（stale=true 视为需要告警）
    sync: {
      healthy: !stale,
      stale,
      lastBatchAt: syncHealth?.lastBatchAt ?? null,
      lastBatchSuccess: syncHealth?.lastBatchSuccess ?? 0,
      lastBatchFailed: syncHealth?.lastBatchFailed ?? 0,
      lastCycleCompletedAt: syncHealth?.lastCycleCompletedAt ?? null,
      cyclesCompleted: syncHealth?.cyclesCompleted ?? 0,
      // 连续失败达阈值的条目（长期失效上游）
      persistentFailures,
      // GitHub 配额诊断：未配置 GITHUB_TOKEN 时匿名配额仅 60/h，
      // 共享出口 IP 很容易被同步任务打满，是历史版本/版本同步间歇失败的常见原因。
      github: {
        tokenConfigured: Boolean(c.env.GITHUB_TOKEN),
        rateLimited: isGitHubLimited(),
        limitedUntil: isGitHubLimited()
          ? new Date(githubLimitedUntil()).toISOString()
          : null,
      },
    },
    timestamp: new Date().toISOString(),
  });
});

export default health;
