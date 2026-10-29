import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCatalog } from './api';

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
});
