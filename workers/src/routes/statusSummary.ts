import { Hono } from 'hono';
import type { Env, SoftwareEntry } from '../types';
import localCatalog from '../data/catalog.json';
import { APP_VERSION } from '../version';
import {
  derivePersistentFailures,
  getSyncedCatalog,
  getSyncState,
} from '../sync';
import { getMirrorHealth } from '../mirrorHealth';
import { getReportsForDisplay, isReportActive, reportHideThreshold } from '../reportStore';
import { readIndexNowStatus } from '../indexnow';
import { createWeakEtag, matchesEtag } from '../httpCache';

const statusSummary = new Hono<{ Bindings: Env }>();
const STALE_MS = 35 * 60 * 1000; // cron 每 15 分钟一次，超过 ~35 分钟未跑视为停滞
const MIRROR_STALE_MS = 50 * 60 * 1000; // 镜像探测约每 30 分钟一次

type StatusLevel = 'operational' | 'degraded' | 'outage' | 'unknown';

function freshness(iso: string | null, maxAgeMs: number): StatusLevel {
  if (!iso) return 'unknown';
  const age = Date.now() - Date.parse(iso);
  if (!Number.isFinite(age) || age < 0 || age > maxAgeMs) return 'unknown';
  return 'operational';
}

function reliability(sampleCount: number, mirrorCount: number, updatedAt: string | null): 'high' | 'medium' | 'low' | 'unknown' {
  if (!updatedAt) return 'unknown';
  const age = Date.now() - Date.parse(updatedAt);
  if (!Number.isFinite(age) || age > MIRROR_STALE_MS) return 'unknown';
  if (sampleCount >= 100 && mirrorCount >= 1) return 'high';
  if (sampleCount >= 20 && mirrorCount >= 1) return 'medium';
  return 'low';
}

function dailyTrend(data: Awaited<ReturnType<typeof getMirrorHealth>>['data']) {
  const now = Date.now();
  return data.map((mirror) => {
    const days = Array.from({ length: 7 }, (_, index) => {
      const start = new Date(now - (6 - index) * 86400000);
      start.setUTCHours(0, 0, 0, 0);
      const end = start.getTime() + 86400000;
      const samples = mirror.samples.filter((sample) => {
        const time = Date.parse(sample.t);
        return time >= start.getTime() && time < end;
      });
      const ok = samples.filter((sample) => sample.ok).length;
      return {
        date: start.toISOString().slice(0, 10),
        availability: samples.length ? Math.round((ok / samples.length) * 1000) / 10 : null,
        samples: samples.length,
      };
    });
    return { id: mirror.id, name: mirror.name, trend: days };
  });
}

