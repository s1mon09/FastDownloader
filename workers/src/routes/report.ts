import { Hono } from 'hono';
import type { Env, SoftwareEntry } from '../types';
import catalogData from '../data/catalog.json';
import { getSyncedCatalog } from '../sync';
import { softwareSlug } from '../../../shared/constants';
import {
  buildPowInput,
  sha256Hex,
  verifyPow,
  powTimeBucket,
  POW_VERSION,
  DEFAULT_POW_DIFFICULTY,
} from '../../../shared/pow';
import { getReportsForDisplay, recordFailureReport, reportHideThreshold, isReportActive } from '../reportStore';
import { AggregateStoreError, getAggregateState } from '../aggregateStore';
import { isOriginAllowed, resolveAllowedOrigins } from '../origins';
import { verifySourceReachability } from './download';

/**
 * 下载失效上报路由
 *
 * 挂载于 `/api/report`：
 * - GET  /challenge  获取工作量证明难度（前端据此求解）
 * - POST /:id        上报一次「下载失效」（需来自网页 + 完成 PoW）
 * - GET  /           查看上报汇总（透明展示，便于运营判断是否下线）
 *
 * 防爆破设计（四层）：
 * 1. 来源校验：仅接受白名单网页来源（Origin/Referer），并拦截 Sec-Fetch-Site=cross-site；
 *    普通脚本直接调用会被挡下，浏览器跨站请求也被挡下。
 * 2. 工作量证明：客户端必须算出 SHA-256 前导零难题（输入绑定 softwareId+deviceId），
 *    批量刷接口必须为每次上报付出真实算力；难度由 GET /challenge 下发。
 * 3. 独立限流：上报使用专用 RateLimit（每 IP 每分钟 5 次），与下载计数分离。
 * 4. 上报者去重：reportStore 按「IP+UA 哈希 + 设备指纹」去重，同一来源只计一次。
 *
 * 设计要点：
 * - 上报只计数，不阻断下载：累计达到阈值后仅由目录接口标记 `unavailable`，
 *   由前端置底并加标签，避免误报直接让可用软件消失。
 * - 服务端复核：收到上报后探测候选源（可用 REPORT_VERIFY=0 关闭），
 *   只要仍有源可访问就不计入阈值，降低本地网络问题造成的误报。
 * - 上报有效期：超过 REPORT_ACTIVE_DAYS（默认 14 天）的旧上报不再压住软件，
 *   临时故障恢复后无需等上游发版即可自动解除 `unavailable`。
 * - 用 URL 中的 id / slug 在 catalog 中校验存在性，未知软件返回 404，
 *   防止垃圾请求写入任意 key（含原型链键）。
 */
const report = new Hono<{ Bindings: Env }>();

const catalog = catalogData as SoftwareEntry[];
/** 上报接口响应禁止缓存 */
const NO_STORE = 'no-cache, no-store, must-revalidate';
/** 通过难度 0 可关闭 PoW（应急/兼容旧前端），其余情况夹在 1..24 */
function reportPowDifficulty(env: Env): number {
  const raw = Number.parseInt(env.REPORT_POW_DIFFICULTY ?? '', 10);
  const value = Number.isFinite(raw) ? raw : DEFAULT_POW_DIFFICULTY;
  return Math.min(Math.max(value, 0), 24);
}

/** 服务端复核总预算：超过后按「未知」处理，不阻塞用户等待 */
const VERIFY_BUDGET_MS = 2200;

/** 上报复核开关：默认开启，REPORT_VERIFY=0/false 时关闭 */
function reportVerifyEnabled(env: Env): boolean {
  const raw = (env.REPORT_VERIFY ?? '').toLowerCase();
  return raw !== '0' && raw !== 'false';
}

/** 在预算内等待复核结果，超时返回 unknown */
function verifyWithinBudget(
  software: SoftwareEntry,
  platform: 'windows' | 'macos' | 'linux',
): Promise<'reachable' | 'unreachable' | 'unknown'> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve('unknown');
    }, VERIFY_BUDGET_MS);
    verifySourceReachability(software, platform).then((result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    });
  });
}

