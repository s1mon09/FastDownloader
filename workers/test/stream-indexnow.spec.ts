import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index';
import type { Env, SoftwareEntry } from '../src/types';
import type { SyncResult } from '../src/sync';
import { readUpdateStream, recordUpdateStream } from '../src/updateStream';
import { readPendingUrls, readIndexNowStatus, submitChangedSoftware, submitNewCatalogEntries } from '../src/indexnow';
import catalogData from '../src/data/catalog.json';

/** 内存版 KV mock */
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

type KvMock = ReturnType<typeof createKvMock>;

function createEnv(kv: KvMock = createKvMock()): Env {
  return {
    UPSTREAM_API: '',
    CATALOG_CACHE: kv,
    ALLOWED_ORIGINS: '',
    REPORT_VERIFY: '0',
  } as unknown as Env;
}

const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

const catalog = catalogData as unknown as SoftwareEntry[];

function syncResult(id: string, oldVersion: string, newVersion: string): SyncResult {
  return { id, ok: true, oldVersion, newVersion };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('版本更新事件流', () => {
  it('只记录版本真正变化的条目，并补齐软件名称', async () => {
    const env = createEnv();
    const name = catalog[0].name;
    const added = await recordUpdateStream(
      [
        syncResult(catalog[0].id, '1.0.0', '1.1.0'),
        // 版本未变 / 失败的条目不写入
        { id: catalog[1].id, ok: true, oldVersion: '2.0.0', newVersion: '2.0.0' },
        { id: catalog[2].id, ok: false, error: 'boom' },
      ],
      catalog,
      env,
    );
    expect(added).toBe(1);

    const snapshot = await readUpdateStream(env);
    expect(snapshot.events).toHaveLength(1);
    expect(snapshot.events[0]).toMatchObject({
      id: catalog[0].id,
      name,
      version: '1.1.0',
      previousVersion: '1.0.0',
    });
    expect(snapshot.updatedAt).not.toBe('');
  });

  it('同一软件同一版本重复写入时去重', async () => {
    const env = createEnv();
    await recordUpdateStream([syncResult('demo', '1.0.0', '1.1.0')], catalog, env);
    const added = await recordUpdateStream([syncResult('demo', '1.1.0', '2.0.0')], catalog, env);
    expect(added).toBe(1);

    const again = await recordUpdateStream([syncResult('demo', '1.1.0', '2.0.0')], catalog, env);
    expect(again).toBe(0);

    const snapshot = await readUpdateStream(env);
    expect(snapshot.events.map((event) => event.version)).toEqual(['2.0.0', '1.1.0']);
  });

  it('事件流上限为 60 条，超出后丢弃最旧的', async () => {
    const env = createEnv();
    for (let i = 0; i < 65; i++) {
      await recordUpdateStream([syncResult(`sw-${i}`, '1.0.0', '1.0.1')], catalog, env);
    }
    const snapshot = await readUpdateStream(env);
    expect(snapshot.events).toHaveLength(60);
    // 最新的排在最前
    expect(snapshot.events[0].id).toBe('sw-64');
  });

  it('KV 数据损坏时返回空流而不是抛错', async () => {
    const kv = createKvMock();
    kv.store.set('update-stream:v1', 'not-json');
    // get(key,'json') 会抛错，readUpdateStream 需自行兜底
    const snapshot = await readUpdateStream(createEnv(kv));
    expect(snapshot).toEqual({ updatedAt: '', events: [] });
  });

  it('有效 JSON 中只保留字段与时间戳完整的事件', async () => {
    const kv = createKvMock();
    kv.store.set('update-stream:v1', JSON.stringify({
      updatedAt: '2026-10-29T10:00:00.000Z',
      events: [
        { id: 'ok', name: '有效条目', version: '2.0.0', previousVersion: '1.0.0', at: '2026-10-29T10:00:00.000Z' },
        { id: 'bad-name', name: { html: 'x' }, version: '2.0.0', previousVersion: '', at: '2026-10-29T10:00:00.000Z' },
        { id: 'bad-date', name: '无效时间', version: '2.0.0', previousVersion: '', at: 'not-a-date' },
        null,
      ],
    }));

    const snapshot = await readUpdateStream(createEnv(kv));
    expect(snapshot.events).toEqual([
      { id: 'ok', name: '有效条目', version: '2.0.0', previousVersion: '1.0.0', at: '2026-10-29T10:00:00.000Z' },
    ]);
  });
});

describe('SSE 接口', () => {
  it('?once=1 返回 snapshot 事件后结束连接', async () => {
    const kv = createKvMock();
    const env = createEnv(kv);
    await recordUpdateStream([syncResult('demo', '1.0.0', '1.1.0')], catalog, env);

    const res = await worker.fetch(new Request('https://api.kodao.site/api/stream?once=1'), env, ctx);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    // ?once=1 快照供前端轮询，带 60 秒边缘缓存（命中 Workers Cache 不执行 Worker）
    expect(res.headers.get('cache-control')).toContain('public, max-age=60');

    const text = await res.text();
    expect(text).toContain('retry: 15000');
    expect(text).toContain('event: snapshot');
    const dataLine = text.split('\n').find((line) => line.startsWith('data: '))!;
    const payload = JSON.parse(dataLine.slice(6));
    expect(payload.events[0]).toMatchObject({ id: 'demo', version: '1.1.0' });
  });

  it('空事件流也返回合法快照', async () => {
    const res = await worker.fetch(new Request('https://api.kodao.site/api/stream?once=1'), createEnv(), ctx);
    const text = await res.text();
    const dataLine = text.split('\n').find((line) => line.startsWith('data: '))!;
    expect(JSON.parse(dataLine.slice(6))).toEqual({ updatedAt: '', events: [] });
  });

  it('SSE 模式（不带 once）保持 no-store 不缓存', async () => {
    const env = createEnv();
    const res = await worker.fetch(new Request('https://api.kodao.site/api/stream'), env, ctx);
    expect(res.headers.get('cache-control')).toContain('no-store');
    // 主动取消响应体：SSE 流会保持 90 秒，读取完整响应体会拖慢测试
    await res.body?.cancel();
  });
});

describe('搜索引擎提交统计', () => {
  it('提交失败时进入待重试队列并退避，退避到期后重试成功则清空', async () => {
    const kv = createKvMock();
    const env = createEnv(kv);

    // 第一次：IndexNow 返回 500，提交失败
    vi.stubGlobal('fetch', async () => new Response('', { status: 500 }));
    const first = await submitChangedSoftware([syncResult('demo', '1.0.0', '1.1.0')], env);
    expect(first).toBe(2); // 首页 + 详情页
    const pending = await readPendingUrls(env);
    expect(pending).toHaveLength(2);
    expect(pending).toContain('https://kodao.site/');

    let status = await readIndexNowStatus(env);
    expect(status.stats.totalRuns).toBe(1);
    expect(status.stats.lastIndexNowOk).toBe(false);
    expect(status.stats.lastStatus).toBe(500);
    expect(status.pendingCount).toBe(2);

    // 退避期内：即使没有新变化也不会重发同一批 URL
    const fetchSpy = vi.fn(async () => new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    expect(await submitChangedSoftware([], env)).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();

    // 退避到期后：无新变化也重发待重试队列，成功后清空
    kv.store.set('indexnow:pending:v1', JSON.stringify({
      urls: pending,
      attempts: 1,
      nextRetryAt: new Date(Date.now() - 1000).toISOString(),
    }));
    const second = await submitChangedSoftware([], env);
    expect(second).toBe(2);
    expect(await readPendingUrls(env)).toEqual([]);

    status = await readIndexNowStatus(env);
    expect(status.stats.totalRuns).toBe(2);
    expect(status.stats.lastIndexNowOk).toBe(true);
    expect(status.stats.lastStatus).toBe(200);
    expect(status.stats.totalUrls).toBe(4);
    expect(status.pendingCount).toBe(0);
  });

  it('新增变化时不受旧队列退避时间影响，失败后合并两批 URL', async () => {
    const kv = createKvMock();
    const env = createEnv(kv);
    kv.store.set('indexnow:pending:v1', JSON.stringify({
      urls: ['https://kodao.site/software/legacy/'],
      attempts: 3,
      nextRetryAt: new Date(Date.now() + 60_000).toISOString(),
    }));

    vi.stubGlobal('fetch', async () => new Response('', { status: 429 }));
    const submitted = await submitChangedSoftware([syncResult('demo', '1.0.0', '1.1.0')], env);
    expect(submitted).toBe(2); // 首页 + 新变化的详情页（旧队列尚未到期）

    const state = JSON.parse(kv.store.get('indexnow:pending:v1')!);
    expect(state.urls).toContain('https://kodao.site/software/legacy/');
    expect(state.urls).toContain('https://kodao.site/software/demo/');
    expect(state.attempts).toBe(4);
    expect(Number.isFinite(Date.parse(state.nextRetryAt))).toBe(true);
    expect((await readIndexNowStatus(env)).stats.lastStatus).toBe(429);
  });

  it('无变化且无待重试时不发起任何请求', async () => {
    const env = createEnv();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const submitted = await submitChangedSoftware([], env);
    expect(submitted).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('过滤损坏的待重试 URL 与统计字段', async () => {
    const kv = createKvMock();
    kv.store.set('indexnow:pending:v1', JSON.stringify([
      'https://kodao.site/',
      'https://kodao.site/software/demo/',
      'https://evil.example/software/demo/',
      'http://kodao.site/software/demo/',
      'https://kodao.site/software/demo/?token=leak',
      null,
    ]));
    kv.store.set('indexnow:stats:v1', JSON.stringify({
      lastAt: 'not-a-date',
      lastUrls: 1.5,
      lastIndexNowOk: 'yes',
      totalRuns: -1,
      totalUrls: 'many',
    }));
    const env = createEnv(kv);

    expect(await readPendingUrls(env)).toEqual([
      'https://kodao.site/',
      'https://kodao.site/software/demo/',
    ]);
    expect(await readIndexNowStatus(env)).toMatchObject({
      stats: { lastAt: '', lastUrls: 0, lastIndexNowOk: false, lastStatus: 0, lastError: '', totalRuns: 0, totalUrls: 0 },
      pendingCount: 2,
    });
  });

  it('网络异常时把错误信息写入统计，便于排查', async () => {
    const kv = createKvMock();
    const env = createEnv(kv);
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed: connect timeout');
    });

    await submitChangedSoftware([syncResult('demo', '1.0.0', '1.1.0')], env);
    const status = await readIndexNowStatus(env);
    expect(status.stats.lastStatus).toBe(0);
    expect(status.stats.lastError).toContain('fetch failed');
    expect(status.pendingCount).toBe(2);
  });

  it('GET /api/indexnow 返回统计与待重试概览', async () => {
    const kv = createKvMock();
    const env = createEnv(kv);
    vi.stubGlobal('fetch', async () => new Response('', { status: 503 }));
    await submitChangedSoftware([syncResult('demo', '1.0.0', '1.1.0')], env);

    const res = await worker.fetch(new Request('https://api.kodao.site/api/indexnow'), env, ctx);
    expect(res.status).toBe(200);
    const body: any = await res.json();
    expect(body.stats.totalRuns).toBe(1);
    expect(body.stats.lastStatus).toBe(503);
    expect(body.pendingCount).toBe(2);
    expect(body.pendingSample.length).toBeLessThanOrEqual(10);
  });

  it('状态摘要带上搜索推送块，且不参与整体健康判定', async () => {    const env = createEnv();
    const res = await worker.fetch(new Request('https://api.kodao.site/api/status-summary'), env, ctx);
    expect(res.status).toBe(200);
    const body: any = await res.json();
    expect(body.indexnow).toEqual({
      lastAt: '',
      lastUrls: 0,
      ok: false,
      pendingCount: 0,
      totalRuns: 0,
    });
    expect(['operational', 'degraded', 'outage', 'unknown']).toContain(body.overall);
  });
});

describe('新收录条目主动提交', () => {
  it('只提交尚未播种过的条目，重复调用不再发请求', async () => {
    const kv = createKvMock();
    const env = createEnv(kv);
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);

    expect(await submitNewCatalogEntries(['alpha', 'beta'], env)).toBe(2);
    const firstBody = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body));
    expect(firstBody.urlList).toEqual([
      'https://kodao.site/software/alpha/',
      'https://kodao.site/software/beta/',
    ]);

    // 已播种的条目不再重复提交，只提交增量
    expect(await submitNewCatalogEntries(['alpha', 'beta', 'gamma'], env)).toBe(1);
    const secondBody = JSON.parse(String(fetchSpy.mock.calls[1][1]?.body));
    expect(secondBody.urlList).toEqual(['https://kodao.site/software/gamma/']);

    // 没有增量时不发起请求
    const callsBefore = fetchSpy.mock.calls.length;
    expect(await submitNewCatalogEntries(['alpha', 'beta', 'gamma'], env)).toBe(0);
    expect(fetchSpy.mock.calls.length).toBe(callsBefore);
  });

  it('提交失败时不记录播种状态，下次仍会重试', async () => {
    const env = createEnv();
    vi.stubGlobal('fetch', async () => new Response('', { status: 503 }));
    expect(await submitNewCatalogEntries(['alpha'], env)).toBe(0);

    const fetchSpy = vi.fn(async () => new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    expect(await submitNewCatalogEntries(['alpha'], env)).toBe(1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
