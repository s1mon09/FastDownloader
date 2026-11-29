import { afterEach, describe, expect, it, vi } from 'vitest';
import { syncBatch } from '../src/sync';
import type { Env, SoftwareEntry } from '../src/types';

/**
 * 回归测试：部分仓库的 release tag 只描述发行渠道（Dragonwell 的
 * `dragonwell-extended-21.0.13.1.14+2_jdk-21.0.13.1-ga`），与安装包内的
 * 版本号并不一致。配置版 assetMatch 只解决「链接能不能下载」，若不额外从
 * 资产文件名提取版本，目录会写入 tag 原文，前端把它当版本号展示。
 */

const SNAPSHOT_KEY = 'catalog:synced:v2';

function createKvMock() {
  const store = new Map<string, string>();
  return {
    store,
    get: async (key: string) => store.get(key) ?? null,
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

const ASSET_URL =
  'https://github.com/dragonwell-project/dragonwell21/releases/download/' +
  'dragonwell-extended-21.0.13.1.14%2B2_jdk-21.0.13.1-ga/' +
  'Alibaba_Dragonwell_Extended_21.0.13.1.14.2_x64_windows.zip';

function buildEntry(): SoftwareEntry {
  return {
    id: 'dragonwell-test',
    name: 'Dragonwell',
    description: 'test',
    category: 'language',
    version: '21.0.12.0.12.8',
    originalUrl: 'https://example.invalid/old.zip',
    mirrorUrl: '/download/dragonwell-test',
    size: 100,
    sha256: '',
    platforms: ['windows'],
    vendor: 'test',
    homepage: 'https://example.invalid',
    platformUrls: { windows: 'https://example.invalid/old.zip' },
    versionSync: {
      type: 'github-releases',
      repo: 'dragonwell-project/dragonwell21',
      assetMatch: { windows: '^Alibaba_Dragonwell_Extended_[\\d.]+_x64_windows\\.zip$' },
      versionRegex: 'Alibaba_Dragonwell_Extended_([\\d.]+)_x64_windows\\.zip$',
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('github-releases 从资产文件名提取版本', () => {
  it('tag 与二进制版本不一致时写入资产版本，并使用资产直链', async () => {
    const kv = createKvMock();
    const env = createEnv(kv);
    const local = [buildEntry()];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/releases/latest')) {
          return new Response(
            JSON.stringify({
              id: 1,
              tag_name: 'dragonwell-extended-21.0.13.1.14+2_jdk-21.0.13.1-ga',
              published_at: '2026-11-24T08:55:30Z',
              assets: [
                {
                  name: 'Alibaba_Dragonwell_Extended_21.0.13.1.14.2_x64_windows.zip',
                  browser_download_url: ASSET_URL,
                },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response('', { status: 200 });
      }),
    );

    const page = await syncBatch(local, env, 10);
    expect(page.result.success).toBe(1);

    const saved = JSON.parse(kv.store.get(SNAPSHOT_KEY) ?? '[]') as SoftwareEntry[];
    const entry = saved.find((e) => e.id === 'dragonwell-test');
    expect(entry?.version).toBe('21.0.13.1.14.2');
    expect(entry?.releaseDate).toBe('2026-11-24T08:55:30.000Z');
    expect(entry?.platformUrls?.windows).toBe(ASSET_URL);
    expect(entry?.originalUrl).toBe(ASSET_URL);
  });
});
