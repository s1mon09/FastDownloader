import type { Env, SoftwareEntry } from './types';
import {
  applyBatchToState,
  applyFailuresToState,
  normalizeSyncState,
  syncStateEqual,
  type SyncCatalogUpdate,
  type SyncBatchCommit,
  type SyncResultLike,
  type SyncState,
} from './syncState';

/**
 * 同步状态 Durable Object（单例）
 *
 * 游标、健康度、连续失败与重试队列保存在单个 SQLite DO 中；目录快照按条目分键保存，
 * 避免整份 JSON 超过 DO 单值 128KiB 限制。目录补丁与状态在同一个 transactionSync 中提交，
 * 并发同步不会再整份覆盖彼此的成功条目。
 */
const STATE_KEY = 'sync:state:v1';
const CATALOG_INIT_KEY = 'sync:catalog:init:v1';
const CATALOG_ENTRY_PREFIX = 'sync:catalog:entry:';

/** 单例对象名：所有 Worker 实例共享同一份同步状态与目录快照 */
export const SYNC_STORE_OBJECT_ID = 'sync-state-v1';

interface StoredCatalogEntry {
  entry: SoftwareEntry;
  committedAt: number;
}

interface CatalogSnapshot {
  initialized: boolean;
  entries: StoredCatalogEntry[];
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** 校验并裁剪提交上来的条目结果，避免把任意 JSON 存进状态 */
function parseResults(value: unknown): SyncResultLike[] | null {
  if (!Array.isArray(value)) return null;
  const results: SyncResultLike[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== 'string' || typeof item.ok !== 'boolean') return null;
    results.push({
      id: item.id,
      ok: item.ok,
      ...(typeof item.error === 'string' ? { error: item.error } : {}),
      ...(typeof item.warning === 'string' ? { warning: item.warning } : {}),
    });
  }
  return results;
}

function parseCatalogUpdates(value: unknown): SyncCatalogUpdate[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const updates: SyncCatalogUpdate[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== 'string' || !isRecord(item.entry)) return null;
    if (item.entry.id !== item.id) return null;
    if (item.baseLastSyncedAt !== undefined && item.baseLastSyncedAt !== null
      && typeof item.baseLastSyncedAt !== 'string') return null;
    updates.push({
      id: item.id,
      entry: item.entry as unknown as SoftwareEntry,
      ...(item.baseLastSyncedAt === undefined
        ? {}
        : { baseLastSyncedAt: item.baseLastSyncedAt as string | null }),
    });
  }
  return updates;
}

/** Cloudflare injects DurableObjectState as the first constructor argument. */
export class SyncStore {
  private readonly kv: SyncKvStorage;

  constructor(
    private readonly ctx: DurableObjectState,
    _env: Env,
  ) {
    this.kv = ctx.storage.kv;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    try {
      if (request.method === 'GET' && url.pathname === '/state') {
        return json(this.readState());
      }
      if (request.method === 'GET' && url.pathname === '/catalog') {
        return json(this.readCatalog());
      }
      if (request.method === 'GET' && url.pathname.startsWith('/catalog/')) {
        const id = decodeURIComponent(url.pathname.slice('/catalog/'.length));
        return json(this.readCatalogEntry(id));
      }
      if (request.method === 'POST' && url.pathname === '/catalog/import') {
        return await this.importCatalog(request);
      }
      if (request.method === 'POST' && url.pathname === '/commit') {
        return await this.commit(request);
      }
      return json({ error: 'not_found' }, 404);
    } catch (error) {
      console.error('[sync-store] operation failed:', error instanceof Error ? error.message : String(error));
      return json({ error: 'storage_unavailable' }, 500);
    }
  }

  private readState(): SyncState {
    return normalizeSyncState(this.kv.get<unknown>(STATE_KEY));
  }

  private readCatalog(): CatalogSnapshot {
    const initialized = Boolean(this.kv.get<unknown>(CATALOG_INIT_KEY));
    const entries: StoredCatalogEntry[] = [];
    for (const [key, value] of this.kv.list<unknown>({ prefix: CATALOG_ENTRY_PREFIX })) {
      if (!isRecord(value) || !isRecord(value.entry) || typeof value.entry.id !== 'string') continue;
      entries.push({
        entry: value.entry as unknown as SoftwareEntry,
        committedAt: Number.isFinite(value.committedAt) ? value.committedAt as number : 0,
      });
    }
    return { initialized, entries };
  }

