import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSyncedCatalog, syncBatch, syncSingle } from '../src/sync';
import { SyncStore } from '../src/syncStore';
import type { Env, SoftwareEntry } from '../src/types';

class MemoryKv {
  private readonly data = new Map<string, string>();

  async get(key: string, type?: string) {
    const raw = this.data.get(key);
    if (raw === undefined) return null;
    return type === 'json' ? JSON.parse(raw) : raw;
  }

  async put(key: string, value: string) {
    this.data.set(key, value);
  }

  async delete(key: string) {
    this.data.delete(key);
  }
}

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

function createEnv() {
  const kv = new MemoryKv();
  const store = new SyncStore({ storage: new MemoryStorage() } as unknown as DurableObjectState, {} as Env);
  const namespace = {
    idFromName: (name: string) => name as unknown as DurableObjectId,
    get: () => ({
      fetch: (input: RequestInfo | URL, init?: RequestInit) => {
        const request = input instanceof Request ? input : new Request(input, init);
        return store.fetch(request);
      },
    }),
  } as unknown as DurableObjectNamespace;
  const env = {
    CATALOG_CACHE: kv,
    SYNC_STORE: namespace,
    SYNC_SKIP_PROBE: '1',
  } as unknown as Env;
  return { env, kv, store };
}

function makeEntry(id: string, repo: string): SoftwareEntry {
  return {
    id,
    name: id,
    description: `${id} test entry`,
    category: 'tool',
    version: '1.0.0',
    originalUrl: `https://dl.example.com/${id}-1.0.0.exe`,
    mirrorUrl: `/download/${id}`,
    size: 1024,
    sha256: '',
    platforms: ['windows'],
    vendor: 'Example',
    homepage: 'https://example.test',
    platformUrls: { windows: `https://dl.example.com/${id}-{version}.exe` },
    versionSync: { type: 'github-releases', repo },
  };
}

function stubLatestRelease() {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(
    JSON.stringify({ tag_name: 'v2.0.0', assets: [] }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  )));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sync catalog Durable Object integration', () => {
  it('persisters batch updates in DO without writing the legacy KV snapshot', async () => {
    const { env, kv } = createEnv();
    const entry = makeEntry('app-a', 'owner/a');
    stubLatestRelease();

    const page = await syncBatch([entry], env, 1);
    expect(page.result.success).toBe(1);
    expect(page.committed).toBe(true);
    expect(page.cursor).toBe(0);
    expect(page.cycleCompleted).toBe(true);

    const catalog = await getSyncedCatalog(env, [entry]);
    expect(catalog[0]?.version).toBe('2.0.0');
    expect(catalog[0]?.lastSyncedAt).toBeTruthy();
    expect(await kv.get('catalog:synced:v2', 'json')).toBeNull();
  });

  it('keeps both entries when single-item syncs run concurrently', async () => {
    const { env } = createEnv();
    const a = makeEntry('app-a', 'owner/a');
    const b = makeEntry('app-b', 'owner/b');
    stubLatestRelease();

    const outcomes = await Promise.all([
      syncSingle('app-a', [a, b], env),
      syncSingle('app-b', [a, b], env),
    ]);
    expect(outcomes.every((outcome) => outcome?.result.ok)).toBe(true);

    const catalog = await getSyncedCatalog(env, [a, b]);
    expect(catalog.map((entry) => entry.version)).toEqual(['2.0.0', '2.0.0']);
  });

  it('fails closed instead of writing KV when the bound DO is unavailable', async () => {
    const kv = new MemoryKv();
    let snapshotWrites = 0;
    let stateWrites = 0;
    const originalPut = kv.put.bind(kv);
    kv.put = async (key: string, value: string) => {
      if (key === 'catalog:synced:v2') snapshotWrites++;
      else stateWrites++;
      await originalPut(key, value);
    };
    const env = {
      CATALOG_CACHE: kv,
      SYNC_STORE: {
        idFromName: (name: string) => name as unknown as DurableObjectId,
        get: () => ({ fetch: async () => { throw new Error('DO unavailable'); } }),
      } as unknown as DurableObjectNamespace,
      SYNC_SKIP_PROBE: '1',
    } as unknown as Env;
    const entry = makeEntry('app-a', 'owner/a');
    stubLatestRelease();

    const page = await syncBatch([entry], env, 1);
    expect(page.result.success).toBe(1);
    expect(page.committed).toBe(false);
    expect(snapshotWrites).toBe(0);
    expect(stateWrites).toBe(0);
    expect((await getSyncedCatalog(env, [entry]))[0]?.version).toBe('1.0.0');
  });
});
