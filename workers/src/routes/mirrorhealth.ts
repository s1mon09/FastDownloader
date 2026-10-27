import { Hono } from 'hono';
import type { Env } from '../types';
import { getMirrorHealth } from '../mirrorHealth';

const mirrorHealth = new Hono<{ Bindings: Env }>();

/** GET /api/mirror-health — 服务端出口视角的镜像状态摘要与时间序列（默认 24 小时，可选 7 天）。 */
mirrorHealth.get('/', async (c) => {
  const requested = c.req.query('hours');
  const windowHours = requested === '168' ? 168 : 24;
  const result = await getMirrorHealth(c.env, windowHours);
  c.header('Cache-Control', 'public, max-age=120, stale-while-revalidate=300');
  return c.json(result);
});

export default mirrorHealth;