/** 设备指纹格式：16–64 位十六进制 */
const DEVICE_ID_RE = /^[a-f0-9]{16,64}$/i;
/** PoW nonce 格式：十进制非负整数 */
const NONCE_RE = /^\d{1,9}$/;

/** 在目录中查找软件：先按 id 精确匹配，再按版本无关 slug 匹配 */
function findSoftware(list: SoftwareEntry[], id: string): SoftwareEntry | undefined {
  return list.find((s) => s.id === id) ?? list.find((s) => softwareSlug(s.id) === id);
}

/**
 * GET /api/report/challenge — 下发工作量证明难度
 *
 * 前端在提交上报前拉取一次；难度由服务端掌控，避免前后端配置漂移。
 */
report.get('/challenge', (c) => {
  c.header('Cache-Control', NO_STORE);
  return c.json({ ok: true, version: POW_VERSION, difficulty: reportPowDifficulty(c.env) });
});

/**
 * POST /api/report/:id — 上报一次下载失效
 *
 * 支持 id 或版本无关 slug（与 /download、/api/catalog/:id 行为一致）。
 * 返回该软件累计上报数与是否已达「暂不可用」阈值。
 */
report.post('/:id', async (c) => {
  const id = c.req.param('id');
  const ip = c.req.header('CF-Connecting-IP') ?? 'unknown';

  // 1) 限流：上报专用 —— 每 IP 每分钟 5 次（正常用户一次即可）
  if (c.env.REPORT_RATE_LIMIT) {
    try {
      const result = await c.env.REPORT_RATE_LIMIT.limit({ key: `report:${ip}` });
      if (!result.success) {
        c.header('Retry-After', '60');
        return c.json({ error: 'rate_limited', message: 'Too many reports, please retry later' }, 429);
      }
    } catch {
      // 限流服务故障时放行（fail-open），其余防线仍然生效
    }
  }

  // 2) 来源校验：必须来自白名单网页（Origin/Referer），并拒绝跨站上下文
  const allowedOrigins = resolveAllowedOrigins(
    c.env,
    c.req.raw.url,
    c.req.header('host'),
    c.req.header('cf-ray') ?? null,
  );
  const fetchSite = c.req.header('Sec-Fetch-Site');
  if (fetchSite === 'cross-site') {
    return c.json({ error: 'forbidden_origin', message: 'Cross-site report rejected' }, 403);
  }
  const origin = c.req.header('Origin');
  const referer = c.req.header('Referer');
  let reporterOrigin: string | null = origin ?? null;
  if (!reporterOrigin && referer) {
    try {
      reporterOrigin = new URL(referer).origin;
    } catch {
      reporterOrigin = null;
    }
  }
  if (!reporterOrigin || !isOriginAllowed(reporterOrigin, allowedOrigins)) {
    return c.json({ error: 'forbidden_origin', message: 'Report must originate from the website' }, 403);
  }

  // 3) 设备指纹与 PoW nonce 格式校验（在触达 KV 前完成）
  const deviceId = c.req.header('X-Device-Id') ?? '';
  if (!DEVICE_ID_RE.test(deviceId)) {
    return c.json({ error: 'bad_request', message: 'Missing or invalid device id' }, 400);
  }
  const nonceRaw = c.req.header('X-Pow-Nonce') ?? '';
  if (!NONCE_RE.test(nonceRaw)) {
    return c.json({ error: 'bad_request', message: 'Missing or invalid proof-of-work nonce' }, 400);
  }

  // 迁移窗口内不接受反馈写入。提前检测，避免 PoW 和多源探测结束后才返回可重试 503；
  // recordFailureReport 仍会在实际写入点重新检查，处理此处之后状态切换的竞态。
  try {
    const storage = await getAggregateState(c.env);
    if (storage.phase === 'migrating') {
      c.header('Retry-After', '3');
      return c.json({
        error: 'storage_migration_in_progress',
        message: 'Feedback is temporarily paused during storage migration. Please retry shortly.',
      }, 503);
    }
  } catch (error) {
    console.error('[report] aggregate store health check failed:', error instanceof Error ? error.message : String(error));
    c.header('Retry-After', '3');
    return c.json({
      error: 'storage_unavailable',
      message: 'Feedback could not be saved. Please retry shortly.',
    }, 503);
  }

  const synced = await getSyncedCatalog(c.env, catalog);
  const software = findSoftware(synced, id);
  if (!software) {
    return c.json({ error: 'not_found', message: 'Software not found' }, 404);
  }

  // 4) 工作量证明校验：必须在 softwareId+deviceId+时间桶上完成足量计算。
  // 接受当前时间桶及前后各一桶，容忍客户端时钟偏差；更早/更晚的 nonce 一律拒绝，
  // 防止一次计算被长期复用或提前囤积。
  const difficulty = reportPowDifficulty(c.env);
  if (difficulty > 0) {
    const bucket = powTimeBucket();
    const nonce = Number(nonceRaw);
    const powOk = [bucket - 1, bucket, bucket + 1].some((b) =>
      verifyPow(buildPowInput(software.id, deviceId, b), nonce, difficulty),
    );
    if (!powOk) {
      return c.json({ error: 'pow_invalid', message: 'Proof-of-work verification failed' }, 400);
    }
  }

  // 5) 服务端复核：有源仍可访问时只记录上报者、不累加计数，避免误报压住可用软件
  const platformRaw = c.req.query('platform');
  const platform = platformRaw === 'macos' || platformRaw === 'linux' ? platformRaw : 'windows';
  const verified = reportVerifyEnabled(c.env)
    ? await verifyWithinBudget(software, platform)
    : 'unknown';

  // 6) 计数：服务端派生上报者键（IP+UA），与设备指纹共同去重
  const reporterKey = sha256Hex(`rk1|${ip}|${c.req.header('User-Agent') ?? ''}`);
  let outcome;
  try {
    outcome = await recordFailureReport(
      c.env,
      software.id,
      reporterKey,
      deviceId,
      software.version ?? '',
      verified !== 'reachable',
    );
  } catch (error) {
    console.error('[report] persistence failed:', error instanceof Error ? error.message : String(error));
    c.header('Retry-After', '3');
    const migration = error instanceof AggregateStoreError
      && error.code === 'storage_migration_in_progress';
    return c.json({
      error: migration ? 'storage_migration_in_progress' : 'storage_unavailable',
      message: 'Feedback was not saved. Please retry shortly.',
    }, 503);
  }
  const { count, hidden, duplicate } = outcome;
  c.header('Cache-Control', NO_STORE);
  return c.json({ ok: true, id: software.id, count, hidden, duplicate, verified });
});

/**
 * GET /api/report — 上报汇总
 *
 * 返回按上报次数降序的列表与当前生效阈值，便于站长/运营查看哪些软件被标记。
 */
report.get('/', async (c) => {
  const reports = await getReportsForDisplay(c.env);
  const threshold = reportHideThreshold(c.env);
  const synced = await getSyncedCatalog(c.env, catalog);
  const nameById = new Map(synced.map((s) => [s.id, s.name]));
  const data = Object.entries(reports.software)
    .map(([id, rec]) => {
      // active=false 表示上报已超有效期：镜像恢复后无需等上游发版即可解除不可用
      const active = isReportActive(c.env, rec);
      return {
        id,
        name: nameById.get(id) ?? id,
        count: rec.count,
        lastReported: rec.lastReported,
        active,
        unavailable: rec.count >= threshold && active,
      };
    })
    .sort((a, b) => b.count - a.count);

  // 公示数据为分钟级展示型信息：短边缘缓存吸收状态页刷新，命中时不执行 Worker
  c.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  return c.json({ data, threshold });
});

export default report;
