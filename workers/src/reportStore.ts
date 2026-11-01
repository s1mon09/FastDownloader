/**
 * 下载失效上报存储（v2：单 key 聚合 + 上报者去重）
 *
 * 用户在前端点击「反馈失效」时调用 POST /api/report/:id，
 * 这里把全部软件的上报计数聚合到单个 KV key `reports:v1`，
 * 每次上报仅 1 读 + 1 写（与下载统计 stats:v2 同一思路），
 * 避免免费版 KV 每日 1000 次写入配额被逐个 key 迅速耗尽。
 *
 * v2 防刷要点：计数口径改为「不同上报者数」。
 * - 每个软件记录已出现过的「上报者键」（服务端由 IP+UA 哈希而来）与「设备指纹」；
 *   只有二者同时为新值时 count 才 +1，同一来源重复上报不再计数。
 * - 因此阈值 5 表示「5 个不同上报者」，单个 IP 无法再靠连点把软件刷到隐藏。
 * - 已存在旧版记录（只有 count、无 reporters）时，count 作为下限保留，
 *   避免此前已被标记的软件因口径切换被意外「复活」。
 *
 * 注意：KV 读改写非原子，并发上报可能丢失个别计数。
 * 对「达阈值即置底」这一用途而言可接受（阈值本身有冗余）。
 */
import type { Env } from './types';

const REPORTS_KEY = 'reports:v1';
/** 上报数据 TTL：180 天（长期未上报的旧记录自然过期） */
const REPORTS_TTL = 86400 * 180;
/** 默认「暂不可用」阈值：同一软件累计 5 个不同上报者即置底标注 */
const DEFAULT_HIDE_THRESHOLD = 5;
/** 单软件记录的上报者 / 设备上限，防止 KV 值无界增长（远超阈值，不影响判定） */
const MAX_IDENTITIES = 200;

/** 单个软件的上报记录 */
export interface ReportRecord {
  /** 不同上报者数量（旧版为原始上报次数，切换口径后作为下限保留） */
  count: number;
  /** 最近一次上报时间（ISO 字符串） */
  lastReported: string;
  /** 已出现过的上报者键（服务端按 IP+UA 哈希，去重防刷） */
  reporters?: string[];
  /** 已出现过的设备指纹（跨 IP 识别同一设备，降低误报） */
  devices?: string[];
  /** 记录计数时对应的软件版本：版本变化后旧上报自动清零，避免修复后仍被压住 */
  version?: string;
}

/** 上报聚合结构 */
export interface ReportsV1 {
  /** 键为 software id，仅包含 count > 0 的软件 */
  software: Record<string, ReportRecord>;
}

/** 上报聚合的 isolate 级内存缓存（按 KV 绑定对象分键，避免 env 重建导致失效）。 */
const REPORTS_MEMORY_TTL_MS = 30_000;
const reportsMemory = new WeakMap<object, { at: number; data: ReportsV1 }>();

function cacheKeyOf(env: Env): object {
  const kv = env.CATALOG_CACHE as unknown;
  return (kv && typeof kv === 'object' ? kv : {}) as object;
}

/** 读取上报聚合；KV 缺失或结构非法时返回空结构 */
export async function getReports(env: Env): Promise<ReportsV1> {
  // isolate 级缓存：目录、状态摘要、上报汇总都会读同一份 reports:v1，
  // 每次读 KV 都要反序列化并逐项校验。缓存 30 秒；写路径写回后立刻失效。
  const key = cacheKeyOf(env);
  const memo = reportsMemory.get(key);
  if (memo && Date.now() - memo.at < REPORTS_MEMORY_TTL_MS) {
    return memo.data;
  }

  const data = await env.CATALOG_CACHE.get<ReportsV1>(REPORTS_KEY, 'json');
  const empty: ReportsV1 = { software: {} };
  if (
    !data
    || typeof data !== 'object'
    || !data.software
    || typeof data.software !== 'object'
    || Array.isArray(data.software)
  ) {
    reportsMemory.set(key, { at: Date.now(), data: empty });
    return empty;
  }

  // KV 中的 JSON 可能来自旧版本或人工修复；逐项验证，避免 null/异常类型把目录与状态页拖成 500。
  const software = Object.create(null) as Record<string, ReportRecord>;
  for (const [id, value] of Object.entries(data.software)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const record = value as Partial<ReportRecord>;
    if (!Number.isSafeInteger(record.count) || (record.count ?? -1) < 0) continue;
    software[id] = {
      count: record.count!,
      lastReported: typeof record.lastReported === 'string' ? record.lastReported : '',
      ...(Array.isArray(record.reporters)
        ? { reporters: record.reporters.filter((item): item is string => typeof item === 'string').slice(-MAX_IDENTITIES) }
        : {}),
      ...(Array.isArray(record.devices)
        ? { devices: record.devices.filter((item): item is string => typeof item === 'string').slice(-MAX_IDENTITIES) }
        : {}),
      ...(typeof record.version === 'string' ? { version: record.version } : {}),
    };
  }
  const result: ReportsV1 = { software };
  reportsMemory.set(key, { at: Date.now(), data: result });
  return result;
}

