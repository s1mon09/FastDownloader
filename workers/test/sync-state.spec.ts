import { describe, expect, it } from 'vitest';
import {
  applyBatchToState,
  applyFailuresToState,
  derivePersistentFailures,
  emptySyncState,
  normalizeSyncState,
  retryDelayMs,
  type SyncState,
} from '../src/syncState';

/**
 * 同步状态合并的纯函数测试。
 *
 * 状态原先由 4 个 KV key + 多次读改写维护，现由单个 SQLite DO 原子提交；
 * 这里直接验证合并语义，避免依赖 DO 运行时。
 */

function seed(): SyncState {
  return {
    cursor: 7,
    health: {
      lastBatchAt: '2026-11-24T00:00:00.000Z',
      lastBatchSuccess: 5,
      lastBatchFailed: 0,
      lastCycleCompletedAt: null,
      cyclesCompleted: 1,
    },
    failures: {},
    retries: {},
  };
}

describe('applyBatchToState', () => {
  it('一次提交同时更新游标、健康度、失败记录与重试队列', () => {
    const next = applyBatchToState(seed(), {
      nextCursor: 12,
      syncedAt: '2026-11-24T00:10:00.000Z',
      cycleCompleted: false,
      success: 1,
      failed: 1,
      results: [
        { id: 'ok-app', ok: true },
        { id: 'bad-app', ok: false, error: 'HTTP 404 not found' },
      ],
    });

    expect(next.cursor).toBe(12);
    expect(next.health).toMatchObject({
      lastBatchAt: '2026-11-24T00:10:00.000Z',
      lastBatchSuccess: 1,
      lastBatchFailed: 1,
      lastCycleCompletedAt: null,
      cyclesCompleted: 1,
      lastBatchErrors: [{ id: 'bad-app', error: 'HTTP 404 not found' }],
    });
    expect(next.failures['bad-app']).toMatchObject({ count: 1, error: 'HTTP 404 not found' });
    expect(next.failures['ok-app']).toBeUndefined();
    // 4xx 视为确定性失败，固定 6 小时后重试
    expect(next.retries['bad-app']?.attempt).toBe(1);
    expect(Date.parse(next.retries['bad-app']!.nextRetryAt))
      .toBe(Date.parse('2026-11-24T06:10:00.000Z'));
  });

  it('连续失败跨批累计，达到阈值进入持续失效；成功后清零', () => {
    let state = seed();
    for (let i = 0; i < 3; i++) {
      state = applyBatchToState(state, {
        nextCursor: state.cursor,
        syncedAt: `2026-11-24T0${i}:00:00.000Z`,
        cycleCompleted: false,
        success: 0,
        failed: 1,
        results: [{ id: 'bad-app', ok: false, error: 'HTTP 500 upstream' }],
      });
    }
    expect(state.failures['bad-app']?.count).toBe(3);
    expect(derivePersistentFailures(state.failures).map((item) => item.id)).toEqual(['bad-app']);
    // 非 4xx 走指数退避：10min → 20min → 40min（封顶 6 小时）
    expect(retryDelayMs('HTTP 500 upstream', 1)).toBe(10 * 60 * 1000);
    expect(retryDelayMs('HTTP 500 upstream', 3)).toBe(40 * 60 * 1000);

    state = applyBatchToState(state, {
      nextCursor: state.cursor,
      syncedAt: '2026-11-24T04:00:00.000Z',
      cycleCompleted: true,
      success: 1,
      failed: 0,
      results: [{ id: 'bad-app', ok: true }],
    });
    expect(state.failures['bad-app']).toBeUndefined();
    expect(state.retries['bad-app']).toBeUndefined();
    expect(state.health?.cyclesCompleted).toBe(2);
    expect(state.health?.lastCycleCompletedAt).toBe('2026-11-24T04:00:00.000Z');
  });

  it('子请求预算类瞬时错误不计入持续失败，也不排队重试', () => {
    const next = applyBatchToState(seed(), {
      nextCursor: 0,
      syncedAt: '2026-11-24T00:10:00.000Z',
      cycleCompleted: true,
      success: 0,
      failed: 1,
      results: [{
        id: 'transient-app',
        ok: false,
        error: 'Too many subrequests by single Worker invocation',
      }],
    });
    expect(next.failures['transient-app']).toBeUndefined();
    // 重试队列仍按普通失败排队，等待下一个重试窗口
    expect(next.retries['transient-app']?.attempt).toBe(1);
  });
});

describe('applyFailuresToState', () => {
  it('单条同步只改失败记录，不推进游标或重写健康度', () => {
    const previous = applyBatchToState(seed(), {
      nextCursor: 9,
      syncedAt: '2026-11-24T00:10:00.000Z',
      cycleCompleted: false,
      success: 1,
      failed: 0,
      results: [{ id: 'ok-app', ok: true }],
    });
    const next = applyFailuresToState(previous, {
      syncedAt: '2026-11-24T00:20:00.000Z',
      results: [{ id: 'manual-app', ok: false, error: 'HTTP 404' }],
    });
    expect(next.cursor).toBe(previous.cursor);
    expect(next.health).toEqual(previous.health);
    expect(next.retries).toEqual(previous.retries);
    expect(next.failures['manual-app']?.count).toBe(1);
  });

  it('单条同步成功后清理重试项，避免下一批 cron 重复同步', () => {
    const previous: SyncState = {
      ...seed(),
      retries: {
        'fixed-app': { attempt: 3, nextRetryAt: '2026-11-24T05:00:00.000Z', lastError: 'HTTP 503' },
      },
    };
    const next = applyFailuresToState(previous, {
      syncedAt: '2026-11-24T00:20:00.000Z',
      results: [{ id: 'fixed-app', ok: true }],
    });
    expect(next.retries['fixed-app']).toBeUndefined();
    expect(next.failures['fixed-app']).toBeUndefined();
  });
});

describe('normalizeSyncState', () => {
  it('容忍缺失/畸形字段，并清理瞬时错误与非法重试记录', () => {
    expect(normalizeSyncState(null)).toEqual(emptySyncState());
    const state = normalizeSyncState({
      cursor: '3',
      failures: {
        'bad-app': { count: 2, error: 'HTTP 500', lastFailAt: '2026-11-24T00:00:00.000Z' },
        'budget-app': { count: 5, error: 'Too many subrequests by single Worker invocation' },
        broken: { count: 'x' },
      },
      retries: {
        'bad-app': { attempt: 2, nextRetryAt: '2026-11-24T01:00:00.000Z', lastError: 'HTTP 500' },
        broken: { attempt: 'x' },
      },
    });
    expect(state.cursor).toBe(0);
    expect(Object.keys(state.failures)).toEqual(['bad-app']);
    expect(Object.keys(state.retries)).toEqual(['bad-app']);
    expect(state.health).toBeNull();
  });
});
