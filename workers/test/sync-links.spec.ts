import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSyncedCatalog, syncBatch } from '../src/sync';
import type { Env, SoftwareEntry } from '../src/types';

/**
 * 回归测试：同步快照中的 platformUrls 是「已解析成具体版本」的地址，
 * 若同步器不留存原始模板，下一轮同步会把新版本号套在旧的具体地址上
 * （等于没替换），导致版本号更新而下载链接永远停在首次同步的版本。
 */

const SNAPSHOT_KEY = 'catalog:synced:v2';

function createKvMock() {
  const store = new Map<string, string>();
  return {
    store,
    get: async (key: string, type?: string) => {
      const raw = store.get(key);
      if (raw === undefined) return null;
      return type === 'json' ? JSON.parse(raw) : raw;
    },
    put: async (key: string, value: string) => {
      store.set(key, value);
    },
    delete: async (key: string) => {
      store.delete(key);
    },
  };
}

function createEnv(kv: ReturnType<typeof createKvMock>): Env {
  return {
    UPSTREAM_API: '',
    CATALOG_CACHE: kv,
    ALLOWED_ORIGINS: '',
  } as unknown as Env;
}

function buildEntry(version: string): SoftwareEntry {
  return {
    id: 'tool',
    name: 'Tool',
    description: 'test',
    category: 'tool',
    version,
    originalUrl: `https://dl.example/tool-${version}/tool-win.zip`,
    mirrorUrl: '/download/tool',
    size: 100,
    sha256: '',
    platforms: ['windows', 'macos', 'linux'],
    vendor: 'example',
    homepage: 'https://dl.example',
    // 本地目录保留的是含占位符的模板
    platformUrls: {
      windows: 'https://dl.example/tool-{version_no_v}/tool-win.zip',
      linux: 'https://dl.example/tool-{version_no_v}/tool-linux.tar.gz',
    },
    versionSync: {
      type: 'json-api',
      url: 'https://api.example/latest.json',
      jsonPath: { version: 'version' },
    },
  };
}

/** 上游版本 API + 下载链接探测的 fetch mock */
function stubFetch(version: string) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('https://api.example/')) {
        return new Response(JSON.stringify({ version }), { status: 200 });
      }
      return new Response('', { status: 200 });
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('同步时用模板重建下载链接', () => {
  it('快照里只有具体旧地址时，仍能按新版本重建链接', async () => {
    const kv = createKvMock();
    const env = createEnv(kv);
    const local = [buildEntry('1.0.0')];

    // 首次同步留下的快照：版本 1.0.0，地址已被解析成具体版本
    const snapshot: SoftwareEntry[] = [
      {
        ...local[0],
        version: '1.0.0',
        platformUrls: {
          windows: 'https://dl.example/tool-1.0.0/tool-win.zip',
          linux: 'https://dl.example/tool-1.0.0/tool-linux.tar.gz',
        },
      },
    ];
    kv.store.set(SNAPSHOT_KEY, JSON.stringify(snapshot));

    stubFetch('2.0.0');
    const page = await syncBatch(local, env, 10);

    expect(page.result.success).toBe(1);
    const saved = JSON.parse(kv.store.get(SNAPSHOT_KEY) ?? '[]') as SoftwareEntry[];
    const entry = saved.find((e) => e.id === 'tool');
    expect(entry?.version).toBe('2.0.0');
    expect(entry?.platformUrls?.windows).toBe('https://dl.example/tool-2.0.0/tool-win.zip');
    expect(entry?.platformUrls?.linux).toBe('https://dl.example/tool-2.0.0/tool-linux.tar.gz');
  });

  it('版本号已更新但链接停留在旧版本的遗留快照，会在下一轮同步中自动修正', async () => {
    const kv = createKvMock();
    const env = createEnv(kv);
    const local = [buildEntry('2.0.0')];

    // 线上遗留状态：version 已是 2.0.0，地址却仍是 1.0.0
    const snapshot: SoftwareEntry[] = [
      {
        ...local[0],
        version: '2.0.0',
        platformUrls: {
          windows: 'https://dl.example/tool-1.0.0/tool-win.zip',
          linux: 'https://dl.example/tool-1.0.0/tool-linux.tar.gz',
        },
      },
    ];
    kv.store.set(SNAPSHOT_KEY, JSON.stringify(snapshot));

    const merged = await getSyncedCatalog(env, local);
    expect(merged[0].urlTemplates?.windows).toContain('{version_no_v}');

    stubFetch('2.0.0');
    await syncBatch(local, env, 10);

    const saved = JSON.parse(kv.store.get(SNAPSHOT_KEY) ?? '[]') as SoftwareEntry[];
    const entry = saved.find((e) => e.id === 'tool');
    expect(entry?.platformUrls?.windows).toBe('https://dl.example/tool-2.0.0/tool-win.zip');
    expect(entry?.urlTemplates?.windows).toContain('{version_no_v}');
  });
});
