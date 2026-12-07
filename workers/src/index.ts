import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env } from './types';
import { APP_VERSION } from './version';
import catalogRoute from './routes/catalog';
import homeRoute from './routes/home';
import download from './routes/download';
import ghproxy from './routes/ghproxy';
import health from './routes/health';
import stats from './routes/stats';
import report from './routes/report';
import sourcesRoute from './routes/sources';
import softwareRoute from './routes/software';
import feedRoute from './routes/feed';
import openapiRoute from './routes/openapi';
import syncRoute from './routes/sync';
import mirrorTest from './routes/mirrortest';
import mirrorHealth from './routes/mirrorhealth';
import statusSummary from './routes/statusSummary';
import rum from './routes/rum';
import streamRoute from './routes/stream';
import indexnowRoute from './routes/indexnow';
import storageRoute from './routes/storage';
import aiRoute from './routes/ai';
import mcpRoute from './routes/mcp';
import { syncBatch, CRON_SYNC_BATCH } from './sync';
import { submitChangedSoftware, submitNewCatalogEntries } from './indexnow';
import { recordUpdateStream } from './updateStream';
import { recordMirrorHealth } from './mirrorHealth';
import localCatalog from './data/catalog.json';
import type { SoftwareEntry } from './types';
import { isOriginAllowed, resolveAllowedOrigins } from './origins';

