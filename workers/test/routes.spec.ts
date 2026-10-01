import { describe, it, expect } from 'vitest';
import worker from '../src/index';
import { APP_VERSION } from '../src/version';
import type { Env } from '../src/types';
import type { SoftwareEntry } from '../src/types';
import { matchAssetUrls } from '../src/sync';
import catalogData from '../src/data/catalog.json';

/** 内存版 KV mock：支持 get(key, 'json') / put，行为与 Cloudflare KV 足够接近 */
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

/** 构造测试用 env：默认不配置上游（回退内置 catalog），KV 使用内存 mock */
function createEnv(overrides: Partial<Record<string, unknown>> = {}): Env {
  return {
    UPSTREAM_API: '',
    CATALOG_CACHE: createKvMock(),
    ALLOWED_ORIGINS: '',
    ...overrides,
  } as unknown as Env;
}

/** 最小 ExecutionContext stub */
const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

/** 以指定 env 向 Worker 发起请求 */
function request(path: string, init?: RequestInit, env: Env = createEnv()) {
  return worker.fetch(new Request(`https://example.com${path}`, init), env, ctx);
}

/** 读取 JSON 响应体并断言类型（Workers 的 Response.json() 返回 unknown） */
async function readJson<T = any>(res: Response): Promise<T> {
  return res.json() as Promise<T>;
}

const catalog = catalogData as unknown as SoftwareEntry[];
const sampleId = catalog[0].id;

describe('健康检查与根路由', () => {
  it('GET /api/health 返回 ok 与统一版本号', async () => {
    const res = await request('/api/health');
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(body.status).toBe('ok');
    expect(body.version).toBe(APP_VERSION);
    expect(body.catalogCount).toBe(catalog.length);
    expect(body.upstreamConfigured).toBe(false);
  });

  it('GET / 返回服务名与统一版本号', async () => {
    const res = await request('/');
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(body.name).toBe('mirror-download-platform');
    expect(body.version).toBe(APP_VERSION);
    expect(body.endpoints.length).toBeGreaterThan(0);
  });

  it('UPSTREAM_API 非空时 upstreamConfigured 为 true', async () => {
    const res = await request('/api/health', undefined, createEnv({ UPSTREAM_API: 'https://up.example.com' }));
    const body = await readJson(res);
    expect(body.upstreamConfigured).toBe(true);
  });
});

