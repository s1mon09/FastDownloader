import { Hono } from 'hono';
import type { Env } from '../types';

/**
 * 前端 RUM（Real User Monitoring）上报路由
 *
 * 挂载于 `/api/rum`：
 * - POST /   接收 Core Web Vitals 指标，写入 Analytics Engine 数据集
 *
 * 隐私：仅接收匿名指标（指标值 + 页面路径 + 设备/连接类型），
 * 不落库 IP、Cookie、用户标识等可识别信息。
 * 健壮性：字段非法即忽略；未绑定 Analytics Engine（如本地开发）时降级为日志，不报错。
 */
const rum = new Hono<{ Bindings: Env }>();

/** 单次上报体上限（字节），防止端点被当作存储滥用 */
const MAX_BODY_BYTES = 2048;

/** 限流键前缀：复用下载限流 binding，但用独立前缀计数，避免与下载请求互相挤占额度 */
const RUM_RATE_PREFIX = 'rum:';

/** 数值字段：非有限数返回 null（调用方据此判断是否为有效指标） */
function toNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null;
}

/** 字符串维度：截断到合理长度，避免异常长值写入数据集 */
function toLabel(v: unknown, max = 48): string | null {
  return typeof v === 'string' && v.length > 0 ? v.slice(0, max) : null;
}

rum.post('/', async (c) => {
  // 限流：复用原生 RateLimit binding（独立前缀）；服务故障时放行，避免影响正常上报
  if (c.env.DOWNLOAD_RATE_LIMIT) {
    const ip = c.req.header('CF-Connecting-IP') ?? 'unknown';
    try {
      const result = await c.env.DOWNLOAD_RATE_LIMIT.limit({ key: `${RUM_RATE_PREFIX}${ip}` });
      if (!result.success) return c.body(null, 429);
    } catch {
      /* 限流服务故障时放行 */
    }
  }

  const body = await c.req.text();
  if (body.length === 0 || body.length > MAX_BODY_BYTES) {
    return c.json({ error: 'invalid_payload', message: 'Invalid RUM payload' }, 400);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return c.json({ error: 'invalid_json', message: 'Invalid RUM payload' }, 400);
  }
  // JSON.parse 对 null / 数字 / 字符串 / 数组同样会成功，但只有对象才有指标字段；
  // 缺少这层判断时，body 为字面量 `null` 会让下面的 `data.lcp` 抛 TypeError 变成 500。
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return c.json({ error: 'invalid_payload', message: 'Invalid RUM payload' }, 400);
  }
  const data = parsed as Record<string, unknown>;

  const lcp = toNumber(data.lcp);
  const inp = toNumber(data.inp);
  const cls = toNumber(data.cls);
  const ttfb = toNumber(data.ttfb);
  // 指标全空视为无有效数据，直接丢弃，避免写入无意义数据点
  if (lcp === null && inp === null && cls === null && ttfb === null) {
    return c.body(null, 204);
  }

  // Analytics Engine 数据点：blobs=字符串维度，doubles=数值指标，indexes=采样键
  // 缺失指标写 -1 哨兵而非 0：CLS/INP 常常没有数据，若写 0 会把百分位整体拉低、
  // 让 p75 看起来异常优秀（失真）。查询这些指标时需先过滤 `doubleN >= 0`，
  // 示例见 wrangler.toml 中 analytics_engine_datasets 的注释。
  const MISSING = -1;
  const point = {
    blobs: [toLabel(data.path), toLabel(data.device, 16), toLabel(data.conn, 16)],
    doubles: [lcp ?? MISSING, inp ?? MISSING, cls ?? MISSING, ttfb ?? MISSING],
    indexes: [toLabel(data.device, 16) ?? 'unknown'],
  };

  if (c.env.RUM) {
    c.env.RUM.writeDataPoint(point);
  } else {
    // 未绑定 Analytics Engine（如本地开发）时降级为日志，保证端点始终可用
    console.log('[rum]', JSON.stringify(point.doubles));
  }

  return c.body(null, 204);
});

export default rum;