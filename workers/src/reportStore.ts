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
}

/** 上报聚合结构 */
export interface ReportsV1 {
  /** 键为 software id，仅包含 count > 0 的软件 */
  software: Record<string, ReportRecord>;
}

/** 读取上报聚合；KV 缺失或结构非法时返回空结构 */
export async function getReports(env: Env): Promise<ReportsV1> {
  const data = await env.CATALOG_CACHE.get<ReportsV1>(REPORTS_KEY, 'json');
  if (data && typeof data === 'object' && data.software && typeof data.software === 'object') {
    return data;
  }
  return { software: {} };
}

/** 「暂不可用」阈值（可用环境变量 REPORT_HIDE_THRESHOLD 覆盖，非法值回落默认） */
export function reportHideThreshold(env: Env): number {
  const raw = Number.parseInt(env.REPORT_HIDE_THRESHOLD ?? '', 10);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_HIDE_THRESHOLD;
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
 * 使用 hasOwnProperty 读取计数，避免 `__proto__` / `constructor` 等
 * 原型链键绕过校验（softwareId 已在路由层按 catalog 校验，此处为纵深防御）。
 */
export async function recordFailureReport(
  env: Env,
  softwareId: string,
  reporterKey: string,
  deviceId: string,
): Promise<ReportOutcome> {
  const reports = await getReports(env);
  const prev = Object.prototype.hasOwnProperty.call(reports.software, softwareId)
    ? reports.software[softwareId]
    : undefined;

  const reporters = Array.isArray(prev?.reporters) ? prev.reporters : [];
  const devices = Array.isArray(prev?.devices) ? prev.devices : [];
  // 旧版记录的原始计数作为下限，避免口径切换后计数回退
  const legacyCount = Number.isFinite(prev?.count) ? (prev?.count as number) : 0;
  const threshold = reportHideThreshold(env);

  const duplicate = reporters.includes(reporterKey) || devices.includes(deviceId);
  if (duplicate || reporters.length >= MAX_IDENTITIES || devices.length >= MAX_IDENTITIES) {
    const count = Math.max(legacyCount, reporters.length);
    return { count, hidden: count >= threshold, duplicate: true };
  }

  const nextReporters = [...reporters, reporterKey];
  const next: ReportRecord = {
    count: Math.max(legacyCount, nextReporters.length),
    lastReported: new Date().toISOString(),
    reporters: nextReporters,
    devices: [...devices, deviceId],
  };
  reports.software[softwareId] = next;
  try {
    await env.CATALOG_CACHE.put(REPORTS_KEY, JSON.stringify(reports), {
      expirationTtl: REPORTS_TTL,
    });
  } catch {
    // 写入失败不阻断响应：本次上报未持久化，下次上报会重新累加
  }
  return { count: next.count, hidden: next.count >= threshold, duplicate: false };
}