import { Hono } from 'hono';
import type { Env } from '../types';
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
  const catalog = catalogData as unknown[];
  return c.json({
    status: 'ok',
    version: APP_VERSION,
    uptime: 'n/a',
    upstreamConfigured: Boolean(c.env.UPSTREAM_API),
    catalogCount: catalog.length,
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