  private readCatalogEntry(id: string): { initialized: boolean; entry: StoredCatalogEntry | null } {
    const initialized = Boolean(this.kv.get<unknown>(CATALOG_INIT_KEY));
    const entry = this.kv.get<StoredCatalogEntry>(`${CATALOG_ENTRY_PREFIX}${encodeURIComponent(id)}`) ?? null;
    return { initialized, entry };
  }

  private async importCatalog(request: Request): Promise<Response> {
    const body = await request.json().catch(() => null);
    if (!isRecord(body) || !Array.isArray(body.entries)) return json({ error: 'bad_request' }, 400);
    const entries = body.entries.filter((entry): entry is SoftwareEntry =>
      isRecord(entry) && typeof entry.id === 'string' && entry.id.length > 0,
    );

    const snapshot = this.ctx.storage.transactionSync(() => {
      if (this.kv.get<unknown>(CATALOG_INIT_KEY)) return this.readCatalog();
      for (const [key] of this.kv.list({ prefix: CATALOG_ENTRY_PREFIX })) this.kv.delete(key);
      this.kv.put(CATALOG_INIT_KEY, { importedAt: new Date().toISOString() });
      for (const entry of entries) {
        this.kv.put<StoredCatalogEntry>(`${CATALOG_ENTRY_PREFIX}${encodeURIComponent(entry.id)}`, {
          entry,
          committedAt: Date.now(),
        });
      }
      return this.readCatalog();
    });

    return json(snapshot);
  }

  private async commit(request: Request): Promise<Response> {
    const body = await request.json().catch(() => null);
    if (!isRecord(body) || typeof body.syncedAt !== 'string') {
      return json({ error: 'bad_request' }, 400);
    }
    const results = parseResults(body.results);
    if (!results) return json({ error: 'bad_request' }, 400);
    const catalogUpdates = parseCatalogUpdates(body.catalogUpdates);
    if (!catalogUpdates) return json({ error: 'bad_request' }, 400);

    const failuresOnly = body.mode === 'failures';
    if (!failuresOnly && (
      typeof body.nextCursor !== 'number' || !Number.isFinite(body.nextCursor)
      || typeof body.success !== 'number' || !Number.isFinite(body.success)
      || typeof body.failed !== 'number' || !Number.isFinite(body.failed)
      || typeof body.cycleCompleted !== 'boolean'
    )) {
      return json({ error: 'bad_request' }, 400);
    }

    const { state, staleEntryIds } = this.ctx.storage.transactionSync(() => {
      const previous = this.readState();
      const next = failuresOnly
        ? applyFailuresToState(previous, { syncedAt: body.syncedAt as string, results })
        : applyBatchToState(previous, {
            nextCursor: body.nextCursor as number,
            syncedAt: body.syncedAt as string,
            cycleCompleted: body.cycleCompleted as boolean,
            success: body.success as number,
            failed: body.failed as number,
            results,
          } satisfies SyncBatchCommit);
      // 内容未变化时跳过写入：手动单条同步经常「无失败变化」。
      if (!syncStateEqual(previous, next)) this.kv.put(STATE_KEY, next);

      const staleEntryIds: string[] = [];
      if (catalogUpdates.length > 0) {
        if (!this.kv.get<unknown>(CATALOG_INIT_KEY)) {
          throw new Error('catalog_not_initialized');
        }
        for (const update of catalogUpdates) {
          const key = `${CATALOG_ENTRY_PREFIX}${encodeURIComponent(update.id)}`;
          const current = this.kv.get<StoredCatalogEntry>(key);
          if (current && update.baseLastSyncedAt !== undefined
            && (current.entry.lastSyncedAt ?? null) !== update.baseLastSyncedAt) {
            staleEntryIds.push(update.id);
            continue;
          }
          this.kv.put<StoredCatalogEntry>(key, { entry: update.entry, committedAt: Date.now() });
        }
      }
      return { state: next, staleEntryIds };
    });

    if (staleEntryIds.length > 0) {
      console.warn(`[sync-store] ignored stale catalog updates: ${staleEntryIds.join(', ')}`);
    }
    return json({ ...state, staleEntryIds });
  }
}
