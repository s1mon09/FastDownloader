import { describe, expect, it } from 'vitest';
import worker from '../src/index';
import type { Env } from '../src/types';
import { AggregateStore, LEGACY_LEASE_TTL_MS, MIGRATION_DRAIN_MS } from '../src/aggregateStore';
import { getStats, recordDownload } from '../src/statsStore';
import { createAggregateStoreMock } from './helpers/aggregateStoreMock';

const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

function callStore(
  store: AggregateStore,
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<Response> {
  return store.fetch(new Request(`https://aggregate.test${path}`, {
    method,
    ...(body === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  }));
}

async function json<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}

async function activateStore(
  harness: ReturnType<typeof createAggregateStoreMock>,
  stats: unknown = { totalDownloads: 0, lastUpdated: null, software: {} },
  reports: unknown = { software: {} },
): Promise<void> {
  await callStore(harness.store, '/migration/prepare', 'POST', {});
  harness.advance(MIGRATION_DRAIN_MS + 1);
  const response = await callStore(harness.store, '/migration/seed', 'POST', { stats, reports });
  expect(response.status).toBe(200);
}

function createMemoryKv() {
  const store = new Map<string, string>();
  return {
    store,
    get: async (key: string, type?: string) => {
      const raw = store.get(key);
      if (raw === undefined) return null;
      return type === 'json' ? JSON.parse(raw) : raw;
    },
    put: async (key: string, value: string) => { store.set(key, value); },
    delete: async (key: string) => { store.delete(key); },
  };
}

function createEnv(harness = createAggregateStoreMock()): Env {
  return {
    UPSTREAM_API: '',
    CATALOG_CACHE: createMemoryKv(),
    AGGREGATE_STORE: harness.binding,
    SYNC_TOKEN: 'test-sync-secret',
    REPORT_POW_DIFFICULTY: '0',
    REPORT_VERIFY: '0',
    REPORT_HIDE_THRESHOLD: '2',
  } as unknown as Env;
}

describe('Durable Object 聚合存储', () => {
  it('迁移导入基线后，高并发下载增量无丢失，且迁移窗口 pending 计数只合并一次', async () => {
    // 相对当前时间构造基线，避免超过 30 天统计 TTL 后变成脆弱的日历测试。
    const baselineAt = new Date(Date.now() - 2 * 3_600_000).toISOString();
    const pendingAt = new Date(Date.now() - 3_600_000).toISOString();
    const harness = createAggregateStoreMock();
    await callStore(harness.store, '/migration/prepare', 'POST', {});
    await callStore(harness.store, '/stats/increment', 'POST', {
      softwareId: 'fastdownload-test',
      now: pendingAt,
    });
    harness.advance(MIGRATION_DRAIN_MS + 1);

    const seeded = await callStore(harness.store, '/migration/seed', 'POST', {
      stats: {
        totalDownloads: 40,
        lastUpdated: baselineAt,
        software: { 'fastdownload-test': { downloads: 10, lastDownloaded: baselineAt } },
      },
      reports: { software: {} },
    });
    expect(seeded.status).toBe(200);

    const sameId = Array.from({ length: 250 }, (_, index) => callStore(
      harness.store,
      '/stats/increment',
      'POST',
      { softwareId: 'fastdownload-test', now: new Date(Date.now() + index).toISOString() },
    ));
    const otherId = Array.from({ length: 150 }, (_, index) => callStore(
      harness.store,
      '/stats/increment',
      'POST',
      { softwareId: 'other-test', now: new Date(Date.now() + index).toISOString() },
    ));
    await Promise.all([...sameId, ...otherId]);

    const result = await json<{ phase: string; data: { totalDownloads: number; software: Record<string, { downloads: number }> } }>(
      await callStore(harness.store, '/stats'),
    );
    expect(result.phase).toBe('active');
    expect(result.data.totalDownloads).toBe(441); // baseline 40 + pending 1 + 400 concurrent increments
    expect(result.data.software['fastdownload-test'].downloads).toBe(261);
    expect(result.data.software['other-test'].downloads).toBe(150);

    // 重试 seed 不会重复导入 baseline 或 pending 增量。
    const retry = await callStore(harness.store, '/migration/seed', 'POST', {
      stats: { totalDownloads: 40, lastUpdated: null, software: {} },
      reports: { software: {} },
    });
    expect(retry.status).toBe(409);
    const afterRetry = await json<{ data: { totalDownloads: number } }>(await callStore(harness.store, '/stats'));
    expect(afterRetry.data.totalDownloads).toBe(441);
  });

  it('并发重复反馈只接受一次；保留 OR 去重、countIt=false 与版本重置语义', async () => {
    // 相对当前时间构造上报时间，避免超过报告 TTL 后变成脆弱的日历测试。
    const reportNow = (offsetMs: number) => new Date(Date.now() - 3_600_000 + offsetMs).toISOString();
    const harness = createAggregateStoreMock();
    await activateStore(harness);

    const duplicates = await Promise.all(Array.from({ length: 80 }, () => callStore(
      harness.store,
      '/reports/record',
      'POST',
      {
        softwareId: 'fastdownload-test',
        reporterKey: 'reporter-a',
        deviceId: 'device-a',
        version: '1.0.0',
        countIt: true,
        threshold: 2,
        now: reportNow(0),
      },
    ).then(async (response) => json<{ count: number; duplicate: boolean }>(response))));
    expect(duplicates.filter((item) => !item.duplicate)).toHaveLength(1);
    expect(duplicates.at(-1)?.count).toBe(1);

    const sameReporter = await json<{ count: number; duplicate: boolean }>(await callStore(
      harness.store,
      '/reports/record',
      'POST',
      {
        softwareId: 'fastdownload-test',
        reporterKey: 'reporter-a',
        deviceId: 'device-b',
        version: '1.0.0',
        countIt: true,
        threshold: 2,
        now: reportNow(60_000),
      },
    ));
    expect(sameReporter).toMatchObject({ count: 1, duplicate: true });

    const second = await json<{ count: number; hidden: boolean; duplicate: boolean }>(await callStore(
      harness.store,
      '/reports/record',
      'POST',
      {
        softwareId: 'fastdownload-test',
        reporterKey: 'reporter-b',
        deviceId: 'device-b',
        version: '1.0.0',
        countIt: true,
        threshold: 2,
        now: reportNow(120_000),
      },
    ));
    expect(second).toMatchObject({ count: 2, hidden: true, duplicate: false });

    const reset = await json<{ count: number; hidden: boolean; duplicate: boolean }>(await callStore(
      harness.store,
      '/reports/record',
      'POST',
      {
        softwareId: 'fastdownload-test',
        reporterKey: 'reporter-c',
        deviceId: 'device-c',
        version: '2.0.0',
        countIt: false,
        threshold: 2,
        now: reportNow(180_000),
      },
    ));
    expect(reset).toMatchObject({ count: 0, hidden: false, duplicate: false });
  });

  it('迁移排空时间从最后一个受协调 legacy writer 释放后重新开始', async () => {
    const harness = createAggregateStoreMock();
    const lease = await json<{ token: string }>(await callStore(harness.store, '/legacy/acquire', 'POST', {}));
    expect(lease.token).toMatch(/^[0-9a-f-]{36}$/i);
    await callStore(harness.store, '/migration/prepare', 'POST', {});

    harness.advance(MIGRATION_DRAIN_MS - 1_000);
    await callStore(harness.store, '/legacy/release', 'POST', { token: lease.token });
    harness.advance(MIGRATION_DRAIN_MS - 1_000);
    const tooEarly = await callStore(harness.store, '/migration/seed', 'POST', {
      stats: { totalDownloads: 0, lastUpdated: null, software: {} },
      reports: { software: {} },
    });
    expect(tooEarly.status).toBe(425);

    harness.advance(2_001);
    const ready = await callStore(harness.store, '/migration/seed', 'POST', {
      stats: { totalDownloads: 0, lastUpdated: null, software: {} },
      reports: { software: {} },
    });
    expect(ready.status).toBe(200);
  });

  it('过期的 legacy writer lease 会重置迁移排空时间，而不是立即允许 seed', async () => {
    const harness = createAggregateStoreMock();
    await callStore(harness.store, '/legacy/acquire', 'POST', {});
    await callStore(harness.store, '/migration/prepare', 'POST', {});
    harness.advance(LEGACY_LEASE_TTL_MS + 1);

    const state = await json<{ phase: string; liveLegacyWriters: number; migrationStartedAt: number }>(
      await callStore(harness.store, '/state'),
    );
    expect(state).toMatchObject({ phase: 'migrating', liveLegacyWriters: 0 });

    const tooEarly = await callStore(harness.store, '/migration/seed', 'POST', {
      stats: { totalDownloads: 0, lastUpdated: null, software: {} },
      reports: { software: {} },
    });
    expect(tooEarly.status).toBe(425);
    harness.advance(MIGRATION_DRAIN_MS + 1);
    const ready = await callStore(harness.store, '/migration/seed', 'POST', {
      stats: { totalDownloads: 0, lastUpdated: null, software: {} },
      reports: { software: {} },
    });
    expect(ready.status).toBe(200);
  });

  it('legacy KV 阶段的同时下载由 Durable Object 写租约串行化', async () => {
    const harness = createAggregateStoreMock();
    const env = createEnv(harness);
    const kv = env.CATALOG_CACHE as unknown as ReturnType<typeof createMemoryKv>;
    await Promise.all(Array.from({ length: 40 }, () => recordDownload(env, 'fastdownload-test')));

    expect(JSON.parse(kv.store.get('stats:v2') ?? '{}')).toMatchObject({
      totalDownloads: 40,
      software: { 'fastdownload-test': { downloads: 40 } },
    });
    expect((await getStats(env)).totalDownloads).toBe(40);
  });

  it('反馈已写入 KV 后租约释放故障，不会把已持久化结果报告成失败', async () => {
    const harness = createAggregateStoreMock();
    const env = createEnv(harness);
    const originalNamespace = env.AGGREGATE_STORE;
    const brokenReleaseNamespace = {
      idFromName: (name: string) => originalNamespace.idFromName(name),
      get: (id: DurableObjectId) => {
        const stub = originalNamespace.get(id);
        return {
          fetch: (input: RequestInfo | URL, init?: RequestInit) => {
            const request = input instanceof Request ? input : new Request(input, init);
            if (new URL(request.url).pathname === '/legacy/release') {
              return Promise.resolve(Response.json({ error: 'transient failure' }, { status: 503 }));
            }
            return stub.fetch(request);
          },
        };
      },
    } as unknown as DurableObjectNamespace;
    (env as unknown as { AGGREGATE_STORE: DurableObjectNamespace }).AGGREGATE_STORE = brokenReleaseNamespace;

    const { recordFailureReport } = await import('../src/reportStore');
    const result = await recordFailureReport(env, 'python-3.14.6', 'reporter-a', 'device-a', '3.14.8');
    expect(result).toMatchObject({ count: 1, duplicate: false });
    const kv = env.CATALOG_CACHE as unknown as ReturnType<typeof createMemoryKv>;
    expect(JSON.parse(kv.store.get('reports:v1') ?? '{}').software['python-3.14.6'].count).toBe(1);
  });

  it('受保护的两阶段迁移保持旧快照并合并迁移期下载事件，反馈返回可重试 503', async () => {
    const harness = createAggregateStoreMock();
    const env = createEnv(harness);
    const kv = env.CATALOG_CACHE as unknown as ReturnType<typeof createMemoryKv>;
    kv.store.set('stats:v2', JSON.stringify({
      totalDownloads: 9,
      lastUpdated: new Date(Date.now() - 2 * 3_600_000).toISOString(),
      software: { 'python-3.14.6': { downloads: 6, lastDownloaded: new Date(Date.now() - 2 * 3_600_000).toISOString() } },
    }));
    kv.store.set('reports:v1', JSON.stringify({
      software: {
        'python-3.14.6': {
          count: 1,
          // 该用例断言报告仍有效，使用当前时间避免超过 14 天有效期后变成脆弱的日历测试。
          lastReported: new Date(Date.now() - 60_000).toISOString(),
          reporters: ['old-reporter'],
          devices: ['old-device'],
          version: '1.0.0',
        },
      },
    }));

    const prepare = await worker.fetch(new Request('https://example.com/api/storage/migration/prepare', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-sync-secret' },
    }), env, ctx);
    expect(prepare.status).toBe(202);
    const prepareBody = await json<Record<string, unknown>>(prepare);
    expect(prepareBody).not.toHaveProperty('legacyWriter');

    await recordDownload(env, 'python-3.14.6');
    const feedback = await worker.fetch(new Request('https://example.com/api/report/python-3.14.6', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-sync-secret',
        Origin: 'https://kodao.site',
        'X-Device-Id': 'a'.repeat(32),
        'X-Pow-Nonce': '0',
      },
    }), env, ctx);
    expect(feedback.status).toBe(503);

    const earlyCommit = await worker.fetch(new Request('https://example.com/api/storage/migration/commit', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-sync-secret' },
    }), env, ctx);
    expect(earlyCommit.status).toBe(425);

    harness.advance(MIGRATION_DRAIN_MS + 1);
    const commit = await worker.fetch(new Request('https://example.com/api/storage/migration/commit', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-sync-secret' },
    }), env, ctx);
    expect(commit.status).toBe(200);

    const stats = await getStats(env);
    expect(stats.totalDownloads).toBe(10);
    expect(stats.software['python-3.14.6'].downloads).toBe(7);
    const reports = await worker.fetch(new Request('https://example.com/api/report'), env, ctx);
    expect(reports.status).toBe(200);
    const data = await json<{ data: { id: string; count: number }[] }>(reports);
    expect(data.data).toEqual([{ id: 'python-3.14.6', name: 'Python', count: 1, lastReported: expect.any(String), active: true, unavailable: false }]);
  });

  it('迁移管理接口必须有 SYNC_TOKEN，且未配置时失败关闭', async () => {
    const env = createEnv();
    const denied = await worker.fetch(new Request('https://example.com/api/storage/migration/prepare', { method: 'POST' }), env, ctx);
    expect(denied.status).toBe(401);

    const misconfigured = createEnv();
    (misconfigured as unknown as { SYNC_TOKEN?: string }).SYNC_TOKEN = undefined;
    const unavailable = await worker.fetch(new Request('https://example.com/api/storage/migration/prepare', { method: 'POST' }), misconfigured, ctx);
    expect(unavailable.status).toBe(503);
  });
});
