import type { Env } from './types';
import {
  applyBatchToState,
  applyFailuresToState,
  normalizeSyncState,
  syncStateEqual,
  type SyncBatchCommit,
  type SyncResultLike,
  type SyncState,
} from './syncState';

/**
 * 同步状态 Durable Object（单例）
 *
 * 游标、健康度、连续失败与重试队列原先分散在 4 个 KV key 中：每批 cron
 * 要读 4 次、写 4 次，还可能与手动同步产生读-改-写竞态。迁移到单个
 * SQLite DO 后：
 *   - 所有状态在一个对象内维护，`transactionSync` 保证合并原子性；
 *   - 每批只产生 1 次 DO 请求，不再消耗 KV 写入额度；
 *   - 内存 KV 是同步 API，便于事务内直接读改写。
 *
 * DO 本身不访问上游、不写目录快照，只负责状态合并。
 */
const STATE_KEY = 'sync:state:v1';

/** 单例对象名：所有 Worker 实例共享同一份同步状态 */
export const SYNC_STORE_OBJECT_ID = 'sync-state-v1';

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

  private async commit(request: Request): Promise<Response> {
    const body = await request.json().catch(() => null);
    if (!isRecord(body) || typeof body.syncedAt !== 'string') {
      return json({ error: 'bad_request' }, 400);
    }
    const results = parseResults(body.results);
    if (!results) return json({ error: 'bad_request' }, 400);

    const failuresOnly = body.mode === 'failures';
    if (!failuresOnly && (
      typeof body.nextCursor !== 'number' || !Number.isFinite(body.nextCursor)
      || typeof body.success !== 'number' || !Number.isFinite(body.success)
      || typeof body.failed !== 'number' || !Number.isFinite(body.failed)
      || typeof body.cycleCompleted !== 'boolean'
    )) {
      return json({ error: 'bad_request' }, 400);
    }

    const state = this.ctx.storage.transactionSync(() => {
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
      return next;
    });

    return json(state);
  }
}
