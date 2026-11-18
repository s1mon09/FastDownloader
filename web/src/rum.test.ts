import { afterEach, describe, expect, it, vi } from 'vitest';
import { initRum } from './rum';

afterEach(() => {
  window.history.replaceState({}, '', '/');
  vi.restoreAllMocks();
});

describe('RUM 隐私路由排除', () => {
  it('直接从隐私自查页打开时不建立测量器或延时发送', () => {
    window.history.replaceState({}, '', '/privacy-check');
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
