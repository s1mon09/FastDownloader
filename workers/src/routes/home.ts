import { Hono } from 'hono';
import type { Env } from '../types';
import { getCatalog, withReportStatus, toListEntry, listSignature } from './catalog';
import { getStatsForDisplay } from '../statsStore';
import { buildStatsPayload, buildTopRankedPayload } from './stats';
import { createWeakEtag, matchesEtag } from '../httpCache';

/**
 * 首屏聚合接口
 *
 * 挂载于 `/api/home`：
 * - GET /  一次返回首页三块数据：软件目录、全站统计、下载排行
 *
 * 合并前，首页要依次请求 /api/catalog、/api/stats、/api/stats/top/ranked：
 * 三个接口串起 3 次 Worker 调用，其中 stats 与 top/ranked 各自读取同一个
 * KV key（`stats:v2`），等于一次页面访问读两遍同样的数据。
 *
 * 合并后只剩 1 次调用、1 次统计 KV 读。目录部分与 `/api/catalog` 共用
 * 同一套读取与裁剪逻辑（getCatalog / withReportStatus / toListEntry），
 * 保证两处口径一致。
 *
 * 不含 `/api/health`：探活需要独立的轻量语义与 120 秒轮询节奏，混进
 * 聚合接口会让它变成「拉完 130 KB 才知道服务活着」。
 * 不含 `/api/status-summary`：该接口带 ETag/304 协商缓存，与聚合体的
 * 缓存粒度不同，混用会让 304 失效。
 */
const home = new Hono<{ Bindings: Env }>();

/** 与目录接口保持同一缓存策略：目录为静态数据，5 分钟边缘缓存 */
const HOME_CACHE_CONTROL = 'public, max-age=300, stale-while-revalidate=600';

home.get('/', async (c) => {
  const entries = await getCatalog(c.env);
  // 家族成员（hidden）不进列表，与 /api/catalog 的过滤口径一致
  const visible = entries.filter((entry) => !entry.hidden);

  const [withStatus, stats] = await Promise.all([
    withReportStatus(c.env, visible),
    getStatsForDisplay(c.env),
  ]);

  const list = withStatus.map(toListEntry);
  // 与 /api/catalog 同一套协商缓存语义：目录或下载量未变时回 304，
  // 回访用户不必重下 130 KB 聚合体。
  const etag = createWeakEtag([
    listSignature(list),
    stats.totalDownloads ?? 0,
    stats.lastUpdated ?? null,
  ]);
  c.header('Cache-Control', HOME_CACHE_CONTROL);
  c.header('ETag', etag);
  if (matchesEtag(c.req.header('If-None-Match'), etag)) return c.body(null, 304);

  return c.json({
    catalog: list,
    stats: buildStatsPayload(stats),
    topRanked: buildTopRankedPayload(stats),
  });
});

export default home;