/**
 * 路由总览：
 *   GET /api/health            健康检查
 *   GET /api/home              首屏聚合（目录 + 统计 + 排行）
 *   GET /api/catalog           获取软件目录（?category= / ?q=）
 *   GET /api/catalog/:id       获取指定软件详情
 *   GET /api/stats             获取全局下载统计
 *   GET /api/stats/:id         获取指定软件下载统计
 *   GET /api/stats/top/ranked  获取下载量排行
 *   GET /api/mirror-test       获取可测镜像清单（按包管理器分组）
 *   GET /api/mirror-health      获取镜像 24 小时可用率与历史状态
 *   GET /api/status-summary      获取统一服务状态摘要、趋势与事件
 *   GET /api/sources/:id       获取指定软件各下载源的服务端探测结果（缓存 10 分钟）
 *   GET /api/software          枚举全部软件的精简清单（slug/版本/平台/端点）
 *   GET /api/software/:id      获取面向开发者的机器可读元数据（版本/地址/校验和/端点）
 *   GET /api/stream            实时版本更新流（SSE，?once=1 只取快照）
 *   GET /api/indexnow          搜索引擎提交结果与待重试队列
 *   GET /feed.xml              软件更新订阅（RSS 2.0）
 *   GET /feed.json             软件更新订阅（JSON Feed 1.1）
 *   GET /openapi.json          OpenAPI 3.1 规范（供 SDK / 代码生成消费）
 *   GET /llms.txt              面向大模型的站点与接口说明
 *   GET /api/ai/search         自然语言搜索（自动识别平台/类别 + 版本证据）
 *   GET|POST /mcp              MCP 服务（工具：搜索/详情/版本证据/下载信息）
 *   POST /api/rum              前端 RUM 指标上报（Core Web Vitals）
 *   GET /api/sync              获取同步状态
 *   GET /api/sync/:id          获取单个软件的重试状态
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
// 来源白名单相关逻辑见 ./origins.ts

app.use('*', async (c, next) => {
  // 用 cf-ray 判定本地请求：wrangler dev 命中 wrangler.toml 的 routes 时会把
  // c.req.url、Host 头乃至 URL 解析结果都改写成 api.kodao.site，只有 cf-ray 缺失可靠。
  const allowedOrigins = resolveAllowedOrigins(
    c.env as { ALLOWED_ORIGINS?: string },
    c.req.raw.url,
    c.req.header('host'),
    c.req.header('cf-ray') ?? null,
  );
  const corsRes = await cors({
    origin: (origin) => (origin && isOriginAllowed(origin, allowedOrigins)) ? origin : null,
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Device-Id', 'X-Pow-Nonce'],
    exposeHeaders: ['Content-Disposition', 'Content-Length', 'Content-Range'],
    maxAge: 86400,
  })(c, next);
  // OPTIONS 预检由 cors 中间件直接返回 204（不再调用 next 进入后续中间件），
  // 必须把这个响应原样向上返回，否则 Hono 会因上下文未 finalize 抛
  // "Context is not finalized" 并返回 500（带自定义头的跨域 POST 预检会因此全部失败）。
  if (corsRes) return corsRes;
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
app.route('/api/home', homeRoute);
app.route('/api/stats', stats);
app.route('/api/report', report);
app.route('/api/sync', syncRoute);
app.route('/api/storage', storageRoute);
app.route('/api/mirror-test', mirrorTest);
app.route('/api/mirror-health', mirrorHealth);
app.route('/api/status-summary', statusSummary);
app.route('/api/sources', sourcesRoute);
app.route('/api/software', softwareRoute);
app.route('/api/stream', streamRoute);
app.route('/api/indexnow', indexnowRoute);
app.route('/', feedRoute);
app.route('/', openapiRoute);
app.route('/', aiRoute);
app.route('/', mcpRoute);
app.route('/api/rum', rum);
app.route('/download', download);
app.route('/api/gh', ghproxy);
app.route('/api/health', health);

// 根路径说明
app.get('/', (c) => {
  // 静态服务信息：公开长缓存，扫描器/探测流量在边缘直接返回，不唤醒 Worker
  c.header('Cache-Control', 'public, max-age=600');
  return c.json({
    name: 'mirror-download-platform',
    version: APP_VERSION,
    endpoints: [
      'GET /api/health',
      'GET /api/catalog',
      'GET /api/catalog/:id',
      'GET /api/catalog/:id/versions',
      'GET /api/software',
      'GET /api/software/:id',
      'GET /api/stream',
      'GET /api/indexnow',
      'GET /feed.xml',
      'GET /feed.json',
      'GET /openapi.json',
      'GET /llms.txt',
      'GET /api/ai',
      'GET /api/ai/search',
      'GET /mcp',
      'POST /mcp',
      'GET /api/stats',
      'GET /api/stats/:id',
      'GET /api/stats/top/ranked',
      'POST /api/report/:id',
      'GET /api/report',
      'GET /api/mirror-test',
      'GET /api/mirror-health',
      'GET /api/status-summary',
      'POST /api/rum',
      'GET /api/sync',
      'GET /api/sync/:id',
      'POST /api/sync',
      'POST /api/sync/:id',
      'GET /api/storage/migration (SYNC_TOKEN required)',
      'POST /api/storage/migration/prepare (SYNC_TOKEN required)',
      'POST /api/storage/migration/commit (SYNC_TOKEN required)',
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
 * 高频小批同步：每次只同步一小批「可自动同步」软件（见 syncBatch）。
 * Cron 使用更保守的 3 条批次：GitHub 资产分页、校验和抓取和下载链接
 * 探测会让单条软件产生多个子请求，不能只按条目数估算 Worker 限额。
 * 用游标轮转（状态存于 SYNC_STORE Durable Object），多轮即可覆盖全部条目。
 * 相比一次同步全部条目，单次调用的子请求数会稳定保持在较低水平，避免超过
 * Cloudflare 单次调用的子请求上限导致后半段条目全部失败。
 * 在 wrangler.toml 中配置 triggers.crons（如每 15 分钟一次）。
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
          const { result, cursor, total, cycleCompleted, committed } = await syncBatch(local, env, CRON_SYNC_BATCH);
          console.log(
            `[cron] sync batch: success=${result.success} failed=${result.failed} cursor=${cursor}/${total} committed=${committed}`,
          );
          if (committed) {
            const streamed = await recordUpdateStream(result.results, local, env);
            if (streamed > 0) {
              console.log(`[cron] update stream +${streamed}`);
            }
            const submitted = await submitChangedSoftware(result.results, env);
            if (submitted > 0) {
              console.log(`[cron] indexnow submitted ${submitted} urls`);
            }
          }
          // 新收录软件（版本部署时已是最新、不会进入变化列表）单独播种一次
          const seeded = await submitNewCatalogEntries(
            local.filter((entry) => !entry.hidden).map((entry) => entry.id),
            env,
          );
          if (seeded > 0) {
            console.log(`[cron] indexnow seeded ${seeded} new software pages`);
          }
          if (cycleCompleted) {
            console.log('[cron] full catalog cycle completed');
          }
        } catch (e) {
          console.error('[cron] sync failed:', e instanceof Error ? e.message : String(e));
        }
      })(),
    );
    // 独立记录镜像状态；探测失败不影响目录同步任务。
    // 每 30 分钟记录一次（逢 :00/:30 的 cron），控制 KV 写入与子请求消耗；
    // 与批大小 8 的同步批次叠加后，单次调用子请求最坏约 32+6 个，仍低于上限 50。
    if (new Date().getUTCMinutes() % 30 === 0) {
      ctx.waitUntil(
        recordMirrorHealth(env).catch((error) => {
          console.error('[cron] mirror health failed:', error instanceof Error ? error.message : String(error));
        }),
      );
    }
  },
};

// Wrangler binds this exported class as the SQLite-backed Durable Object namespace.
export { AggregateStore } from './aggregateStore';
// 同步状态 DO：游标/健康度/失败记录/重试队列的原子读写边界。
export { SyncStore } from './syncStore';
