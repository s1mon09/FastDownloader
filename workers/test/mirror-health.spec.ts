import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getMirrorHealth, recordMirrorHealth, MAX_PROBES } from '../src/mirrorHealth';
import type { Env } from '../src/types';

/**
 * 回归测试：cron 调用中镜像探测必须分批轮转。
 *
 * 历史故障：每次 cron 探测全部 24 个镜像主机，与 3 条目录同步（最坏约 39 个子请求）
 * 叠加后超过 Cloudflare 单次调用 50 个子请求的上限，报 "Too many subrequests"，
 * 该批软件同步全部失败。修复后单次只探测 6 个主机，用 KV 游标轮转覆盖全部。
 */

const HEALTH_KEY = 'mirror-health:v1';
/** 与 src/mirrorHealth.ts 的 PROBES_PER_RUN 保持一致 */
const PROBES_PER_RUN = 6;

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
  return { CATALOG_CACHE: kv } as unknown as Env;
}

describe('镜像健康探测分批轮转', () => {
  const probed: string[] = [];

  beforeEach(() => {
    probed.length = 0;
    vi.stubGlobal('fetch', async (url: string) => {
      probed.push(String(url));
      return new Response(null, { status: 200 });
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('单次 cron 只探测 6 个主机，多轮覆盖全部且样本不丢失', async () => {
    const kv = createKvMock();
    const env = createEnv(kv);

    await recordMirrorHealth(env);
    expect(probed).toHaveLength(PROBES_PER_RUN);

    const first: any = JSON.parse(kv.store.get(HEALTH_KEY) as string);
    const totalTargets = first.series.length;
    expect(totalTargets).toBeGreaterThan(0);
    // 第一次只应有一部分主机有样本
    expect(first.series.filter((s: any) => s.samples.length > 0)).toHaveLength(PROBES_PER_RUN);
    expect(first.cursor).toBe(PROBES_PER_RUN % totalTargets);

    // 再跑足够多轮：每个主机都被探测过，且历史样本保留（不会因轮转被清空）
    const rounds = Math.ceil(totalTargets / PROBES_PER_RUN) + 1;
    for (let i = 0; i < rounds; i++) await recordMirrorHealth(env);

    const stored: any = JSON.parse(kv.store.get(HEALTH_KEY) as string);
    expect(stored.series).toHaveLength(totalTargets);
    expect(stored.series.every((s: any) => s.samples.length > 0)).toBe(true);
    expect(new Set(stored.series.map((s: any) => s.id)).size).toBe(totalTargets);
  });

  it('主机数少于每次探测数时也不会重复占用请求', async () => {
    const kv = createKvMock();
    const env = createEnv(kv);
    await recordMirrorHealth(env);
    const stored: any = JSON.parse(kv.store.get(HEALTH_KEY) as string);
    // 探测数不超过参与轮转的主机总数
    expect(probed.length).toBeLessThanOrEqual(Math.min(PROBES_PER_RUN, MAX_PROBES));
    expect(stored.series.length).toBeLessThanOrEqual(MAX_PROBES);
  });

  it('并发冷读取共享同一次 KV 请求', async () => {
    const kv = createKvMock();
    const get = vi.spyOn(kv, 'get');
    const env = createEnv(kv);

    await Promise.all([getMirrorHealth(env, 24), getMirrorHealth(env, 168)]);

    expect(get.mock.calls.filter(([key]) => key === HEALTH_KEY)).toHaveLength(1);
  });

  it('历史快照中的畸形主机/样本被逐项跳过，不影响其他镜像状态', async () => {
    const kv = createKvMock();
    const env = createEnv(kv);
    // 样本时间用「刚刚」，否则会随日期推移落到 24 小时窗口外，导致用例失效
    const fresh = new Date(Date.now() - 60_000).toISOString();
    kv.store.set(HEALTH_KEY, JSON.stringify({
      updatedAt: fresh,
      series: [
        { id: 'broken', name: 'Broken', url: 'https://broken.example', samples: 'not-an-array' },
        null,
        {
          id: 'healthy',
          name: 'Healthy',
          url: 'https://healthy.example',
          samples: [
            { t: fresh, ok: true, latency: 12, status: 200 },
            { t: 'bad-sample', ok: 'yes', latency: 'fast', status: 200 },
          ],
        },
      ],
    }));

    const health = await getMirrorHealth(env);
    expect(health.data).toHaveLength(1);
    expect(health.data[0].id).toBe('healthy');
    expect(health.data[0].sampleCount).toBe(1);
    expect(health.data[0].availability).toBe(100);
  });
});