describe('安全响应头与错误兜底', () => {
  it('所有响应注入 nosniff / DENY 等安全头', async () => {
    const res = await request('/api/health');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
  });

  it('未知路由返回 404 且不回显路径', async () => {
    const res = await request('/api/definitely-not-here');
    expect(res.status).toBe(404);
    const body = await readJson(res);
    expect(body.error).toBe('not_found');
  });

  it('白名单内的 Origin 才回写 CORS 头', async () => {
    const allowed = await request('/api/health', {
      headers: { Origin: 'https://mirror-download-station.pages.dev' },
    });
    expect(allowed.headers.get('access-control-allow-origin'))
      .toBe('https://mirror-download-station.pages.dev');

    const denied = await request('/api/health', {
      headers: { Origin: 'https://evil.example.com' },
    });
    expect(denied.headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('目录接口 /api/catalog', () => {
  it('返回完整目录数组', async () => {
    const res = await request('/api/catalog');
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(Array.isArray(body)).toBe(true);
    expect(body.length).toBe(catalog.length);
  });

  it('?category= 精确过滤', async () => {
    const res = await request('/api/catalog?category=language');
    const body = (await readJson(res)) as SoftwareEntry[];
    expect(body.length).toBeGreaterThan(0);
    expect(body.every((e) => e.category === 'language')).toBe(true);
  });

  it('?q= 关键词搜索命中 Python', async () => {
    const res = await request('/api/catalog?q=python');
    const body = (await readJson(res)) as SoftwareEntry[];
    expect(body.length).toBeGreaterThan(0);
    expect(body[0].name.toLowerCase()).toContain('python');
  });

  it('无匹配关键词返回空数组', async () => {
    const res = await request('/api/catalog?q=zzz-not-a-real-software');
    expect(await readJson(res)).toEqual([]);
  });

  it('GET /api/catalog/:id 返回单个软件详情', async () => {
    const res = await request(`/api/catalog/${encodeURIComponent(sampleId)}`);
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(body.id).toBe(sampleId);
  });

  it('GET /api/catalog/:id 不存在时返回 404', async () => {
    const res = await request('/api/catalog/no-such-software');
    expect(res.status).toBe(404);
    expect((await readJson(res)).error).toBe('not_found');
  });
});

describe('换源指南接口 /api/guide(s)', () => {
  it('GET /api/guides 返回指南列表', async () => {
    const res = await request('/api/guides');
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.total).toBe(body.data.length);
  });

  it('GET /api/guide/pip 返回完整指南', async () => {
    const res = await request('/api/guide/pip');
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(body.manager).toBe('pip');
    expect(Array.isArray(body.commands)).toBe(true);
  });

  it('manager 匹配不区分大小写', async () => {
    const res = await request('/api/guide/PIP');
    expect(res.status).toBe(200);
    expect((await readJson(res)).manager).toBe('pip');
  });

  it('未知 manager 返回 404 并附可用列表', async () => {
    const res = await request('/api/guide/not-a-manager');
    expect(res.status).toBe(404);
    const body = await readJson(res);
    expect(body.error).toBe('not_found');
    expect(Array.isArray(body.available)).toBe(true);
  });
});

describe('统计接口 /api/stats', () => {
  it('无数据时返回零值且 lastUpdated 为 null', async () => {
    const res = await request('/api/stats');
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(body.data.totalDownloads).toBe(0);
    expect(body.data.uniqueSoftware).toBe(0);
    expect(body.data.lastUpdated).toBeNull();
  });

  it('GET /api/stats/top/ranked 返回按下载量降序的 Top 10', async () => {
    const res = await request('/api/stats/top/ranked');
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBeLessThanOrEqual(10);
    const downloads = body.data.map((item: { downloads: number }) => item.downloads);
    expect([...downloads].sort((a, b) => b - a)).toEqual(downloads);
  });

  it('GET /api/stats/:id 对未知软件返回零值', async () => {
    const res = await request('/api/stats/no-such-software');
    expect(res.status).toBe(200);
    expect((await readJson(res)).data).toEqual({ downloads: 0, lastDownloaded: null });
  });
});

describe('同步接口鉴权 /api/sync', () => {
  it('未配置 SYNC_TOKEN 时 POST 返回 503', async () => {
    const res = await request('/api/sync', { method: 'POST' });
    expect(res.status).toBe(503);
    expect((await readJson(res)).error).toBe('server_misconfigured');
  });

  it('配置了 SYNC_TOKEN 但携带错误 token 时返回 401', async () => {
    const res = await request(
      '/api/sync',
      { method: 'POST', headers: { Authorization: 'Bearer wrong-token' } },
      createEnv({ SYNC_TOKEN: 'correct-token' }),
    );
    expect(res.status).toBe(401);
    expect((await readJson(res)).error).toBe('unauthorized');
  });

  it('GET /api/sync 为只读查询，无需鉴权', async () => {
    const res = await request('/api/sync');
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(body.total).toBe(catalog.length);
  });
});

describe('GitHub Release 资产匹配 matchAssetUrls', () => {
  const assets = [
    { name: 'OpenJDK25U-jdk_x64_windows_hotspot_25.0.4.1_1.zip', browser_download_url: 'https://example.com/win.zip' },
    { name: 'OpenJDK25U-jdk_x64_windows_hotspot_25.0.4.1_1.zip.sha256.txt', browser_download_url: 'https://example.com/win.txt' },
    { name: 'OpenJDK25U-jdk_x64_mac_hotspot_25.0.4.1_1.tar.gz', browser_download_url: 'https://example.com/mac.tar.gz' },
    { name: 'OpenJDK25U-jdk_x64_linux_hotspot_25.0.4.1_1.tar.gz', browser_download_url: 'https://example.com/linux.tar.gz' },
  ];

  it('按正则精确匹配各平台资产，并忽略 .sha256.txt 附属文件', () => {
    const urls = matchAssetUrls(assets, {
      windows: '^OpenJDK25U-jdk_x64_windows_hotspot_.*\\.zip$',
      macos: '^OpenJDK25U-jdk_x64_mac_hotspot_.*\\.tar\\.gz$',
      linux: '^OpenJDK25U-jdk_x64_linux_hotspot_.*\\.tar\\.gz$',
    });
    expect(urls.windows).toBe('https://example.com/win.zip');
    expect(urls.macos).toBe('https://example.com/mac.tar.gz');
    expect(urls.linux).toBe('https://example.com/linux.tar.gz');
  });

  it('非法正则跳过该平台且不抛错', () => {
    const urls = matchAssetUrls(assets, { windows: '(' });
    expect(urls.windows).toBeUndefined();
  });

  it('无匹配资产时返回空对象', () => {
    const urls = matchAssetUrls(assets, { windows: '^not-exist.*$' });
    expect(Object.keys(urls)).toHaveLength(0);
  });
});