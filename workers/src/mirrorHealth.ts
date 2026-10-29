import type { Env } from './types';
import { buildMirrorTargets } from './routes/mirrortest';

const KV_KEY = 'mirror-health:v1';
const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_WINDOW_HOURS = 24;
const MAX_SAMPLES = 1008;
/** 参与轮转探测的镜像主机总数上限 */
const MAX_PROBES = 24;
/**
 * 单次 cron 实际探测的主机数。
 *
 * 同一 Worker 调用还要跑 3 条目录同步（最坏约 39 个子请求）与 IndexNow 提交，
 * 而免费版单次调用子请求上限为 50。曾经每次探测 24 个主机，叠加同步批次后
 * 偶发「Too many subrequests」，导致该批 4 个软件同步失败。
 * 改为按 KV 游标轮转、每次只探测 6 个：24 个主机 4 次 cron（40 分钟）覆盖一轮，
 * 单次调用最坏 39 + 6 + 1 = 46，留出余量。
 */
const PROBES_PER_RUN = 6;
const PROBE_TIMEOUT_MS = 8000;

export interface MirrorHealthPoint {
  t: string;
  ok: boolean;
  latency: number;
  status: number;
}

interface StoredMirrorSeries {
  id: string;
  name: string;
  url: string;
  samples: MirrorHealthPoint[];
}

interface StoredMirrorHealth {
  updatedAt: string;
  series: StoredMirrorSeries[];
  /** 轮转游标：下一次探测从 targets[cursor] 开始 */
  cursor?: number;
}

export interface MirrorHealthSummary extends StoredMirrorSeries {
  availability: number | null;
  averageLatency: number | null;
  p95Latency: number | null;
  consecutiveFailures: number;
  sampleCount: number;
}

function getProbeTargets(): { id: string; name: string; url: string }[] {
  const byOrigin = new Map<string, { id: string; name: string; url: string }>();
  for (const group of buildMirrorTargets()) {
    for (const mirror of group.mirrors) {
      try {
        const origin = new URL(mirror.url).origin;
        // 使用指南里真正用于包管理器的路径，而不是强行退回根路径；
        // 根路径经常返回 403/404，不能代表实际 Maven/npm/Go 服务不可用。
        if (!byOrigin.has(origin)) byOrigin.set(origin, { id: origin, name: mirror.name, url: mirror.url });
      } catch {
        // 忽略目录中的非法镜像 URL，不让单个数据错误阻断整批探测。
      }
    }
  }
  return [...byOrigin.values()].slice(0, MAX_PROBES);
}

async function probe(url: string): Promise<MirrorHealthPoint> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      // 很多镜像/CDN 不支持 HEAD，或会对根路径返回 403/404；Range GET 更接近真实下载链路，
      // 同时只请求极小响应体，避免把“探测方法不兼容”误判为镜像不可用。
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent': 'FastDownloader-MirrorHealth/1.1',
        Range: 'bytes=0-0',
      },
    });
    const latency = Date.now() - started;
    // 4xx 表示服务端已响应，只是根路径/探测请求受限；真正的可达性故障是 5xx 或超时。
    // 下载页仍会展示原始 status，方便开发者识别权限、路径或地区限制。
    await response.body?.cancel();
    return {
      t: new Date().toISOString(),
      ok: response.status >= 200 && response.status < 500,
      latency,
      status: response.status,
    };
  } catch {
    return { t: new Date().toISOString(), ok: false, latency: Date.now() - started, status: 0 };
  } finally {
    clearTimeout(timer);
  }
}

async function readStored(env: Env): Promise<StoredMirrorHealth> {
  try {
    const value = await env.CATALOG_CACHE.get(KV_KEY, 'json');
    if (!value || typeof value !== 'object') return { updatedAt: '', series: [] };
    const data = value as Partial<StoredMirrorHealth>;
    const series = Array.isArray(data.series)
      ? data.series.flatMap((item): StoredMirrorSeries[] => {
          if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
          const candidate = item as Partial<StoredMirrorSeries>;
          if (
            typeof candidate.id !== 'string'
            || typeof candidate.name !== 'string'
            || typeof candidate.url !== 'string'
            || !Array.isArray(candidate.samples)
          ) return [];
          const samples = candidate.samples.filter((sample): sample is MirrorHealthPoint => {
            if (!sample || typeof sample !== 'object' || Array.isArray(sample)) return false;
            const point = sample as Partial<MirrorHealthPoint>;
            return typeof point.t === 'string'
              && typeof point.ok === 'boolean'
              && typeof point.latency === 'number'
              && Number.isFinite(point.latency)
              && point.latency >= 0
              && typeof point.status === 'number'
              && Number.isFinite(point.status)
              && point.status >= 0
              && point.status <= 599;
          });
          return [{ id: candidate.id, name: candidate.name, url: candidate.url, samples }];
        })
      : [];
    return {
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
      series,
      cursor: typeof data.cursor === 'number' && Number.isFinite(data.cursor) ? data.cursor : 0,
    };
  } catch {
    return { updatedAt: '', series: [] };
  }
}

