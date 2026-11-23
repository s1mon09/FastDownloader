import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeSizeMismatch, getSyncedCatalog, syncBatch, urlVersionMatches } from '../src/sync';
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

/** 上游版本 API + 下载链接探测的 fetch mock，可为不同平台模拟 Content-Length */
function stubFetch(version: string, sizesByMarker: Record<string, number> = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('https://api.example/')) {
        return new Response(JSON.stringify({ version }), { status: 200 });
      }
      const marker = Object.keys(sizesByMarker).find((key) => url.includes(key));
      if (marker) {
        return new Response(null, {
          status: 200,
          headers: { 'content-length': String(sizesByMarker[marker]) },
        });
      }
      return new Response('', { status: 200 });
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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
    // 固定到「整点刷新窗口之外」：链接修正必须本身触发写回，而不是碰巧撞上每小时一次的刷新。
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-23T15:25:00Z'));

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

describe('GitHub 资产列表被截断时的补齐', () => {
  it('内联资产匹配不到时，分页拉取完整资产并更新链接', async () => {
    const kv = createKvMock();
    const env = createEnv(kv);
    const entry: SoftwareEntry = {
      ...buildEntry('1.0.0'),
      platformUrls: { windows: 'https://dl.example/tool-1.0.0/tool-win.zip' },
      versionSync: {
        type: 'github-releases',
        repo: 'example/tool',
        assetMatch: { windows: '^tool-win-.*\\.zip$' },
      },
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/releases/latest')) {
          return new Response(
            JSON.stringify({
              id: 42,
              tag_name: 'v2.0.0',
              published_at: '2026-10-01T00:00:00Z',
              // 内联列表被截断，只剩无关资产
              assets: [{ name: 'README.txt', browser_download_url: 'https://dl.example/README.txt' }],
            }),
            { status: 200 },
          );
        }
        if (url.includes('/releases/42/assets')) {
          return new Response(
            JSON.stringify([
              { name: 'tool-win-2.0.0.zip', browser_download_url: 'https://dl.example/tool-2.0.0/tool-win.zip' },
            ]),
            { status: 200 },
          );
        }
        return new Response('', { status: 200 });
      }),
    );

    const page = await syncBatch([entry], env, 10);
    expect(page.result.success).toBe(1);

    const saved = JSON.parse(kv.store.get(SNAPSHOT_KEY) ?? '[]') as SoftwareEntry[];
    expect(saved[0].version).toBe('2.0.0');
    expect(saved[0].platformUrls?.windows).toBe('https://dl.example/tool-2.0.0/tool-win.zip');
  });

  it('Git for Windows 的平台构建后缀归一化为 Git 核心版本并更新源码链接', async () => {
    const kv = createKvMock();
    const env = createEnv(kv);
    const windowsAsset = 'https://github.com/git-for-windows/git/releases/download/v2.56.0.windows.4/Git-2.56.0.4-64-bit.exe';
    const entry: SoftwareEntry = {
      ...buildEntry('2.54.0'),
      id: 'git',
      name: 'Git',
      platformUrls: {
        windows: 'https://github.com/git-for-windows/git/releases/download/v{version_no_v}.windows.1/Git-{version_no_v}-64-bit.exe',
        macos: 'https://www.kernel.org/pub/software/scm/git/git-{version}.tar.gz',
        linux: 'https://www.kernel.org/pub/software/scm/git/git-{version}.tar.gz',
      },
      versionSync: {
        type: 'github-releases',
        repo: 'git-for-windows/git',
        releaseTagExtract: '^v?(\\d+\\.\\d+\\.\\d+)(?:\\.windows\\.\\d+)?$',
        assetMatch: { windows: '^Git-[\\d.]+-64-bit\\.exe$' },
      },
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/releases/latest')) {
          return new Response(
            JSON.stringify({
              id: 56,
              tag_name: 'v2.56.0.windows.4',
              published_at: '2026-10-26T07:05:26Z',
              assets: [{ name: 'Git-2.56.0.4-64-bit.exe', browser_download_url: windowsAsset }],
            }),
            { status: 200 },
          );
        }
        return new Response(null, { status: 200 });
      }),
    );

    const page = await syncBatch([entry], env, 10);
    const result = page.result.results.find((r) => r.id === 'git');
    const saved = JSON.parse(kv.store.get(SNAPSHOT_KEY) ?? '[]') as SoftwareEntry[];

    expect(result?.ok).toBe(true);
    expect(result?.newVersion).toBe('2.56.0');
    expect(result?.warning).toBeUndefined();
    expect(saved[0].platformUrls?.windows).toBe(windowsAsset);
    expect(saved[0].platformUrls?.macos).toBe('https://www.kernel.org/pub/software/scm/git/git-2.56.0.tar.gz');
    expect(saved[0].platformUrls?.linux).toBe('https://www.kernel.org/pub/software/scm/git/git-2.56.0.tar.gz');
  });
});

