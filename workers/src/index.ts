import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env } from './types';
import { APP_VERSION } from './version';
import catalogRoute from './routes/catalog';
import guide from './routes/guide';
import download from './routes/download';
import ghproxy from './routes/ghproxy';
import health from './routes/health';
import stats from './routes/stats';
import report from './routes/report';
import syncRoute from './routes/sync';
import mirrorTest from './routes/mirrortest';
import rum from './routes/rum';
import { syncAll } from './sync';
import { submitChangedSoftware } from './indexnow';
import localCatalog from './data/catalog.json';
import type { SoftwareEntry } from './types';

/**
 * 路由总览：
 *   GET /api/health            健康检查
 *   GET /api/catalog           获取软件目录（?category= / ?q=）
 *   GET /api/catalog/:id       获取指定软件详情
 *   GET /api/guide/:manager    获取换源指南
 *   GET /api/guides            获取指南列表
 *   GET /api/stats             获取全局下载统计
 *   GET /api/stats/:id         获取指定软件下载统计
 *   GET /api/stats/top/ranked  获取下载量排行
 *   GET /api/mirror-test       获取可测镜像清单（按包管理器分组）
 *   POST /api/rum              前端 RUM 指标上报（Core Web Vitals）
 *   GET /api/sync              获取同步状态
 *   POST /api/sync             触发全量同步（需 SYNC_TOKEN）
 *   POST /api/sync/:id         触发单个软件同步（需 SYNC_TOKEN）
 *   GET /download/:softwareId  流式代理下载（?platform=windows|macos|linux）
 *   GET /api/gh?url=           流式代理 GitHub 资产 / raw 文件（加速）
 */
const app = new Hono<{ Bindings: Env }>();

/**
 * CORS 配置：限制允许的 origin 为已知前端域名，避免任意网站跨域调用 API。
 * 生产域名通过环境变量 ALLOWED_ORIGINS（逗号分隔）注入，避免硬编码；
 * 本地开发地址仅在未配置环境变量时默认放行，生产部署应显式配置。
 * 写接口（POST /api/sync）受 SYNC_TOKEN 保护，防止恶意网页滥用。
 */
const DEV_ORIGINS = [
  'http://localhost:5173', // Vite dev
  'http://127.0.0.1:5173',
  'http://localhost:8787', // Wrangler dev
  'http://127.0.0.1:8787',
  'http://localhost:4173', // Vite preview
  'http://127.0.0.1:4173',
];

const DEFAULT_PRODUCTION_ORIGINS = [
  'https://mirror-download-station.pages.dev',
  // Pages 每次部署都会生成独立预览域名（形如 https://<hash>.mirror-download-station.pages.dev），
  // 用通配符覆盖，避免访问 / 分享预览链接时所有 API 请求被 CORS 拦截
  'https://*.mirror-download-station.pages.dev',
  'https://api.kodao.site',
  'https://kodao.site',
  'https://*.kodao.site',
];

/**
 * 判断某个 origin 是否命中白名单条目。
 *
 * 条目支持 `*` 通配符（匹配除 `/` 外的任意字符），用于覆盖 Pages 的分支/部署预览域名。
 * 含通配符的条目必须同时包含 `.`，避免把 `*`、`https://*` 这类过宽条目理解为「允许所有站点」。
 */
function isOriginAllowed(origin: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => {
    if (!pattern.includes('*')) return origin === pattern;
    if (!pattern.includes('.')) return false;
    const escaped = pattern
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '[^/]*');
    return new RegExp(`^${escaped}$`, 'i').test(origin);
  });
}

/**
 * 判断请求是否来自本地开发环境（host 为 localhost / 127.0.0.1 / IPv6 环回）。
 *
 * 仅本地请求才并入 DEV_ORIGINS：生产请求（host=api.kodao.site 等）即使未配置
 * ALLOWED_ORIGINS，也不会默认放行 localhost 开发源，避免开发源在线上被信任。
 */
function isLocalRequest(reqUrl: string): boolean {
  try {
    const { hostname } = new URL(reqUrl);
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '[::1]' ||
      hostname === '::1'
    );
  } catch {
    return false;
  }
}

/** 解析允许的 origin 白名单（支持通配符）；未配置环境变量时使用内置默认值 */
function buildAllowedOrigins(env: { ALLOWED_ORIGINS?: string }, includeDev: boolean): string[] {
  const configured = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  // 显式配置了环境变量时以其为准；否则使用生产域名，仅本地请求额外并入开发地址
  if (configured.length > 0) return configured;
  return includeDev ? [...DEFAULT_PRODUCTION_ORIGINS, ...DEV_ORIGINS] : [...DEFAULT_PRODUCTION_ORIGINS];
}

app.use('*', async (c, next) => {
  const allowedOrigins = buildAllowedOrigins(
    c.env as { ALLOWED_ORIGINS?: string },
    isLocalRequest(c.req.url),
  );
  await cors({
    origin: (origin) => (origin && isOriginAllowed(origin, allowedOrigins)) ? origin : null,
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    exposeHeaders: ['Content-Disposition', 'Content-Length', 'Content-Range'],
    maxAge: 86400,
  })(c, next);
  // CORS 头是按请求 Origin 动态反射的，而边缘缓存键不含 Origin；
  // 声明 Vary: Origin 让 Workers Cache 按 Origin 分变体，避免把某来源的 CORS 头复用给其他来源。
  c.header('Vary', 'Origin');
});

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

// 默认缓存策略（配合 Workers Cache）：未显式声明 Cache-Control 的响应一律 no-store。
// Workers Cache 会对无 Cache-Control 的响应套用启发式新鲜度，若不兜底，
// 动态路由（/api/health、/api/mirror-test、/api/report、根路径等）可能被边缘缓存。
// 只有显式声明 public 的路由（如 /api/catalog）才会进入边缘缓存。
app.use('*', async (c, next) => {
  await next();
  if (!c.res.headers.has('Cache-Control')) {
    c.header('Cache-Control', 'no-store');
  }
});

// 路由挂载
app.route('/api/catalog', catalogRoute);
app.route('/api/guide', guide);
app.route('/api/guides', guide); // 复数别名：返回指南列表
app.route('/api/stats', stats);
app.route('/api/report', report);
app.route('/api/sync', syncRoute);
app.route('/api/mirror-test', mirrorTest);
app.route('/api/rum', rum);
app.route('/download', download);
app.route('/api/gh', ghproxy);
app.route('/api/health', health);

// 根路径说明
app.get('/', (c) => {
  return c.json({
    name: 'mirror-download-platform',
    version: APP_VERSION,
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
      'POST /api/report/:id',
      'GET /api/report',
      'GET /api/mirror-test',
      'POST /api/rum',
      'GET /api/sync',
      'POST /api/sync',
      'POST /api/sync/:id',
      'GET /download/:softwareId?platform=windows|macos|linux',
      'GET /api/gh?url=<encoded GitHub URL>',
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
          // 版本有变化的软件页面主动提交给搜索引擎（IndexNow + 百度），加速收录
          const submitted = await submitChangedSoftware(result.results, env);
          if (submitted > 0) {
            console.log(`[cron] indexnow submitted ${submitted} urls`);
          }
        } catch (e) {
          console.error('[cron] sync failed:', e instanceof Error ? e.message : String(e));
        }
      })(),
    );
  },
};