statusSummary.get('/', async (c) => {
  const catalog = localCatalog as SoftwareEntry[];
  const now = Date.now();
  // compact=1：首页只需要汇总数字，省掉逐镜像样本、7 日趋势与事件流，响应体积大幅下降
  const compact = c.req.query('compact') === '1';
  const [syncedCatalog, syncState, mirror24, mirror7, reports, indexnow] = await Promise.all([
    getSyncedCatalog(c.env, catalog),
    getSyncState(c.env),
    getMirrorHealth(c.env, 24),
    compact ? Promise.resolve({ updatedAt: null, data: [] }) : getMirrorHealth(c.env, 168),
    getReportsForDisplay(c.env),
    readIndexNowStatus(c.env),
  ]);
  const syncHealth = syncState.health;
  const syncFailures = syncState.failures;
  const retryQueue = syncState.retries;

  const persistentFailures = derivePersistentFailures(syncFailures);
  const synced = syncedCatalog.filter((item) => item.lastSyncedAt).length;
  const autoSyncable = syncedCatalog.filter(
    (item) => item.versionSync && item.versionSync.type !== 'static',
  ).length;
  // 无机器可读版本源的条目：供维护者查看还需要人工适配哪些软件
  const staticEntries = syncedCatalog.filter(
    (item) => !item.versionSync || item.versionSync.type === 'static',
  );
  const syncLastBatchAt = syncHealth?.lastBatchAt ? Date.parse(syncHealth.lastBatchAt) : Number.NaN;
  const syncStale = !Number.isFinite(syncLastBatchAt)
    || syncLastBatchAt > now
    || now - syncLastBatchAt > STALE_MS;
  const activeReports = Object.entries(reports.software)
    .filter(([, record]) => isReportActive(c.env, record, now))
    .map(([id, record]) => ({
      id,
      name: catalog.find((item) => item.id === id)?.name ?? id,
      count: record.count,
      lastReported: record.lastReported,
      unavailable: record.count >= reportHideThreshold(c.env),
    }))
    .sort((a, b) => b.count - a.count);
  const confirmedReports = activeReports.filter((item) => item.unavailable);

  const usableMirrors = mirror24.data.filter((item) => item.availability !== null);
  const failedMirrors = usableMirrors.filter((item) =>
    (item.availability !== null && item.availability < 50) || item.consecutiveFailures >= 3,
  );
  const degradedMirrors = usableMirrors.filter((item) =>
    !failedMirrors.includes(item)
      && ((item.availability !== null && item.availability < 95) || item.consecutiveFailures > 0),
  );
  const mirrorsFresh = freshness(mirror24.updatedAt, MIRROR_STALE_MS) === 'operational';
  const hasEnoughData = Boolean(mirror24.updatedAt && usableMirrors.length > 0);
  const mirrorDegraded = degradedMirrors.length > 0 || failedMirrors.length > 0;
  const syncDegraded = syncStale || persistentFailures.length > 0;
  const reportDegraded = confirmedReports.length > 0;
  const retries = Object.entries(retryQueue)
    .map(([id, retry]) => ({
      id,
      name: catalog.find((item) => item.id === id)?.name ?? id,
      attempt: retry.attempt,
      nextRetryAt: retry.nextRetryAt,
      lastError: retry.lastError,
    }))
    .sort((a, b) => Date.parse(a.nextRetryAt) - Date.parse(b.nextRetryAt));

  let overall: StatusLevel = 'operational';
  if (!mirrorsFresh && !syncHealth?.lastBatchAt) overall = 'unknown';
  else if (failedMirrors.length > 0 && failedMirrors.length === usableMirrors.length) overall = 'outage';
  else if (syncDegraded || mirrorDegraded || reportDegraded) overall = 'degraded';
  if (!hasEnoughData && syncStale) overall = 'unknown';

  const impact = overall === 'operational'
    ? '当前下载服务正常'
    : overall === 'degraded'
      ? mirrorDegraded && !syncDegraded && !reportDegraded
        ? `目录与 API 正常，${failedMirrors.length + degradedMirrors.length} 个镜像源可用率下降；可在状态页选择其他镜像`
        : syncDegraded && !mirrorDegraded && !reportDegraded
          ? '下载仍可用，但目录同步数据可能不是最新版本'
          : reportDegraded && !mirrorDegraded && !syncDegraded
            ? '下载仍可用，部分软件收到用户失效反馈，正在复核'
            : '当前仍可下载，但镜像、同步或用户反馈中存在局部异常'
      : overall === 'outage'
        ? '当前部分或全部下载服务不可用，请稍后重试'
        : '状态数据暂未更新，暂时无法确认最新情况';

  const events = compact ? [] : [
    ...mirror24.data
      .filter((item) => item.consecutiveFailures > 0)
      .map((item) => ({
        at: item.samples.at(-1)?.t ?? mirror24.updatedAt,
        type: 'mirror',
        level: item.consecutiveFailures >= 3 ? 'degraded' : 'unknown',
        title: `${item.name} 镜像连续失败 ${item.consecutiveFailures} 次`,
        detail: item.p95Latency ? `P95 延迟 ${item.p95Latency}ms` : '暂无成功延迟样本',
      })),
    ...persistentFailures.slice(0, 8).map((item) => ({
      at: item.lastFailAt,
      type: 'sync',
      level: 'degraded',
      title: `目录同步失败：${item.id}`,
      detail: `连续失败 ${item.count} 次 · ${item.error}`,
    })),
    ...confirmedReports.slice(0, 8).map((item) => ({
      at: item.lastReported,
      type: 'report',
      level: 'degraded',
      title: `用户反馈达到复核阈值：${item.name}`,
      detail: `${item.count} 个不同来源反馈`,
    })),
  ]
    .filter((event) => event.at)
    .sort((a, b) => Date.parse(b.at as string) - Date.parse(a.at as string))
    .slice(0, 20);

  const sampleCount = usableMirrors.reduce((total, item) => total + item.sampleCount, 0);
  const mirrorReliability = reliability(sampleCount, usableMirrors.length, mirror24.updatedAt);
  const etag = createWeakEtag([
    mirror24.updatedAt,
    mirror7.updatedAt,
    syncHealth?.lastBatchAt ?? null,
    syncHealth?.lastCycleCompletedAt ?? null,
    synced,
    persistentFailures,
    retries,
    confirmedReports.length,
    indexnow.stats.lastAt,
    indexnow.pendingCount,
    staticEntries.length,
    compact,
  ]);
  c.header('ETag', etag);
  // 必须在 304 分支之前设置：304 也要带上缓存策略，否则会落到全局中间件的
  // no-store 兜底，浏览器收到后可能丢弃已有缓存条目，导致每次都回源。
  c.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
  if (matchesEtag(c.req.header('If-None-Match'), etag)) return c.body(null, 304);
  return c.json({
    generatedAt: new Date().toISOString(),
    overall,
    impact,
    impactAreas: {
      api: 'operational',
      mirrors: mirrorsFresh ? (mirrorDegraded ? 'degraded' : 'operational') : 'unknown',
      sync: syncDegraded ? 'degraded' : 'operational',
      reports: reportDegraded ? 'degraded' : 'operational',
    },
    freshness: {
      mirrors: mirror24.updatedAt,
      sync: syncHealth?.lastBatchAt ?? null,
      reports: activeReports[0]?.lastReported ?? null,
    },
    health: {
      ok: true,
      version: APP_VERSION,
      catalogCount: catalog.length,
    },
    sync: {
      total: syncedCatalog.length,
      synced,
      autoSyncable,
      pending: Math.max(0, autoSyncable - synced),
      stale: syncStale,
      health: syncHealth,
      persistentFailures,
      retries,
      staticCount: staticEntries.length,
      staticIds: staticEntries.map((item) => item.id),
    },
    mirrors: {
      updatedAt: mirror24.updatedAt,
      windowHours: 24,
      reliability: mirrorReliability,
      sampleCount,
      normal: usableMirrors.filter((item) => item.availability !== null && item.availability >= 95).length,
      degraded: degradedMirrors.length,
      outage: failedMirrors.length,
      total: usableMirrors.length,
      data: compact ? [] : mirror24.data,
    },
    trend7d: compact ? [] : dailyTrend(mirror7.data),
    reports: {
      threshold: reportHideThreshold(c.env),
      active: compact ? [] : activeReports,
      confirmed: confirmedReports.length,
      observing: activeReports.filter((item) => !item.unavailable).length,
    },
    // 搜索推送状态：只作展示，不参与整体健康判定（推送失败不影响下载）
    indexnow: {
      lastAt: indexnow.stats.lastAt,
      lastUrls: indexnow.stats.lastUrls,
      ok: indexnow.stats.lastIndexNowOk,
      pendingCount: indexnow.pendingCount,
      totalRuns: indexnow.stats.totalRuns,
    },
    events,
  });
});

export default statusSummary;
