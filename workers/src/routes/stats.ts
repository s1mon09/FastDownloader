import { Hono } from 'hono';
import type { Env } from '../types';
import catalogData from '../data/catalog.json';

/**
 * 下载统计路由
 *
 * 挂载于 `/api/stats`：
 * - GET /           获取全局下载统计
 * - POST /:id       记录一次下载（由前端/客户端在发起下载时调用）
 * - GET /:id        获取指定软件的下载统计
 * - GET /top/ranked 获取下载量排行 Top 10
 *
 * 统计数据存储在 KV 中，key 格式：
 *   stats:global          → { totalDownloads: number, uniqueSoftware: number, lastUpdated: string }
 *   stats:software:{id}   → { downloads: number, lastDownloaded: string }
 */
const stats = new Hono<{ Bindings: Env }>();

const GLOBAL_KEY = 'stats:global';
const SOFTWARE_KEY_PREFIX = 'stats:software:';
const STATS_TTL = 86400 * 30; // 30 天

/** 动态统计接口的缓存策略：禁止缓存，避免浏览器/CDN 持有陈旧计数。 */
const STATS_CACHE_CONTROL = 'no-cache, no-store, must-revalidate';

const catalog = catalogData as Array<{ id: string; name: string }>;

interface GlobalStats {
  totalDownloads: number;
  uniqueSoftware: number;
  lastUpdated: string;
}

interface SoftwareStats {
  downloads: number;
  lastDownloaded: string;
}

/**
 * GET /api/stats — 获取全局下载统计
 *
 * 无数据时返回 lastUpdated: null，避免用当前时间戳误导调用方以为已有数据。
 */
stats.get('/', async (c) => {
  const global = await c.env.CATALOG_CACHE.get<GlobalStats>(GLOBAL_KEY, 'json');
  c.header('Cache-Control', STATS_CACHE_CONTROL);
  return c.json({
    data: global ?? {
      totalDownloads: 0,
      uniqueSoftware: 0,
      lastUpdated: null,
    },
  });
});

/**
 * GET /api/stats/top/ranked — 获取下载量排行
 *
 * 由于 KV 不支持范围查询，这里通过扫描已知 catalog 中的 id 来获取排名。
 * 这是一个简化实现，适用于软件数量有限的场景。
 *
 * 使用 Promise.all 并行读取所有软件的统计，将 N 次串行 KV 往返
 * 压缩为 1 次并行往返，显著降低延迟（catalog 13 项时约 13x 加速）。
 *
 * 路由注册顺序：放在 `/:id` 之前，避免参数路由意外捕获 "top"。
 */
stats.get('/top/ranked', async (c) => {
  const entries = await Promise.all(
    catalog.map(async (item) => {
      const softwareKey = `${SOFTWARE_KEY_PREFIX}${item.id}`;
      const s = await c.env.CATALOG_CACHE.get<SoftwareStats>(softwareKey, 'json');
      return {
        id: item.id,
        name: item.name,
        downloads: s?.downloads ?? 0,
        lastDownloaded: s?.lastDownloaded ?? null,
      };
    }),
  );

  // 按下载量降序排列
  entries.sort((a, b) => b.downloads - a.downloads);

  c.header('Cache-Control', STATS_CACHE_CONTROL);
  // 返回前 10
  return c.json({
    data: entries.slice(0, 10),
    total: entries.length,
  });
});

/**
 * POST /api/stats/:id — 记录一次下载
 *
 * 前端/客户端在用户点击下载按钮时调用此接口，
 * Worker 递增对应软件的下载计数与全局计数。
 */
stats.post('/:id', async (c) => {
  const softwareId = c.req.param('id');

  // 速率限制：每 IP 每分钟最多 30 次下载计数上报，防止统计灌水
  const ip = c.req.header('CF-Connecting-IP') ?? 'unknown';
  const rlKey = `stats-post:${ip}`;
  try {
    const cur = (await c.env.CATALOG_CACHE.get<number>(rlKey, 'json')) ?? 0;
    if (cur >= 30) {
      return c.json({ error: 'rate_limited', message: 'Too many requests' }, 429);
    }
    await c.env.CATALOG_CACHE.put(rlKey, JSON.stringify(cur + 1), { expirationTtl: 60 });
  } catch {
    // KV 故障时放行
  }

  // 校验 softwareId 合法性：必须存在于 catalog 中，防止统计灌水
  const valid = catalog.some((item) => item.id === softwareId);
  if (!valid) {
    return c.json({ error: 'not_found', message: `Software not found: ${softwareId}` }, 404);
  }

  // 读取现有统计数据
  const global = (await c.env.CATALOG_CACHE.get<GlobalStats>(GLOBAL_KEY, 'json')) ?? {
    totalDownloads: 0,
    uniqueSoftware: 0,
    lastUpdated: new Date().toISOString(),
  };

  const softwareKey = `${SOFTWARE_KEY_PREFIX}${softwareId}`;
  const software = (await c.env.CATALOG_CACHE.get<SoftwareStats>(softwareKey, 'json')) ?? {
    downloads: 0,
    lastDownloaded: new Date().toISOString(),
  };

  // 如果该软件之前没有下载记录，uniqueSoftware +1
  const isNewSoftware = software.downloads === 0;

  // 递增计数
  software.downloads += 1;
  software.lastDownloaded = new Date().toISOString();

  global.totalDownloads += 1;
  if (isNewSoftware) {
    global.uniqueSoftware += 1;
  }
  global.lastUpdated = new Date().toISOString();

  // 写回 KV
  await c.env.CATALOG_CACHE.put(softwareKey, JSON.stringify(software), {
    expirationTtl: STATS_TTL,
  });
  await c.env.CATALOG_CACHE.put(GLOBAL_KEY, JSON.stringify(global), {
    expirationTtl: STATS_TTL,
  });

  c.header('Cache-Control', STATS_CACHE_CONTROL);
  return c.json({ data: { softwareId, downloads: software.downloads } });
});

/**
 * GET /api/stats/:id — 获取指定软件的下载统计
 *
 * 无数据时返回 lastDownloaded: null。
 */
stats.get('/:id', async (c) => {
  const softwareId = c.req.param('id');
  const softwareKey = `${SOFTWARE_KEY_PREFIX}${softwareId}`;
  const software = await c.env.CATALOG_CACHE.get<SoftwareStats>(softwareKey, 'json');

  c.header('Cache-Control', STATS_CACHE_CONTROL);
  return c.json({
    data: software ?? {
      downloads: 0,
      lastDownloaded: null,
    },
  });
});

export default stats;
