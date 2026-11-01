import { Hono } from 'hono';
import type { Env } from '../types';
import {
  AggregateStoreError,
  getAggregateState,
  MIGRATION_DRAIN_MS,
  prepareAggregateMigration,
  seedAggregateMigration,
} from '../aggregateStore';
import { getLegacyStatsSnapshotForMigration } from '../statsStore';
import { getLegacyReportsSnapshotForMigration } from '../reportStore';

const storage = new Hono<{ Bindings: Env }>();

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    const max = Math.max(a.length, b.length);
    let diff = 1;
    for (let i = 0; i < max; i += 1) {
      diff |= (i < a.length ? a.charCodeAt(i) : 0) ^ (i < b.length ? b.charCodeAt(i) : 0);
    }
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

storage.use('*', async (c, next) => {
  if (!c.env.SYNC_TOKEN) {
    return c.json({ error: 'server_misconfigured', message: 'SYNC_TOKEN not configured' }, 503);
  }
  const authorization = c.req.header('Authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!token || !constantTimeEqual(token, c.env.SYNC_TOKEN)) {
    return c.json({ error: 'unauthorized', message: 'Invalid or missing sync token' }, 401);
  }
  await next();
});

/** GET /api/storage/migration — 仅管理员可查看，不包含用户标识或统计明细。 */
storage.get('/migration', async (c) => {
  try {
    return c.json(await getAggregateState(c.env));
  } catch (error) {
    console.error('[storage] migration status failed:', error instanceof Error ? error.message : String(error));
    return c.json({ error: 'storage_unavailable' }, 503);
  }
});

/**
 * POST /api/storage/migration/prepare
 * 暂停新的 legacy KV 写租约；下载计数转入 DO pending，反馈暂时返回 503。
 */
storage.post('/migration/prepare', async (c) => {
  try {
    const state = await prepareAggregateMigration(c.env);
    if (state.phase === 'active') {
      return c.json({ ok: true, alreadyMigrated: true, ...state });
    }
    return c.json({
      ok: true,
      ...state,
      minimumDrainSeconds: Math.ceil(MIGRATION_DRAIN_MS / 1000),
      message: 'Legacy writes are paused. Wait for the drain window before committing; download counts are buffered and feedback writes should be retried.',
    }, 202);
  } catch (error) {
    console.error('[storage] migration prepare failed:', error instanceof Error ? error.message : String(error));
    return c.json({ error: 'storage_unavailable' }, 503);
  }
});

/**
 * POST /api/storage/migration/commit
 * 导入 KV 快照并原子切换；可在 KV/DO 暂时故障后安全重试。
 */
storage.post('/migration/commit', async (c) => {
  try {
    const state = await getAggregateState(c.env);
    if (state.phase === 'active') {
      return c.json({ ok: true, alreadyMigrated: true, phase: 'active' });
    }
    if (state.phase !== 'migrating' || state.migrationStartedAt === null) {
      return c.json({ error: 'migration_not_prepared' }, 409);
    }
    if (state.liveLegacyWriters > 0) {
      return c.json({ error: 'legacy_writers_active', liveLegacyWriters: state.liveLegacyWriters }, 409);
    }
    // Durable Object 的状态和时钟是切换的权威来源；不要用边缘 Worker 的本地时钟重复判定。
    const stats = await getLegacyStatsSnapshotForMigration(c.env);
    const reports = await getLegacyReportsSnapshotForMigration(c.env);
    const imported = await seedAggregateMigration(c.env, { stats, reports });
    return c.json({ ok: true, phase: 'active', imported });
  } catch (error) {
    if (error instanceof AggregateStoreError && error.status === 425) {
      c.header('Retry-After', String(Math.max(1, Math.ceil(MIGRATION_DRAIN_MS / 1000))));
      return c.json({ error: 'drain_window_active' }, 425);
    }
    if (error instanceof AggregateStoreError && error.status === 409) {
      return c.json({ error: error.code }, 409);
    }
    console.error('[storage] migration commit failed:', error instanceof Error ? error.message : String(error));
    // Keep the migration paused. A later retry re-reads the same stable KV baseline.
    return c.json({ error: 'migration_incomplete', message: 'Migration remains paused and can be retried safely.' }, 503);
  }
});

export default storage;
