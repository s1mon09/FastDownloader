/**
 * 下载失效上报存储（v1：单 key 聚合）
 *
 * 用户在前端点击「反馈失效」时调用 POST /api/report/:id，
 * 这里把全部软件的上报计数聚合到单个 KV key `reports:v1`，
 * 每次上报仅 1 读 + 1 写（与下载统计 stats:v2 同一思路），
 * 避免免费版 KV 每日 1000 次写入配额被逐个 key 迅速耗尽。
 *
 * 注意：KV 读改写非原子，并发上报可能丢失个别计数。
 * 对「达阈值即置底」这一用途而言可接受（阈值本身有冗余）。
 */
import type { Env } from './types';

const REPORTS_KEY = 'reports:v1';
/** 上报数据 TTL：180 天（长期未上报的旧记录自然过期） */
const REPORTS_TTL = 86400 * 180;
/** 默认「暂不可用」阈值：同一软件累计 5 次失效反馈即置底标注 */
const DEFAULT_HIDE_THRESHOLD = 5;

/** 单个软件的上报记录 */
export interface ReportRecord {
  /** 累计上报次数 */
  count: number;
  /** 最近一次上报时间（ISO 字符串） */
  lastReported: string;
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

/**
 * 记录一次失效上报，返回最新计数与是否已达到隐藏阈值。
 *
 * 使用 hasOwnProperty 读取计数，避免 `__proto__` / `constructor` 等
 * 原型链键绕过校验（softwareId 已在路由层按 catalog 校验，此处为纵深防御）。
 */
export async function recordFailureReport(
  env: Env,
  softwareId: string,
): Promise<{ count: number; hidden: boolean }> {
  const reports = await getReports(env);
  const prev = Object.prototype.hasOwnProperty.call(reports.software, softwareId)
    ? reports.software[softwareId]
    : undefined;
  const next: ReportRecord = {
    count: (prev?.count ?? 0) + 1,
    lastReported: new Date().toISOString(),
  };
  reports.software[softwareId] = next;
  try {
    await env.CATALOG_CACHE.put(REPORTS_KEY, JSON.stringify(reports), {
      expirationTtl: REPORTS_TTL,
    });
  } catch {
    // 写入失败不阻断响应：本次上报未持久化，下次上报会重新累加
  }
  return { count: next.count, hidden: next.count >= reportHideThreshold(env) };
}
