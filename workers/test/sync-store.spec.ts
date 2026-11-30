import { describe, expect, it } from 'vitest';
import { SyncStore } from '../src/syncStore';
import type { Env, SoftwareEntry } from '../src/types';

class MemoryStorage {
  private readonly data = new Map<string, unknown>();

  readonly kv = {
    get: <T>(key: string) => this.data.get(key) as T | undefined,
    list: <T>(options: { prefix?: string; start?: string; end?: string } = {}) => {
      const prefix = options.prefix ?? '';
      const start = options.start ?? '';
      const end = options.end;
      return [...this.data.entries()]
        .filter(([key]) => key.startsWith(prefix) && key >= start && (!end || key < end))
        .map(([key, value]) => [key, value as T] as [string, T]);
    },
    put: <T>(key: string, value: T) => { this.data.set(key, value); },
    delete: (key: string) => { this.data.delete(key); },
  };

  transactionSync<T>(closure: () => T): T {
    const before = new Map(this.data);
    try {
      return closure();
    } catch (error) {
      this.data.clear();
      for (const [key, value] of before) this.data.set(key, value);
      throw error;
    }
  }
}

function entry(id: string, version: string, lastSyncedAt = '2026-11-30T00:00:00.000Z'): SoftwareEntry {
  return {
    id,
    name: id,
    description: `${id} test entry`,
    category: 'tool',
    version,
    originalUrl: `https://example.test/${id}-${version}.exe`,
    mirrorUrl: `/download/${id}`,
    size: 1024,
    sha256: '',
    platforms: ['windows'],
    vendor: 'Example',
    homepage: 'https://example.test',
    lastSyncedAt,
  };
}

function createStore() {
  const storage = new MemoryStorage();
  const store = new SyncStore({ storage } as unknown as DurableObjectState, {} as Env);
  return store;
}

function callStore(
  store: SyncStore,
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<Response> {
  return store.fetch(new Request(`https://sync-store.test${path}`, {
    method,
    ...(body === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  }));
}

async function catalog(store: SyncStore) {
  const response = await callStore(store, '/catalog');
  expect(response.status).toBe(200);
  return response.json() as Promise<{
    initialized: boolean;
    entries: Array<{ entry: SoftwareEntry }>;
  }>;
}

describe('SyncStore catalog snapshots', () => {
  it('imports a legacy snapshot only once', async () => {
    const store = createStore();
    const first = entry('a', '1.0.0');
    const second = entry('b', '2.0.0');

    expect((await callStore(store, '/catalog/import', 'POST', { entries: [first, second] })).status).toBe(200);
    expect((await callStore(store, '/catalog/import', 'POST', { entries: [entry('a', '9.0.0')] })).status).toBe(200);

    const snapshot = await catalog(store);
    expect(snapshot.initialized).toBe(true);
    expect(snapshot.entries.map((item) => item.entry.version)).toEqual(['1.0.0', '2.0.0']);
  });

  it('commits a catalog patch and sync state in one transaction', async () => {
    const store = createStore();
    const first = entry('a', '1.0.0');
    await callStore(store, '/catalog/import', 'POST', { entries: [first, entry('b', '2.0.0')] });

    const response = await callStore(store, '/commit', 'POST', {
      mode: 'batch',
      nextCursor: 1,
      syncedAt: '2026-11-30T01:00:00.000Z',
      cycleCompleted: false,
      success: 1,
      failed: 0,
      results: [{ id: 'a', ok: true }],
      catalogUpdates: [{
        id: 'a',
        entry: entry('a', '1.1.0', '2026-11-30T01:00:00.000Z'),
        baseLastSyncedAt: first.lastSyncedAt,
      }],
    });
    expect(response.status).toBe(200);

    const snapshot = await catalog(store);
    expect(snapshot.entries.find((item) => item.entry.id === 'a')?.entry.version).toBe('1.1.0');
    expect(snapshot.entries.find((item) => item.entry.id === 'b')?.entry.version).toBe('2.0.0');
    const state = await (await callStore(store, '/state')).json() as { cursor: number };
    expect(state.cursor).toBe(1);
  });

  it('preserves concurrent updates to different entries', async () => {
    const store = createStore();
    const first = entry('a', '1.0.0');
    const second = entry('b', '2.0.0');
    await callStore(store, '/catalog/import', 'POST', { entries: [first, second] });

    const commit = (id: string, version: string, baseLastSyncedAt?: string) => callStore(store, '/commit', 'POST', {
      mode: 'failures',
      syncedAt: '2026-11-30T01:00:00.000Z',
      results: [{ id, ok: true }],
      catalogUpdates: [{ id, entry: entry(id, version, '2026-11-30T01:00:00.000Z'), baseLastSyncedAt }],
    });
    const responses = await Promise.all([
      commit('a', '1.1.0', first.lastSyncedAt),
      commit('b', '2.1.0', second.lastSyncedAt),
    ]);
    expect(responses.every((response) => response.status === 200)).toBe(true);

    const snapshot = await catalog(store);
    expect(snapshot.entries.find((item) => item.entry.id === 'a')?.entry.version).toBe('1.1.0');
    expect(snapshot.entries.find((item) => item.entry.id === 'b')?.entry.version).toBe('2.1.0');
  });

  it('ignores a stale update for the same entry', async () => {
    const store = createStore();
    const first = entry('a', '1.0.0');
    await callStore(store, '/catalog/import', 'POST', { entries: [first] });

    await callStore(store, '/commit', 'POST', {
      mode: 'failures',
      syncedAt: '2026-11-30T01:00:00.000Z',
      results: [{ id: 'a', ok: true }],
      catalogUpdates: [{
        id: 'a',
        entry: entry('a', '1.1.0', '2026-11-30T01:00:00.000Z'),
        baseLastSyncedAt: first.lastSyncedAt,
      }],
    });
    const stale = await callStore(store, '/commit', 'POST', {
      mode: 'failures',
      syncedAt: '2026-11-30T00:30:00.000Z',
      results: [{ id: 'a', ok: true }],
      catalogUpdates: [{
        id: 'a',
        entry: entry('a', '1.0.1', '2026-11-30T00:30:00.000Z'),
        baseLastSyncedAt: first.lastSyncedAt,
      }],
    });
    expect(stale.status).toBe(200);
    expect((await stale.json() as { staleEntryIds: string[] }).staleEntryIds).toEqual(['a']);
    expect((await catalog(store)).entries[0]?.entry.version).toBe('1.1.0');
  });

  it('rolls back state when catalog updates arrive before initialization', async () => {
    const store = createStore();
    const response = await callStore(store, '/commit', 'POST', {
      mode: 'batch',
      nextCursor: 1,
      syncedAt: '2026-11-30T01:00:00.000Z',
      cycleCompleted: false,
      success: 1,
      failed: 0,
      results: [{ id: 'a', ok: true }],
      catalogUpdates: [{ id: 'a', entry: entry('a', '1.1.0') }],
    });
    expect(response.status).toBe(500);
    const state = await (await callStore(store, '/state')).json() as { cursor: number };
    expect(state.cursor).toBe(0);
  });
});
