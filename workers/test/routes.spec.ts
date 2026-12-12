import { describe, it, expect, afterEach, vi } from 'vitest';
import worker from '../src/index';
import { APP_VERSION } from '../src/version';
import type { Env, VersionSync } from '../src/types';
import type { SoftwareEntry } from '../src/types';
import { matchAssetUrls, parseChecksumFile, fetchChecksums, fetchChecksumsFromText, fetchChecksumsFromJson, fetchHtmlAssetMetadata, fetchRedirectMetadata, fetchJsonApi, fetchJsonApiMetadata, fetchTextRegex, fetchTextMetadata, fetchGitHubLatestTag, normalizeReleaseDate, normalizeVersion, getSyncedCatalog, getSyncHealth, getSyncFailures, getSyncRetries, derivePersistentFailures, syncAll, syncBatch, syncSingle, probeUrlVerdict } from '../src/sync';
import {
  resolveArchitectureUrl,
  recommendArchitectureForDevice,
  supportsArchitectureForDevice,
  resolveVersionedArchitectureUrl,
  resolvePlatformUrl,
  resolveVersionedPlatformUrl,
  replaceVars,
  applyRules,
  pickRedirectTarget,
  hostFromUrl,
  HUAWEI_RULES,
  NJU_RULES,
  ALIYUN_RULES,
  TENCENT_RULES,
  NPMMIRROR_RULES,
  BFSU_RULES,
  SJTU_RULES,
  USTC_RULES,
  CN_REDIRECT_HOSTS,
  softwareSlug,
} from '../../shared/constants';
import { buildPowInput, solvePow, powTimeBucket, DEFAULT_POW_DIFFICULTY } from '../../shared/pow';
import {
  isUnsupportedMobilePlatform,
  normalizeDeviceArchitecture,
  normalizePlatformString,
  resolveDeviceProfile,
} from '../../shared/device-detection';
import { scoreEntry, parseKeywords } from '../../shared/search';
import { isAllowedGithubUrl, isAllowedGithubHost } from '../src/routes/ghproxy';
import { fetchAllowedDownloadUrl, probeSource } from '../src/routes/download';
import { resolveHistoricalVersionUrl } from '../src/versionAssets';
import catalogData from '../src/data/catalog.json';
import { createAggregateStoreMock } from './helpers/aggregateStoreMock';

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
    AGGREGATE_STORE: createAggregateStoreMock().binding,
    ALLOWED_ORIGINS: '',
    SOURCE_HEALTH_RATE_LIMIT: { limit: async () => ({ success: true }) },
    // 路由测试不发起真实网络探测；复核逻辑由专门的用例单独覆盖
    REPORT_VERIFY: '0',
    ...overrides,
  } as unknown as Env;
}

/** 最小 ExecutionContext stub */
const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

