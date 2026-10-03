import { Hono } from 'hono';
import type { Env, SoftwareEntry } from '../types';
import catalogData from '../data/catalog.json';
import { getSyncedCatalog } from '../sync';
import { softwareSlug } from '../../../shared/constants';
import { getReports, recordFailureReport, reportHideThreshold } from '../reportStore';

/**
 * 下载失效上报路由
 *
 * 挂载于 `/api/report`：
 * - POST /:id   上报一次「下载失效」（幂等计数，无需鉴权）
 * - GET  /      查看上报汇总（透明展示，便于运营判断是否下线）
 *
 * 设计要点：
 * - 上报只计数，不阻断下载：累计达到阈值后仅由目录接口标记 `unavailable`，
 *   由前端置底并加标签，避免误报直接让可用软件消失。
 * - 用 URL 中的 id / slug 在 catalog 中校验存在性，未知软件返回 404，
 *   防止垃圾请求写入任意 key（含原型链键）。
 * - 复用原生 RateLimit binding 限流（key 前缀 `report:` 与下载分开计数）。
 */
const report = new Hono<{ Bindings: Env }>();

const catalog = catalogData as SoftwareEntry[];
/** 上报接口响应禁止缓存 */
const NO_STORE = 'no-cache, no-store, must-revalidate';

/** 在目录中查找软件：先按 id 精确匹配，再按版本无关 slug 匹配 */
function findSoftware(list: SoftwareEntry[], id: string): SoftwareEntry | undefined {
  return list.find((s) => s.id === id) ?? list.find((s) => softwareSlug(s.id) === id);
}

/**
 * POST /api/report/:id — 上报一次下载失效
 *
 * 支持 id 或版本无关 slug（与 /download、/api/catalog/:id 行为一致）。
 * 返回该软件累计上报数与是否已达「暂不可用」阈值。
 */
report.post('/:id', async (c) => {
  const id = c.req.param('id');

  // 限流：每 IP 每分钟 60 次（与下载计数分离，避免互相挤占）
  if (c.env.DOWNLOAD_RATE_LIMIT) {
    const ip = c.req.header('CF-Connecting-IP') ?? 'unknown';
    try {
      const result = await c.env.DOWNLOAD_RATE_LIMIT.limit({ key: `report:${ip}` });
      if (!result.success) {
        return c.json({ error: 'rate_limited', message: 'Too many reports' }, 429);
      }
    } catch {
      // 限流服务故障时放行（fail-open）
    }
  }

  const synced = await getSyncedCatalog(c.env, catalog);
  const software = findSoftware(synced, id);
  if (!software) {
    return c.json({ error: 'not_found', message: 'Software not found' }, 404);
  }

  const { count, hidden } = await recordFailureReport(c.env, software.id);
  c.header('Cache-Control', NO_STORE);
  return c.json({ ok: true, id: software.id, count, hidden });
});

/**
 * GET /api/report — 上报汇总
 *
 * 返回按上报次数降序的列表与当前生效阈值，便于站长/运营查看哪些软件被标记。
 */
report.get('/', async (c) => {
  const reports = await getReports(c.env);
  const threshold = reportHideThreshold(c.env);
  const data = Object.entries(reports.software)
    .map(([id, rec]) => ({
      id,
      count: rec.count,
      lastReported: rec.lastReported,
      unavailable: rec.count >= threshold,
    }))
    .sort((a, b) => b.count - a.count);

  c.header('Cache-Control', NO_STORE);
  return c.json({ data, threshold });
});

export default report;
