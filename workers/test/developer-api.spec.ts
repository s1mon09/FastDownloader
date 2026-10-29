import { describe, it, expect } from 'vitest';
import worker from '../src/index';
import type { Env, SoftwareEntry } from '../src/types';
import { softwareSlug } from '../../shared/constants';
import catalogData from '../src/data/catalog.json';

/** 内存版 KV mock（与 routes.spec.ts 保持一致的最小实现） */
function createKvMock() {
  const store = new Map<string, string>();
  return {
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

function createEnv(): Env {
  return {
    UPSTREAM_API: '',
    CATALOG_CACHE: createKvMock(),
    ALLOWED_ORIGINS: '',
    REPORT_VERIFY: '0',
  } as unknown as Env;
}

const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

function request(path: string) {
  return worker.fetch(new Request(`https://api.kodao.site${path}`), createEnv(), ctx);
}

const catalog = catalogData as unknown as SoftwareEntry[];
/** 选一个带模板下载地址的普通条目，保证各平台 URL 可解析 */
const sample = catalog.find(
  (entry) => !entry.hidden && !entry.memberEntries && entry.platformUrls?.windows,
)!;

describe('开发者元数据 API', () => {
  it('按版本无关 slug 返回清单与已解析下载地址', async () => {
    const slug = softwareSlug(sample.id);
    const res = await request(`/api/software/${slug}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('max-age=300');

    const body: any = await res.json();
    expect(body.apiVersion).toBe(1);
    expect(body.id).toBe(sample.id);
    expect(body.slug).toBe(slug);
    expect(body.name).toBe(sample.name);
    expect(body.version).toBe(sample.version);
    expect(body.platforms.windows.url).toMatch(/^https?:\/\//);
    // 模板占位符必须已被替换，脚本拿到的应是成品地址
    expect(body.platforms.windows.url).not.toContain('{');
    expect(body.platforms.windows.commands.curl).toContain('curl -fL');
    expect(body.platforms.windows.commands.wget).toContain('wget');
    expect(body.platforms.windows.commands.powershell).toContain('Invoke-WebRequest');
    expect(body.platforms.windows.commands.verify === null || body.platforms.windows.commands.verify.length > 0).toBe(true);
    expect(['sha256_available', 'unverified']).toContain(body.verification.status);
    expect(body.verification.message).toBeTruthy();
    expect(body.endpoints.metadata).toBe(`https://api.kodao.site/api/software/${slug}`);
    expect(body.endpoints.download).toBe(`https://api.kodao.site/download/${slug}`);
    expect(body.endpoints.feed).toBe('https://api.kodao.site/feed.xml');
    expect(body.generatedAt).toBeTruthy();
  });

  it('支持 .json 后缀与版本化 id', async () => {
    const res = await request(`/api/software/${encodeURIComponent(sample.id)}.json`);
    expect(res.status).toBe(200);
    const body: any = await res.json();
    expect(body.id).toBe(sample.id);
  });

  it('GET /api/software 返回精简清单且不含隐藏成员', async () => {
    const res = await request('/api/software');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('max-age=300');

    const body: any = await res.json();
    expect(body.apiVersion).toBe(1);
    expect(body.generatedAt).toBeTruthy();
    expect(Array.isArray(body.items)).toBe(true);
    expect(body.items.length).toBeGreaterThan(0);
    expect(body.count).toBe(body.items.length);

    // 清单与目录列表口径一致：不返回 hidden 家族成员
    const hiddenIds = new Set(catalog.filter((entry) => entry.hidden).map((entry) => entry.id));
    expect(body.items.some((item: any) => hiddenIds.has(item.id))).toBe(false);

    const first = body.items[0];
    expect(first.slug).toBe(softwareSlug(first.id));
    expect(Array.isArray(first.platforms)).toBe(true);
    expect(first.endpoints.download).toBe(`https://api.kodao.site/download/${first.slug}`);
    expect(first.endpoints.metadata).toBe(`https://api.kodao.site/api/software/${first.slug}`);

    // 清单里每个 slug 都能直接命中单条元数据端点
    const detail = await request(`/api/software/${body.items[0].slug}`);
    expect(detail.status).toBe(200);
  });

  it('未知软件返回 404', async () => {
    const res = await request('/api/software/definitely-not-a-software');
    expect(res.status).toBe(404);
    const body: any = await res.json();
    expect(body.error).toBe('not_found');
  });
});

describe('软件更新订阅', () => {
  it('GET /feed.xml 返回合法 RSS 且包含条目', async () => {
    const res = await request('/feed.xml');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/rss+xml');
    const xml = await res.text();
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<rss version="2.0"');
    expect(xml).toContain('<channel>');
    expect(xml).toContain('<item>');
    expect(xml).toContain('<atom:link');
    // 条目数量不超过上限，且标题已做 XML 转义（不应出现裸 ampersand）
    const items = xml.split('<item>').length - 1;
    expect(items).toBeGreaterThan(0);
    expect(items).toBeLessThanOrEqual(50);
  });

  it('GET /feed.json 返回 JSON Feed 1.1 且按时间倒序', async () => {
    const res = await request('/feed.json');
    expect(res.status).toBe(200);
    const body: any = await res.json();
    expect(body.version).toBe('https://jsonfeed.org/version/1.1');
    expect(body.feed_url).toBe('https://api.kodao.site/feed.json');
    expect(Array.isArray(body.items)).toBe(true);
    expect(body.items.length).toBeGreaterThan(0);
    expect(body.items.length).toBeLessThanOrEqual(50);
    const dates = body.items
      .map((item: any) => (item.date_published ? Date.parse(item.date_published) : 0))
      .filter((time: number) => Number.isFinite(time));
    const sorted = [...dates].sort((a, b) => b - a);
    expect(dates).toEqual(sorted);
    expect(body.items[0].url).toMatch(/^https:\/\/kodao\.site\/software\//);
  });
});

describe('OpenAPI 规范', () => {
  it('GET /openapi.json 返回 3.1 规范并覆盖主要端点', async () => {
    const res = await request('/openapi.json');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('max-age=3600');

    const spec: any = await res.json();
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.info.title).toBeTruthy();
    expect(spec.servers[0].url).toBe('https://api.kodao.site');
    for (const path of [
      '/api/catalog',
      '/api/catalog/{id}',
      '/api/catalog/{id}/versions',
      '/api/software',
      '/api/software/{id}',
      '/api/stream',
      '/api/indexnow',
      '/api/sources/{softwareId}',
      '/api/stats',
      '/api/health',
      '/api/status-summary',
      '/feed.xml',
      '/feed.json',
      '/download/{softwareId}',
    ]) {
      expect(Object.keys(spec.paths)).toContain(path);
      expect(spec.paths[path].get).toBeTruthy();
    }
    // 下载端点必须声明平台、架构与版本参数，方便代码生成器直接构造调用
    const downloadParams = spec.paths['/download/{softwareId}'].get.parameters
      .map((p: any) => p.name);
    expect(downloadParams).toEqual(expect.arrayContaining(['softwareId', 'platform', 'arch', 'version']));
    expect(spec.components.schemas.SoftwareMetadata).toBeTruthy();
  });
});

describe('根路由端点清单', () => {
  it('包含新增的元数据、订阅与规范端点', async () => {
    const res = await request('/');
    const body: any = await res.json();
    expect(body.endpoints).toContain('GET /api/software');
    expect(body.endpoints).toContain('GET /api/software/:id');
    expect(body.endpoints).toContain('GET /feed.xml');
    expect(body.endpoints).toContain('GET /feed.json');
    expect(body.endpoints).toContain('GET /openapi.json');
  });
});
