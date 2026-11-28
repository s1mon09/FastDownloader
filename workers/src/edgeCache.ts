/**
 * 边缘缓存读写（Cache API）与 KV 回退
 *
 * Cloudflare KV 免费版每日仅 1000 次写入，而「下载源探测结果」「历史版本列表」
 * 这类短周期缓存按软件/平台/版本分键，写入量会随访问量线性增长，容易挤占配额。
 * Cache API 写入不计入 KV 配额（按机房隔离），适合这类可重建的派生数据：
 *   - 生产环境优先使用 `caches.default`；
 *   - 本地测试 / 未启用 Cache API 时回退 KV，保持既有行为与测试可验证性。
 */
import type { Env } from './types';

const EDGE_ORIGIN = 'https://edge-cache.internal';

/** Cache API 是否可用（Workers 运行时提供 caches.default） */
export function edgeCacheAvailable(): boolean {
  return typeof caches !== 'undefined' && Boolean(caches.default);
}

function edgeRequest(key: string): Request {
  return new Request(`${EDGE_ORIGIN}/${encodeURIComponent(key)}`);
}

/** 读取缓存 JSON；未命中或异常返回 null */
export async function cachedJsonGet<T>(key: string, env: Env): Promise<T | null> {
  if (edgeCacheAvailable()) {
    try {
      const hit = await caches.default.match(edgeRequest(key));
      if (!hit) return null;
      return (await hit.json()) as T;
    } catch {
      return null;
    }
  }
  try {
    return await env.CATALOG_CACHE.get<T>(key, 'json');
  } catch {
    return null;
  }
}

/** 写入缓存 JSON；失败静默忽略 */
export async function cachedJsonPut(
  key: string,
  value: unknown,
  ttlSeconds: number,
  env: Env,
): Promise<void> {
  if (edgeCacheAvailable()) {
    try {
      await caches.default.put(
        edgeRequest(key),
        new Response(JSON.stringify(value), {
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': `public, max-age=${ttlSeconds}`,
          },
        }),
      );
    } catch {
      // Cache API 写入失败不影响本次结果
    }
    return;
  }
  try {
    await env.CATALOG_CACHE.put(key, JSON.stringify(value), { expirationTtl: ttlSeconds });
  } catch {
    // KV 写入失败不影响本次结果
  }
}
