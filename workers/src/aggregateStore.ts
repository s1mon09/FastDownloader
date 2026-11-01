import type { Env } from './types';

/**
 * 单例 SQLite-backed Durable Object：统计与反馈的并发协调边界。
 *
 * 所有多键更新均在 transactionSync + 同步 KV API 中完成，避免 KV 的异步读改写竞态。
 * 旧 KV 切换前保持 legacy 模式；迁移先暂停 legacy 写租约，等待 60 秒旧版本排空，
 * 然后导入快照并原子切换。暂停期间下载计数记入 pending，避免迁移窗口漏计。
 */
const CONTROL_KEY = 'control:v1';
const STATS_META_KEY = 'stats:meta';
const STATS_PREFIX = 'stats:software:';
const PENDING_STATS_META_KEY = 'pending:stats:meta';
const PENDING_STATS_PREFIX = 'pending:stats:software:';
const REPORT_META_KEY = 'reports:meta';
const REPORT_PREFIX = 'reports:software:';

export const STORE_OBJECT_ID = 'stats-reports-v1';
export const MIGRATION_DRAIN_MS = 60_000;
export const LEGACY_LEASE_TTL_MS = 120_000;
const STATS_TTL_MS = 30 * 86400_000;
const REPORTS_TTL_MS = 180 * 86400_000;
const MAX_IDENTITIES = 200;
const ID_RE = /^[a-zA-Z0-9_.-]{1,200}$/;

export type StorePhase = 'legacy' | 'migrating' | 'active';

interface ControlState {
  phase: StorePhase;
  migrationStartedAt: number | null;
  legacyWriter: Lease | null;
}

export interface SoftwareStatsRecord {
  downloads: number;
  lastDownloaded: string | null;
}

export interface StatsSnapshot {
  totalDownloads: number;
  lastUpdated: string | null;
  software: Record<string, SoftwareStatsRecord>;
}

export interface ReportRecordSnapshot {
  count: number;
  lastReported: string;
  reporters?: string[];
  devices?: string[];
  version?: string;
}

export interface ReportsSnapshot {
  software: Record<string, ReportRecordSnapshot>;
}

interface StatsMeta {
  totalDownloads: number;
  lastUpdated: string | null;
  seededAt?: number;
}

interface ReportMeta {
  lastTouchedAt: string | null;
  seededAt?: number;
}

interface Lease {
  token: string;
  createdAt: number;
}

interface MigrationPayload {
  stats: StatsSnapshot;
  reports: ReportsSnapshot;
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isSafeCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function latestIso(a: string | null, b: string | null): string | null {
  const aTime = a ? Date.parse(a) : Number.NaN;
  const bTime = b ? Date.parse(b) : Number.NaN;
  if (!Number.isFinite(aTime)) return Number.isFinite(bTime) ? b : null;
  if (!Number.isFinite(bTime)) return a;
  return aTime >= bTime ? a : b;
}

function safeDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return Number.isFinite(Date.parse(value)) ? value : null;
}

function safeStats(value: unknown): StatsSnapshot | null {
  if (!isRecord(value) || !isRecord(value.software)) return null;
  const software = Object.create(null) as Record<string, SoftwareStatsRecord>;
  for (const [id, raw] of Object.entries(value.software)) {
    if (!ID_RE.test(id) || !isRecord(raw) || !isSafeCount(raw.downloads) || raw.downloads === 0) continue;
    software[id] = {
      downloads: raw.downloads,
      lastDownloaded: safeDate(raw.lastDownloaded),
    };
  }
  return {
    totalDownloads: isSafeCount(value.totalDownloads) ? value.totalDownloads : 0,
    lastUpdated: safeDate(value.lastUpdated),
    software,
  };
}

function safeReports(value: unknown): ReportsSnapshot | null {
  if (!isRecord(value) || !isRecord(value.software)) return null;
  const software = Object.create(null) as Record<string, ReportRecordSnapshot>;
  for (const [id, raw] of Object.entries(value.software)) {
    if (!ID_RE.test(id) || !isRecord(raw) || !isSafeCount(raw.count)) continue;
    const reporters = Array.isArray(raw.reporters)
      ? raw.reporters.filter((item): item is string => typeof item === 'string').slice(-MAX_IDENTITIES)
      : undefined;
    const devices = Array.isArray(raw.devices)
      ? raw.devices.filter((item): item is string => typeof item === 'string').slice(-MAX_IDENTITIES)
      : undefined;
    software[id] = {
      count: raw.count,
      lastReported: typeof raw.lastReported === 'string' ? raw.lastReported : '',
      ...(reporters ? { reporters } : {}),
      ...(devices ? { devices } : {}),
      ...(typeof raw.version === 'string' ? { version: raw.version } : {}),
    };
  }
  return { software };
}

