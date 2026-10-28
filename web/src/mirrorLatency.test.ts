import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LATENCY_CACHE_TTL_MS,
  clearLatencyCache,
  describeLatency,
  readFastOrigin,
  readLatencyCache,
  rememberFastOrigin,
  urlOrigin,
  writeLatencyCache,
} from './mirrorLatency';

describe('镜像测速缓存', () => {
  beforeEach(() => {
    clearLatencyCache();
    vi.useRealTimers();
  });

  it('写入后可读，过期后自动清理', () => {
    writeLatencyCache('https://mirror.test/a.exe', 120);
    expect(readLatencyCache('https://mirror.test/a.exe')).toBe(120);
    // 未缓存过的 URL 返回 undefined，调用方据此决定是否发起探测
    expect(readLatencyCache('https://mirror.test/b.exe')).toBeUndefined();

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + LATENCY_CACHE_TTL_MS + 1);
    expect(readLatencyCache('https://mirror.test/a.exe')).toBeUndefined();
    // 过期项被删除后再次写入仍可生效
    writeLatencyCache('https://mirror.test/a.exe', -1);
    expect(readLatencyCache('https://mirror.test/a.exe')).toBe(-1);
  });
});

describe('本机最快镜像记忆', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useRealTimers();
  });

  it('记录并读回 origin 与延迟', () => {
    rememberFastOrigin('https://mirror.test/python/3.14.6/x.exe', 90);
    const saved = readFastOrigin();
    expect(saved?.origin).toBe('https://mirror.test');
    expect(saved?.latency).toBe(90);
  });

  it('测速失败（-1）与非法 URL 不记录', () => {
    rememberFastOrigin('https://mirror.test/a.exe', -1);
    expect(readFastOrigin()).toBeNull();

    rememberFastOrigin('not-a-url', 50);
    expect(readFastOrigin()).toBeNull();
  });

  it('超过 7 天自动失效并清空存储', () => {
    rememberFastOrigin('https://mirror.test/a.exe', 50);
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 8 * 24 * 60 * 60 * 1000);
    expect(readFastOrigin()).toBeNull();
    expect(localStorage.getItem('ms_fast_mirror_origin')).toBeNull();
  });

  it('格式非法的存量数据不会导致异常', () => {
    localStorage.setItem('ms_fast_mirror_origin', '{"origin":1}');
    expect(readFastOrigin()).toBeNull();
    localStorage.setItem('ms_fast_mirror_origin', 'not-json');
    expect(readFastOrigin()).toBeNull();
  });

  it('urlOrigin 对非法 URL 返回 null', () => {
    expect(urlOrigin('https://mirror.test/a.exe')).toBe('https://mirror.test');
    expect(urlOrigin('')).toBeNull();
  });
});

describe('测速徽章文案', () => {
  it('按阈值给出文案与配色类', () => {
    expect(describeLatency(undefined).text).toBe('测速中…');
    expect(describeLatency(-1).text).toBe('未测出');
    expect(describeLatency(-1).cls).toBe('tag-dim');
    expect(describeLatency(120).cls).toBe('tag-green');
    expect(describeLatency(500).cls).toBe('tag-cyan');
    expect(describeLatency(1200)).toEqual({
      text: '较慢 · 1200ms',
      cls: 'tag-yellow',
      hint: '基于你当前网络的测速结果',
    });
  });

  it('边界值落在较快的档位', () => {
    expect(describeLatency(300).cls).toBe('tag-green');
    expect(describeLatency(301).cls).toBe('tag-cyan');
    expect(describeLatency(800).cls).toBe('tag-cyan');
    expect(describeLatency(801).cls).toBe('tag-yellow');
  });
});
