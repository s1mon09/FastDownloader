import { Hono } from 'hono';
import type { Env } from '../types';
import { getMirrorHealth } from '../mirrorHealth';

const mirrorHealth = new Hono<{ Bindings: Env }>();

/** GET /api/mirror-health — 服务端出口视角的镜像 24 小时状态摘要与时间序列。 */
mirrorHealth.get('/', async (c) => {
  const result = await getMirrorHealth(c.env);
  c.header('Cache-Control', 'public, max-age=120, stale-while-revalidate=300');
  return c.json(result);
});

export default mirrorHealth;