function statsKey(id: string): string {
  return `${STATS_PREFIX}${encodeURIComponent(id)}`;
}

function pendingStatsKey(id: string): string {
  return `${PENDING_STATS_PREFIX}${encodeURIComponent(id)}`;
}

function reportKey(id: string): string {
  return `${REPORT_PREFIX}${encodeURIComponent(id)}`;
}

function decodeKeyId(key: string, prefix: string): string | null {
  try {
    const id = decodeURIComponent(key.slice(prefix.length));
    return ID_RE.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** Cloudflare injects DurableObjectState as the first constructor argument. */
export class AggregateStore {
  private readonly kv: SyncKvStorage;
  private readonly now: () => number;

  constructor(
    private readonly ctx: DurableObjectState,
    _env: Env,
    now: () => number = () => Date.now(),
  ) {
    this.kv = ctx.storage.kv;
    this.now = now;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (request.method === 'GET' && path === '/state') return this.stateResponse();
      if (request.method === 'GET' && path === '/stats') return this.statsResponse();
      if (request.method === 'GET' && path === '/reports') return this.reportsResponse();
      if (request.method === 'POST' && path === '/legacy/acquire') return this.acquireLegacyWrite();
      if (request.method === 'POST' && path === '/legacy/release') return this.releaseLegacyWrite(request);
      if (request.method === 'POST' && path === '/stats/increment') return this.incrementStats(request);
      if (request.method === 'POST' && path === '/reports/record') return this.recordReport(request);
      if (request.method === 'POST' && path === '/migration/prepare') return this.prepareMigration();
      if (request.method === 'POST' && path === '/migration/seed') return this.seedMigration(request);
      return json({ error: 'not_found' }, 404);
    } catch (error) {
      console.error('[aggregate-store] operation failed:', error instanceof Error ? error.message : String(error));
      return json({ error: 'storage_unavailable' }, 500);
    }
  }

  private control(): ControlState {
    const value = this.kv.get<ControlState>(CONTROL_KEY);
    if (value?.phase === 'legacy' || value?.phase === 'migrating' || value?.phase === 'active') {
      return {
        phase: value.phase,
        migrationStartedAt: Number.isFinite(value.migrationStartedAt) ? value.migrationStartedAt : null,
        legacyWriter: value.legacyWriter && typeof value.legacyWriter.token === 'string'
          && Number.isFinite(value.legacyWriter.createdAt) ? value.legacyWriter : null,
      };
    }
    return { phase: 'legacy', migrationStartedAt: null, legacyWriter: null };
  }

  private liveLeaseCount(now = this.now()): number {
    const state = this.control();
    if (!state.legacyWriter) return 0;
    if (now - state.legacyWriter.createdAt >= LEGACY_LEASE_TTL_MS) {
      this.kv.put(CONTROL_KEY, {
        ...state,
        // 过期 lease 不能证明远端 KV put 已不可能完成；从此刻重启传播排空窗口。
        migrationStartedAt: state.phase === 'migrating' ? now : state.migrationStartedAt,
        legacyWriter: null,
      } satisfies ControlState);
      return 0;
    }
    return 1;
  }

  private stateResponse(): Response {
    const { state, leaseCount } = this.ctx.storage.transactionSync(() => {
      const current = this.control();
      return { state: current, leaseCount: this.liveLeaseCount() };
    });
    const earliestCommitAt = state.migrationStartedAt === null
      ? null
      : state.migrationStartedAt + MIGRATION_DRAIN_MS;
    return json({
      phase: state.phase,
      migrationStartedAt: state.migrationStartedAt,
      earliestCommitAt,
      liveLegacyWriters: leaseCount,
    });
  }

  private async acquireLegacyWrite(): Promise<Response> {
    const token = crypto.randomUUID();
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const result = this.ctx.storage.transactionSync(() => {
        const state = this.control();
        if (state.phase !== 'legacy') return { phase: state.phase as StorePhase, token: null, busy: false };
        const leaseCount = this.liveLeaseCount();
        if (leaseCount > 0) return { phase: 'legacy' as const, token: null, busy: true };
        const lease = { token, createdAt: this.now() } satisfies Lease;
        this.kv.put(CONTROL_KEY, { ...state, legacyWriter: lease } satisfies ControlState);
        return { phase: 'legacy' as const, token, busy: false };
      });
      if (!result.busy) return json(result);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return json({ phase: 'legacy', token: null, busy: true }, 503);
  }

  private async releaseLegacyWrite(request: Request): Promise<Response> {
    const input = await request.json().catch(() => null) as { token?: unknown } | null;
    if (typeof input?.token !== 'string' || !/^[0-9a-f-]{36}$/i.test(input.token)) {
      return json({ error: 'bad_request' }, 400);
    }
    this.ctx.storage.transactionSync(() => {
      const state = this.control();
      if (state.legacyWriter?.token === input.token) {
        this.kv.put(CONTROL_KEY, {
          ...state,
          // KV 是最终一致的；等待整个最短传播窗口应从最后一次受协调写入完成后开始。
          migrationStartedAt: state.phase === 'migrating' ? this.now() : state.migrationStartedAt,
          legacyWriter: null,
        } satisfies ControlState);
      }
    });
    return json({ ok: true });
  }

  private expireIfNeeded(): void {
    this.ctx.storage.transactionSync(() => this.expireStatsAndReportsSync(this.now()));
  }

  private expireStatsAndReportsSync(now: number): void {
    const statsMeta = this.kv.get<StatsMeta>(STATS_META_KEY);
    const statsTime = statsMeta?.lastUpdated ? Date.parse(statsMeta.lastUpdated) : Number.NaN;
    const statsBase = Number.isFinite(statsTime) ? statsTime : (statsMeta?.seededAt ?? now);
    if (statsMeta && now - statsBase >= STATS_TTL_MS) {
      for (const [key] of this.kv.list({ prefix: STATS_PREFIX })) this.kv.delete(key);
      this.kv.delete(STATS_META_KEY);
    }

    const reportMeta = this.kv.get<ReportMeta>(REPORT_META_KEY);
    const reportTime = reportMeta?.lastTouchedAt ? Date.parse(reportMeta.lastTouchedAt) : Number.NaN;
    const reportBase = Number.isFinite(reportTime) ? reportTime : (reportMeta?.seededAt ?? now);
    if (reportMeta && now - reportBase >= REPORTS_TTL_MS) {
      for (const [key] of this.kv.list({ prefix: REPORT_PREFIX })) this.kv.delete(key);
      this.kv.delete(REPORT_META_KEY);
    }
  }

  private statsSnapshot(): StatsSnapshot {
    this.expireIfNeeded();
    const meta = this.kv.get<StatsMeta>(STATS_META_KEY);
    const software = Object.create(null) as Record<string, SoftwareStatsRecord>;
    for (const [key, raw] of this.kv.list<unknown>({ prefix: STATS_PREFIX })) {
      const id = decodeKeyId(key, STATS_PREFIX);
      if (!id || !isRecord(raw) || !isSafeCount(raw.downloads) || raw.downloads === 0) continue;
      software[id] = {
        downloads: raw.downloads,
        lastDownloaded: safeDate(raw.lastDownloaded),
      };
    }
    return {
      totalDownloads: isSafeCount(meta?.totalDownloads) ? meta.totalDownloads : 0,
      lastUpdated: safeDate(meta?.lastUpdated),
      software,
    };
  }

  private statsResponse(): Response {
    const state = this.control();
    if (state.phase !== 'active') return json({ phase: state.phase });
    return json({ phase: 'active', data: this.statsSnapshot() });
  }

  private reportsSnapshot(): ReportsSnapshot {
    this.expireIfNeeded();
    const software = Object.create(null) as Record<string, ReportRecordSnapshot>;
    for (const [key, raw] of this.kv.list<unknown>({ prefix: REPORT_PREFIX })) {
      const id = decodeKeyId(key, REPORT_PREFIX);
      if (!id) continue;
      const normalized = safeReports({ software: { [id]: raw } });
      const record = normalized?.software[id];
      if (record) software[id] = record;
    }
    return { software };
  }

  private reportsResponse(): Response {
    const state = this.control();
    if (state.phase !== 'active') return json({ phase: state.phase });
    return json({ phase: 'active', data: this.reportsSnapshot() });
  }

  private async incrementStats(request: Request): Promise<Response> {
    const input = await request.json().catch(() => null) as { softwareId?: unknown; now?: unknown } | null;
    if (typeof input?.softwareId !== 'string' || !ID_RE.test(input.softwareId)) {
      return json({ error: 'bad_request' }, 400);
    }
    const now = safeDate(input.now) ?? new Date(this.now()).toISOString();
    const outcome = this.ctx.storage.transactionSync(() => {
      const state = this.control();
      if (state.phase === 'legacy') return { phase: 'legacy' as const };
      if (state.phase === 'migrating') {
        this.incrementStatsInNamespace(input.softwareId as string, now, true);
        return { phase: 'migrating' as const };
      }
      this.expireStatsWithinTransaction();
      this.incrementStatsInNamespace(input.softwareId as string, now, false);
      return { phase: 'active' as const };
    });
    return json(outcome);
  }

  private incrementStatsInNamespace(softwareId: string, now: string, pending: boolean): void {
    const prefix = pending ? PENDING_STATS_PREFIX : STATS_PREFIX;
    const metaKey = pending ? PENDING_STATS_META_KEY : STATS_META_KEY;
    const softwareStorageKey = `${prefix}${encodeURIComponent(softwareId)}`;
    const oldMeta = this.kv.get<StatsMeta>(metaKey);
    const oldSoftware = this.kv.get<SoftwareStatsRecord>(softwareStorageKey);
    const currentDownloads = isSafeCount(oldSoftware?.downloads) ? oldSoftware.downloads : 0;
    const totalDownloads = isSafeCount(oldMeta?.totalDownloads) ? oldMeta.totalDownloads : 0;
    if (currentDownloads >= Number.MAX_SAFE_INTEGER || totalDownloads >= Number.MAX_SAFE_INTEGER) {
      throw new Error('download counter reached the safe integer limit');
    }
    this.kv.put(softwareStorageKey, {
      downloads: currentDownloads + 1,
      lastDownloaded: now,
    } satisfies SoftwareStatsRecord);
    this.kv.put(metaKey, {
      totalDownloads: totalDownloads + 1,
      lastUpdated: latestIso(oldMeta?.lastUpdated ?? null, now),
      ...(pending ? {} : { seededAt: oldMeta?.seededAt }),
    } satisfies StatsMeta);
  }

  private expireStatsWithinTransaction(): void {
    this.expireStatsAndReportsSync(this.now());
  }

  private async recordReport(request: Request): Promise<Response> {
    const input = await request.json().catch(() => null) as {
      softwareId?: unknown;
      reporterKey?: unknown;
      deviceId?: unknown;
      version?: unknown;
      countIt?: unknown;
      threshold?: unknown;
      now?: unknown;
    } | null;
    if (
      typeof input?.softwareId !== 'string' || !ID_RE.test(input.softwareId)
      || typeof input.reporterKey !== 'string' || input.reporterKey.length < 1 || input.reporterKey.length > 128
      || typeof input.deviceId !== 'string' || input.deviceId.length < 1 || input.deviceId.length > 128
      || typeof input.version !== 'string' || input.version.length > 128
      || typeof input.countIt !== 'boolean'
      || !isSafeCount(input.threshold) || input.threshold < 1
    ) {
      return json({ error: 'bad_request' }, 400);
    }
    const now = safeDate(input.now) ?? new Date(this.now()).toISOString();
    const outcome = this.ctx.storage.transactionSync(() => {
      const state = this.control();
      if (state.phase !== 'active') return { phase: state.phase as StorePhase };
      this.expireReportsWithinTransaction();
      const storageKey = reportKey(input.softwareId as string);
      const previousRaw = this.kv.get<unknown>(storageKey);
      const normalized = safeReports({ software: { [input.softwareId as string]: previousRaw } });
      const previous = normalized?.software[input.softwareId as string];

      const versionChanged = typeof previous?.version === 'string'
        && previous.version !== input.version;
      const reporters = !versionChanged && Array.isArray(previous?.reporters)
        ? previous.reporters.slice(-MAX_IDENTITIES)
        : [];
      const devices = !versionChanged && Array.isArray(previous?.devices)
        ? previous.devices.slice(-MAX_IDENTITIES)
        : [];
      const legacyCount = !versionChanged && isSafeCount(previous?.count) ? previous.count : 0;
      const duplicate = !versionChanged
        && (reporters.includes(input.reporterKey as string) || devices.includes(input.deviceId as string));

      if (duplicate || reporters.length >= MAX_IDENTITIES || devices.length >= MAX_IDENTITIES) {
        const count = Math.max(legacyCount, reporters.length);
        return { phase: 'active' as const, count, hidden: count >= (input.threshold as number), duplicate: true };
      }

      const nextReporters = [...reporters, input.reporterKey as string];
      const count = input.countIt
        ? Math.max(legacyCount, nextReporters.length)
        : legacyCount;
      const record: ReportRecordSnapshot = {
        count,
        lastReported: now,
        reporters: nextReporters,
        devices: [...devices, input.deviceId as string],
        version: input.version as string,
      };
      this.kv.put(storageKey, record);
      this.kv.put(REPORT_META_KEY, { lastTouchedAt: now } satisfies ReportMeta);
      return { phase: 'active' as const, count, hidden: count >= (input.threshold as number), duplicate: false };
    });
    return json(outcome);
  }

  private expireReportsWithinTransaction(): void {
    this.expireStatsAndReportsSync(this.now());
  }

  private prepareMigration(): Response {
    const result = this.ctx.storage.transactionSync(() => {
      let state = this.control();
      if (state.phase === 'active') return state;
      if (state.phase === 'legacy') {
        const next = {
          ...state,
          phase: 'migrating',
          migrationStartedAt: this.now(),
        } satisfies ControlState;
        this.kv.put(CONTROL_KEY, next);
        state = next;
      }
      this.liveLeaseCount();
      return this.control();
    });
    return json({
      phase: result.phase,
      migrationStartedAt: result.migrationStartedAt,
      earliestCommitAt: result.migrationStartedAt === null
        ? null
        : result.migrationStartedAt + MIGRATION_DRAIN_MS,
      liveLegacyWriters: result.legacyWriter ? 1 : 0,
    });
  }

  private async seedMigration(request: Request): Promise<Response> {
    const body = await request.json().catch(() => null) as MigrationPayload | null;
    const stats = safeStats(body?.stats);
    const reports = safeReports(body?.reports);
    if (!stats || !reports) return json({ error: 'invalid_snapshot' }, 400);

    const result = this.ctx.storage.transactionSync(() => {
      const state = this.control();
      if (state.phase === 'active') return { error: 'already_active' as const };
      if (state.phase !== 'migrating' || state.migrationStartedAt === null) {
        return { error: 'migration_not_prepared' as const };
      }
      if (this.now() - state.migrationStartedAt < MIGRATION_DRAIN_MS) {
        return {
          error: 'drain_window_active' as const,
          retryAt: state.migrationStartedAt + MIGRATION_DRAIN_MS,
        };
      }
      if (this.liveLeaseCount() > 0) return { error: 'legacy_writers_active' as const };

      // If an import ever throws, transactionSync rolls the entire seed back; retrying is safe.
      this.expireStatsWithinTransaction();
      this.expireReportsWithinTransaction();
      for (const [key] of this.kv.list({ prefix: STATS_PREFIX })) this.kv.delete(key);
      for (const [key] of this.kv.list({ prefix: REPORT_PREFIX })) this.kv.delete(key);

      const pendingMeta = this.kv.get<StatsMeta>(PENDING_STATS_META_KEY);
      const pending = new Map<string, SoftwareStatsRecord>();
      for (const [key, value] of this.kv.list<unknown>({ prefix: PENDING_STATS_PREFIX })) {
        const id = decodeKeyId(key, PENDING_STATS_PREFIX);
        if (!id || !isRecord(value) || !isSafeCount(value.downloads) || value.downloads === 0) continue;
        pending.set(id, {
          downloads: value.downloads,
          lastDownloaded: safeDate(value.lastDownloaded),
        });
      }
      const ids = new Set([...Object.keys(stats.software), ...pending.keys()]);
      for (const id of ids) {
        const base = stats.software[id];
        const queued = pending.get(id);
        const downloads = (base?.downloads ?? 0) + (queued?.downloads ?? 0);
        if (!Number.isSafeInteger(downloads)) throw new Error('software counter overflow during import');
        if (downloads > 0) {
          this.kv.put(statsKey(id), {
            downloads,
            lastDownloaded: latestIso(base?.lastDownloaded ?? null, queued?.lastDownloaded ?? null),
          } satisfies SoftwareStatsRecord);
        }
      }
      const totalDownloads = stats.totalDownloads + (pendingMeta?.totalDownloads ?? 0);
      if (!Number.isSafeInteger(totalDownloads)) throw new Error('total counter overflow during import');
      const importedAt = this.now();
      this.kv.put(STATS_META_KEY, {
        totalDownloads,
        lastUpdated: latestIso(stats.lastUpdated, pendingMeta?.lastUpdated ?? null),
        seededAt: importedAt,
      } satisfies StatsMeta);

      for (const [id, record] of Object.entries(reports.software)) {
        this.kv.put(reportKey(id), record);
      }
      const latestReport = Object.values(reports.software)
        .reduce<string | null>((latest, record) => latestIso(latest, safeDate(record.lastReported)), null);
      this.kv.put(REPORT_META_KEY, {
        lastTouchedAt: latestReport,
        seededAt: importedAt,
      } satisfies ReportMeta);

      for (const [key] of this.kv.list({ prefix: PENDING_STATS_PREFIX })) this.kv.delete(key);
      this.kv.delete(PENDING_STATS_META_KEY);
      this.kv.put(CONTROL_KEY, {
        phase: 'active',
        migrationStartedAt: state.migrationStartedAt,
        legacyWriter: null,
      } satisfies ControlState);
      return { error: null as null, phase: 'active' as const, importedSoftware: ids.size, importedReports: Object.keys(reports.software).length };
    });

    if (result.error === 'already_active') return json({ error: 'already_migrated' }, 409);
    if (result.error === 'migration_not_prepared') return json({ error: result.error }, 409);
    if (result.error === 'drain_window_active') return json({ error: result.error, retryAt: result.retryAt }, 425);
    if (result.error === 'legacy_writers_active') return json({ error: result.error }, 409);
    return json(result);
  }
}

async function storeRequest<T>(env: Env, path: string, method = 'GET', body?: unknown): Promise<T> {
  const namespace = env.AGGREGATE_STORE;
  const id = namespace.idFromName(STORE_OBJECT_ID);
  const stub = namespace.get(id);
  const response = await stub.fetch(`https://aggregate-store.internal${path}`, {
    method,
    ...(body === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  const payload = await response.json().catch(() => null) as T | null;
  if (!response.ok || !payload) {
    throw new AggregateStoreError(response.status, isRecord(payload) && typeof payload.error === 'string' ? payload.error : 'storage_unavailable');
  }
  return payload;
}

export class AggregateStoreError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(`Aggregate store ${code} (${status})`);
    this.name = 'AggregateStoreError';
  }
}

export interface StoreModeResponse {
  phase: StorePhase;
  migrationStartedAt: number | null;
  earliestCommitAt: number | null;
  liveLegacyWriters: number;
}

export function getAggregateState(env: Env): Promise<StoreModeResponse> {
  return storeRequest(env, '/state');
}

export function readActiveStats(env: Env): Promise<{ phase: StorePhase; data?: StatsSnapshot }> {
  return storeRequest(env, '/stats');
}

export function readActiveReports(env: Env): Promise<{ phase: StorePhase; data?: ReportsSnapshot }> {
  return storeRequest(env, '/reports');
}

export function incrementActiveOrPendingStats(env: Env, softwareId: string, now: string): Promise<{ phase: StorePhase }> {
  return storeRequest(env, '/stats/increment', 'POST', { softwareId, now });
}

export function recordActiveReport(
  env: Env,
  input: { softwareId: string; reporterKey: string; deviceId: string; version: string; countIt: boolean; threshold: number; now: string },
): Promise<{ phase: StorePhase; count?: number; hidden?: boolean; duplicate?: boolean }> {
  return storeRequest(env, '/reports/record', 'POST', input);
}

export function acquireLegacyWrite(env: Env): Promise<{ phase: StorePhase; token: string | null }> {
  return storeRequest(env, '/legacy/acquire', 'POST', {});
}

export async function releaseLegacyWrite(env: Env, token: string): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await storeRequest(env, '/legacy/release', 'POST', { token });
      return;
    } catch (error) {
      lastError = error;
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
    }
  }
  throw lastError;
}

export function prepareAggregateMigration(env: Env): Promise<StoreModeResponse> {
  return storeRequest(env, '/migration/prepare', 'POST', {});
}

export function seedAggregateMigration(env: Env, snapshot: MigrationPayload): Promise<unknown> {
  return storeRequest(env, '/migration/seed', 'POST', snapshot);
}