describe('链接版本一致性交叉核对', () => {
  it('识别链接中的版本号是否与目录版本一致', () => {
    expect(urlVersionMatches('https://dl.example/tool-2.0.0/tool-win.zip', '2.0.0')).toBe(true);
    expect(urlVersionMatches('https://dl.example/tool-1.0.0/tool-win.zip', '2.0.0')).toBe(false);
    // 链接只写主次版本时视为兼容（3.14 与 3.14.8 前缀关系）
    expect(urlVersionMatches('https://dl.example/python/3.14/tool.exe', '3.14.8')).toBe(true);
    // 带 v / go 前缀与带构建后缀的版本
    expect(urlVersionMatches('https://nodejs.org/dist/v24.22.1/node.msi', 'v24.22.1')).toBe(true);
    expect(urlVersionMatches('https://go.dev/dl/go1.27.3.windows-amd64.msi', 'go1.27.3')).toBe(true);
    expect(urlVersionMatches('https://dl.example/jdk-25.0.5+8/x.zip', '25.0.5+8')).toBe(true);
    // 无法判定的情况：链接里没有点分版本号 / 版本不是数值
    expect(urlVersionMatches('https://dl.example/7z2605-x64.exe', '26.05')).toBe(true);
    expect(urlVersionMatches('https://dl.example/latest/tool.exe', 'latest')).toBe(true);
    // 百分号转义的空格不能和版本号粘连（否则 1.12.30 会被读成 201.12.30）
    expect(urlVersionMatches('https://dl.example/win/Element%20Setup%201.12.30.exe', '1.12.30')).toBe(true);
    expect(urlVersionMatches('https://dl.example/osx/Wireshark%204.6.9.dmg', '4.6.9')).toBe(true);
    expect(urlVersionMatches('https://dl.example/win/Element%20Setup%201.12.29.exe', '1.12.30')).toBe(false);
  });

  it('大小偏差超过阈值才判为可疑', () => {
    expect(describeSizeMismatch(1000, 1050)).toBeNull();
    expect(describeSizeMismatch(1000, null)).toBeNull();
    expect(describeSizeMismatch(undefined, 1000)).toBeNull();
    expect(describeSizeMismatch(1000, 5000)).toContain('相差 400%');
  });

  it('多平台安装包大小不同，不与单一 catalog.size 产生误报', async () => {
    const kv = createKvMock();
    const env = createEnv(kv);
    const entry = buildEntry('1.0.0');
    stubFetch('2.0.0', { 'tool-win.zip': 5000, 'tool-linux.tar.gz': 20000 });

    const page = await syncBatch([entry], env, 10);
    const result = page.result.results.find((r) => r.id === 'tool');

    expect(result?.ok).toBe(true);
    expect(result?.warning).toBeUndefined();
    const saved = JSON.parse(kv.store.get(SNAPSHOT_KEY) ?? '[]') as SoftwareEntry[];
    expect(saved[0].version).toBe('2.0.0');
  });

  it('单一下载产物仍对明显大小偏差发出告警', async () => {
    const kv = createKvMock();
    const env = createEnv(kv);
    const entry: SoftwareEntry = {
      ...buildEntry('1.0.0'),
      platforms: ['windows'],
      platformUrls: {
        windows: 'https://dl.example/tool-{version_no_v}/tool-win.zip',
      },
    };
    stubFetch('2.0.0', { 'tool-win.zip': 5000 });

    const page = await syncBatch([entry], env, 10);
    const result = page.result.results.find((r) => r.id === 'tool');

    expect(result?.ok).toBe(true);
    expect(result?.warning).toContain('windows: 文件大小 5000 与目录 100 相差 4900%');
  });

  it('模板退化为具体旧地址时，版本不一致会记录告警', async () => {
    const kv = createKvMock();
    const env = createEnv(kv);
    // 该条目没有可用的 {version} 模板，链接无法重建
    const stale: SoftwareEntry = {
      ...buildEntry('1.0.0'),
      platformUrls: { windows: 'https://dl.example/tool-1.0.0/tool-win.zip' },
    };
    kv.store.set(SNAPSHOT_KEY, JSON.stringify([stale]));

    stubFetch('2.0.0');
    const page = await syncBatch([stale], env, 10);

    const result = page.result.results.find((r) => r.id === 'tool');
    expect(result?.ok).toBe(true);
    expect(result?.warning).toContain('不一致');
    const saved = JSON.parse(kv.store.get(SNAPSHOT_KEY) ?? '[]') as SoftwareEntry[];
    // 无模板可重建时保留已知可用的旧链接，而不是写入坏链
    expect(saved[0].platformUrls?.windows).toBe('https://dl.example/tool-1.0.0/tool-win.zip');
  });
});