/** 以指定 env 向 Worker 发起请求；origin 用于模拟生产/本地 host（默认非本地） */
function request(
  path: string,
  init?: RequestInit,
  env: Env = createEnv(),
  origin = 'https://example.com',
) {
  return worker.fetch(new Request(`${origin}${path}`, init), env, ctx);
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
    expect(body.visibleCatalogCount).toBe(catalog.filter((item) => !item.hidden).length);
    expect(body.upstreamConfigured).toBe(false);
    // 无同步记录时判定为停滞，但 HTTP 状态码与顶层 status 不受影响（避免基础存活探测误报）
    expect(body.sync.stale).toBe(true);
    expect(body.sync.healthy).toBe(false);
    expect(body.sync.lastBatchAt).toBeNull();
    expect(Array.isArray(body.sync.persistentFailures)).toBe(true);
    // GitHub 配额诊断：未注入 GITHUB_TOKEN 时应明确暴露，便于排查 60/h 限流
    expect(body.sync.github.tokenConfigured).toBe(false);
    expect(typeof body.sync.github.rateLimited).toBe('boolean');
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

describe('新增软件目录完整性', () => {
  it('五款软件均有稳定 ID、版本源和可解析的三平台官方下载链接', () => {
    // 只校验结构与可变性，不锁定具体版本号：目录会随自动同步更新
    const ids = ['kotlin-compiler', 'kubectl', 'aws-cli', 'zed', 'insomnia'];
    expect(new Set(catalog.map((item) => item.id)).size).toBe(catalog.length);

    for (const id of ids) {
      const entry = catalog.find((item) => item.id === id);
      expect(entry, `${id} 应存在于 catalog`).toBeTruthy();
      expect(entry?.version).toBeTruthy();
      expect(entry?.version).not.toMatch(/\{/);
      expect(entry?.versionSync).toBeTruthy();
      for (const platform of ['windows', 'macos', 'linux'] as const) {
        const template = entry?.platformUrls?.[platform];
        expect(template, `${id} 缺少 ${platform} 官方链接`).toMatch(/^https:\/\//);
        expect(replaceVars(template!, entry!.version)).not.toMatch(/\{[^}]+\}/);
      }
      expect(replaceVars(entry!.platformUrls!.windows!, entry!.version)).toBe(entry!.originalUrl);
    }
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

  it('Pages 部署预览域名（含 hash 前缀）默认拒绝，避免将预览环境作为可信来源', async () => {
    const res = await request('/api/health', {
      headers: { Origin: 'https://da1885db.mirror-download-station.pages.dev' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('预览 Origin 可通过 ALLOWED_ORIGINS 显式授权', async () => {
    const origin = 'https://da1885db.mirror-download-station.pages.dev';
    const res = await request(
      '/api/health',
      { headers: { Origin: origin } },
      createEnv({ ALLOWED_ORIGINS: origin }),
    );
    expect(res.headers.get('access-control-allow-origin')).toBe(origin);
  });

  it('允许正式 www 前端域，同时拒绝未知 kodao 子域', async () => {
    const allowed = await request('/api/health', {
      headers: { Origin: 'https://www.kodao.site' },
    });
    expect(allowed.headers.get('access-control-allow-origin')).toBe('https://www.kodao.site');

    const denied = await request('/api/health', {
      headers: { Origin: 'https://preview.kodao.site' },
    });
    expect(denied.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('本地开发 host 下放行 Vite preview 端口 4173', async () => {
    const res = await request(
      '/api/health',
      { headers: { Origin: 'http://localhost:4173' } },
      createEnv(),
      'http://localhost:8787',
    );
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:4173');
  });

  it('生产 host 下不再默认放行 localhost / 127.0.0.1 开发源', async () => {
    for (const origin of [
      'http://localhost:5173',
      'http://localhost:4173',
      'http://localhost:8787',
      'http://127.0.0.1:8787',
    ]) {
      const res = await request(
        '/api/health',
        { headers: { Origin: origin } },
        createEnv(),
        'https://api.kodao.site',
      );
      expect(
        res.headers.get('access-control-allow-origin'),
        `${origin} 不应在生产 host 下被放行`,
      ).toBeNull();
    }
  });

  it('仿冒域名不会被通配符误放行', async () => {
    // 通配符要求域名后缀完全匹配，以下均不应命中
    for (const origin of [
      'https://mirror-download-station.pages.dev.evil.com',
      'https://evil-mirror-download-station.pages.dev.attacker.net',
      'https://evil-kodao.site.example.com',
    ]) {
      const res = await request('/api/health', { headers: { Origin: origin } });
      expect(
        res.headers.get('access-control-allow-origin'),
        `${origin} 不应被放行`,
      ).toBeNull();
    }
  });

  it('通配符路径不能跨越斜杠逃逸到其他站点', async () => {
    const res = await request('/api/health', {
      headers: { Origin: 'https://a.pages.dev/../evil.example.com' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  // 回归：带自定义头的跨域 POST 会先发 OPTIONS 预检。历史上 CORS 包装中间件未把
  // cors 为预检返回的 204 响应向上返回，导致 Hono 上下文未 finalize 而回 500，
  // 使失效上报等写接口在浏览器端被拦成 net::ERR_FAILED。
  it('OPTIONS 预检返回 204 且携带允许头（不返回 500）', async () => {
    const res = await request(
      '/api/report/python-3.14.6',
      {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://kodao.site',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'content-type,x-device-id,x-pow-nonce',
        },
      },
      createEnv(),
      'https://api.kodao.site',
    );
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://kodao.site');
    expect(res.headers.get('access-control-allow-headers')?.toLowerCase()).toContain('x-device-id');
  });
});

describe('目录接口 /api/catalog', () => {
  it('返回目录数组，且不含 hidden 家族成员', async () => {
    const res = await request('/api/catalog');
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(Array.isArray(body)).toBe(true);
    // 家族成员（hidden）不在列表中：只保留非 hidden 条目（含家族父条目）
    expect(body.length).toBe(catalog.filter((e) => !e.hidden).length);
    expect((body as SoftwareEntry[]).some((e) => e.hidden)).toBe(false);
  });

  it('KV 暂不可用时目录、状态摘要和禁用历史版本接口仍以安全降级响应服务', async () => {
    const env = createEnv({
      CATALOG_CACHE: {
        get: async () => { throw new Error('KV unavailable'); },
        put: async () => { throw new Error('KV unavailable'); },
        delete: async () => { throw new Error('KV unavailable'); },
      },
    });

    const list = await request('/api/catalog', undefined, env);
    expect(list.status).toBe(200);
    expect((await readJson<SoftwareEntry[]>(list)).length).toBe(catalog.filter((e) => !e.hidden).length);

    const status = await request('/api/status-summary', undefined, env);
    expect(status.status).toBe(200);
    const statusBody = await readJson<{
      health: { ok: boolean };
      sync: { staticCount: number; staticIds: string[] };
    }>(status);
    expect(statusBody.health.ok).toBe(true);
    // 维护者可以从状态接口直接看到仍需人工适配版本源的条目
    expect(statusBody.sync.staticCount).toBeGreaterThan(0);
    expect(statusBody.sync.staticIds).toHaveLength(statusBody.sync.staticCount);

    // compact 模式：只给汇总数字，逐镜像样本、7 日趋势、事件流与反馈明细全部省略
    const compact = await request('/api/status-summary?compact=1', undefined, env);
    expect(compact.status).toBe(200);
    const compactBody = await readJson<{
      mirrors: { total: number; data: unknown[] };
      trend7d: unknown[];
      events: unknown[];
      reports: { active: unknown[] };
    }>(compact);
    expect(typeof compactBody.mirrors.total).toBe('number');
    expect(compactBody.mirrors.data).toHaveLength(0);
    expect(compactBody.trend7d).toHaveLength(0);
    expect(compactBody.events).toHaveLength(0);
    expect(compactBody.reports.active).toHaveLength(0);

    const noHistory = await request('/api/catalog/git-2.54.0/versions', undefined, env);
    expect(noHistory.status).toBe(200);
    expect((await readJson(noHistory)).fallback).toBe(false);
  });

  it('历史版本缓存键包含当前版本，发版后不命中旧列表', async () => {
    const entry = catalog.find((item) => item.id === 'git-2.54.0')!;
    const keys: string[] = [];
    const env = createEnv({
      CATALOG_CACHE: {
        get: async (key: string) => { keys.push(key); return null; },
        put: async () => undefined,
        delete: async () => undefined,
      },
    });
    const res = await request(`/api/catalog/${encodeURIComponent(entry.id)}/versions`, undefined, env);
    expect(res.status).toBe(200);
    expect(keys).toContain(`versions:v8:${encodeURIComponent(entry.id)}:${encodeURIComponent(entry.version)}`);
  });

  it('历史版本上游只返回响应头时仍按总超时收敛', async () => {
    const realFetch = globalThis.fetch;
    vi.useFakeTimers();
    try {
      globalThis.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('python.org/api')) {
          const signal = init?.signal as AbortSignal;
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              signal.addEventListener('abort', () => {
                controller.error(new DOMException('aborted', 'AbortError'));
              }, { once: true });
            },
          });
          return Promise.resolve(new Response(stream, { status: 200 }));
        }
        return Promise.resolve(new Response('', { status: 200, headers: { 'content-type': 'text/html' } }));
      }) as typeof fetch;

      const pending = request('/api/catalog/python-3.14.6/versions', undefined, createEnv());
      await vi.advanceTimersByTimeAsync(8_000);
      const res = await pending;
      expect(res.status).toBe(200);
      const body = await readJson<{ versions: unknown[]; fallback: boolean }>(res);
      expect(body.versions).toEqual([]);
      expect(body.fallback).toBe(false);
    } finally {
      globalThis.fetch = realFetch;
      vi.useRealTimers();
    }
  });

  it('同步健康快照中的无效时间戳按停滞处理，而不是误报新鲜', async () => {
    const cache = createKvMock();
    cache.store.set('catalog:sync:health', JSON.stringify({ lastBatchAt: 'not-a-date' }));
    const env = createEnv({ CATALOG_CACHE: cache });

    const res = await request('/api/status-summary?compact=1', undefined, env);
    expect(res.status).toBe(200);
    const body = await readJson<{ sync: { stale: boolean } }>(res);
    expect(body.sync.stale).toBe(true);
  });

  it('目录 KV 快照包含畸形条目时跳过整份坏快照并服务本地目录', async () => {
    const env = createEnv({
      CATALOG_CACHE: {
        get: async (key: string) => key === 'catalog:synced:v2' ? [null] : null,
        put: async () => undefined,
        delete: async () => undefined,
      },
    });
    const res = await request('/api/catalog', undefined, env);
    expect(res.status).toBe(200);
    expect((await readJson<SoftwareEntry[]>(res)).length).toBe(catalog.filter((e) => !e.hidden).length);
  });

  it('目录响应暴露同步类型，以区分自动同步与静态维护项', async () => {
    const manualEntry = catalog.find((entry) => !entry.versionSync || entry.versionSync.type === 'static');
    const autoEntry = catalog.find((entry) => entry.versionSync && entry.versionSync.type !== 'static');
    expect(manualEntry).toBeTruthy();
    expect(autoEntry).toBeTruthy();

    const res = await request('/api/catalog');
    const body = await readJson<SoftwareEntry[]>(res);
    expect(body.find((entry) => entry.id === manualEntry!.id)?.syncType).toBe('static');
    expect(body.find((entry) => entry.id === autoEntry!.id)?.syncType).toBe(autoEntry!.versionSync!.type);
  });

  it('GET /api/catalog/:id 家族父条目附带已解析成员', async () => {
    const parent = catalog.find((e) => e.family);
    expect(parent).toBeTruthy();
    const res = await request(`/api/catalog/${encodeURIComponent(parent!.id)}`);
    expect(res.status).toBe(200);
    const body = await readJson<SoftwareEntry>(res);
    expect(body.family).toBe(true);
    // 成员按 members 顺序展开，且都是 catalog 中真实存在的条目
    expect(body.memberEntries?.map((m) => m.id)).toEqual(parent!.members);
    expect(body.memberEntries?.every((m) => m.familyId === parent!.id)).toBe(true);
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

  it('GET /api/catalog/:slug 支持版本无关别名（python → python-3.14.6）', async () => {
    const res = await request('/api/catalog/python');
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(body.id).toBe('python-3.14.6');
  });

  it('每个条目都已 enrich：platformUrls 覆盖其声明的所有平台', () => {
    for (const entry of catalog) {
      // 家族父条目仅作入口聚合，无自身下载链接（下载由所选成员提供）
      // 在线工具没有安装包，platformUrls 天然为空（前端展示「打开网站」）
      if (entry.family || entry.webTool) continue;
      const urls = entry.platformUrls ?? {};
      for (const platform of entry.platforms) {
        expect(
          urls[platform as 'windows' | 'macos' | 'linux'],
          `${entry.id} 缺少 ${platform} 的 platformUrls`,
        ).toBeTruthy();
      }
    }
  });

  it('在线工具没有安装包字段，且提供可访问的官网入口', () => {
    const webTools = catalog.filter((entry) => entry.webTool);
    expect(webTools.length).toBeGreaterThan(0);
    for (const entry of webTools) {
      expect(entry.category, `${entry.id} 应归入 web 类别`).toBe('web');
      expect(entry.size, `${entry.id} 不应声明安装包体积`).toBe(0);
      expect(entry.sha256, `${entry.id} 不应声明校验和`).toBe('');
      expect(entry.homepage, `${entry.id} 需要官网地址`).toMatch(/^https:\/\//);
      expect(entry.mirrorUrl, `${entry.id} 不应有镜像下载路径`).toBe('');
    }
  });
});

describe('搜索权重（shared/search，前后端共用同一套打分）', () => {
  /** 构造最小可用条目，字段按需覆盖 */
  const mk = (over: Partial<SoftwareEntry>): SoftwareEntry => ({
    id: 'x',
    name: 'X',
    description: '',
    category: 'tool',
    version: '1.0.0',
    originalUrl: '',
    mirrorUrl: '',
    size: 0,
    sha256: '',
    platforms: ['windows'],
    vendor: '',
    homepage: '',
    ...over,
  });

  it('命中 name 永远排在仅命中 description 之前（字段权重压过匹配细节）', () => {
    const nameHit = mk({ id: 'a', name: 'Python', description: '解释型语言' });
    const descHit = mk({ id: 'b', name: 'Anaconda', description: 'Python 发行版' });
    expect(scoreEntry(nameHit, 'python')).toBeLessThan(scoreEntry(descHit, 'python'));
  });

  it('name 命中优先于 id 命中', () => {
    const nameHit = mk({ id: 'z-1', name: 'CodeBlocks' });
    const idHit = mk({ id: 'visual-studio-code-1.0', name: '编辑器' });
    expect(scoreEntry(nameHit, 'code')).toBeLessThan(scoreEntry(idHit, 'code'));
  });

  it('整体别名生效：vscode 命中 Visual Studio Code 的 name，且不拆词', () => {
    const vs = mk({ id: 'visual-studio-code-1.0', name: 'Visual Studio Code' });
    expect(scoreEntry(vs, 'vscode')).toBe(0); // name 与别名完全相等：权重 0 + 质量 0（最佳）
    expect(parseKeywords('vs code')).toEqual(['vs code']);
  });

  it('AND 语义：任一关键词不命中即 -1', () => {
    const e = mk({ name: 'Python', description: 'Windows 安装包', platforms: ['windows'] });
    expect(scoreEntry(e, 'python windows')).toBeGreaterThanOrEqual(0);
    expect(scoreEntry(e, 'python macos')).toBe(-1);
  });

  it('多关键词取最差关键词的分（短板效应，不用强匹配掩盖弱匹配）', () => {
    const e = mk({ name: 'Python', description: 'windows', platforms: [] });
    expect(scoreEntry(e, 'python windows')).toBeGreaterThan(scoreEntry(e, 'python'));
  });

  it('搜索意图词（下载 / download）不参与匹配：「python下载」仍命中 Python', () => {
    const py = mk({ id: 'python-3.14.6', name: 'Python', description: '解释型语言' });
    expect(scoreEntry(py, 'python下载')).toBe(scoreEntry(py, 'python'));
    expect(scoreEntry(py, 'python 下载')).toBe(scoreEntry(py, 'python'));
    expect(scoreEntry(py, '下载 python')).toBe(scoreEntry(py, 'python'));
    expect(scoreEntry(py, 'python download')).toBe(scoreEntry(py, 'python'));
    expect(scoreEntry(py, 'python下载')).toBeGreaterThanOrEqual(0);
  });

  it('整串都是意图词时回退原始分词，不会解析出空关键词', () => {
    expect(parseKeywords('python 下载')).toEqual(['python']);
    expect(parseKeywords('python下载')).toEqual(['python']);
    expect(parseKeywords('下载')).toEqual(['下载']);
    expect(parseKeywords('   ')).toEqual([]);
    // 全角空格 / 不换行空格与普通空格等价（中文输入法常见）
    expect(parseKeywords('python\u3000下载')).toEqual(['python']);
    expect(parseKeywords('python\u00a0download')).toEqual(['python']);
  });

  it('GET /api/catalog?q= 按同一权重排序：name 命中全部排在仅他字段命中之前', async () => {
    const res = await request('/api/catalog?q=python');
    const body = (await readJson(res)) as SoftwareEntry[];
    expect(body.length).toBeGreaterThan(0);
    expect(body[0].name.toLowerCase()).toContain('python');
    const nameHit = body.map((e) => e.name.toLowerCase().includes('python'));
    const lastHit = nameHit.lastIndexOf(true);
    const firstMiss = nameHit.indexOf(false);
    if (firstMiss >= 0) expect(firstMiss).toBeGreaterThan(lastHit);
  });

  it('GET /api/catalog?q=python下载 命中 Python（「下载」作为意图词被忽略）', async () => {
    const res = await request(`/api/catalog?q=${encodeURIComponent('python下载')}`);
    const body = (await readJson(res)) as SoftwareEntry[];
    expect(body.length).toBeGreaterThan(0);
    expect(body[0].name.toLowerCase()).toContain('python');
  });
});

describe('下载失效上报 /api/report', () => {
  const target = catalog[0];
  const pythonEntry = catalog.find((s) => softwareSlug(s.id) === 'python')!;

  /** 构造带来源 / 设备指纹 / PoW 的合法上报请求 */
  function reportInit(
    softwareId: string,
    opts: {
      ip?: string;
      deviceId?: string;
      origin?: string | null;
      nonce?: number;
      difficulty?: number;
    } = {},
  ): RequestInit {
    const deviceId = opts.deviceId ?? 'a'.repeat(32);
    const difficulty = opts.difficulty ?? DEFAULT_POW_DIFFICULTY;
    const nonce = opts.nonce ?? solvePow(buildPowInput(softwareId, deviceId, powTimeBucket()), difficulty);
    const headers: Record<string, string> = {
      'X-Device-Id': deviceId,
      'X-Pow-Nonce': String(nonce),
    };
    if (opts.origin !== null) headers['Origin'] = opts.origin ?? 'https://kodao.site';
    if (opts.ip) headers['CF-Connecting-IP'] = opts.ip;
    return { method: 'POST', headers };
  }

  it('POST /api/report/:id 计数并写入单 key 聚合', async () => {
    const env = createEnv();
    const res = await request(
      `/api/report/${encodeURIComponent(target.id)}`,
      reportInit(target.id),
      env,
    );
    expect(res.status).toBe(200);
    const body = await readJson<{
      ok: boolean;
      id: string;
      count: number;
      hidden: boolean;
      duplicate: boolean;
    }>(res);
    expect(body.ok).toBe(true);
    expect(body.id).toBe(target.id);
    expect(body.count).toBe(1);
    expect(body.hidden).toBe(false);
    expect(body.duplicate).toBe(false);
    // 全部上报聚合到单 key，避免逐个 key 耗尽 KV 写入配额
    const kv = env.CATALOG_CACHE as unknown as { store: Map<string, string> };
    expect(kv.store.has('reports:v1')).toBe(true);
  });

  it('同一来源重复上报不重复计数（duplicate，防爆破核心）', async () => {
    const env = createEnv();
    const init = reportInit(target.id, { deviceId: 'b'.repeat(32) });
    await request(`/api/report/${encodeURIComponent(target.id)}`, init, env);
    const res = await request(`/api/report/${encodeURIComponent(target.id)}`, init, env);
    const body = await readJson<{ count: number; duplicate: boolean }>(res);
    expect(body.count).toBe(1);
    expect(body.duplicate).toBe(true);
  });

  it('不同上报者累计达阈值后目录接口标记 unavailable 并附 reportCount', async () => {
    const env = createEnv({ REPORT_HIDE_THRESHOLD: '2' });
    await request(
      `/api/report/${encodeURIComponent(target.id)}`,
      reportInit(target.id, { ip: '1.1.1.1', deviceId: '1'.repeat(32) }),
      env,
    );
    await request(
      `/api/report/${encodeURIComponent(target.id)}`,
      reportInit(target.id, { ip: '2.2.2.2', deviceId: '2'.repeat(32) }),
      env,
    );

    const detailRes = await request(`/api/catalog/${encodeURIComponent(target.id)}`, undefined, env);
    const detail = await readJson<SoftwareEntry>(detailRes);
    expect(detail.reportCount).toBe(2);
    expect(detail.unavailable).toBe(true);

    // 列表接口同样注入上报状态
    const listRes = await request('/api/catalog', undefined, env);
    const list = await readJson<SoftwareEntry[]>(listRes);
    expect(list.find((e) => e.id === target.id)?.unavailable).toBe(true);
  });

  it('服务端复核发现源仍可访问时不累加计数并返回 reachable', async () => {
    const realFetch = globalThis.fetch;
    const env = createEnv({ REPORT_VERIFY: '1' });
    const jq = catalog.find((s) => s.id === 'jq-1.8.2')!;
    try {
      globalThis.fetch = (async () => new Response(null, { status: 206 })) as typeof fetch;
      const res = await request(
        `/api/report/${encodeURIComponent(jq.id)}?platform=windows`,
        reportInit(jq.id, { ip: '3.3.3.3', deviceId: '3'.repeat(32) }),
        env,
      );
      expect(res.status).toBe(200);
      const body = await readJson<{ count: number; hidden: boolean; verified: string }>(res);
      // 源仍可访问 → 视为本地网络波动，不计入阈值
      expect(body.verified).toBe('reachable');
      expect(body.count).toBe(0);
      expect(body.hidden).toBe(false);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('服务端复核确认不可达时正常计数并返回 unreachable', async () => {
    const realFetch = globalThis.fetch;
    const env = createEnv({ REPORT_VERIFY: '1', REPORT_HIDE_THRESHOLD: '2' });
    try {
      globalThis.fetch = (async () => new Response(null, { status: 404 })) as typeof fetch;
      const res = await request(
        `/api/report/${encodeURIComponent(target.id)}?platform=windows`,
        reportInit(target.id, { ip: '5.5.5.5', deviceId: '5'.repeat(32) }),
        env,
      );
      const body = await readJson<{ count: number; verified: string }>(res);
      // 复核不可达 → 正常计入，不同平台各自独立上报
      expect(body.verified).toBe('unreachable');
      expect(body.count).toBe(1);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('超过有效期的旧上报不再把软件标记为暂不可用', async () => {
    const env = createEnv({ REPORT_HIDE_THRESHOLD: '2' });
    const kv = env.CATALOG_CACHE as unknown as { store: Map<string, string> };
    const old = new Date(Date.now() - 30 * 86400000).toISOString();
    kv.store.set(
      'reports:v1',
      JSON.stringify({
        software: {
          [target.id]: {
            count: 2,
            lastReported: old,
            reporters: ['r1', 'r2'],
            devices: ['1'.repeat(32), '2'.repeat(32)],
            version: target.version,
          },
        },
      }),
    );

    const detail = await readJson<SoftwareEntry>(
      await request(`/api/catalog/${encodeURIComponent(target.id)}`, undefined, env),
    );
    // 计数仍保留（供运营查看历史），但不再参与可用性判定
    expect(detail.reportCount).toBe(2);
    expect(detail.unavailable).toBeFalsy();

    const summary = await readJson<{ data: { id: string; unavailable: boolean }[] }>(
      await request('/api/report', undefined, env),
    );
    expect(summary.data.find((r) => r.id === target.id)?.unavailable).toBe(false);
  });

  it('未达阈值时目录条目不标记 unavailable', async () => {
    const env = createEnv({ REPORT_HIDE_THRESHOLD: '5' });
    await request(`/api/report/${encodeURIComponent(target.id)}`, reportInit(target.id), env);
    const res = await request(`/api/catalog/${encodeURIComponent(target.id)}`, undefined, env);
    const body = await readJson<SoftwareEntry>(res);
    expect(body.reportCount).toBe(1);
    expect(body.unavailable).toBe(false);
  });

  it('支持版本无关 slug 上报，未知软件与原型链键返回 404', async () => {
    const env = createEnv();
    const ok = await request('/api/report/python', reportInit(pythonEntry.id), env);
    expect(ok.status).toBe(200);
    const bad = await request('/api/report/no-such-software', reportInit('no-such-software'), env);
    expect(bad.status).toBe(404);
    const proto = await request('/api/report/__proto__', reportInit('__proto__'), env);
    expect(proto.status).toBe(404);
  });

  it('非白名单来源 / 缺少来源被拒绝（仅允许网页上报）', async () => {
    const env = createEnv();
    const noOrigin = await request(
      `/api/report/${encodeURIComponent(target.id)}`,
      reportInit(target.id, { origin: null }),
      env,
    );
    expect(noOrigin.status).toBe(403);
    const badOrigin = await request(
      `/api/report/${encodeURIComponent(target.id)}`,
      reportInit(target.id, { origin: 'https://evil.example.com' }),
      env,
    );
    expect(badOrigin.status).toBe(403);
  });

  it('跨站上下文 Sec-Fetch-Site=cross-site 被拒绝', async () => {
    const env = createEnv();
    const init = reportInit(target.id);
    (init.headers as Record<string, string>)['Sec-Fetch-Site'] = 'cross-site';
    const res = await request(`/api/report/${encodeURIComponent(target.id)}`, init, env);
    expect(res.status).toBe(403);
  });

  it('缺失设备指纹或 PoW 无效时拒绝', async () => {
    const env = createEnv();
    const noDevice = await request(
      `/api/report/${encodeURIComponent(target.id)}`,
      {
        method: 'POST',
        headers: { Origin: 'https://kodao.site', 'X-Device-Id': '', 'X-Pow-Nonce': '0' },
      },
      env,
    );
    expect(noDevice.status).toBe(400);
    // 格式合法但未达标（nonce=1 几乎不可能满足默认难度）
    const badPow = await request(
      `/api/report/${encodeURIComponent(target.id)}`,
      reportInit(target.id, { nonce: 1 }),
      env,
    );
    expect(badPow.status).toBe(400);
  });

  it('上报限流触发时返回 429', async () => {
    const env = createEnv({
      REPORT_RATE_LIMIT: { limit: async () => ({ success: false }) },
    });
    const res = await request(
      `/api/report/${encodeURIComponent(target.id)}`,
      reportInit(target.id),
      env,
    );
    expect(res.status).toBe(429);
  });

  it('GET /api/report/challenge 返回 PoW 难度', async () => {
    const res = await request('/api/report/challenge');
    expect(res.status).toBe(200);
    const body = await readJson<{ ok: boolean; version: string; difficulty: number }>(res);
    expect(body.ok).toBe(true);
    expect(body.difficulty).toBe(DEFAULT_POW_DIFFICULTY);
  });

  it('GET /api/report 返回按次数降序的汇总与阈值', async () => {
    const env = createEnv({ REPORT_HIDE_THRESHOLD: '2' });
    await request(
      `/api/report/${encodeURIComponent(target.id)}`,
      reportInit(target.id, { ip: '1.1.1.1', deviceId: '1'.repeat(32) }),
      env,
    );
    await request(
      `/api/report/${encodeURIComponent(target.id)}`,
      reportInit(target.id, { ip: '2.2.2.2', deviceId: '2'.repeat(32) }),
      env,
    );
    const res = await request('/api/report', undefined, env);
    expect(res.status).toBe(200);
    const body = await readJson<{
      data: { id: string; name: string; count: number; active: boolean; unavailable: boolean }[];
      threshold: number;
    }>(res);
    expect(body.threshold).toBe(2);
    expect(body.data[0].id).toBe(target.id);
    // 状态页需要可读名称，后端直接回填目录名称，避免前端再拉一次目录
    expect(body.data[0].name).toBe(target.name);
    expect(body.data[0].count).toBe(2);
    expect(body.data[0].active).toBe(true);
    expect(body.data[0].unavailable).toBe(true);
  });

  it('畸形报告快照只跳过坏记录，保留其余有效上报', async () => {
    const env = createEnv({
      CATALOG_CACHE: {
        get: async (key: string) => key === 'reports:v1'
          ? { software: { malformed: null, valid: { count: 3, lastReported: new Date().toISOString() } } }
          : null,
        put: async () => undefined,
        delete: async () => undefined,
      },
    });
    const res = await request('/api/report', undefined, env);
    expect(res.status).toBe(200);
    const body = await readJson<{ data: { id: string; count: number }[] }>(res);
    expect(body.data).toEqual([{ id: 'valid', name: 'valid', count: 3, lastReported: expect.any(String), active: true, unavailable: false }]);
  });

  it('超过有效期的上报不再标记为暂不可用（公示为已恢复）', async () => {
    const env = createEnv({ REPORT_HIDE_THRESHOLD: '2' });
    const kv = env.CATALOG_CACHE as unknown as { put: (key: string, value: string) => Promise<void> };
    const stale = new Date(Date.now() - 40 * 86400000).toISOString();
    await kv.put(
      'reports:v1',
      JSON.stringify({
        software: {
          [target.id]: {
            count: 9,
            lastReported: stale,
            reporters: ['a'.repeat(64), 'b'.repeat(64)],
            devices: ['c'.repeat(32)],
            version: target.version,
          },
        },
      }),
    );

    const res = await request('/api/report', undefined, env);
    const body = await readJson<{
      data: { id: string; count: number; active: boolean; unavailable: boolean }[];
    }>(res);
    const entry = body.data.find((e) => e.id === target.id)!;
    expect(entry.count).toBe(9);
    expect(entry.active).toBe(false);
    // 过期上报不参与判定：镜像恢复后无需等上游发版即可解除不可用
    expect(entry.unavailable).toBe(false);
  });
});

describe('同步目录与本地目录合并 getSyncedCatalog', () => {
  it('KV 快照缺失的新增软件以本地条目补齐，已有条目保留快照版本', async () => {
    const env = createEnv();
    const kv = env.CATALOG_CACHE as unknown as {
      put: (key: string, value: string, opts?: unknown) => Promise<void>;
    };
    // 快照中只有 Python（版本标记为 9.9.9），模拟「上次同步时刻」的旧目录
    const pythonFromLocal = catalog.find((e) => e.id === 'python-3.14.6');
    expect(pythonFromLocal).toBeTruthy();
    await kv.put('catalog:synced:v2', JSON.stringify([{ ...pythonFromLocal, version: '9.9.9' }]));

    const merged = await getSyncedCatalog(env, catalog);
    // 条目集合与顺序以本地目录为准
    expect(merged.length).toBe(catalog.length);
    expect(merged[0].id).toBe(catalog[0].id);
    // 已有条目采用快照中的版本（保留同步结果）
    expect(merged.find((e) => e.id === 'python-3.14.6')?.version).toBe('9.9.9');
    // 快照缺失的新增条目（cli 工具）以本地条目补齐
    const jq = merged.find((e) => e.id === 'jq-1.8.2');
    expect(jq).toBeTruthy();
    expect(jq?.platformUrls?.windows).toContain('jqlang/jq');
  });

  it('KV 为空时直接返回本地目录', async () => {
    const env = createEnv();
    const merged = await getSyncedCatalog(env, catalog);
    expect(merged).toBe(catalog);
  });

  it('KV 快照读取异常时只读调用回退到本地目录', async () => {
    const env = createEnv({
      CATALOG_CACHE: {
        get: async () => { throw new Error('KV unavailable'); },
        put: async () => { throw new Error('KV unavailable'); },
        delete: async () => { throw new Error('KV unavailable'); },
      },
    });
    await expect(getSyncedCatalog(env, catalog)).resolves.toBe(catalog);
  });
});

describe('同步容错与下载链接探测（无网络，stub fetch）', () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  /** 构造最小可同步条目（单平台 windows + github-releases） */
  function makeSyncEntry(id: string, repo: string, windowsUrl: string): SoftwareEntry {
    return {
      id,
      name: id,
      description: '',
      category: 'tool',
      version: '1.0.0',
      originalUrl: windowsUrl,
      mirrorUrl: '',
      size: 0,
      sha256: '',
      platforms: ['windows'],
      vendor: '',
      homepage: '',
      platformUrls: { windows: windowsUrl },
      versionSync: { type: 'github-releases', repo },
    } as SoftwareEntry;
  }

  /** 从 fetch 入参中取出 URL 字符串（入参可能是 string / URL / Request） */
  function urlOf(input: unknown): string {
    if (typeof input === 'string') return input;
    if (input instanceof URL) return input.href;
    if (input && typeof input === 'object' && 'url' in input) {
      return String((input as { url: unknown }).url);
    }
    return String(input);
  }

  it('kubectl 与 AWS CLI 的官方纯文本版本源可解析', async () => {
    globalThis.fetch = (async (input) => {
      const url = urlOf(input);
      return new Response(
        url.includes('stable.txt') ? 'v1.37.1\n' : '2.37.9\n======\n',
        { status: 200 },
      );
    }) as typeof fetch;

    for (const id of ['kubectl', 'aws-cli']) {
      const sync = catalog.find((item) => item.id === id)?.versionSync;
      expect(sync?.type).toBe('text');
      if (sync?.type !== 'text' || !sync.url || !sync.regex) {
        throw new Error(`${id} 必须使用配置完整的 text 版本源`);
      }
      expect(await fetchTextRegex(sync.url, sync.regex, createEnv())).toBe(
        id === 'kubectl' ? '1.37.1' : '2.37.9',
      );
    }
  });

  it('Insomnia 只选 core@ 正式版并把 tag 提取为纯数字版本', async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify([
          { tag_name: 'core@13.4.0-beta.1', prerelease: true },
          { tag_name: 'core@13.3.0', prerelease: false },
          { tag_name: 'v10.0.0', prerelease: false },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )) as typeof fetch;

    const sync = catalog.find((item) => item.id === 'insomnia')?.versionSync;
    expect(sync?.type).toBe('json-api');
    if (sync?.type !== 'json-api' || !sync.url || !sync.jsonPath?.version) {
      throw new Error('Insomnia 必须使用配置完整的 json-api 版本源');
    }
    expect(await fetchJsonApi(sync.url, sync.jsonPath.version, createEnv(), sync.pick)).toBe('13.3.0');
  });

  it('probeUrlVerdict 按状态码判读：200/206→ok，404/410→bad，其余→unknown', async () => {
    const env = createEnv();
    const cases: Array<[number, 'ok' | 'bad' | 'unknown']> = [
      [200, 'ok'],
      [206, 'ok'],
      [404, 'bad'],
      [410, 'bad'],
      [403, 'unknown'],
      [503, 'unknown'],
    ];
    for (const [status, expected] of cases) {
      globalThis.fetch = (async () => new Response(null, { status })) as typeof fetch;
      expect(await probeUrlVerdict('https://dl.example.com/f.exe', env)).toBe(expected);
    }
  });

  it('SYNC_SKIP_PROBE=1 时跳过探测，不发起任何请求', async () => {
    const env = createEnv({ SYNC_SKIP_PROBE: '1' });
    let called = 0;
    globalThis.fetch = (async () => {
      called++;
      return new Response(null, { status: 200 });
    }) as typeof fetch;
    expect(await probeUrlVerdict('https://dl.example.com/f.exe', env)).toBe('unknown');
    expect(called).toBe(0);
  });

  it('单个软件同步失败不影响其他软件，失败条目保留原版本与链接', async () => {
    // 跳过探测，让 mock 只需处理 GitHub API 请求
    const env = createEnv({ SYNC_SKIP_PROBE: '1' });
    const okEntry = makeSyncEntry('ok-app', 'owner/ok', 'https://dl.example.com/ok-{version}.exe');
    const badEntry = makeSyncEntry('bad-app', 'owner/bad', 'https://dl.example.com/bad-{version}.exe');

    globalThis.fetch = (async (input) => {
      const url = urlOf(input);
      if (url.includes('/repos/owner/ok/releases/latest')) {
        return new Response(JSON.stringify({ tag_name: 'v2.0.0', assets: [] }), { status: 200 });
      }
      // 其余请求（含失败条目）一律 500，触发 fetchWithTimeout 抛错
      return new Response('boom', { status: 500 });
    }) as typeof fetch;

    const { result, catalog: out } = await syncAll([okEntry, badEntry], env);

    // 一个成功一个失败，互不影响
    expect(result.success).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.results.find((r) => r.id === 'ok-app')?.ok).toBe(true);
    const badRes = result.results.find((r) => r.id === 'bad-app');
    expect(badRes?.ok).toBe(false);
    expect(badRes?.error).toBeTruthy();

    // 失败条目未被污染：版本与链接保持原值
    const bad = out.find((e) => e.id === 'bad-app');
    expect(bad?.version).toBe('1.0.0');
    expect(bad?.platformUrls?.windows).toBe('https://dl.example.com/bad-{version}.exe');
    // 成功条目已写入新版本与新链接
    const ok = out.find((e) => e.id === 'ok-app');
    expect(ok?.version).toBe('2.0.0');
    expect(ok?.platformUrls?.windows).toBe('https://dl.example.com/ok-2.0.0.exe');
  });

  it('GitHub 发布时间写入目录；版本变更清除旧日期，同版本缺失日期保留已知值', async () => {
    const env = createEnv({ SYNC_SKIP_PROBE: '1' });
    const dated = makeSyncEntry('dated-app', 'owner/dated', 'https://dl.example.com/dated-{version}.exe');
    const changedWithoutDate = makeSyncEntry('changed-app', 'owner/changed', 'https://dl.example.com/changed-{version}.exe');
    const sameWithoutDate = makeSyncEntry('same-app', 'owner/same', 'https://dl.example.com/same-{version}.exe');
    changedWithoutDate.releaseDate = '2025-01-02';
    sameWithoutDate.version = '2.0.0';
    sameWithoutDate.releaseDate = '2025-02-03';

    globalThis.fetch = (async (input) => {
      const url = urlOf(input);
      if (url.includes('/repos/owner/dated/releases/latest')) {
        return new Response(JSON.stringify({
          tag_name: 'v2.0.0',
          published_at: '2026-10-07T12:00:00Z',
          assets: [],
        }), { status: 200 });
      }
      const repo = url.includes('/repos/owner/changed/releases/latest')
        || url.includes('/repos/owner/same/releases/latest');
      if (repo) return new Response(JSON.stringify({ tag_name: 'v2.0.0', assets: [] }), { status: 200 });
      return new Response('not found', { status: 404 });
    }) as typeof fetch;

    const { result, catalog: out } = await syncAll([dated, changedWithoutDate, sameWithoutDate], env);
    expect(result.success).toBe(3);
    expect(out.find((entry) => entry.id === 'dated-app')?.releaseDate).toBe('2026-10-07T12:00:00.000Z');
    expect(out.find((entry) => entry.id === 'changed-app')?.releaseDate).toBeUndefined();
    expect(out.find((entry) => entry.id === 'same-app')?.releaseDate).toBe('2025-02-03');
    const restored = await getSyncedCatalog(env, [dated]);
    expect(restored[0].releaseDate).toBe('2026-10-07T12:00:00.000Z');
  });

  it('全量同步失败时保留 KV 中上次成功的版本和下载链接', async () => {
    const env = createEnv({ SYNC_SKIP_PROBE: '1' });
    const local = makeSyncEntry('stale-app', 'owner/stale', 'https://dl.example.com/stale-{version}.exe');
    const lastGood = {
      ...local,
      version: '2.4.0',
      originalUrl: 'https://dl.example.com/stale-2.4.0.exe',
      platformUrls: { windows: 'https://dl.example.com/stale-2.4.0.exe' },
      lastSyncedAt: '2026-10-06T03:00:00.000Z',
    };
    await env.CATALOG_CACHE.put('catalog:synced:v2', JSON.stringify([lastGood]));

    globalThis.fetch = (async () => new Response('upstream unavailable', { status: 500 })) as typeof fetch;

    const { result, catalog: out } = await syncAll([local], env);
    expect(result.failed).toBe(1);
    expect(out[0].version).toBe('2.4.0');
    expect(out[0].platformUrls?.windows).toBe('https://dl.example.com/stale-2.4.0.exe');
    const persisted = await env.CATALOG_CACHE.get<SoftwareEntry[]>('catalog:synced:v2', 'json');
    expect(persisted?.[0].version).toBe('2.4.0');
  });

  it('上游回报更低的数值版本时拒绝更新，防止已发布版本被回退', async () => {
    const env = createEnv({ SYNC_SKIP_PROBE: '1' });
    const local = makeSyncEntry('rollback-app', 'owner/rollback', 'https://dl.example.com/rollback-{version}.exe');
    const lastGood = {
      ...local,
      version: '2.4.0',
      originalUrl: 'https://dl.example.com/rollback-2.4.0.exe',
      platformUrls: { windows: 'https://dl.example.com/rollback-2.4.0.exe' },
    };
    await env.CATALOG_CACHE.put('catalog:synced:v2', JSON.stringify([lastGood]));
    globalThis.fetch = (async () => new Response(
      JSON.stringify({ tag_name: 'v2.3.9', assets: [] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )) as typeof fetch;

    const { result, catalog: out } = await syncAll([local], env);
    expect(result.failed).toBe(1);
    expect(result.results[0].error).toContain('Refusing version rollback');
    expect(out[0].version).toBe('2.4.0');
    expect(out[0].platformUrls?.windows).toBe('https://dl.example.com/rollback-2.4.0.exe');
  });

  it('显式允许回退的条目接受上游降级，并在结果里留下 warning', async () => {
    const env = createEnv({ SYNC_SKIP_PROBE: '1' });
    const local = {
      ...makeSyncEntry('rollback-allowed', 'owner/rollback', 'https://dl.example.com/rollback-{version}.exe'),
      versionSync: { type: 'github-releases', repo: 'owner/rollback', allowRollback: true },
    } as SoftwareEntry;
    const lastGood = {
      ...local,
      version: '2.4.0',
      originalUrl: 'https://dl.example.com/rollback-2.4.0.exe',
      platformUrls: { windows: 'https://dl.example.com/rollback-2.4.0.exe' },
    };
    await env.CATALOG_CACHE.put('catalog:synced:v2', JSON.stringify([lastGood]));
    globalThis.fetch = (async () => new Response(
      JSON.stringify({ tag_name: 'v2.3.9', assets: [] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )) as typeof fetch;

    const { result, catalog: out } = await syncAll([local], env);
    expect(result.failed).toBe(0);
    expect(out[0].version).toBe('2.3.9');
    expect(result.results[0].warning).toContain('上游版本回退 2.4.0 → 2.3.9');
  });

  it('JSON 版本源与校验和同 URL 时只请求一次，并保证版本和哈希来自同一响应', async () => {
    const env = createEnv({ SYNC_SKIP_PROBE: '1' });
    const hash = 'a'.repeat(64);
    const local = {
      ...makeSyncEntry('json-checksum-reuse', 'owner/unused', 'https://dl.example.com/app-{version}.exe'),
      versionSync: {
        type: 'json-api',
        url: 'https://example.test/api',
        jsonPath: { version: 'version' },
        checksumJson: {
          array: 'files',
          match: { windows: '^app-.*\\.exe$' },
        },
      },
    } as SoftwareEntry;
    const fetchMock = vi.fn(async () => Response.json({
      version: '2.0.0',
      files: [{ filename: 'app-2.0.0.exe', sha256: hash }],
    }));
    globalThis.fetch = fetchMock as typeof fetch;

    const { result, catalog: out } = await syncAll([local], env);
    expect(result.success).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(out[0].version).toBe('2.0.0');
    expect(out[0].checksums?.windows).toBe(hash);
  });

  it('KV 快照读取失败时仍完成全量同步，但不写回可能不完整的目录', async () => {
    let writes = 0;
    const env = createEnv({
      SYNC_SKIP_PROBE: '1',
      CATALOG_CACHE: {
        get: async () => { throw new Error('KV unavailable'); },
        // 仅统计目录快照的写入（连续失败记录等其它 key 的写入不影响本用例意图）
        put: async (key: string) => { if (key === 'catalog:synced:v2') writes++; },
      },
    });
    const local = makeSyncEntry('read-fallback', 'owner/read-fallback', 'https://dl.example.com/read-{version}.exe');
    globalThis.fetch = (async () => new Response(
      JSON.stringify({ tag_name: 'v2.0.0', assets: [] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )) as typeof fetch;

    const { result, catalog: out } = await syncAll([local], env);
    expect(result.success).toBe(1);
    expect(out[0].version).toBe('2.0.0');
    expect(writes).toBe(0);
  });

  it('单软件同步会合并最新本地目录，允许更新 KV 快照中尚无的新条目', async () => {
    const env = createEnv({ SYNC_SKIP_PROBE: '1' });
    const existing = makeSyncEntry('existing-app', 'owner/existing', 'https://dl.example.com/existing-{version}.exe');
    const newEntry = makeSyncEntry('new-app', 'owner/new', 'https://dl.example.com/new-{version}.exe');
    const lastGood = {
      ...existing,
      version: '1.8.0',
      originalUrl: 'https://dl.example.com/existing-1.8.0.exe',
      platformUrls: { windows: 'https://dl.example.com/existing-1.8.0.exe' },
    };
    await env.CATALOG_CACHE.put('catalog:synced:v2', JSON.stringify([lastGood]));
    globalThis.fetch = (async () => new Response(
      JSON.stringify({ tag_name: 'v2.0.0', assets: [] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )) as typeof fetch;

    const outcome = await syncSingle('new-app', [existing, newEntry], env);
    expect(outcome?.result.ok).toBe(true);
    expect(outcome?.catalog.find((entry) => entry.id === 'existing-app')?.version).toBe('1.8.0');
    expect(outcome?.catalog.find((entry) => entry.id === 'new-app')?.version).toBe('2.0.0');
  });

  it('分批同步按 KV 游标轮转，多轮覆盖全部可同步条目', async () => {
    const env = createEnv({ SYNC_SKIP_PROBE: '1' });
    const a = makeSyncEntry('app-a', 'owner/a', 'https://dl.example.com/a-{version}.exe');
    const b = makeSyncEntry('app-b', 'owner/b', 'https://dl.example.com/b-{version}.exe');
    const c = makeSyncEntry('app-c', 'owner/c', 'https://dl.example.com/c-{version}.exe');
    // 静态条目不参与同步（type=static）
    const staticEntry = {
      ...makeSyncEntry('app-static', '', ''),
      versionSync: { type: 'static' },
    } as SoftwareEntry;
    const catalog = [a, b, c, staticEntry];

    globalThis.fetch = (async () => new Response(
      JSON.stringify({ tag_name: 'v2.0.0', assets: [] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )) as typeof fetch;

    // 每批 2 条、total=3：第一批 [a,b] 游标→2；第二批仅剩 [c] 后回到 0（完成一轮）；
    // 第三批重新从 [a,b] 开始。
    const p1 = await syncBatch(catalog, env, 2);
    expect(p1.result.success).toBe(2);
    expect(p1.total).toBe(3);
    expect(p1.cursor).toBe(2);
    expect(p1.cycleCompleted).toBe(false);

    const p2 = await syncBatch(catalog, env, 2);
    expect(p2.result.success).toBe(1);
    expect(p2.cursor).toBe(0);
    expect(p2.cycleCompleted).toBe(true);

    const p3 = await syncBatch(catalog, env, 2);
    expect(p3.result.success).toBe(2);
    expect(p3.cursor).toBe(2);
    expect(p3.cycleCompleted).toBe(false);

    // 全部可同步条目均已更新并写入 lastSyncedAt；静态条目未参与
    const persisted = await env.CATALOG_CACHE.get<SoftwareEntry[]>('catalog:synced:v2', 'json');
    const byId = new Map((persisted ?? []).map((e) => [e.id, e]));
    for (const id of ['app-a', 'app-b', 'app-c']) {
      expect(byId.get(id)?.version).toBe('2.0.0');
      expect(byId.get(id)?.lastSyncedAt).toBeTruthy();
    }
    expect(byId.get('app-static')?.lastSyncedAt).toBeUndefined();
  });

  it('目录快照读取失败时仍提交游标，避免重复同步同一批', async () => {
    let snapshotWrites = 0;
    let stateWrites = 0;
    const stateStore = new Map<string, string>();
    const env = createEnv({
      SYNC_SKIP_PROBE: '1',
      CATALOG_CACHE: {
        get: async (key: string, type?: string) => {
          if (key === 'catalog:synced:v2') throw new Error('snapshot unavailable');
          const raw = stateStore.get(key);
          if (raw === undefined) return null;
          return type === 'json' ? JSON.parse(raw) : raw;
        },
        put: async (key: string, value: string) => {
          if (key === 'catalog:synced:v2') snapshotWrites++;
          else {
            stateWrites++;
            stateStore.set(key, value);
          }
        },
        delete: async (key: string) => {
          stateStore.delete(key);
        },
      },
    });
    const a = makeSyncEntry('cursor-a', 'owner/a', 'https://dl.example.com/a-{version}.exe');
    const b = makeSyncEntry('cursor-b', 'owner/b', 'https://dl.example.com/b-{version}.exe');
    globalThis.fetch = (async () => new Response(
      JSON.stringify({ tag_name: 'v2.0.0', assets: [] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )) as typeof fetch;

    const first = await syncBatch([a, b], env, 1);
    const second = await syncBatch([a, b], env, 1);
    expect(first.cursor).toBe(1);
    expect(second.cursor).toBe(0);
    expect(second.cycleCompleted).toBe(true);
    expect(snapshotWrites).toBe(0);
    expect(stateWrites).toBeGreaterThan(0);
  });

  it('到期重试占满批次时仍推进游标并扫描普通条目', async () => {
    const env = createEnv({ SYNC_SKIP_PROBE: '1' });
    const entries = Array.from({ length: 10 }, (_, index) =>
      makeSyncEntry(`retry-starve-${index}`, `owner/retry-${index}`, `https://dl.example.com/retry-${index}-{version}.exe`),
    );
    const retries = Object.fromEntries(entries.slice(0, 8).map((entry) => [entry.id, {
      attempt: 3,
      nextRetryAt: '2026-11-30T00:00:00.000Z',
      lastError: 'upstream unavailable',
    }]));
    await env.CATALOG_CACHE.put('catalog:sync:retries', JSON.stringify(retries));
    globalThis.fetch = (async () => new Response(
      JSON.stringify({ tag_name: 'v2.0.0', assets: [] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )) as typeof fetch;

    const page = await syncBatch(entries, env, 8);
    expect(page.total).toBe(10);
    expect(page.result.success).toBe(8);
    expect(page.cursor).toBe(8);
  });

  it('条目连续失败跨批累计，达阈值进入 persistentFailures，成功即清零', async () => {
    const env = createEnv({ SYNC_SKIP_PROBE: '1' });
    const bad = makeSyncEntry('bad-app', 'owner/bad', 'https://dl.example.com/bad-{version}.exe');
    const catalog = [bad];

    // 上游持续 500（可重试失败）：同一批次被反复处理，连续失败次数递增
    globalThis.fetch = (async () => new Response(null, { status: 500 })) as typeof fetch;

    for (let i = 0; i < 3; i++) {
      await syncBatch(catalog, env, 1);
    }
    const queued = await getSyncRetries(env);
    expect(queued['bad-app']?.attempt).toBe(3);
    expect(Date.parse(queued['bad-app']?.nextRetryAt ?? '')).toBeGreaterThan(Date.now());
    const flagged = derivePersistentFailures(await getSyncFailures(env));
    expect(flagged.map((f) => f.id)).toContain('bad-app');
    expect(flagged[0].count).toBe(3);
    expect(flagged[0].error).toBeTruthy();

    // 上游恢复后该条目同步成功，连续失败记录被清除
    globalThis.fetch = (async () => new Response(
      JSON.stringify({ tag_name: 'v2.0.0', assets: [] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )) as typeof fetch;
    await syncBatch(catalog, env, 1);
    expect((await getSyncRetries(env))['bad-app']).toBeUndefined();
    const recovered = derivePersistentFailures(await getSyncFailures(env));
    expect(recovered.some((f) => f.id === 'bad-app')).toBe(false);
  });

  it('探测确认 404 时回退旧链接，无法判定时写入新链接', async () => {
    const env = createEnv(); // 不跳过探测
    const stale = makeSyncEntry('stale-app', 'owner/stale', 'https://dl.example.com/stale-{version}.exe');
    const unknown = makeSyncEntry('unknown-app', 'owner/unknown', 'https://dl.example.com/unk-{version}.exe');

    globalThis.fetch = (async (input) => {
      const url = urlOf(input);
      if (url.includes('/releases/latest')) {
        return new Response(JSON.stringify({ tag_name: 'v2.0.0', assets: [] }), { status: 200 });
      }
      // 新建链接：stale 确认 404（bad），unk 返回 503（unknown）
      if (url.includes('stale-2.0.0.exe')) return new Response(null, { status: 404 });
      if (url.includes('unk-2.0.0.exe')) return new Response(null, { status: 503 });
      return new Response(null, { status: 500 });
    }) as typeof fetch;

    const { result, catalog: out } = await syncAll([stale, unknown], env);
    // 探测只做兜底，绝不因此判定同步失败
    expect(result.failed).toBe(0);

    // 404 → 回退到「旧版本号解析出的旧链接」
    const staleOut = out.find((e) => e.id === 'stale-app');
    expect(staleOut?.version).toBe('2.0.0');
    expect(staleOut?.platformUrls?.windows).toBe('https://dl.example.com/stale-1.0.0.exe');
    // unknown → 按原样写入新链接
    expect(out.find((e) => e.id === 'unknown-app')?.platformUrls?.windows).toBe(
      'https://dl.example.com/unk-2.0.0.exe',
    );
  });

  /** 构造「json-api 取版本 + 文本校验和」的最小条目 */
  function makeChecksumEntry(id: string, checksums: Record<string, string>): SoftwareEntry {
    return {
      ...makeSyncEntry(id, 'owner/ck', `https://dl.example.com/${id}-{version}.exe`),
      checksums,
      sha256: checksums.windows ?? '',
      versionSync: {
        type: 'json-api',
        url: 'https://example.com/ver.json',
        jsonPath: { version: 'version' },
        checksum: {
          url: 'https://example.com/SHASUMS-{version}.txt',
          fileMatch: { windows: `${id}-{version}\\.exe` },
        },
      },
    } as SoftwareEntry;
  }

  it('版本变更时校验和整体替换：未解析到新值的平台旧哈希必须清空', async () => {
    const env = createEnv({ SYNC_SKIP_PROBE: '1' });
    const old = { windows: '1'.repeat(64), macos: '2'.repeat(64) };
    const entry = makeChecksumEntry('ck-app', old);
    const fresh = '9'.repeat(64);

    globalThis.fetch = (async (input) => {
      const url = urlOf(input);
      if (url.includes('ver.json')) {
        return new Response(JSON.stringify({ version: '2.0.0' }), { status: 200 });
      }
      // 校验和文件只有 windows 一行：macos 解析不到新值
      if (url.includes('SHASUMS-2.0.0.txt')) {
        return new Response(`${fresh}  ck-app-2.0.0.exe`, { status: 200 });
      }
      return new Response('boom', { status: 500 });
    }) as typeof fetch;

    const { catalog: out } = await syncAll([entry], env);
    const synced = out.find((e) => e.id === 'ck-app');
    expect(synced?.version).toBe('2.0.0');
    // 旧版本的 macos 哈希已失效，不得随新版本一起下发
    expect(synced?.checksums).toEqual({ windows: fresh });
    expect(synced?.sha256).toBe(fresh);
  });

  it('版本未变时校验和按平台合并：保留未重新解析到的平台旧值', async () => {
    const env = createEnv({ SYNC_SKIP_PROBE: '1' });
    const old = { windows: '1'.repeat(64), macos: '2'.repeat(64) };
    const entry = makeChecksumEntry('ck-same', old);
    const fresh = '9'.repeat(64);

    globalThis.fetch = (async (input) => {
      const url = urlOf(input);
      if (url.includes('ver.json')) {
        return new Response(JSON.stringify({ version: '1.0.0' }), { status: 200 });
      }
      if (url.includes('SHASUMS-1.0.0.txt')) {
        return new Response(`${fresh}  ck-same-1.0.0.exe`, { status: 200 });
      }
      return new Response('boom', { status: 500 });
    }) as typeof fetch;

    const { catalog: out } = await syncAll([entry], env);
    // 版本未变：macos 的旧哈希仍然有效，不应被清掉
    expect(out.find((e) => e.id === 'ck-same')?.checksums).toEqual({
      windows: fresh,
      macos: old.macos,
    });
  });

  it('版本未变但校验和文件临时抓取失败：保留旧值，不让已校验条目退回未校验', async () => {
    const env = createEnv({ SYNC_SKIP_PROBE: '1' });
    const old = { windows: '1'.repeat(64), macos: '2'.repeat(64) };
    const entry = makeChecksumEntry('ck-flaky', old);

    globalThis.fetch = (async (input) => {
      const url = urlOf(input);
      if (url.includes('ver.json')) {
        return new Response(JSON.stringify({ version: '1.0.0' }), { status: 200 });
      }
      return new Response('boom', { status: 500 });
    }) as typeof fetch;

    const { catalog: out } = await syncAll([entry], env);
    expect(out.find((e) => e.id === 'ck-flaky')?.checksums).toEqual(old);
  });
});

describe('版本无关 slug softwareSlug', () => {
  it('剥离 id 末尾的版本段，避免链接出现过期版本号', () => {
    expect(softwareSlug('python-3.14.6')).toBe('python');
    expect(softwareSlug('node-v24.18.0')).toBe('node');
    expect(softwareSlug('sublime-text-4.4169')).toBe('sublime-text');
    expect(softwareSlug('7zip-26.02')).toBe('7zip');
    expect(softwareSlug('redis-insight-2.56.0')).toBe('redis-insight');
    expect(softwareSlug('fontforge-2025-10-09')).toBe('fontforge');
  });

  it('无版本段时保持原样', () => {
    expect(softwareSlug('rust-latest')).toBe('rust-latest');
  });

  it('全部可见条目的 slug 非空且唯一（保证别名解析无歧义）', () => {
    // hidden 家族成员的 slug 可能与父条目 id 相同（openjdk-25.0.3 → openjdk），
    // 但两者均为精确 id、查找以精确匹配优先，故仅要求可见条目 slug 唯一。
    const slugs = catalog.filter((e) => !e.hidden).map((e) => softwareSlug(e.id));
    expect(slugs.every(Boolean)).toBe(true);
    expect(new Set(slugs).size).toBe(slugs.length);
  });
});

describe('镜像清单接口 /api/mirror-test', () => {
  it('GET /api/mirror-test 返回按包管理器分组的镜像清单', async () => {
    const res = await request('/api/mirror-test');
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBeGreaterThan(0);
    const pip = body.data.find((g: { manager: string }) => g.manager === 'pip');
    expect(pip).toBeTruthy();
    expect(Array.isArray(pip.mirrors)).toBe(true);
    expect(pip.mirrors.length).toBeGreaterThan(0);
    expect(pip.mirrors[0].url).toMatch(/^https:\/\//);
  });

  it('分组内镜像 URL 去重，便于看板逐条测速', async () => {
    const res = await request('/api/mirror-test');
    const body = await readJson(res);
    for (const g of body.data as { mirrors: { url: string }[] }[]) {
      const urls = g.mirrors.map((m) => m.url);
      expect(new Set(urls).size).toBe(urls.length);
    }
  });
});

describe('RUM 上报接口 /api/rum', () => {
  // 回归：body 为 JSON 字面量 `null` 时 JSON.parse 会成功返回 null，
  // 若不加对象类型判断，后续 `data.lcp` 会抛 TypeError 被全局兜底成 500。
  it('body 为 JSON 字面量 null 时返回 400 而非 500', async () => {
    const res = await request('/api/rum', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'null',
    });
    expect(res.status).toBe(400);
    expect((await readJson(res)).error).toBe('invalid_payload');
  });

  it('body 为非对象 JSON（数组）时返回 400', async () => {
    const res = await request('/api/rum', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: '[]',
    });
    expect(res.status).toBe(400);
  });

  it('对象但指标全空时返回 204（不写入无意义数据点）', async () => {
    const res = await request('/api/rum', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: '{}',
    });
    expect(res.status).toBe(204);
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

  it('KV 读取故障时展示型统计降级为零值且接口仍可用', async () => {
    const env = createEnv({
      CATALOG_CACHE: {
        get: async () => { throw new Error('KV unavailable'); },
        put: async () => { throw new Error('KV unavailable'); },
        delete: async () => { throw new Error('KV unavailable'); },
      },
    });
    const res = await request('/api/stats', undefined, env);
    expect(res.status).toBe(200);
    expect((await readJson(res)).data).toEqual({
      totalDownloads: 0,
      uniqueSoftware: 0,
      lastUpdated: null,
    });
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

  it('GET /api/sync 为只读查询，无需鉴权，并暴露分批同步进度', async () => {
    const res = await request('/api/sync');
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(body.total).toBe(catalog.length);
    expect(body.batchSize).toBe(10);
    expect(typeof body.cursor).toBe('number');
    expect(typeof body.pending).toBe('number');
    // 无任何同步记录时，健康度为空且视为停滞
    expect(body.health).toBeNull();
    expect(body.stale).toBe(true);
  });

  it('POST /api/sync?batch=2 只同步一批并推进游标，无需全量同步', async () => {
    const env = createEnv({ SYNC_TOKEN: 'test-token', SYNC_SKIP_PROBE: '1' });
    globalThis.fetch = (async () => new Response(
      JSON.stringify({ tag_name: 'v2.0.0', assets: [] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )) as typeof fetch;

    const res = await request(
      '/api/sync?batch=2',
      { method: 'POST', headers: { Authorization: 'Bearer test-token' } },
      env,
    );
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(body.cursor).toBe(2);
    expect(body.total).toBeGreaterThan(0);
    expect(body.syncedAt).toBeTruthy();

    // 同步写入健康度：状态接口可观测到最近一批时间，且不再判定为停滞
    const status = await readJson(await request('/api/sync', {}, env));
    expect(status.health?.lastBatchAt).toBeTruthy();
    expect(status.health?.cyclesCompleted).toBe(0);
    expect(Array.isArray(status.health?.lastBatchErrors)).toBe(true);
    expect(status.stale).toBe(false);
  });

  it('可自动同步条目超过安全上限时拒绝全量同步，引导改用分批模式', async () => {
    const env = createEnv({ SYNC_TOKEN: 'test-token', SYNC_SKIP_PROBE: '1' });
    const res = await request(
      '/api/sync',
      { method: 'POST', headers: { Authorization: 'Bearer test-token' } },
      env,
    );
    expect(res.status).toBe(400);
    const body = await readJson(res);
    expect(body.error).toBe('full_sync_unsafe');
    expect(body.autoSyncable).toBeGreaterThan(10);
    expect(body.maxSyncBatch).toBe(10);
  });

  it('?batch 的超大批次被裁剪到安全上限', async () => {
    const env = createEnv({ SYNC_TOKEN: 'test-token', SYNC_SKIP_PROBE: '1' });
    globalThis.fetch = (async () => new Response(
      JSON.stringify({ tag_name: 'v2.0.0', assets: [] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )) as typeof fetch;

    const res = await request(
      '/api/sync?batch=999',
      { method: 'POST', headers: { Authorization: 'Bearer test-token' } },
      env,
    );
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(body.batchSize).toBe(10);
    // 超大批次被裁剪为 10 条：本批处理的条目数恰为 10（部分条目因版本回退保护而失败）
    expect(body.success + body.failed).toBe(10);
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

describe('版本号归一化 normalizeVersion', () => {
  it('去除 v / V 前缀', () => {
    expect(normalizeVersion('v1.2.3')).toBe('1.2.3');
    expect(normalizeVersion('V2.0')).toBe('2.0');
  });

  it('去除产品名前缀（name-1.2.3 / name-v1.2.3）', () => {
    expect(normalizeVersion('jq-1.8.2')).toBe('1.8.2');
    expect(normalizeVersion('bun-v1.4.2')).toBe('1.4.2');
    // 无连字符的产品名前缀（如 go1.24.4）不处理，保持原样
    expect(normalizeVersion('go1.24.4')).toBe('go1.24.4');
  });

  it('支持下划线分隔的产品名前缀（VeraCrypt_1.26.29）', () => {
    expect(normalizeVersion('VeraCrypt_1.26.29')).toBe('1.26.29');
    expect(normalizeVersion('release-3.4.3')).toBe('3.4.3');
  });

  it('纯数字版本保持不变，并去除首尾空白', () => {
    expect(normalizeVersion('0.19.2')).toBe('0.19.2');
    expect(normalizeVersion('  7.6.6  ')).toBe('7.6.6');
    expect(normalizeVersion('2026.08.19')).toBe('2026.08.19');
  });
});

describe('校验和文件解析 parseChecksumFile', () => {
  const H = 'a'.repeat(64);

  it('解析「<hash>  <filename>」格式（Node SHASUMS）', () => {
    expect(parseChecksumFile(`${H}  node-v24.18.0-x64.msi`)).toBe(H);
  });

  it('解析二进制模式「<hash> *<filename>」', () => {
    expect(parseChecksumFile(`${H} *node-v24.18.0-x64.msi`)).toBe(H);
  });

  it('解析纯摘要行', () => {
    expect(parseChecksumFile(`  ${H}  `)).toBe(H);
  });

  it('解析 OpenSSL 风格「SHA256 (file) = <hash>」', () => {
    expect(parseChecksumFile(`SHA256 (pkg.zip) = ${H}`)).toBe(H);
  });

  it('大写十六进制归一化为小写', () => {
    expect(parseChecksumFile(`${H.toUpperCase()}  file.zip`)).toBe(H);
  });

  it('非法内容返回 null', () => {
    expect(parseChecksumFile('not a checksum')).toBeNull();
    expect(parseChecksumFile('')).toBeNull();
  });

  it('多文件清单按目标文件名取对应哈希', () => {
    const other = 'b'.repeat(64);
    const text = `${other}  Dopamine-3.0.12-arm.dmg\n${H}  Dopamine-3.0.12.exe\n`;
    expect(parseChecksumFile(text, 'Dopamine-3.0.12.exe')).toBe(H);
    expect(parseChecksumFile(text, 'Dopamine-3.0.12-arm.dmg')).toBe(other);
  });

  it('目标文件不在清单中时返回 null，避免错配其他平台的哈希', () => {
    expect(parseChecksumFile(`${H}  other.zip`, 'target.zip')).toBeNull();
  });
});

describe('校验和来源解析（无网络，stub fetch）', () => {
  const W = '1'.repeat(64);
  const M = '2'.repeat(64);
  const L = '3'.repeat(64);
  const realFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  /** 用固定文本/JSON 响应替换全局 fetch */
  function stubFetch(body: string, json = false) {
    globalThis.fetch = (async () =>
      json
        ? new Response(JSON.stringify(JSON.parse(body)), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        : new Response(body, { status: 200 })) as typeof fetch;
  }

  it('fetchChecksumsFromText 从 SHASUMS 文本中按文件名挑出各平台哈希', async () => {
    stubFetch(
      [
        `${W}  node-v24.18.0-x64.msi`,
        `${M}  node-v24.18.0.pkg`,
        `${L}  node-v24.18.0-linux-x64.tar.xz`,
        `${'9'.repeat(64)}  node-v24.18.0-win-x86.zip`,
      ].join('\n'),
    );
    const out = await fetchChecksumsFromText(
      'https://example.com/{version_v}/SHASUMS256.txt',
      {
        windows: 'node-{version_v}-x64\\.msi',
        macos: 'node-{version_v}\\.pkg',
        linux: 'node-{version_v}-linux-x64\\.tar\\.xz',
      },
      'v24.18.0',
      {} as Parameters<typeof fetchChecksumsFromText>[3],
    );
    expect(out).toEqual({ windows: W, macos: M, linux: L });
  });

  it('fetchChecksums 在多文件清单中按平台资产名取对应哈希', async () => {
    stubFetch(
      [
        `${W}  Dopamine-3.0.12.exe`,
        `${M}  Dopamine-3.0.12-intel.dmg`,
        `${L}  Dopamine-3.0.12.AppImage`,
      ].join('\n'),
    );
    const assets = [
      { name: 'SHA256SUMS.txt', browser_download_url: 'https://example.com/SHA256SUMS.txt' },
      { name: 'Dopamine-3.0.12.exe', browser_download_url: 'https://example.com/Dopamine-3.0.12.exe' },
    ];
    const out = await fetchChecksums(
      assets,
      { windows: '^SHA256SUMS\\.txt$', macos: '^SHA256SUMS\\.txt$', linux: '^SHA256SUMS\\.txt$' },
      {} as Parameters<typeof fetchChecksums>[2],
      {
        windows: 'Dopamine-3.0.12.exe',
        macos: 'Dopamine-3.0.12-intel.dmg',
        linux: 'Dopamine-3.0.12.AppImage',
      },
    );
    expect(out).toEqual({ windows: W, macos: M, linux: L });
  });

  it('fetchChecksumsFromJson 从内联 sha256 的文件列表挑出各平台哈希（Go 结构）', async () => {
    stubFetch(
      JSON.stringify([
        {
          version: 'go1.27.1',
          files: [
            { filename: 'go1.27.1.windows-amd64.msi', sha256: W },
            { filename: 'go1.27.1.darwin-amd64.pkg', sha256: M },
            { filename: 'go1.27.1.linux-amd64.tar.gz', sha256: L },
            { filename: 'go1.27.1.src.tar.gz', sha256: '8'.repeat(64) },
          ],
        },
      ]),
      true,
    );
    const out = await fetchChecksumsFromJson(
      'https://go.dev/dl/?mode=json',
      {
        array: '0.files',
        filenameField: 'filename',
        hashField: 'sha256',
        match: {
          windows: '^go[\\d.]+\\.windows-amd64\\.msi$',
          macos: '^go[\\d.]+\\.darwin-amd64\\.pkg$',
          linux: '^go[\\d.]+\\.linux-amd64\\.tar\\.gz$',
        },
      },
      {} as Parameters<typeof fetchChecksumsFromJson>[2],
    );
    expect(out).toEqual({ windows: W, macos: M, linux: L });
  });

  it('数组路径不存在时返回空对象', async () => {
    stubFetch(JSON.stringify({ nope: 1 }), true);
    const out = await fetchChecksumsFromJson(
      'https://example.com',
      { array: '0.files', match: { windows: '.*' } },
      {} as Parameters<typeof fetchChecksumsFromJson>[2],
    );
    expect(out).toEqual({});
  });
});

describe('下载 URL 模板变量替换 resolvePlatformUrl', () => {
  it('platformUrls 模板中的 {version} 必须被替换（否则镜像链接全是无效链接）', () => {
    const entry = {
      version: '3.14.8',
      originalUrl: 'https://www.python.org/ftp/python/3.14.8/python-3.14.8-amd64.exe',
      platformUrls: {
        windows: 'https://www.python.org/ftp/python/{version}/python-{version}-amd64.exe',
        linux: 'https://www.python.org/ftp/python/{version}/Python-{version}.tgz',
      },
    };
    expect(resolvePlatformUrl(entry, 'windows')).toBe(
      'https://www.python.org/ftp/python/3.14.8/python-3.14.8-amd64.exe',
    );
    expect(resolvePlatformUrl(entry, 'linux')).toBe(
      'https://www.python.org/ftp/python/3.14.8/Python-3.14.8.tgz',
    );
  });

  it('带 v 前缀的 tag 同时支持 {version_v} 与 {version_no_v}', () => {
    const entry = {
      version: 'v1.96.60',
      originalUrl: 'https://example.com/fallback.exe',
      platformUrls: {
        windows: 'https://github.com/brave/brave-browser/releases/download/v{version_no_v}/setup.exe',
        linux: 'https://example.com/{version_v}/x.deb',
      },
    };
    expect(resolvePlatformUrl(entry, 'windows')).toBe(
      'https://github.com/brave/brave-browser/releases/download/v1.96.60/setup.exe',
    );
    expect(resolvePlatformUrl(entry, 'linux')).toBe('https://example.com/v1.96.60/x.deb');
  });

  it('无 platformUrls 时回退 originalUrl', () => {
    expect(
      resolvePlatformUrl({ version: '1.0.0', originalUrl: 'https://example.com/a.exe' }, 'macos'),
    ).toBe('https://example.com/a.exe');
  });

  it('替换后的 URL 不再含任何占位符（可安全用于镜像规则映射）', () => {
    const out = replaceVars(
      'https://www.python.org/ftp/python/{version}/python-{version}-amd64.exe',
      '3.14.8',
    );
    expect(out).not.toContain('{');
  });

  it('{version_major_minor} 取主版本.次版本，兼容下载目录只含大版本号的上游', () => {
    expect(
      replaceVars('https://cdn.mysql.com/Downloads/MySQL-{version_major_minor}/mysql-{version}-winx64.msi', '9.7.4.1'),
    ).toBe('https://cdn.mysql.com/Downloads/MySQL-9.7/mysql-9.7.4.1-winx64.msi');
    // 只有主版本号时原样返回，避免拼出末尾带点的目录名
    expect(replaceVars('https://example.com/v{version_major_minor}/a.exe', '9')).toBe(
      'https://example.com/v9/a.exe',
    );
    expect(replaceVars('https://example.com/v{version_major_minor}/a.exe', 'v1.2.3')).toBe(
      'https://example.com/v1.2/a.exe',
    );
  });
});

describe('按历史版本重建平台 URL resolveVersionedPlatformUrl', () => {
  const python = {
    version: '3.14.8',
    originalUrl: 'https://www.python.org/ftp/python/3.14.8/python-3.14.8-amd64.exe',
    platformUrls: {
      windows: 'https://www.python.org/ftp/python/{version}/python-{version}-amd64.exe',
      macos: 'https://www.python.org/ftp/python/{version}/python-{version}-macos11.pkg',
    },
  };

  it('模板含 {version} 时按请求版本重建（Python）', () => {
    expect(resolveVersionedPlatformUrl(python, 'windows', '3.12.0')).toBe(
      'https://www.python.org/ftp/python/3.12.0/python-3.12.0-amd64.exe',
    );
  });

  it('请求版本等于当前版本时返回当前 URL', () => {
    expect(resolveVersionedPlatformUrl(python, 'windows', '3.14.8')).toBe(
      'https://www.python.org/ftp/python/3.14.8/python-3.14.8-amd64.exe',
    );
  });

  it('前缀风格归一：{version_v} 模板 + 去 v 前缀的请求版本不产生 vv 双前缀', () => {
    const node = {
      version: '24.18.0',
      originalUrl: 'https://nodejs.org/dist/v24.18.0/node-v24.18.0-x64.msi',
      platformUrls: {
        windows: 'https://nodejs.org/dist/{version_v}/node-{version_v}-x64.msi',
      },
    };
    expect(resolveVersionedPlatformUrl(node, 'windows', 'v20.10.0')).toBe(
      'https://nodejs.org/dist/v20.10.0/node-v20.10.0-x64.msi',
    );
  });

  it('前缀风格归一：go 前缀版本的请求版本自动补 go', () => {
    const go = {
      version: 'go1.24.4',
      originalUrl: 'https://go.dev/dl/go1.24.4.windows-amd64.msi',
      platformUrls: { windows: 'https://go.dev/dl/{version}.windows-amd64.msi' },
    };
    expect(resolveVersionedPlatformUrl(go, 'windows', '1.24.3')).toBe(
      'https://go.dev/dl/go1.24.3.windows-amd64.msi',
    );
  });

  it('GitHub 资产直链（如 OpenJDK）按 URL 内版本重建，而非直接返回 null', () => {
    const jdk = {
      version: '21.0.13+9',
      originalUrl:
        'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.12.1%2B1/OpenJDK21U-jdk_x64_windows_hotspot_21.0.12.1_1.zip',
      platformUrls: {
        windows:
          'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.12.1%2B1/OpenJDK21U-jdk_x64_windows_hotspot_21.0.12.1_1.zip',
      },
    };
    expect(resolveVersionedPlatformUrl(jdk, 'windows', '21.0.9+10')).toBe(
      'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.9%2B10/OpenJDK21U-jdk_x64_windows_hotspot_21.0.9_10.zip',
    );
  });

  it('不含版本号的静态链接仍返回 null', () => {
    const fixed = {
      version: '1.0.0',
      originalUrl: 'https://example.com/latest/tool.exe',
      platformUrls: { windows: 'https://example.com/latest/tool.exe' },
    };
    expect(resolveVersionedPlatformUrl(fixed, 'windows', '0.9.0')).toBeNull();
  });

  it('请求版本不含数字（如 latest）时返回 null', () => {
    expect(resolveVersionedPlatformUrl(python, 'windows', 'latest')).toBeNull();
  });
});

describe('历史版本权威资产直链 resolveHistoricalVersionUrl', () => {
  const jdkEntry = {
    id: 'openjdk17',
    versionSync: { type: 'github-releases', repo: 'adoptium/temurin17-binaries' },
  } as unknown as SoftwareEntry;

  function envWith(versions: Array<{ version: string; url: string }>): Env {
    return {
      CATALOG_CACHE: {
        get: async () => ({ versions }),
        put: async () => undefined,
      },
    } as unknown as Env;
  }

  it('缓存命中真实资产直链时以它为准（资产名与 tag 不成机械对应）', async () => {
    const authoritative =
      'https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.9%2B9.1/OpenJDK17U-jdk_x64_windows_hotspot_17.0.9_9.zip';
    const url = await resolveHistoricalVersionUrl(
      envWith([{ version: '17.0.9+9.1', url: authoritative }]),
      jdkEntry,
      'windows',
      '17.0.9+9.1',
      'https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.9%2B9.1/OpenJDK17U-jdk_x64_windows_hotspot_17.0.9_9.1.zip',
    );
    expect(url).toBe(authoritative);
  });

  it('缓存里是 Release 标签页等非资产链接时回退到重建结果', async () => {
    const fallback = 'https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.9%2B9/x.zip';
    const url = await resolveHistoricalVersionUrl(
      envWith([{ version: '17.0.9+9', url: 'https://github.com/adoptium/temurin17-binaries/releases/tag/jdk-17.0.9%2B9' }]),
      jdkEntry,
      'windows',
      '17.0.9+9',
      fallback,
    );
    expect(url).toBe(fallback);
  });

  it('非 GitHub Releases 条目或非 Windows 平台不读取该缓存', async () => {
    const env = envWith([{ version: '1.0.0', url: 'https://github.com/a/b/releases/download/1.0.0/x.zip' }]);
    expect(
      await resolveHistoricalVersionUrl(env, { id: 'x', versionSync: undefined } as SoftwareEntry, 'windows', '1.0.0', 'fb'),
    ).toBe('fb');
    expect(await resolveHistoricalVersionUrl(env, jdkEntry, 'linux', '1.0.0', 'fb')).toBe('fb');
  });
});

describe('镜像路径规则 applyRules（含按平台规则）', () => {
  it('普通规则为纯前缀替换（复刻上游目录结构，如华为云）', () => {
    expect(
      applyRules(
        'https://www.python.org/ftp/python/3.14.8/python-3.14.8-amd64.exe',
        HUAWEI_RULES,
        'windows',
      ),
    ).toBe('https://mirrors.huaweicloud.com/python/3.14.8/python-3.14.8-amd64.exe');
  });

  it('阿里云按平台改写子目录并丢弃版本目录（windows/macos/linux 各不相同）', () => {
    const win = 'https://www.python.org/ftp/python/3.14.8/python-3.14.8-amd64.exe';
    const mac = 'https://www.python.org/ftp/python/3.14.8/python-3.14.8-macos11.pkg';
    const lin = 'https://www.python.org/ftp/python/3.14.8/Python-3.14.8.tgz';
    expect(applyRules(win, ALIYUN_RULES, 'windows')).toBe(
      'https://mirrors.aliyun.com/python-release/windows/python-3.14.8-amd64.exe',
    );
    expect(applyRules(mac, ALIYUN_RULES, 'macos')).toBe(
      'https://mirrors.aliyun.com/python-release/macos/python-3.14.8-macos11.pkg',
    );
    expect(applyRules(lin, ALIYUN_RULES, 'linux')).toBe(
      'https://mirrors.aliyun.com/python-release/source/Python-3.14.8.tgz',
    );
  });

  it('未提供平台时按平台限定的规则不生效（避免生成错误子目录路径）', () => {
    const win = 'https://www.python.org/ftp/python/3.14.8/python-3.14.8-amd64.exe';
    expect(applyRules(win, ALIYUN_RULES, undefined)).toBeNull();
  });

  it('无匹配规则的 URL 返回 null（该镜像源不展示）', () => {
    expect(applyRules('https://example.com/a.exe', ALIYUN_RULES, 'windows')).toBeNull();
  });

  it('南京大学 rustup 规则需两级 /rustup 目录（实测 /rustup/dist 会 404）', () => {
    expect(
      applyRules(
        'https://static.rust-lang.org/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe',
        NJU_RULES,
        'windows',
      ),
    ).toBe('https://mirror.nju.edu.cn/rustup/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe');
  });

  it('南京大学 / 阿里云 golang 规则复刻 go.dev 扁平结构（实测 206）', () => {
    const src = 'https://go.dev/dl/go1.24.4.windows-amd64.msi';
    expect(applyRules(src, NJU_RULES, 'windows')).toBe(
      'https://mirror.nju.edu.cn/golang/go1.24.4.windows-amd64.msi',
    );
    expect(applyRules(src, ALIYUN_RULES, 'windows')).toBe(
      'https://mirrors.aliyun.com/golang/go1.24.4.windows-amd64.msi',
    );
  });

  it('阿里云 nodejs / rustup 规则指向实测可达路径', () => {
    expect(
      applyRules('https://nodejs.org/dist/v24.18.0/node-v24.18.0-x64.msi', ALIYUN_RULES, 'windows'),
    ).toBe('https://mirrors.aliyun.com/nodejs-release/v24.18.0/node-v24.18.0-x64.msi');
    expect(
      applyRules(
        'https://static.rust-lang.org/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe',
        ALIYUN_RULES,
        'windows',
      ),
    ).toBe('https://mirrors.aliyun.com/rustup/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe');
  });

  it('华为云不再提供 go 规则（其 go 镜像停更，避免生成 401/404 链接）', () => {
    expect(applyRules('https://go.dev/dl/go1.24.4.windows-amd64.msi', HUAWEI_RULES, 'windows')).toBeNull();
  });

  it('华为云不再提供 rustup 规则（其路径返回 404 或 200 的 HTML 门户页，非安装包）', () => {
    expect(
      applyRules(
        'https://static.rust-lang.org/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe',
        HUAWEI_RULES,
        'windows',
      ),
    ).toBeNull();
  });

  it('腾讯云 nodejs / rustup / gradle 规则指向实测 206 的路径', () => {
    expect(
      applyRules('https://nodejs.org/dist/v24.18.0/node-v24.18.0-x64.msi', TENCENT_RULES, 'windows'),
    ).toBe('https://mirrors.cloud.tencent.com/nodejs-release/v24.18.0/node-v24.18.0-x64.msi');
    expect(
      applyRules(
        'https://static.rust-lang.org/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe',
        TENCENT_RULES,
        'windows',
      ),
    ).toBe('https://mirrors.cloud.tencent.com/rustup/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe');
    expect(
      applyRules('https://services.gradle.org/distributions/gradle-8.10-bin.zip', TENCENT_RULES, 'windows'),
    ).toBe('https://mirrors.cloud.tencent.com/gradle/gradle-8.10-bin.zip');
  });

  it('腾讯云不提供 go / python 规则（实测目录结构不符或路径 404）', () => {
    expect(applyRules('https://go.dev/dl/go1.24.4.windows-amd64.msi', TENCENT_RULES, 'windows')).toBeNull();
    expect(
      applyRules(
        'https://www.python.org/ftp/python/3.14.8/python-3.14.8-amd64.exe',
        TENCENT_RULES,
        'windows',
      ),
    ).toBeNull();
  });

  it('npmmirror 新增 Node.js / Python 规则（三平台均实测 206）', () => {
    expect(
      applyRules('https://nodejs.org/dist/v24.18.0/node-v24.18.0-x64.msi', NPMMIRROR_RULES, 'windows'),
    ).toBe('https://cdn.npmmirror.com/binaries/node/v24.18.0/node-v24.18.0-x64.msi');
    expect(
      applyRules(
        'https://www.python.org/ftp/python/3.14.8/python-3.14.8-amd64.exe',
        NPMMIRROR_RULES,
        'windows',
      ),
    ).toBe('https://cdn.npmmirror.com/binaries/python/3.14.8/python-3.14.8-amd64.exe');
  });

  it('北外镜像新增 Node.js / Python 规则', () => {
    expect(
      applyRules('https://nodejs.org/dist/v24.18.0/node-v24.18.0-x64.msi', BFSU_RULES, 'windows'),
    ).toBe('https://mirrors.bfsu.edu.cn/nodejs-release/v24.18.0/node-v24.18.0-x64.msi');
    expect(
      applyRules(
        'https://www.python.org/ftp/python/3.14.8/python-3.14.8-amd64.exe',
        BFSU_RULES,
        'windows',
      ),
    ).toBe('https://mirrors.bfsu.edu.cn/python/3.14.8/python-3.14.8-amd64.exe');
  });

  it('上交镜像新增 Node.js / rustup 规则', () => {
    expect(
      applyRules('https://nodejs.org/dist/v24.18.0/node-v24.18.0-x64.msi', SJTU_RULES, 'windows'),
    ).toBe('https://mirror.sjtu.edu.cn/nodejs-release/v24.18.0/node-v24.18.0-x64.msi');
    expect(
      applyRules(
        'https://static.rust-lang.org/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe',
        SJTU_RULES,
        'windows',
      ),
    ).toBe('https://mirror.sjtu.edu.cn/rust-static/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe');
  });

  it('中科大镜像新增 Firefox / Gradle / Maven 规则', () => {
    expect(
      applyRules(
        'https://download-installer.cdn.mozilla.net/pub/firefox/releases/150.0.3/win64/zh-CN/Firefox%20Setup%20150.0.3.exe',
        USTC_RULES,
        'windows',
      ),
    ).toBe(
      'https://mirrors.ustc.edu.cn/mozilla/firefox/releases/150.0.3/win64/zh-CN/Firefox%20Setup%20150.0.3.exe',
    );
    expect(
      applyRules('https://services.gradle.org/distributions/gradle-8.5-bin.zip', USTC_RULES, 'windows'),
    ).toBe('https://mirrors.ustc.edu.cn/gradle/gradle-8.5-bin.zip');
    expect(
      applyRules(
        'https://archive.apache.org/dist/maven/maven-3/3.9.6/binaries/apache-maven-3.9.6-bin.zip',
        USTC_RULES,
        'linux',
      ),
    ).toBe('https://mirrors.ustc.edu.cn/apache/maven/maven-3/3.9.6/binaries/apache-maven-3.9.6-bin.zip');
  });

  it('npmmirror 规则把 chrome-for-testing 域名换成 cdn.npmmirror.com（三平台均实测 206）', () => {
    const base = 'https://storage.googleapis.com/chrome-for-testing-public/154.0.8037.92';
    expect(applyRules(`${base}/win64/chromedriver-win64.zip`, NPMMIRROR_RULES, 'windows')).toBe(
      'https://cdn.npmmirror.com/binaries/chrome-for-testing/154.0.8037.92/win64/chromedriver-win64.zip',
    );
    expect(applyRules(`${base}/mac-x64/chromedriver-mac-x64.zip`, NPMMIRROR_RULES, 'macos')).toBe(
      'https://cdn.npmmirror.com/binaries/chrome-for-testing/154.0.8037.92/mac-x64/chromedriver-mac-x64.zip',
    );
    expect(applyRules(`${base}/linux64/chromedriver-linux64.zip`, NPMMIRROR_RULES, 'linux')).toBe(
      'https://cdn.npmmirror.com/binaries/chrome-for-testing/154.0.8037.92/linux64/chromedriver-linux64.zip',
    );
  });

  it('npmmirror 规则不匹配其他 storage.googleapis.com 路径（避免误改非 chrome-for-testing 资源）', () => {
    expect(
      applyRules('https://storage.googleapis.com/other-bucket/file.zip', NPMMIRROR_RULES, 'windows'),
    ).toBeNull();
  });

  it('npmmirror 规则把 GitHub Releases 前缀换成 cdn.npmmirror.com（bun/deno/git 实测 206）', () => {
    // Bun：tag bun-v1.4.2，npmmirror 版本目录同名
    expect(
      applyRules(
        'https://github.com/oven-sh/bun/releases/download/bun-v1.4.2/bun-windows-x64.zip',
        NPMMIRROR_RULES,
        'windows',
      ),
    ).toBe('https://cdn.npmmirror.com/binaries/bun/bun-v1.4.2/bun-windows-x64.zip');
    // Deno：tag v1.39.0
    expect(
      applyRules(
        'https://github.com/denoland/deno/releases/download/v1.39.0/deno-x86_64-pc-windows-msvc.zip',
        NPMMIRROR_RULES,
        'windows',
      ),
    ).toBe('https://cdn.npmmirror.com/binaries/deno/v1.39.0/deno-x86_64-pc-windows-msvc.zip');
    // Git for Windows：tag v{version}.windows.1
    expect(
      applyRules(
        'https://github.com/git-for-windows/git/releases/download/v2.54.0.windows.1/Git-2.54.0-64-bit.exe',
        NPMMIRROR_RULES,
        'windows',
      ),
    ).toBe(
      'https://cdn.npmmirror.com/binaries/git-for-windows/v2.54.0.windows.1/Git-2.54.0-64-bit.exe',
    );
  });

  it('npmmirror 规则不匹配其他 GitHub 仓库（避免误改未镜像的 Releases）', () => {
    expect(
      applyRules(
        'https://github.com/astral-sh/uv/releases/download/0.10.0/uv-x86_64-pc-windows-msvc.zip',
        NPMMIRROR_RULES,
        'windows',
      ),
    ).toBeNull();
  });
});

describe('重定向目标选择 pickRedirectTarget', () => {
  it('hostFromUrl 提取 hostname，非法 URL 返回空串', () => {
    expect(hostFromUrl('https://mirrors.huaweicloud.com/python/x.exe')).toBe('mirrors.huaweicloud.com');
    expect(hostFromUrl('not-a-url')).toBe('');
  });

  it('仅重定向候选源中的镜像站被选中（华为云）', () => {
    const urls = [
      'https://www.python.org/ftp/python/3.14.8/python-3.14.8-amd64.exe',
      'https://mirror.nju.edu.cn/python/3.14.8/python-3.14.8-amd64.exe',
      'https://mirrors.huaweicloud.com/python/3.14.8/python-3.14.8-amd64.exe',
    ];
    expect(pickRedirectTarget(urls, CN_REDIRECT_HOSTS)).toBe(
      'https://mirrors.huaweicloud.com/python/3.14.8/python-3.14.8-amd64.exe',
    );
  });

  it('华为云缺席时按偏好顺序回退到腾讯云', () => {
    const urls = [
      'https://nodejs.org/dist/v24.18.0/node-v24.18.0-x64.msi',
      'https://mirrors.cloud.tencent.com/nodejs-release/v24.18.0/node-v24.18.0-x64.msi',
    ];
    expect(pickRedirectTarget(urls, CN_REDIRECT_HOSTS)).toBe(
      'https://mirrors.cloud.tencent.com/nodejs-release/v24.18.0/node-v24.18.0-x64.msi',
    );
  });

  it('无可重定向镜像（仅官方 / 南大 / 阿里云）时返回 null，回退流式代理', () => {
    const urls = [
      'https://www.python.org/ftp/python/3.14.8/x.exe',
      'https://mirror.nju.edu.cn/python/3.14.8/x.exe',
      'https://mirrors.aliyun.com/python-release/windows/x.exe',
    ];
    expect(pickRedirectTarget(urls, CN_REDIRECT_HOSTS)).toBeNull();
  });

  it('重定向名单含华为云/腾讯云镜像与 GitHub 加速节点（南大/TUNA/阿里云不作重定向目标）', () => {
    expect(CN_REDIRECT_HOSTS).toEqual([
      'mirrors.huaweicloud.com',
      'mirrors.cloud.tencent.com',
      'gh-proxy.com',
      'ghproxy.net',
    ]);
    expect(CN_REDIRECT_HOSTS).not.toContain('mirror.nju.edu.cn');
    expect(CN_REDIRECT_HOSTS).not.toContain('mirrors.tuna.tsinghua.edu.cn');
    expect(CN_REDIRECT_HOSTS).not.toContain('mirrors.aliyun.com');
  });
});

describe('json-api 列表元素选择 pick（无网络，stub fetch）', () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  function stubFetch(body: unknown) {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;
  }

  /** python.org 真实结构：全量列表、顺序按日期升序、version 字段是主版本号（数字） */
  const PY_RELEASES = [
    { name: 'Python 2.0.1', version: 2, is_latest: false },
    { name: 'Python 2.7.18', version: 2, is_latest: true },
    { name: 'Python install manager 26.3', version: 100, is_latest: true },
    { name: 'Python 3.14.7', version: 3, is_latest: false },
    { name: 'Python 3.14.8', version: 3, is_latest: true },
  ];
  const PY_PICK = {
    where: { is_latest: true, name: '^Python 3\\.' },
    extract: '([\\d.]+)$',
  };

  it('按 where 挑出最新稳定版并 extract 出纯版本号（Python）', async () => {
    stubFetch(PY_RELEASES);
    const v = await fetchJsonApi(
      'https://www.python.org/api/v2/downloads/release/?is_published=true',
      'name',
      {} as Env,
      PY_PICK,
    );
    expect(v).toBe('3.14.8');
  });

  it('where 无匹配项时报错（不静默写入错误版本号）', async () => {
    stubFetch([{ name: 'Python 2.7.18', is_latest: true }]);
    await expect(
      fetchJsonApi('https://example.com', 'name', {} as Env, PY_PICK),
    ).rejects.toThrow(/No item matched/);
  });

  it('extract 不匹配时报错', async () => {
    stubFetch([{ name: 'Python Pre-Release', is_latest: true }]);
    await expect(
      fetchJsonApi('https://example.com', 'name', {} as Env, {
        where: { is_latest: true },
        extract: '([\\d.]+)$',
      }),
    ).rejects.toThrow(/did not match extract/);
  });

  it('未配置 pick 时按点分路径直接取值（保持既有行为）', async () => {
    stubFetch({ TBA: [{ build: '3.8.1.88030' }] });
    const v = await fetchJsonApi('https://example.com', 'TBA.0.build', {} as Env);
    expect(v).toBe('3.8.1.88030');
  });
});

describe('text 正则抓取 fetchTextRegex（无网络，stub fetch）', () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  function stubFetch(body: string) {
    globalThis.fetch = (async () =>
      new Response(body, { status: 200, headers: { 'content-type': 'text/html' } })) as typeof fetch;
  }

  it('从 HTML 中按第 1 个捕获组提取版本号', async () => {
    // 页面首条即最新（用合成 HTML 验证「取首个捕获组」语义）
    stubFetch(
      '<h2>2026-08-26 - FileZilla Client 3.71.1 released</h2><h2>2026-08-19 - FileZilla Client 3.71.0 released</h2>',
    );
    const v = await fetchTextRegex(
      'https://filezilla-project.org/',
      'FileZilla Client\\s+([\\d.]+)\\s+released',
      {} as Env,
    );
    expect(v).toBe('3.71.1');
  });

  it('dotAll：正则可跨行匹配', async () => {
    stubFetch('[pkg.rust]\nversion = "1.83.0"\n');
    const v = await fetchTextRegex(
      'https://static.rust-lang.org/dist/channel-rust-stable.toml',
      '\\[pkg\\.rust\\]\\s*version = "([\\d.]+)"',
      {} as Env,
    );
    expect(v).toBe('1.83.0');
  });

  it('从 Rust stable manifest 同次解析稳定版本与发行日期', async () => {
    stubFetch('date = "2026-10-07"\n\n[pkg.rust]\nversion = "1.91.0"\n');
    const metadata = await fetchTextMetadata(
      'https://static.rust-lang.org/dist/channel-rust-stable.toml',
      '\\[pkg\\.rust\\]\\s*version = "([0-9.]+)',
      {} as Env,
      false,
      '^date\\s*=\\s*"([0-9]{4}-[0-9]{2}-[0-9]{2})"',
    );
    expect(metadata).toEqual({ version: '1.91.0', releaseDate: '2026-10-07' });
  });

  it('未匹配到时抛错（不静默写入错误版本号）', async () => {
    stubFetch('<html>no version here</html>');
    await expect(
      fetchTextRegex('https://example.com', 'Version ([\\d.]+)', {} as Env),
    ).rejects.toThrow(/did not match/);
  });

  it('highest=true 时在多候选中取版本号最大者（避免同步出旧版本）', async () => {
    // 目录 listing 同时列出多个小版本，取首个会得到最旧的 5.2.0
    stubFetch(
      '<a href="blender-5.2.0-windows-x64.zip">a</a>' +
        '<a href="blender-5.2.2-windows-x64.zip">c</a>' +
        '<a href="blender-5.2.1-windows-x64.zip">b</a>',
    );
    const regex = 'blender-([\\d.]+)-windows-x64\\.zip';
    const url = 'https://download.blender.org/release/Blender5.2/';
    await expect(fetchTextRegex(url, regex, {} as Env)).resolves.toBe('5.2.0');
    await expect(fetchTextRegex(url, regex, {} as Env, true)).resolves.toBe('5.2.2');
  });

  it('highest=true 无匹配时同样抛错', async () => {
    stubFetch('<html>no version here</html>');
    await expect(
      fetchTextRegex('https://example.com', 'Version ([\\d.]+)', {} as Env, true),
    ).rejects.toThrow(/did not match/);
  });

  it('自定义 userAgent 会覆盖默认请求头（绕过只放行 curl UA 的上游）', async () => {
    let captured: Record<string, string> = {};
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      captured = (init?.headers ?? {}) as Record<string, string>;
      return new Response(
        '<feed><entry><title>FileZilla Client 3.72.1 released</title></entry></feed>',
        { status: 200, headers: { 'content-type': 'application/xml' } },
      );
    }) as typeof fetch;
    const metadata = await fetchTextMetadata(
      'https://filezilla-project.org/newsfeed.php',
      '<title>FileZilla Client ([0-9]+(?:\\.[0-9]+)+) released</title>',
      {} as Env,
      true,
      undefined,
      'curl/8.0',
    );
    expect(metadata.version).toBe('3.72.1');
    expect(captured['User-Agent']).toBe('curl/8.0');
  });
});

describe('github-tags 版本抓取（无网络，stub fetch）', () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('跨页扫描并在匹配页内取最高版本', async () => {
    const pages: Record<string, Array<{ name: string }>> = {
      '1': Array.from({ length: 100 }, (_, i) => ({ name: `mysql-cluster-26.${i}.0` })),
      '2': [
        { name: 'mysql-9.7.2' },
        { name: 'mysql-9.7.4' },
        { name: 'mysql-9.7.4.1' },
        { name: 'mysql-9.6.1' },
      ],
    };
    globalThis.fetch = (async (url: string) => {
      const page = new URL(url).searchParams.get('page') ?? '1';
      return new Response(JSON.stringify(pages[page] ?? []), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const metadata = await fetchGitHubLatestTag(
      'mysql/mysql-server',
      '^mysql-(9\\.7\\.[0-9]+(?:\\.[0-9]+)?)$',
      {} as Env,
    );
    expect(metadata.version).toBe('9.7.4.1');
  });

  it('没有任何 tag 命中时抛错，避免写入错误版本', async () => {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify([{ name: 'mysql-cluster-26.10.0.1' }]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;

    await expect(
      fetchGitHubLatestTag('mysql/mysql-server', '^mysql-(9\\.7\\.[0-9]+)$', {} as Env),
    ).rejects.toThrow(/No tag/);
  });
});

describe('JSON API 抓取 fetchJsonApi（无网络，stub fetch）', () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  function stubJson(body: unknown) {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;
  }

  it('pick.from 定位嵌套在对象属性下的列表（如 flutter releases）', async () => {
    stubJson({
      base_url: 'https://example.com',
      current_release: { stable: 'abc' },
      releases: [
        { version: '3.99.0', channel: 'beta' },
        { version: '3.47.6', channel: 'stable' },
        { version: '3.47.5', channel: 'stable' },
      ],
    });
    const v = await fetchJsonApi(
      'https://storage.googleapis.com/flutter_infra_release/releases/releases_windows.json',
      'version',
      {} as Env,
      { from: 'releases', where: { channel: 'stable' } },
    );
    expect(v).toBe('3.47.6');
  });

  it('从选中的 Python cycle 提取具体补丁版本发布日期', async () => {
    stubJson([
      { cycle: '3.15', latest: '3.15.0', latestReleaseDate: '2026-10-07' },
      { cycle: '3.14', latest: '3.14.8', latestReleaseDate: '2025-10-07' },
    ]);
    const metadata = await fetchJsonApiMetadata(
      'https://endoflife.date/api/python.json',
      'latest',
      {} as Env,
      { where: { cycle: '^3\\.' } },
      'latestReleaseDate',
    );
    expect(metadata).toEqual({ version: '3.15.0', releaseDate: '2026-10-07' });
  });

  it('Node.js 的 date 路径从所选 LTS 记录中提取发布日期', async () => {
    stubJson([{ version: 'v24.10.0', date: '2026-10-06', lts: 'Krypton' }]);
    const metadata = await fetchJsonApiMetadata(
      'https://nodejs.org/dist/index.json',
      'version',
      {} as Env,
      { where: { lts: '^.' } },
      'date',
    );
    expect(metadata).toEqual({ version: 'v24.10.0', releaseDate: '2026-10-06' });
  });

  it('只接受有效 ISO 日期，规范化 RFC3339 时间并拒绝不可能日期', () => {
    expect(normalizeReleaseDate('2026-10-07')).toBe('2026-10-07');
    expect(normalizeReleaseDate('2026-10-07T12:00:00+08:00')).toBe('2026-10-07T04:00:00.000Z');
    expect(normalizeReleaseDate('2026-10-07T02:00:00+08:00')).toBe('2026-10-06T18:00:00.000Z');
    expect(normalizeReleaseDate('2026-02-30')).toBeUndefined();
    expect(normalizeReleaseDate('2026-02-30T12:00:00Z')).toBeUndefined();
    expect(normalizeReleaseDate('not-a-date')).toBeUndefined();
  });

  it('缺 pick.from 且响应为对象时抛错（提示需要数组）', async () => {
    stubJson({ releases: [{ version: '1.0.0', channel: 'stable' }] });
    await expect(
      fetchJsonApi('https://example.com/x.json', 'version', {} as Env, {
        where: { channel: 'stable' },
      }),
    ).rejects.toThrow(/array/);
  });

  it('非 GitHub 源发送 Accept: */*（zotero/python.org 会对特定 Accept 返回 406）', async () => {
    let accept = '';
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      accept = (init?.headers as Record<string, string>).Accept;
      return new Response(JSON.stringify([
        { cycle: '3.15', latest: '3.15.0' },
        { cycle: '3.14', latest: '3.14.8' },
      ]), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;

    const v = await fetchJsonApi(
      'https://endoflife.date/api/python.json',
      'latest',
      {} as Env,
      { where: { cycle: '^3\\.' } },
    );
    expect(v).toBe('3.15.0');
    expect(accept).toBe('*/*');
  });

  it('GitHub API 源发送 GitHub 专用 Accept', async () => {
    let accept = '';
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      accept = (init?.headers as Record<string, string>).Accept;
      return new Response(JSON.stringify({ tag_name: 'v1.0.0' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    await fetchJsonApi('https://api.github.com/repos/a/b/releases/latest', 'tag_name', {} as Env);
    expect(accept).toBe('application/vnd.github+json');
  });
});

describe('json-api 平台资产选择 platformPick（无网络，stub fetch）', () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  /** Azul Zulu 风格：一次返回多平台条目，版本是数字数组，下载地址在 download_url */
  const AZUL_PACKAGES = [
    {
      name: 'zulu21.54.203-ca-crac-jdk21.0.13.1.1-win_x64.zip',
      java_version: [21, 0, 13, 1, 1],
      download_url: 'https://cdn.example/crac-win.zip',
    },
    {
      name: 'zulu21.54.201-ca-jdk21.0.13.1-win_x64.zip',
      java_version: [21, 0, 13, 1],
      download_url: 'https://cdn.example/win.zip',
    },
    {
      name: 'zulu21.54.201-ca-jdk21.0.13.1-macosx_x64.zip',
      java_version: [21, 0, 13, 1],
      download_url: 'https://cdn.example/mac.zip',
    },
    {
      name: 'zulu21.54.201-ca-jdk21.0.13.1-linux_x64.zip',
      java_version: [21, 0, 13, 1],
      download_url: 'https://cdn.example/linux.zip',
    },
  ];

  const AZUL_PICKS = {
    windows: { where: { name: '^zulu[\\d.]+-ca-jdk[\\d.]+-win_x64\\.zip$' }, urlPath: 'download_url' },
    macos: { where: { name: '^zulu[\\d.]+-ca-jdk[\\d.]+-macosx_x64\\.zip$' }, urlPath: 'download_url' },
    linux: { where: { name: '^zulu[\\d.]+-ca-jdk[\\d.]+-linux_x64\\.zip$' }, urlPath: 'download_url' },
  };

  function stubJson(body: unknown) {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(body), { status: 200 })) as typeof fetch;
  }

  it('数组版本按 versionJoin 拼接，并按平台规则取出各自下载地址', async () => {
    stubJson(AZUL_PACKAGES);
    const metadata = await fetchJsonApiMetadata(
      'https://api.example/packages',
      'java_version',
      {} as Env,
      undefined,
      undefined,
      { versionJoin: '.', platformPicks: AZUL_PICKS },
    );
    expect(metadata.version).toBe('21.0.13.1');
    expect(metadata.assetUrls).toEqual({
      windows: 'https://cdn.example/win.zip',
      macos: 'https://cdn.example/mac.zip',
      linux: 'https://cdn.example/linux.zip',
    });
  });

  it('任一平台规则无匹配时抛错（避免写入一半新链接）', async () => {
    stubJson(AZUL_PACKAGES.filter((item) => !item.name.includes('linux')));
    await expect(
      fetchJsonApiMetadata('https://api.example/packages', 'java_version', {} as Env, undefined, undefined, {
        versionJoin: '.',
        platformPicks: AZUL_PICKS,
      }),
    ).rejects.toThrow(/No item matched/);
  });

  it('支持 pick.from 定位嵌套列表，并按数组下标取下载地址（Android Studio 结构）', async () => {
    const where = { channel: '^(Release|Patch)$' };
    stubJson({
      content: {
        item: [
          {
            channel: 'Canary',
            version: '2026.3.1.4',
            download: [{ link: 'https://cdn.example/canary-cros.deb' }],
          },
          {
            channel: 'Patch',
            version: '2026.2.2.11',
            download: [
              { link: 'https://cdn.example/patch-cros.deb' },
              { link: 'https://cdn.example/patch-mac_arm.dmg' },
              { link: 'https://cdn.example/patch-mac.dmg' },
              { link: 'https://cdn.example/patch-win.exe' },
              { link: 'https://cdn.example/patch-linux.tar.gz' },
            ],
          },
        ],
      },
    });

    const metadata = await fetchJsonApiMetadata(
      'https://api.example/releases.json',
      'version',
      {} as Env,
      { from: 'content.item', where },
      undefined,
      {
        platformPicks: {
          windows: { where, urlPath: 'download.3.link' },
          macos: { where, urlPath: 'download.2.link' },
          linux: { where, urlPath: 'download.4.link' },
        },
      },
    );

    // 跳过 Canary，取最新的 Release/Patch 条目
    expect(metadata.version).toBe('2026.2.2.11');
    expect(metadata.assetUrls).toEqual({
      windows: 'https://cdn.example/patch-win.exe',
      macos: 'https://cdn.example/patch-mac.dmg',
      linux: 'https://cdn.example/patch-linux.tar.gz',
    });
  });
});

describe('redirect 跳转地址版本提取（无网络，stub fetch）', () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('从稳定 latest 链接的最终跳转地址中提取版本号', async () => {
    globalThis.fetch = (async () =>
      ({
        ok: true,
        status: 200,
        url: 'https://bionic-installers.example/win32/x64/1.2.3-7/Bionic-1.2.3-7-x64.exe',
        body: { cancel: async () => {} },
      })) as unknown as typeof fetch;
    const metadata = await fetchRedirectMetadata(
      'https://lmstudio.example/download/bionic/latest/win32/x64',
      '([0-9]+\\.[0-9]+\\.[0-9]+(?:-[0-9]+)?)',
      {} as Env,
    );
    expect(metadata.version).toBe('1.2.3-7');
  });

  it('最终地址不含版本号时报错（不静默写入 latest）', async () => {
    globalThis.fetch = (async () =>
      ({
        ok: true,
        status: 200,
        url: 'https://example.com/latest/app.exe',
        body: { cancel: async () => {} },
      })) as unknown as typeof fetch;
    await expect(
      fetchRedirectMetadata('https://example.com/latest', '([0-9]+\\.[0-9]+\\.[0-9]+)', {} as Env),
    ).rejects.toThrow(/did not match/);
  });
});

describe('html-assets 页面资产抓取（无网络，stub fetch）', () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  const PAGES: Record<string, string> = {
    'https://www.example.com/downloads':
      '<h1>VirtualBox 7.2.22</h1>' +
      '<a href="https://dl.example/7.2.22/V-7.2.22-175245-Win.exe">Windows</a>' +
      '<a href="https://dl.example/7.2.22/V-7.2.22-175245-OSX.dmg">macOS</a>',
    'https://www.example.com/linux':
      '<a href="https://dl.example/7.2.22/V-7.2.22-175245-Linux_amd64.run">Linux</a>',
  };

  function stubPages() {
    globalThis.fetch = (async (input: string) =>
      new Response(PAGES[input] ?? '', { status: 200 })) as typeof fetch;
  }

  const VB_SYNC: VersionSync = {
    type: 'html-assets',
    url: 'https://www.example.com/downloads',
    versionRegex: 'VirtualBox\\s+([\\d.]+)',
    assets: {
      windows: { regex: 'https://dl\\.example/[^"]+-Win\\.exe' },
      macos: { regex: 'https://dl\\.example/[^"]+-OSX\\.dmg' },
      linux: { url: 'https://www.example.com/linux', regex: 'https://dl\\.example/[^"]+-Linux_amd64\\.run' },
    },
  };

  it('同时提取版本号与各平台真实下载地址，并支持平台独立页面', async () => {
    stubPages();
    const metadata = await fetchHtmlAssetMetadata(VB_SYNC, {} as Env);
    expect(metadata.version).toBe('7.2.22');
    expect(metadata.assetUrls).toEqual({
      windows: 'https://dl.example/7.2.22/V-7.2.22-175245-Win.exe',
      macos: 'https://dl.example/7.2.22/V-7.2.22-175245-OSX.dmg',
      linux: 'https://dl.example/7.2.22/V-7.2.22-175245-Linux_amd64.run',
    });
  });

  it('平台正则未命中时抛错（页面改版应暴露到健康度面板）', async () => {
    globalThis.fetch = (async (input: string) =>
      new Response(PAGES[input]?.replace(/-Win\.exe/g, '-Installer.exe') ?? '', {
        status: 200,
      })) as typeof fetch;
    await expect(fetchHtmlAssetMetadata(VB_SYNC, {} as Env)).rejects.toThrow(
      /assets\.windows\.regex did not match/,
    );
  });

  it('拒绝非 HTTPS 的捕获结果', async () => {
    globalThis.fetch = (async (input: string) =>
      new Response(PAGES[input]?.replace('https://dl.example', 'http://dl.example') ?? '', {
        status: 200,
      })) as typeof fetch;
    const insecure: VersionSync = {
      ...VB_SYNC,
      assets: { windows: { regex: 'https?://dl\\.example/[^"]+-Win\\.exe' } },
    };
    await expect(fetchHtmlAssetMetadata(insecure, {} as Env)).rejects.toThrow(/non-HTTPS/);
  });
});

describe('架构下载映射', () => {
  const byId = (id: string) => catalogData.find((entry) => entry.id === id)!;

  it('为 Node.js 选择正确的 Windows ARM64 与 macOS 通用安装包', () => {
    const node = byId('node-v24.18.0');
    expect(resolveArchitectureUrl(node, 'windows', 'arm64')).toBe(
      `https://nodejs.org/dist/v${node.version}/node-v${node.version}-arm64.msi`,
    );
    expect(resolveArchitectureUrl(node, 'macos', 'x64')).toBe(
      `https://nodejs.org/dist/v${node.version}/node-v${node.version}.pkg`,
    );
  });

  it('为 VS Code 与 kubectl 生成 x64/ARM64 官方地址', () => {
    const vscode = byId('vscode-1.127.0');
    const kubectl = byId('kubectl');
    expect(resolveArchitectureUrl(vscode, 'windows', 'arm64')).toBe(
      `https://update.code.visualstudio.com/${vscode.version}/win32-arm64-user/stable`,
    );
    expect(resolveArchitectureUrl(kubectl, 'linux', 'arm64')).toBe(
      `https://dl.k8s.io/release/v${kubectl.version}/bin/linux/arm64/kubectl`,
    );
  });

  it('拒绝目录未列出的 x86 资产，并可重建 Node.js 历史 ARM64 版本', () => {
    const node = byId('node-v24.18.0');
    const kubectl = byId('kubectl');
    expect(resolveArchitectureUrl(kubectl, 'windows', 'x86')).toBeNull();
    expect(resolveVersionedArchitectureUrl(node, 'windows', 'arm64', '24.17.0')).toBe(
      'https://nodejs.org/dist/v24.17.0/node-v24.17.0-arm64.msi',
    );
  });
});

describe('设备架构推荐策略', () => {
  const armOnly = { architectureUrls: { linux: { arm64: 'https://example.com/arm64' } } };
  const universal = { architectureUrls: { macos: { universal: 'https://example.com/universal' } } };

  it('设备芯片未知或与唯一资产不匹配时不自动推荐其他架构', () => {
    expect(recommendArchitectureForDevice(armOnly, 'linux', 'x64')).toBeNull();
    expect(recommendArchitectureForDevice(armOnly, 'linux', null)).toBeNull();
    expect(recommendArchitectureForDevice(armOnly, 'linux', 'arm64')).toBe('arm64');
  });

  it('设备芯片未知时只推荐通用包，架构过滤退回仅按系统', () => {
    expect(recommendArchitectureForDevice(universal, 'macos', null)).toBe('universal');
    expect(supportsArchitectureForDevice(armOnly, 'linux', null)).toBe(true);
    expect(supportsArchitectureForDevice(armOnly, 'linux', 'x64')).toBe(false);
  });
});

describe('浏览器设备信息解析', () => {
  it('将 Android、iPhone 和 iPad 标记为非桌面系统，不误判成 Linux/macOS', () => {
    expect(isUnsupportedMobilePlatform('Android 15; Linux; arm64')).toBe(true);
    expect(isUnsupportedMobilePlatform('Linux', true)).toBe(true);
    expect(normalizePlatformString('Android 15; Linux; arm64')).toBeNull();
    expect(normalizePlatformString('iPhone; CPU iPhone OS 19_0 like Mac OS X')).toBeNull();
    expect(normalizePlatformString('iPad')).toBeNull();
  });

  it('优先尊重 UA-CH mobile=true，即使平台与 UA 看起来像 Linux/x64', () => {
    expect(resolveDeviceProfile({
      platformHint: 'Linux',
      mobileHint: true,
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
      legacyPlatform: 'Linux x86_64',
      architectureHint: 'x86',
      bitnessHint: '64',
    })).toEqual({ platform: null, architecture: null, unsupportedMobile: true });
  });

  it('将 Windows Phone 8/IEMobile 视为移动设备，不命中 Win32 桌面回退', () => {
    expect(resolveDeviceProfile({
      userAgent: 'Mozilla/5.0 (compatible; MSIE 10.0; Windows Phone 8.0; ARM; Trident/6.0)',
      legacyPlatform: 'Win32',
    })).toEqual({ platform: null, architecture: null, unsupportedMobile: true });
  });

  it('将 ChromeOS 与 Linux 桌面安装目标分开，要求用户确认可用环境', () => {
    expect(normalizePlatformString('CrOS x86_64')).toBeNull();
    expect(normalizePlatformString('Chrome OS')).toBeNull();
    expect(resolveDeviceProfile({
      platformHint: 'Linux',
      userAgent: 'Mozilla/5.0 (X11; CrOS x86_64 16000.0.0)',
    })).toEqual({ platform: null, architecture: 'x64', unsupportedMobile: false });
  });

  it('识别常见桌面系统提示，并保持 macOS/Darwin 优先于 win 子串', () => {
    expect(normalizePlatformString('MacIntel')).toBe('macos');
    expect(normalizePlatformString('Darwin')).toBe('macos');
    expect(normalizePlatformString('Win32')).toBe('windows');
    expect(normalizePlatformString('Linux x86_64')).toBe('linux');
    expect(normalizePlatformString('FreeBSD amd64')).toBeNull();
    expect(normalizePlatformString('Unknown')).toBeNull();
  });

  it('只在浏览器明确暴露架构与位数时识别 x64/ARM64，不猜模糊值', () => {
    expect(normalizeDeviceArchitecture('arm64')).toBe('arm64');
    expect(normalizeDeviceArchitecture('aarch64')).toBe('arm64');
    expect(normalizeDeviceArchitecture('arm', '64')).toBe('arm64');
    expect(normalizeDeviceArchitecture('arm64', '32')).toBeNull();
    expect(normalizeDeviceArchitecture('arm')).toBeNull();
    expect(normalizeDeviceArchitecture('x86', '64')).toBe('x64');
    expect(normalizeDeviceArchitecture('x86', '32')).toBeNull();
    expect(normalizeDeviceArchitecture('x86_64', '32')).toBeNull();
    expect(normalizeDeviceArchitecture('Intel')).toBeNull();
  });
});

describe('架构下载请求校验', () => {
  it('不支持的 CPU 架构返回 400，不退回可能错误的默认包', async () => {
    const res = await request('/download/kubectl?platform=windows&arch=x86');
    expect(res.status).toBe(400);
    expect((await readJson(res)).error).toBe('architecture_unsupported');
  });

  it('格式非法的 CPU 架构返回 400', async () => {
    const res = await request('/download/kubectl?platform=windows&arch=../../');
    expect(res.status).toBe(400);
    expect((await readJson(res)).error).toBe('invalid_architecture');
  });
});

describe('下载代理断点续传条件', () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('转发 If-Range；资源标识变化时透传上游返回的完整 200 响应', async () => {
    const forwarded: Headers[] = [];
    globalThis.fetch = (async (_input, init) => {
      forwarded.push(new Headers(init?.headers));
      return new Response('full installer', {
        status: 200,
        headers: { 'content-length': '14', etag: '"new-version"' },
      });
    }) as typeof fetch;

    const res = await request('/download/kubectl?platform=linux&arch=arm64', {
      headers: {
        Range: 'bytes=1024-',
        'If-Range': '"previous-version"',
      },
    });

    expect(res.status).toBe(200);
    expect(await res.text()).toBe('full installer');
    expect(forwarded.length).toBeGreaterThan(0);
    expect(forwarded[0].get('Range')).toBe('bytes=1024-');
    expect(forwarded[0].get('If-Range')).toBe('"previous-version"');
  });

  it.each(['bytes=0-1,3-4', 'bytes=9-2', 'bytes=-', 'items=0-1'])('非法 Range %s 返回 400', async (range) => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as typeof fetch;
    const res = await request('/download/kubectl?platform=linux&arch=arm64', { headers: { Range: range } });
    expect(res.status).toBe(400);
    expect((await readJson(res)).error).toBe('invalid_range');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('上游 416 保留状态、正文与 Content-Range，不再误报 502', async () => {
    globalThis.fetch = (async () => new Response('range not satisfiable', {
      status: 416,
      headers: {
        'content-type': 'text/plain',
        'content-range': 'bytes */1234',
        'accept-ranges': 'bytes',
      },
    })) as typeof fetch;

    const res = await request('/download/kubectl?platform=linux&arch=arm64', {
      headers: { Range: 'bytes=9999-' },
    });
    expect(res.status).toBe(416);
    expect(await res.text()).toBe('range not satisfiable');
    expect(res.headers.get('content-range')).toBe('bytes */1234');
    expect(res.headers.get('accept-ranges')).toBe('bytes');
  });

  it('上游未声明 Range 支持时不虚构 Accept-Ranges', async () => {
    globalThis.fetch = (async () => new Response('installer', {
      status: 200,
      headers: { 'content-type': 'application/octet-stream' },
    })) as typeof fetch;

    const res = await request('/download/kubectl?platform=linux&arch=arm64');
    expect(res.status).toBe(200);
    expect(res.headers.get('accept-ranges')).toBeNull();
  });
});

describe('下载代理上游故障回退', () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = realFetch;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('CN 下载重定向只允许客户端私有缓存，避免地区变体串流', async () => {
    vi.useFakeTimers();
    vi.advanceTimersByTime(10 * 60 * 1000 + 1);
    globalThis.fetch = (async () => new Response(null, {
      status: 206,
      headers: { 'content-type': 'application/octet-stream' },
    })) as typeof fetch;
    const req = new Request('https://api.kodao.site/download/python-3.14.6?platform=windows');
    Object.defineProperty(req, 'cf', { value: { country: 'CN' } });

    const res = await worker.fetch(req, createEnv(), ctx);
    expect(res.status).toBe(302);
    expect(res.headers.get('cache-control')).toBe('private, max-age=300');
    expect(res.headers.get('location')).toBeTruthy();
  });

  it('官方源返回 404/HTML 时回退到可用镜像', async () => {
    const requested: string[] = [];
    globalThis.fetch = (async (input) => {
      const url = String(input);
      requested.push(url);
      if (url.includes('python.org')) {
        return new Response('<html>not found</html>', {
          status: 404,
          headers: { 'content-type': 'text/html' },
        });
      }
      return new Response('mirror installer', {
        status: 200,
        headers: { 'content-type': 'application/octet-stream' },
      });
    }) as typeof fetch;

    const res = await request('/download/python-3.14.6?platform=windows');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('mirror installer');
    expect(requested.some((url) => url.includes('python.org'))).toBe(true);
    expect(requested.some((url) => !url.includes('python.org'))).toBe(true);
  });

  it('转发 Range 并保留上游 206 Content-Range 与长度', async () => {
    const forwardedRanges: string[] = [];
    globalThis.fetch = (async (_input, init) => {
      forwardedRanges.push(new Headers(init?.headers).get('Range') ?? '');
      return new Response('bytes5', {
        status: 206,
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': '5',
          'content-range': 'bytes 5-9/20',
        },
      });
    }) as typeof fetch;

    const res = await request('/download/python-3.14.6?platform=windows', {
      headers: { Range: 'bytes=5-9' },
    });
    expect(res.status).toBe(206);
    expect(await res.text()).toBe('bytes5');
    expect(forwardedRanges.length).toBeGreaterThan(0);
    expect(forwardedRanges.every((range) => range === 'bytes=5-9')).toBe(true);
    expect(res.headers.get('content-range')).toBe('bytes 5-9/20');
    expect(res.headers.get('content-length')).toBe('5');
  });

  it('所有上游均失败时返回统一 502，不在客户端响应中泄露 URL', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    globalThis.fetch = (async () => new Response('origin failure', { status: 503 })) as typeof fetch;

    const res = await request('/download/python-3.14.6?platform=windows');
    const body = await res.text();
    expect(res.status).toBe(502);
    expect(body).toContain('upstream_error');
    expect(body).not.toContain('python.org');
    expect(body).not.toContain('https://');
    expect(log).toHaveBeenCalledOnce();
  });

  it('上游响应头超时后收敛为 502，而非无限等待', async () => {
    vi.useFakeTimers();
    globalThis.fetch = ((_input, init) => new Promise((_resolve, reject) => {
      const signal = init?.signal;
      if (signal?.aborted) {
        reject(new Error('aborted'));
        return;
      }
      signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    })) as typeof fetch;

    const pending = request('/download/python-3.14.6?platform=windows');
    await vi.advanceTimersByTimeAsync(20_000);
    const res = await pending;
    expect(res.status).toBe(502);
    expect((await readJson(res)).error).toBe('upstream_error');
  });
});

describe('GitHub 加速代理 /api/gh', () => {
  it('缺少 url 参数返回 400', async () => {
    const res = await request('/api/gh');
    expect(res.status).toBe(400);
    const body = await readJson(res);
    expect(body.error).toBe('missing_url');
  });

  it('非 GitHub 域名返回 403（防止沦为开放代理）', async () => {
    const res = await request(`/api/gh?url=${encodeURIComponent('https://example.com/file.zip')}`);
    expect(res.status).toBe(403);
    const body = await readJson(res);
    expect(body.error).toBe('forbidden_host');
  });

  it('非法 URL 返回 403', async () => {
    const res = await request('/api/gh?url=not-a-url');
    expect(res.status).toBe(403);
  });

  it('inline=1 强制 text/plain，阻断 HTML 内容托管', async () => {
    const realFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () =>
        new Response('<html><body>phishing</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        })) as typeof fetch;
      const res = await request(
        `/api/gh?inline=1&url=${encodeURIComponent('https://github.com/')}`,
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8');
      // 内联模式不附带附件头
      expect(res.headers.get('content-disposition')).toBeNull();
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('非 inline 时保留上游 Content-Type 并附带附件头', async () => {
    const realFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () =>
        new Response('binary', {
          status: 200,
          headers: { 'content-type': 'application/zip' },
        })) as typeof fetch;
      const res = await request(
        `/api/gh?url=${encodeURIComponent('https://github.com/a/b/releases/download/v1/f.zip')}`,
      );
      expect(res.headers.get('content-type')).toBe('application/zip');
      expect(res.headers.get('content-disposition')).toContain('attachment');
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('isAllowedGithubUrl 放行 GitHub 自有域名，拦截其他域名', () => {
    // 放行：github.com 及其自有 CDN
    expect(isAllowedGithubUrl('https://github.com/a/b/releases/download/v1/f.zip')).toBe(true);
    expect(isAllowedGithubUrl('https://codeload.github.com/a/b/zip/refs/heads/main')).toBe(true);
    expect(isAllowedGithubUrl('https://raw.githubusercontent.com/a/b/main/f.txt')).toBe(true);
    expect(isAllowedGithubUrl('https://objects.githubusercontent.com/x/y')).toBe(true);
    expect(isAllowedGithubUrl('https://release-assets.githubusercontent.com/x')).toBe(true);
    // 拦截：仿冒域名与任意站点
    expect(isAllowedGithubUrl('https://github.com.evil.com/f.zip')).toBe(false);
    expect(isAllowedGithubUrl('https://notgithub.com/f.zip')).toBe(false);
    expect(isAllowedGithubUrl('https://example.com/f.zip')).toBe(false);
    expect(isAllowedGithubUrl('http://127.0.0.1/secret')).toBe(false);
    expect(isAllowedGithubUrl('https://user@github.com/a/b/f.zip')).toBe(false);
    expect(isAllowedGithubUrl('https://github.com:8443/a/b/f.zip')).toBe(false);
    // 拦截：明文 http（即使域名合法）—— 防止中间人篡改
    expect(isAllowedGithubUrl('http://github.com/a/b/releases/download/v1/f.zip')).toBe(false);
    expect(isAllowedGithubUrl('http://raw.githubusercontent.com/a/b/main/f.txt')).toBe(false);
    // 拦截：非 http(s) 协议
    expect(isAllowedGithubUrl('file:///etc/passwd')).toBe(false);
  });

  it('isAllowedGithubHost 大小写不敏感，host 未命中后缀时为 false', () => {
    expect(isAllowedGithubHost('GitHub.com')).toBe(true);
    expect(isAllowedGithubHost('raw.githubusercontent.com')).toBe(true);
    expect(isAllowedGithubHost('githubusercontent.com')).toBe(false); // 裸域不放行
    expect(isAllowedGithubHost('evilgithubusercontent.com')).toBe(false);
  });
});

describe('下载源健康检测', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('同一 URL 的并发探测共享在途请求，不重复出站', async () => {
    const fetchMock = vi.fn(async () => new Response(null, {
      status: 206,
      headers: { 'content-type': 'application/octet-stream' },
    }));
    vi.stubGlobal('fetch', fetchMock);
    const url = `https://mirrors.huaweicloud.com/singleflight-${Date.now()}.exe`;

    const results = await Promise.all(Array.from({ length: 10 }, () => probeSource(url)));
    expect(results.every(Boolean)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('HEAD 404/410 不再用 GET 重复探测', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await request('/api/sources/python-3.14.6?platform=windows', undefined, createEnv());
    expect(res.status).toBe(200);
    expect(fetchMock.mock.calls.every(([, init]) => init?.method === 'HEAD')).toBe(true);
  });

  it('并发探测各候选源，10 分钟内复用缓存结果', async () => {
    const env = createEnv();
    const fetchMock = vi.fn(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      // 模拟镜像站尚未同步新版本
      if (url.includes('huaweicloud')) return new Response('', { status: 404 });
      return new Response('', {
        status: 200,
        headers: { 'accept-ranges': 'bytes', 'content-length': '1234' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    // 找一个能命中镜像规则的软件（官方源 + 至少一个镜像）
    const target = catalog.find((s) => {
      const url = resolvePlatformUrl(s, 'windows');
      return Boolean(
        url
        && (applyRules(url, HUAWEI_RULES, 'windows')
          || applyRules(url, NPMMIRROR_RULES, 'windows')
          || applyRules(url, NJU_RULES, 'windows')),
      );
    })!;
    expect(target).toBeTruthy();

    const path = `/api/sources/${encodeURIComponent(target.id)}?platform=windows`;
    const first = await request(path, undefined, env);
    expect(first.status).toBe(200);
    const body = await readJson<{
      cached: boolean;
      sources: { id: string; ok: boolean; status: number; size: number | null; acceptRanges: boolean }[];
    }>(first);
    expect(body.cached).toBe(false);
    expect(body.sources.length).toBeGreaterThanOrEqual(2);
    expect(body.sources[0].id).toBe('official');
    expect(body.sources[0].ok).toBe(true);
    // 文件大小与断点续传能力随探测结果一起返回，供前端辅助选源
    expect(body.sources[0].size).toBe(1234);
    expect(body.sources[0].acceptRanges).toBe(true);
    const callsAfterFirst = fetchMock.mock.calls.length;

    const second = await request(path, undefined, env);
    const cachedBody = await readJson<{ cached: boolean }>(second);
    expect(cachedBody.cached).toBe(true);
    // 命中缓存时不再发起探测请求（首次请求可能包含 HEAD 失败后的 Range 复核）
    expect(fetchMock).toHaveBeenCalledTimes(callsAfterFirst);
  });

  it('200 HTML 门户页不会被判定为可下载源', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('python.org')) {
        return new Response('<html>portal</html>', { status: 200, headers: { 'content-type': 'text/html' } });
      }
      return new Response(null, { status: 200, headers: { 'content-type': 'application/octet-stream' } });
    }));

    const res = await request('/api/sources/python-3.14.6?platform=windows', undefined, createEnv());
    expect(res.status).toBe(200);
    const body = await readJson<{ sources: { id: string; ok: boolean; status: number }[] }>(res);
    const official = body.sources.find((source) => source.id === 'official');
    expect(official).toMatchObject({ ok: false, status: 200 });
    expect(body.sources.some((source) => source.id !== 'official' && source.ok)).toBe(true);
  });

  it('平台参数非法或软件不存在时返回对应错误码', async () => {
    const invalid = await request('/api/sources/whatever?platform=android');
    expect(invalid.status).toBe(400);
    const missing = await request('/api/sources/not-a-real-software');
    expect(missing.status).toBe(404);
  });

  it('拒绝非法架构、未验证历史版本和触发限流的探测请求', async () => {
    const target = catalog.find((s) => resolvePlatformUrl(s, 'windows'))!;
    const invalidArch = await request(`/api/sources/${encodeURIComponent(target.id)}?arch=../../`);
    expect(invalidArch.status).toBe(400);
    expect((await readJson(invalidArch)).error).toBe('invalid_architecture');

    const unknownVersion = await request(`/api/sources/${encodeURIComponent(target.id)}?version=999.999.999`);
    expect(unknownVersion.status).toBe(400);
    expect((await readJson(unknownVersion)).error).toBe('unsupported_version');

    const limited = await request(`/api/sources/${encodeURIComponent(target.id)}`, undefined, createEnv({
      SOURCE_HEALTH_RATE_LIMIT: { limit: async () => ({ success: false }) },
    }));
    expect(limited.status).toBe(429);
    expect((await readJson(limited)).error).toBe('rate_limited');
  });
});


describe('代理逐跳重定向边界', () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('下载代理拒绝白名单源跳转到未授权主机，且不发起第二跳请求', async () => {
    const calls: Array<{ url: string; redirect?: string }> = [];
    globalThis.fetch = (async (input, init) => {
      calls.push({ url: String(input), redirect: init?.redirect });
      return new Response(null, {
        status: 302,
        headers: { Location: 'https://evil.example/installer.exe' },
      });
    }) as typeof fetch;

    await expect(fetchAllowedDownloadUrl('https://dl.k8s.io/release/test.bin', { method: 'GET' }))
      .rejects.toThrow('host_not_allowed:evil.example');
    expect(calls).toEqual([{ url: 'https://dl.k8s.io/release/test.bin', redirect: 'manual' }]);
    await expect(fetchAllowedDownloadUrl('https://dl.k8s.io:8443/release/test.bin', { method: 'GET' }))
      .rejects.toThrow('unsafe_url');
    expect(calls).toHaveLength(1);
  });

  it('允许 GitHub Release 资产 CDN 跳转，同时仍拒绝未授权主机', async () => {
    const calls: string[] = [];
    const responses = [
      new Response(null, {
        status: 302,
        headers: { Location: 'https://release-assets.githubusercontent.com/assets/app.zip' },
      }),
      new Response('github asset', { status: 200 }),
    ];
    globalThis.fetch = (async (input, init) => {
      calls.push(`${String(input)}|${init?.redirect}`);
      return responses.shift() ?? new Response(null, { status: 500 });
    }) as typeof fetch;

    const github = await fetchAllowedDownloadUrl(
      'https://github.com/owner/repo/releases/download/v1/app.zip',
      { method: 'GET' },
    );
    expect(await github.text()).toBe('github asset');
    await expect(fetchAllowedDownloadUrl('https://evil.example/payload', { method: 'GET' }))
      .rejects.toThrow('host_not_allowed:evil.example');
    expect(calls).toEqual([
      'https://github.com/owner/repo/releases/download/v1/app.zip|manual',
      'https://release-assets.githubusercontent.com/assets/app.zip|manual',
    ]);
  });

  it('GitHub 代理拒绝跳转到未授权主机，且不发起第二跳请求', async () => {
    const calls: Array<{ url: string; redirect?: string }> = [];
    globalThis.fetch = (async (input, init) => {
      calls.push({ url: String(input), redirect: init?.redirect });
      return new Response(null, {
        status: 302,
        headers: { Location: 'https://evil.example/payload' },
      });
    }) as typeof fetch;

    const target = 'https://github.com/owner/repo/releases/download/v1/app.zip';
    const res = await request(`/api/gh?url=${encodeURIComponent(target)}`);
    expect(res.status).toBe(403);
    expect((await readJson(res)).error).toBe('forbidden_host');
    expect(calls).toEqual([{ url: target, redirect: 'manual' }]);
  });
});
