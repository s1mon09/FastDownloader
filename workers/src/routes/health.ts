import { Hono } from 'hono';
import type { Env, SoftwareEntry } from '../types';
import { APP_VERSION } from '../version';
import catalogData from '../data/catalog.json';

/**
 * 健康检查路由
 *
 * 挂载于 `/api/health`：
 * - GET /   返回服务状态、版本信息、软件目录数量
 */
const health = new Hono<{ Bindings: Env }>();

health.get('/', (c) => {
  const catalog = catalogData as SoftwareEntry[];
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
      'guide',
      'download-proxy',
      'range-support',
      'kv-cache',
      'download-stats',
      'top-ranking',
    ],
    timestamp: new Date().toISOString(),
  });
});

export default health;
