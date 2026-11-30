import { afterEach, describe, expect, it, vi } from 'vitest';
import { initRum } from './rum';

afterEach(() => {
  window.history.replaceState({}, '', '/');
  vi.restoreAllMocks();
});

describe('RUM 隐私路由排除', () => {
  it.each(['/privacy-check', '/privacy-check/'])('直接从 %s 打开时不建立测量器或延时发送', (path) => {
    window.history.replaceState({}, '', path);
    const timer = vi.spyOn(window, 'setTimeout');
    const observer = vi.fn();
    Object.defineProperty(window, 'PerformanceObserver', {
      configurable: true,
      value: observer,
    });

    initRum();

    expect(observer).not.toHaveBeenCalled();
    expect(timer).not.toHaveBeenCalled();
  });
});
