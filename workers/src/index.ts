import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env } from './types';
import catalogRoute from './routes/catalog';
import guide from './routes/guide';
import download from './routes/download';
import health from './routes/health';
import stats from './routes/stats';
import syncRoute from './routes/sync';
import { syncAll } from './sync';
import localCatalog from './data/catalog.json';
import type { SoftwareEntry } from './types';

/**
 * 镜像下载加速平台 - Cloudflare Workers 入口
 *
 * 路由总览：
 *   GET /api/health            健康检查
 *   GET /api/catalog           获取软件目录（?category= / ?q=）
 *   GET /api/catalog/:id       获取指定软件详情
 *   GET /api/guide/:manager    获取换源指南
 *   GET /api/guides            获取指南列表
 *   GET /api/stats             获取全局下载统计
 *   GET /api/stats/:id         获取指定软件下载统计
 *   POST /api/stats/:id        记录一次下载
 *   GET /api/stats/top/ranked  获取下载量排行
 *   GET /api/sync              获取同步状态
 *   POST /api/sync             触发全量同步（需 SYNC_TOKEN）
 *   POST /api/sync/:id         触发单个软件同步（需 SYNC_TOKEN）
 *   GET /download/:softwareId  流式代理下载（?platform=windows|macos|linux）
 */
const app = new Hono<{ Bindings: Env }>();

/**
 * CORS 配置：限制允许的 origin 为已知前端域名，避免任意网站跨域调用 API。
 * - Cloudflare Pages 前端
 * - 自定义 API 域名（同源）
 * - 本地开发地址
 * 写接口（POST /api/sync、POST /api/stats/:id）受到保护，防止恶意网页滥用。
 */
const ALLOWED_ORIGINS = new Set<string>([
  'https://mirror-download-station.pages.dev',
  'https://api.kodao.site',
  'http://localhost:5173', // Vite dev
  'http://127.0.0.1:5173',
  'http://localhost:8787', // Wrangler dev
  'http://127.0.0.1:8787',
]);

app.use('*', cors({
  origin: (origin) => (origin && ALLOWED_ORIGINS.has(origin)) ? origin : null,
  allowMethods: ['GET', 'POST', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization'],
  exposeHeaders: ['Content-Disposition', 'Content-Length', 'Content-Range'],
  maxAge: 86400,
}));

// 安全响应头中间件：为所有响应注入安全头，防止 MIME 嗅探 / 点击劫持 / Referrer 泄漏
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
  c.header('X-Frame-Options', 'DENY');
  c.header(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' https:; font-src 'self' data:;",
  );
});

// 路由挂载
app.route('/api/catalog', catalogRoute);
app.route('/api/guide', guide);
app.route('/api/guides', guide); // 复数别名：返回指南列表
app.route('/api/stats', stats);
app.route('/api/sync', syncRoute);
app.route('/download', download);
app.route('/api/health', health);

// 根路径说明
app.get('/', (c) => {
  return c.json({
    name: 'mirror-download-platform',
    version: '1.3.0',
    endpoints: [
      'GET /api/health',
      'GET /api/catalog',
      'GET /api/catalog/:id',
      'GET /api/guides',
      'GET /api/guide/:manager',
      'GET /api/guide/:manager/commands',
      'GET /api/stats',
      'GET /api/stats/:id',
      'POST /api/stats/:id',
      'GET /api/stats/top/ranked',
      'GET /api/sync',
      'POST /api/sync',
      'POST /api/sync/:id',
      'GET /download/:softwareId?platform=windows|macos|linux',
    ],
  });
});

// 404 兜底：不回显完整路径，仅提示资源不存在
app.notFound((c) => {
  return c.json({ error: 'not_found', message: 'Resource not found' }, 404);
});

// 全局错误处理：对外返回通用错误信息，详细错误仅记录到日志，避免泄露内部实现
app.onError((err, c) => {
  console.error('Unhandled error:', err);
  return c.json({ error: 'internal_error', message: 'Internal server error' }, 500);
});

/**
 * Cloudflare Workers Scheduled 事件（Cron Trigger）
 *
 * 每天 03:00 UTC（北京时间 11:00）自动同步所有可同步软件。
 * 在 wrangler.toml 中配置 triggers.crons。
 *
 * 使用 waitUntil 确保 cron 执行不阻塞事件返回。
 */
export default {
  fetch: app.fetch,
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    const local = localCatalog as SoftwareEntry[];
    // 使用 waitUntil 避免事件提前终止
    ctx.waitUntil(
      (async () => {
        try {
          const { result } = await syncAll(local, env);
          console.log(`[cron] sync completed: success=${result.success} failed=${result.failed} skipped=${result.skipped}`);
        } catch (e) {
          console.error('[cron] sync failed:', e instanceof Error ? e.message : String(e));
        }
      })(),
    );
  },
};
