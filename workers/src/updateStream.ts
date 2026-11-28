/**
 * 版本更新流（供 SSE 推送使用）
 *
 * 每次目录同步发现版本变化时，把变化写入 KV 里的一条有界事件流；
 * `GET /api/stream` 把它作为 SSE 的初始快照与后续增量推送给浏览器。
 * 只保留最近 MAX_EVENTS 条，按写入时间倒序，避免 KV 值无限增长。
 */
import type { Env, SoftwareEntry } from './types';
import type { SyncResult } from './sync';

const KV_KEY = 'update-stream:v1';
/** 事件流保留上限，足够覆盖一整天的高频同步 */
const MAX_EVENTS = 60;

/**
 * isolate 级读缓存：/api/stream 每 3 分钟轮询一次、边缘缓存 60 秒，
 * 再加一层 60 秒内存缓存可把同一 isolate 的 KV 读取降到每分钟最多一次。
 * 以 KV 绑定对象为键，避免测试/多 env 之间串数据。
 */
const MEMORY_TTL_MS = 60_000;
const snapshotMemory = new WeakMap<object, { at: number; data: UpdateStreamSnapshot }>();

function memoryKey(env: Env): object | null {
  const kv = env.CATALOG_CACHE as unknown;
  return kv && typeof kv === 'object' ? (kv as object) : null;
}

export interface UpdateEvent {
  /** 软件 id */
  id: string;
  /** 软件名称（同步时从目录补齐，便于前端直接展示） */
  name: string;
  /** 新版本号 */
  version: string;
  /** 旧版本号 */
  previousVersion: string;
  /** 发现该变化的时间（ISO） */
  at: string;
}

export interface UpdateStreamSnapshot {
  /** 事件流最后写入时间；空流时为空字符串 */
  updatedAt: string;
  events: UpdateEvent[];
}

/** 事件去重键：同一软件同一版本只保留第一次 */
export function updateEventKey(event: UpdateEvent): string {
  return `${event.id}@${event.version}`;
}

function isUpdateEvent(value: unknown): value is UpdateEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const event = value as Partial<UpdateEvent>;
  return typeof event.id === 'string'
    && event.id.length > 0 && event.id.length <= 200
    && typeof event.name === 'string' && event.name.length <= 200
    && typeof event.version === 'string' && event.version.length > 0 && event.version.length <= 100
    && typeof event.previousVersion === 'string' && event.previousVersion.length <= 100
    && typeof event.at === 'string' && event.at.length <= 40
    && Number.isFinite(Date.parse(event.at));
}

/** 读取事件流；KV 不可用或数据损坏时返回空流，调用方无需额外容错 */
export async function readUpdateStream(env: Env): Promise<UpdateStreamSnapshot> {
  const key = memoryKey(env);
  const memo = key ? snapshotMemory.get(key) : undefined;
  if (memo && Date.now() - memo.at < MEMORY_TTL_MS) return memo.data;

  try {
    const raw = await env.CATALOG_CACHE.get(KV_KEY, 'json');
    if (!raw || typeof raw !== 'object') return { updatedAt: '', events: [] };
    const data = raw as Partial<UpdateStreamSnapshot>;
    const events = Array.isArray(data.events)
      ? data.events.filter(isUpdateEvent)
      : [];
    const snapshot: UpdateStreamSnapshot = {
      updatedAt: typeof data.updatedAt === 'string'
        && data.updatedAt.length <= 40
        && (data.updatedAt === '' || Number.isFinite(Date.parse(data.updatedAt)))
        ? data.updatedAt
        : '',
      events: events.slice(0, MAX_EVENTS),
    };
    if (key) snapshotMemory.set(key, { at: Date.now(), data: snapshot });
    return snapshot;
  } catch {
    return { updatedAt: '', events: [] };
  }
}

/**
 * 把同步结果里的版本变化追加到事件流。
 *
 * @param entries 目录条目（用于补齐软件名称）
 * @returns 实际新增的事件数量；没有变化时为 0，不写 KV
 */
export async function recordUpdateStream(
  results: SyncResult[],
  entries: SoftwareEntry[],
  env: Env,
): Promise<number> {
  const changed = results.filter(
    (result) => result.ok && result.newVersion && result.newVersion !== result.oldVersion,
  );
  if (changed.length === 0) return 0;

  const nameById = new Map(entries.map((entry) => [entry.id, entry.name]));
  const previous = await readUpdateStream(env);
  const seen = new Set(previous.events.map(updateEventKey));
  const at = new Date().toISOString();
  const fresh: UpdateEvent[] = [];
  for (const result of changed) {
    const event: UpdateEvent = {
      id: result.id,
      name: nameById.get(result.id) ?? result.id,
      version: result.newVersion as string,
      previousVersion: result.oldVersion ?? '',
      at,
    };
    const key = updateEventKey(event);
    if (seen.has(key)) continue;
    seen.add(key);
    fresh.push(event);
  }
  if (fresh.length === 0) return 0;

  const events = [...fresh, ...previous.events].slice(0, MAX_EVENTS);
  try {
    await env.CATALOG_CACHE.put(KV_KEY, JSON.stringify({ updatedAt: at, events }));
    // 写入后立即失效本 isolate 的读缓存，避免 API 返回旧快照
    const key = memoryKey(env);
    if (key) snapshotMemory.delete(key);
  } catch (err) {
    console.warn('[stream] write failed:', err instanceof Error ? err.message : String(err));
    return 0;
  }
  return fresh.length;
}
