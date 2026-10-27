import type { Env, SoftwareEntry } from './types';
import type { UrlPlatform } from '../../shared/constants';

/** 历史版本接口写入 KV 的缓存键前缀（与 routes/catalog.ts 保持一致） */
const VERSIONS_CACHE_PREFIX = 'versions:v7:';

/** GitHub Release 资产直链（标签页等非资产 URL 不在此列） */
const RELEASE_ASSET_RE = /^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/download\//;

/**
 * 取历史版本的权威资产 URL。
 *
 * `resolveVersionedPlatformUrl` 只能按字符串规则重建 GitHub 资产链接，但个别
 * Release 的资产文件名并不等于 tag 的机械变换（如 Temurin 17.0.9+9.1 的资产名
 * 是 `..._17.0.9_9.zip`），重建结果会 404。
 * 历史版本接口已通过上游 API 拿到每个版本的真实资产直链并写入 KV，这里直接复用：
 * 命中则以权威直链为准，未命中/非资产链接时才回退到重建结果。
 */
export async function resolveHistoricalVersionUrl(
  env: Env,
  software: SoftwareEntry,
  platform: UrlPlatform,
  version: string,
  fallback: string | null,
): Promise<string | null> {
  // 历史版本接口目前只采集了 Windows x64 的资产直链
  if (platform !== 'windows') return fallback;
  if (software.versionSync?.type !== 'github-releases') return fallback;
  try {
    const cached = await env.CATALOG_CACHE?.get<{
      versions?: Array<{ version?: string; url?: string }>;
    }>(`${VERSIONS_CACHE_PREFIX}${software.id}`, 'json');
    const match = cached?.versions?.find(
      (item) => item?.version === version && typeof item.url === 'string',
    );
    if (match?.url && RELEASE_ASSET_RE.test(match.url)) return match.url;
  } catch {
    // KV 读取失败时按未命中处理
  }
  return fallback;
}