/**
 * 由定时任务调用：每 10 分钟按游标轮转探测一小批镜像，记录服务端出口视角的状态。
 *
 * 单次只探测 PROBES_PER_RUN 个主机（而非全部），避免与目录同步的请求叠加后
 * 超过 Cloudflare 单次调用的子请求上限。未探测到的主机保留历史样本，
 * 已经不在镜像清单里的主机则从存储中剔除。
 */
export async function recordMirrorHealth(env: Env): Promise<void> {
  const targets = getProbeTargets();
  if (targets.length === 0) return;
  const previous = await readStored(env);
  const oldById = new Map(previous.series.map((series) => [series.id, series]));
  const start = Math.max(0, previous.cursor ?? 0) % targets.length;
  const picked = [...targets.slice(start), ...targets.slice(0, start)].slice(0, PROBES_PER_RUN);
  const results = await Promise.all(picked.map(async (target) => ({ target, point: await probe(target.url) })));
  const now = Date.now();
  const probeById = new Map(results.map(({ target, point }) => [target.id, point]));
  const series = targets.map((target) => {
    const old = oldById.get(target.id);
    const point = probeById.get(target.id);
    const samples = [...(old?.samples ?? []), ...(point ? [point] : [])].filter((sample) => {
      const time = Date.parse(sample.t);
      return Number.isFinite(time) && now - time <= WINDOW_MS;
    }).slice(-MAX_SAMPLES);
    return { id: target.id, name: target.name, url: target.url, samples };
  });
  const cursor = (start + picked.length) % targets.length;
  await env.CATALOG_CACHE.put(
    KV_KEY,
    JSON.stringify({ updatedAt: new Date().toISOString(), series, cursor }),
  );
}

function percentile(values: number[], percentileRank: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((percentileRank / 100) * sorted.length) - 1);
  return Math.round(sorted[Math.max(0, index)]);
}

export function summarizeMirrorSeries(
  series: StoredMirrorSeries,
  now = Date.now(),
  windowMs = DEFAULT_WINDOW_HOURS * 60 * 60 * 1000,
): MirrorHealthSummary {
  const samples = series.samples.filter((sample) => {
    const time = Date.parse(sample.t);
    return Number.isFinite(time) && now - time <= windowMs;
  });
  const okCount = samples.filter((sample) => sample.ok).length;
  const latencies = samples.filter((sample) => sample.ok && sample.latency > 0).map((sample) => sample.latency);
  let consecutiveFailures = 0;
  for (let i = samples.length - 1; i >= 0 && !samples[i].ok; i -= 1) consecutiveFailures += 1;
  return {
    ...series,
    samples,
    availability: samples.length > 0 ? Math.round((okCount / samples.length) * 1000) / 10 : null,
    averageLatency: latencies.length > 0 ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length) : null,
    p95Latency: percentile(latencies, 95),
    consecutiveFailures,
    sampleCount: samples.length,
  };
}

export async function getMirrorHealth(
  env: Env,
  windowHours: 24 | 168 = DEFAULT_WINDOW_HOURS,
): Promise<{ updatedAt: string | null; windowHours: 24 | 168; data: MirrorHealthSummary[] }> {
  const stored = await readStored(env);
  return {
    updatedAt: stored.updatedAt || null,
    windowHours,
    data: stored.series.map((series) => summarizeMirrorSeries(series, Date.now(), windowHours * 60 * 60 * 1000)),
  };
}

export { DEFAULT_WINDOW_HOURS, MAX_PROBES, MAX_SAMPLES, WINDOW_MS };