/** 供只读展示使用：存储暂不可用时不影响目录/状态页，写路径仍调用严格的 getReports。 */
export async function getReportsForDisplay(env: Env): Promise<ReportsV1> {
  try {
    return await getReports(env);
  } catch (error) {
    console.warn(
      '[reports] snapshot unavailable; serving an empty display snapshot',
      error instanceof Error ? error.message : String(error),
    );
    return { software: {} };
  }
}

/** 「暂不可用」阈值（可用环境变量 REPORT_HIDE_THRESHOLD 覆盖，非法值回落默认） */
export function reportHideThreshold(env: Env): number {
  const raw = Number.parseInt(env.REPORT_HIDE_THRESHOLD ?? '', 10);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_HIDE_THRESHOLD;
}

/** 上报有效期（天），默认 14 天 */
const DEFAULT_ACTIVE_DAYS = 14;

/**
 * 判断上报记录是否仍在有效期内。
 *
 * 镜像临时故障通常在数小时内恢复，若旧上报永久参与判定，会把已恢复的软件
 * 长期压在「暂不可用」状态，直到上游发新版才解除。超过有效期的上报视为过期，
 * 不再影响目录状态（记录本身仍保留，便于运营查看历史）。
 */
export function isReportActive(env: Env, rec: ReportRecord, now = Date.now()): boolean {
  if (!rec.lastReported) return true; // 旧记录缺少时间字段时保持原行为
  const raw = Number.parseInt(env.REPORT_ACTIVE_DAYS ?? '', 10);
  const days = Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_ACTIVE_DAYS;
  const last = Date.parse(rec.lastReported);
  if (!Number.isFinite(last)) return true;
  return now - last <= days * 86400000;
}

/** 上报结果：计数、是否达阈值、是否为重复上报（未计数） */
export interface ReportOutcome {
  count: number;
  hidden: boolean;
  duplicate: boolean;
}

/**
 * 记录一次失效上报，返回最新计数与是否已达到隐藏阈值。
 *
 * `reporterKey` 由服务端从 IP+UA 派生（不可被客户端伪造），
 * `deviceId` 为客户端指纹（用于跨 IP 识别同一设备）。
 * 二者均已出现过时视为重复上报，不计数、不写 KV。
 *
 * `version` 为当前软件版本：与记录中的版本不一致时视为「新版本重新评估」，
 * 清空旧上报者与计数，避免上游修复或发新版后旧上报仍把软件压在不可用状态。
 * 旧版记录没有 version 字段，首次按旧口径累加并补写版本，不触发清零。
 *
 * 使用 hasOwnProperty 读取计数，避免 `__proto__` / `constructor` 等
 * 原型链键绕过校验（softwareId 已在路由层按 catalog 校验，此处为纵深防御）。
 */
export async function recordFailureReport(
  env: Env,
  softwareId: string,
  reporterKey: string,
  deviceId: string,
  version: string,
  /** 是否计入「不同上报者」计数：服务端复核源仍可访问时传 false */
  countIt = true,
): Promise<ReportOutcome> {
  const reports = await getReports(env);
  const prev = Object.prototype.hasOwnProperty.call(reports.software, softwareId)
    ? reports.software[softwareId]
    : undefined;

  // 版本变化即重置（旧记录无 version 时不重置，保持历史计数连续性）
  const versionChanged = typeof prev?.version === 'string' && prev.version !== version;
  const reporters = !versionChanged && Array.isArray(prev?.reporters) ? prev.reporters : [];
  const devices = !versionChanged && Array.isArray(prev?.devices) ? prev.devices : [];
  // 旧版记录的原始计数作为下限，避免口径切换后计数回退
  const legacyCount =
    !versionChanged && Number.isFinite(prev?.count) ? (prev?.count as number) : 0;
  const threshold = reportHideThreshold(env);

  const duplicate = !versionChanged && (reporters.includes(reporterKey) || devices.includes(deviceId));
  if (duplicate || reporters.length >= MAX_IDENTITIES || devices.length >= MAX_IDENTITIES) {
    const count = Math.max(legacyCount, reporters.length);
    return { count, hidden: count >= threshold, duplicate: true };
  }

  const nextReporters = [...reporters, reporterKey];
  const next: ReportRecord = {
    count: countIt ? Math.max(legacyCount, nextReporters.length) : legacyCount,
    lastReported: new Date().toISOString(),
    reporters: nextReporters,
    devices: [...devices, deviceId],
    version,
  };
  reports.software[softwareId] = next;
  try {
    await env.CATALOG_CACHE.put(REPORTS_KEY, JSON.stringify(reports), {
      expirationTtl: REPORTS_TTL,
    });
  } catch {
    // 写入失败不阻断响应：本次上报未持久化，下次上报会重新累加。
    // 同时丢弃内存缓存，避免把未落盘的结果继续对外展示 30 秒。
    reportsMemory.delete(cacheKeyOf(env));
  }
  return { count: next.count, hidden: next.count >= threshold, duplicate: false };
}
