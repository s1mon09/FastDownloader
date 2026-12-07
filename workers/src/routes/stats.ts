import { Hono } from 'hono';
import type { Env } from '../types';
import catalogData from '../data/catalog.json';
import { getStatsForDisplay } from '../statsStore';

/**
 * 下载统计路由
 *
 * 挂载于 `/api/stats`：
 * - GET /           获取全局下载统计
 * - GET /:id        获取指定软件的下载统计
 * - GET /top/ranked 获取下载量排行 Top 10
 *
 * 统计由下载代理（routes/download.ts）按实际代理流量自动递增，
 * 不提供手动上报接口，避免外部刷量与统计口径不一致。
 *
 * 数据存储见 statsStore.ts：单 key `stats:v2` 聚合，
 * 所有读取仅 1 次 KV 读（旧版 top 排行需 N 次读）。
 */
const stats = new Hono<{ Bindings: Env }>();

/**
 * 统计接口的缓存策略：公开短缓存。
 *
 * 统计是分钟级展示型数据，不需要逐请求实时；此前 no-store 让首页每次挂载
 * 都唤醒 Worker（Workers 免费版每日请求额度有限）。改为 public 短缓存后：
 *   - 60s 内的重复请求由 Workers Cache 在边缘直接返回，不执行 Worker；
 *   - stale-while-revalidate 允许边缘在后台刷新时先回旧值，进一步吸收突发。
 */
const STATS_CACHE_CONTROL = 'public, max-age=60, stale-while-revalidate=300';

const catalog = catalogData as Array<{ id: string; name: string; hidden?: boolean }>;

/**
 * 家族成员（hidden）不计入公开统计与排行：它们经家族父条目（如 openjdk）聚合展示，
 * 单独计数会让「收录软件数」「下载排行」出现网格中不存在的条目。
 */
const HIDDEN_IDS = new Set(catalog.filter((e) => e.hidden).map((e) => e.id));

/** 统计聚合结果（`stats:v2` 单 key 读取后的展示形态） */
type StatsDisplay = Awaited<ReturnType<typeof getStatsForDisplay>>;

/**
 * 全局统计的响应体。
 * 抽成纯函数供 `/api/stats` 与首屏聚合接口 `/api/home` 共用，
 * 避免两者各自实现一遍而口径不一致。
 */
export function buildStatsPayload(s: StatsDisplay) {
  return {
    data: {
      totalDownloads: s.totalDownloads ?? 0,
      uniqueSoftware: Object.keys(s.software ?? {}).filter((id) => !HIDDEN_IDS.has(id)).length,
      lastUpdated: s.lastUpdated ?? null,
    },
  };
}

/**
 * 下载量排行（Top 10）的响应体。
 * 与 buildStatsPayload 共用同一次 KV 读取结果。
 */
export function buildTopRankedPayload(s: StatsDisplay) {
  const entries = catalog
    .filter((item) => !item.hidden)
    .map((item) => {
      const st = s.software?.[item.id];
      return {
        id: item.id,
        name: item.name,
        downloads: st?.downloads ?? 0,
        lastDownloaded: st?.lastDownloaded ?? null,
      };
    });

  // 按下载量降序排列
  entries.sort((a, b) => b.downloads - a.downloads);

  return {
    data: entries.slice(0, 10),
    total: entries.length,
  };
}

/**
 * GET /api/stats — 获取全局下载统计
 *
 * 无数据时返回 lastUpdated: null，避免用当前时间戳误导调用方以为已有数据。
 */
stats.get('/', async (c) => {
  const s = await getStatsForDisplay(c.env);
  c.header('Cache-Control', STATS_CACHE_CONTROL);
  return c.json(buildStatsPayload(s));
});

/**
 * GET /api/stats/top/ranked — 获取下载量排行
 *
 * 统计已聚合在单 key 中，一次 KV 读即可获得全部软件计数。
 * 路由注册顺序：放在 `/:id` 之前，避免参数路由意外捕获 "top"。
 */
stats.get('/top/ranked', async (c) => {
  const s = await getStatsForDisplay(c.env);
  c.header('Cache-Control', STATS_CACHE_CONTROL);
  // 返回前 10
  return c.json(buildTopRankedPayload(s));
});

/**
 * GET /api/stats/:id — 获取指定软件的下载统计
 *
 * 无数据时返回 lastDownloaded: null。
 */
stats.get('/:id', async (c) => {
  const softwareId = c.req.param('id');
  const s = await getStatsForDisplay(c.env);
  // 仅取自有属性：software 为 JSON 反序列化得到的普通对象，
  // 直接下标访问 `__proto__` / `constructor` 会命中原型链上的对象而非统计数据。
  const st = Object.prototype.hasOwnProperty.call(s.software ?? {}, softwareId)
    ? s.software[softwareId]
    : undefined;

  c.header('Cache-Control', STATS_CACHE_CONTROL);
  return c.json({
    data: st ?? {
      downloads: 0,
      lastDownloaded: null,
    },
  });
});

export default stats;
