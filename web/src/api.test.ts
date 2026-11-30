import { afterEach, describe, expect, it, vi } from 'vitest';
import { aiSearch, getCatalog, getSoftwareById, getSoftwareVersions } from './api';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('API 响应边界容错', () => {
  it('成功状态但响应不是 JSON 时抛出稳定的 ApiError，而非裸 SyntaxError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response('<html>upstream error</html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    ));

    await expect(getCatalog()).rejects.toMatchObject({
      name: 'ApiError',
      status: 200,
      code: 'invalid_response',
    });
  });

  it('非 JSON 的 HTTP 错误保留 HTTP 状态码并使用安全默认错误信息', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response('gateway unavailable', { status: 502, statusText: 'Bad Gateway' }),
    ));

    await expect(getCatalog()).rejects.toMatchObject({
      name: 'ApiError',
      status: 502,
      code: 'http_502',
    });
  });

  it('拒绝超过上限的响应体，避免异常源响应耗尽浏览器内存', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(2 * 1024 * 1024 + 1));
      },
      cancel() {
        return new Promise<void>(() => {});
      },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 200 })));

    await expect(getCatalog()).rejects.toMatchObject({
      name: 'ApiError',
      code: 'response_too_large',
    });
  });

  it('收到响应头但正文流不结束时仍按总请求超时收敛', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((resolve) => {
      const signal = init?.signal as AbortSignal;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          signal.addEventListener('abort', () => {
            controller.error(new DOMException('The operation was aborted', 'AbortError'));
          }, { once: true });
        },
      });
      resolve(new Response(stream, { status: 200 }));
    })));

    const result = getCatalog();
    const rejected = expect(result).rejects.toMatchObject({ name: 'ApiError', code: 'timeout' });
    await vi.advanceTimersByTimeAsync(8_000);
    await rejected;
  });

  it('外部取消会中止底层请求并返回 aborted', async () => {
    const controller = new AbortController();
    const requestSignals: AbortSignal[] = [];
    vi.stubGlobal('fetch', vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      const requestSignal = init?.signal as AbortSignal;
      requestSignals.push(requestSignal);
      requestSignal.addEventListener('abort', () => {
        reject(new DOMException('The operation was aborted', 'AbortError'));
      }, { once: true });
    })));

    const result = aiSearch('视频剪辑', 6, controller.signal);
    const rejected = expect(result).rejects.toMatchObject({ name: 'ApiError', code: 'aborted' });
    controller.abort();
    await rejected;
    expect(requestSignals[0]?.aborted).toBe(true);
  });

  it('带取消信号的同 URL 请求不会共享去重结果', async () => {
    const first = new AbortController();
    const second = new AbortController();
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal as AbortSignal;
      signal.addEventListener('abort', () => {
        reject(new DOMException('The operation was aborted', 'AbortError'));
      }, { once: true });
    }));
    vi.stubGlobal('fetch', fetchMock);

    const firstResult = aiSearch('图片压缩', 6, first.signal);
    const secondResult = aiSearch('图片压缩', 6, second.signal);
    const rejected = Promise.all([
      expect(firstResult).rejects.toMatchObject({ code: 'aborted' }),
      expect(secondResult).rejects.toMatchObject({ code: 'aborted' }),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    first.abort();
    second.abort();
    await rejected;
  });

  it('已取消的请求不会发起网络调用', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(aiSearch('图片压缩', 6, controller.signal)).rejects.toMatchObject({ code: 'aborted' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('软件详情短期缓存避免重复请求，并在 TTL 后刷新', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-30T00:00:00.000Z'));
    const fetchMock = vi.fn(async () => Response.json({ id: 'detail-cache-test', version: '1.0.0' }));
    vi.stubGlobal('fetch', fetchMock);

    await getSoftwareById('detail-cache-test');
    await getSoftwareById('detail-cache-test');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(60_001);
    await getSoftwareById('detail-cache-test');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('历史版本短期缓存避免详情页与下载弹窗重复请求，并在 TTL 后刷新', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-30T00:00:00.000Z'));
    const fetchMock = vi.fn(async () => Response.json({
      current: '2.0.0',
      versions: [],
      fallback: false,
      homepage: 'https://example.test',
    }));
    vi.stubGlobal('fetch', fetchMock);

    await getSoftwareVersions('versions-cache-test');
    await getSoftwareVersions('versions-cache-test');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(300_001);
    await getSoftwareVersions('versions-cache-test');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
