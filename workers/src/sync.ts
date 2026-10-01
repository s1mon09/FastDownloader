/**
 * 版本同步器
 *
 * 根据软件的 versionSync 配置从官网/GitHub 自动获取最新版本号，
 * 并用 platformUrls 模板生成各平台下载链接，覆盖 originalUrl。
 *
 * 同步结果写入 KV `catalog:synced`（覆盖本地 catalog 的 version/platformUrls/originalUrl）。
 * 同步流程：
 *   1. 读取本地 catalog.json 作为基准
 *   2. 对每个 versionSync.type !== 'static' 的软件调用对应 fetcher
 *   3. 用新版本号替换 platformUrls 模板中的变量，得到各平台 URL
 *   4. 同时更新 originalUrl 为 windows 平台 URL（向后兼容）
 *   5. 写入 lastSyncedAt
 *   6. 结果写入 KV `catalog:synced:v1`，TTL 25 小时（略大于同步周期）
 */
import type { Env, SoftwareEntry, PlatformUrls, VersionSync } from './types';

/** KV key：同步后的目录（覆盖本地 catalog） */
const SYNCED_CATALOG_KEY = 'catalog:synced:v1';
/** 同步目录 TTL：25 小时（略大于每日 cron 周期，确保下次同步前一直有效） */
const SYNCED_CATALOG_TTL = 25 * 3600;
/** 单个 fetcher 超时：10 秒 */
const FETCHER_TIMEOUT_MS = 10000;
/** GitHub API 基础 URL */
const GITHUB_API = 'https://api.github.com';

/** GitHub Release API 响应（仅关注用到的字段） */
interface GitHubRelease {
  tag_name: string;
  assets?: Array<{ name: string; browser_download_url: string }>;
}

/** 同步结果 */
export interface SyncResult {
  /** 软件 id */
  id: string;
  /** 是否成功 */
  ok: boolean;
  /** 旧版本号 */
  oldVersion?: string;
  /** 新版本号（成功时） */
  newVersion?: string;
  /** 错误信息（失败时） */
  error?: string;
}

/** 批量同步结果 */
export interface SyncBatchResult {
  /** 同步时间（ISO 字符串） */
  syncedAt: string;
  /** 成功数量 */
  success: number;
  /** 失败数量 */
  failed: number;
  /** 跳过数量（type=static） */
  skipped: number;
  /** 各软件同步详情 */
  results: SyncResult[];
}

/**
 * 带超时的 fetch
 */
async function fetchWithTimeout(url: string, env: Env, timeoutMs = FETCHER_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {
      'User-Agent': 'MirrorDownloadStation/1.0 (https://github.com/mirror-download-station)',
      'Accept': 'application/vnd.github+json',
    };
    // 注入 GitHub Token 提升速率限制（匿名 60/h → 授权 5000/h）
    if (env.GITHUB_TOKEN) {
      headers['Authorization'] = `Bearer ${env.GITHUB_TOKEN}`;
    }
    const resp = await fetch(url, { signal: controller.signal, headers });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} for ${url}`);
    }
    return resp;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * 去除版本号前缀 v/V
 */
function stripV(version: string): string {
  return version.replace(/^v/i, '');
}

/**
 * 替换 URL 模板中的变量占位符
 *   {version}       原始版本号
 *   {version_no_v}  去除 v 前缀
 *   {version_v}     带 v 前缀
 *   {version_no_v_dot} 去除 v 前缀且去除点（如 26.02 → 2602）
 */
export function replaceVars(template: string, version: string): string {
  const noV = stripV(version);
  const withV = version.startsWith('v') ? version : `v${version}`;
  const noDot = noV.replace(/\./g, '');
  return template
    .replaceAll('{version_no_v_dot}', noDot)
    .replaceAll('{version_no_v}', noV)
    .replaceAll('{version_v}', withV)
    .replaceAll('{version}', version);
}

/**
 * 按点分路径从对象中取值
 * 例如 getByPath({a:{b:1}}, 'a.b') → 1
 */
function getByPath(obj: unknown, path: string): unknown {
  if (!path) return undefined;
  const parts = path.split('.');
  let cur: unknown = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    // 数组索引：纯数字字符串
    if (/^\d+$/.test(p) && Array.isArray(cur)) {
      cur = (cur as unknown[])[Number(p)];
    } else {
      cur = (cur as Record<string, unknown>)[p];
    }
  }
  return cur;
}

/**
 * 按 assetMatch 规则从 release.assets 中匹配各平台下载文件 URL。
 *
 * 每个平台用一个正则匹配 asset 名称（如 openjdk 的
 * `^OpenJDK25U-jdk_x64_windows_hotspot_.*\.zip$`），命中即取其
 * browser_download_url。正则非法或无匹配时该平台留空，由调用方回退模板。
 */
export function matchAssetUrls(
  assets: Array<{ name: string; browser_download_url: string }>,
  assetMatch: { windows?: string; macos?: string; linux?: string },
): Record<string, string> {
  const urls: Record<string, string> = {};
  for (const plat of ['windows', 'macos', 'linux'] as const) {
    const pattern = assetMatch[plat];
    if (!pattern) continue;
    let re: RegExp;
    try {
      re = new RegExp(pattern);
    } catch {
      continue;
    }
    const hit = assets.find((a) => re.test(a.name));
    if (hit) urls[plat] = hit.browser_download_url;
  }
  return urls;
}

/**
 * GitHub Releases fetcher
 *
 * 调用 GET /repos/{repo}/releases/latest，解析 tag_name 作为版本号。
 * 若配置了 assetMatch，则从 assets 中匹配各平台文件 URL；
 * 否则使用 platformUrls 模板 + {version} 替换。
 */
async function fetchGitHubLatest(
  repo: string,
  env: Env,
  assetMatch?: VersionSync['assetMatch'],
): Promise<{ version: string; assetUrls?: Record<string, string> }> {
  const resp = await fetchWithTimeout(`${GITHUB_API}/repos/${repo}/releases/latest`, env);
  const data = (await resp.json()) as GitHubRelease;
  if (!data.tag_name) {
    throw new Error('GitHub release missing tag_name');
  }
  const assetUrls = assetMatch ? matchAssetUrls(data.assets ?? [], assetMatch) : undefined;
  return { version: data.tag_name, assetUrls };
}

/**
 * JSON API fetcher
 *
 * 调用任意 JSON API，按 jsonPath.version 提取版本号。
 */
async function fetchJsonApi(url: string, versionPath: string, env: Env): Promise<string> {
  const resp = await fetchWithTimeout(url, env);
  const data = await resp.json();
  const version = getByPath(data, versionPath);
  if (typeof version !== 'string') {
    throw new Error(`Version path "${versionPath}" did not resolve to string`);
  }
  return version;
}

/**
 * 同步单个软件
 *
 * 流程：
 *   1. type=static → 跳过，返回 skipped
 *   2. type=github-releases → 调用 GitHub API
 *   3. type=json-api → 调用 JSON API
 *   4. 用新版本号替换 platformUrls 模板变量
 *   5. 更新 entry.version / platformUrls / originalUrl / lastSyncedAt
 */
async function syncOne(entry: SoftwareEntry, env: Env): Promise<SyncResult> {
  const sync: VersionSync | undefined = entry.versionSync;
  if (!sync || sync.type === 'static') {
    return { id: entry.id, ok: true, skipped: true } as SyncResult & { skipped: true };
  }

  const oldVersion = entry.version;
  try {
    let newVersion: string;
    let assetUrls: Record<string, string> | undefined;

    if (sync.type === 'github-releases' && sync.repo) {
      const result = await fetchGitHubLatest(sync.repo, env, sync.assetMatch);
      newVersion = result.version;
      assetUrls = result.assetUrls;
    } else if (sync.type === 'json-api' && sync.url && sync.jsonPath?.version) {
      newVersion = await fetchJsonApi(sync.url, sync.jsonPath.version, env);
    } else {
      throw new Error(`Invalid versionSync config for ${entry.id}`);
    }

    // 版本号归一化：保留原始 tag（可能含 v 前缀），但在 URL 模板中按需替换
    // 对于 id 含版本号的软件（如 python-3.14.6），不更新 id（保持稳定）
    entry.version = newVersion;

    // 解析各平台下载 URL：
    //   1. assetUrls[plat]（assetMatch 命中的精确文件，优先级最高）
    //   2. platformUrls[plat] 模板 + 新版本号变量替换
    // 注意：即使 entry.platformUrls 缺失，只要 assetMatch 命中也会填充。
    const resolved: PlatformUrls = { ...(entry.platformUrls ?? {}) };
    for (const plat of ['windows', 'macos', 'linux'] as const) {
      const fromAsset = assetUrls?.[plat];
      if (fromAsset) {
        resolved[plat] = fromAsset;
        continue;
      }
      const tpl = entry.platformUrls?.[plat];
      if (tpl) {
        resolved[plat] = replaceVars(tpl, newVersion);
      }
    }
    if (Object.keys(resolved).length > 0) {
      entry.platformUrls = resolved;
      // 向后兼容：originalUrl 同步为 windows 平台 URL
      if (resolved.windows) {
        entry.originalUrl = resolved.windows;
      }
    }

    // 清空 sha256：版本号变更后旧哈希不再有效，保留会误导客户端校验失败。
    // 若需要校验，应由 fetcher 重新拉取新版本的校验和（当前未实现）。
    entry.sha256 = '';

    entry.lastSyncedAt = new Date().toISOString();
    return { id: entry.id, ok: true, oldVersion, newVersion };
  } catch (e) {
    return {
      id: entry.id,
      ok: false,
      oldVersion,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

/**
 * 获取同步后的目录（优先 KV 缓存，回退本地 catalog）
 *
 * 与 catalog.ts 的 getCatalog 配合：
 *   - catalog.ts 调用此函数获取最新目录
 *   - 若 KV 中无同步结果，使用本地 catalog.json（版本号可能过期但可用）
 */
export async function getSyncedCatalog(env: Env, localCatalog: SoftwareEntry[]): Promise<SoftwareEntry[]> {
  const cached = await env.CATALOG_CACHE.get<SoftwareEntry[]>(SYNCED_CATALOG_KEY, 'json');
  if (cached && Array.isArray(cached)) {
    return cached;
  }
  return localCatalog;
}

/**
 * 批量同步所有可同步软件
 *
 * 用于 /api/sync 路由与 cron 触发器。
 * 并发度限制为 5（避免 GitHub API 速率限制）。
 *
 * @param localCatalog 本地 catalog 作为基准
 * @param env Worker 环境
 * @returns 同步结果 + 更新后的 catalog
 */
export async function syncAll(
  localCatalog: SoftwareEntry[],
  env: Env,
): Promise<{ result: SyncBatchResult; catalog: SoftwareEntry[] }> {
  // 深拷贝本地 catalog 作为工作副本
  const workCatalog: SoftwareEntry[] = JSON.parse(JSON.stringify(localCatalog));

  const results: SyncResult[] = [];
  // 分批并发（每批 5 个）避免 GitHub API 速率限制
  const CONCURRENCY = 5;
  for (let i = 0; i < workCatalog.length; i += CONCURRENCY) {
    const batch = workCatalog.slice(i, i + CONCURRENCY);
    const batchResults = await Promise.all(batch.map((entry) => syncOne(entry, env)));
    for (const r of batchResults) {
      // skipped 字段未在 SyncResult 类型中声明，这里通过 in 判断
      if ('skipped' in r) {
        // 跳过的软件保持原状
      } else {
        results.push(r);
      }
    }
  }

  const success = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok).length;
  const skipped = workCatalog.length - results.length;

  const batchResult: SyncBatchResult = {
    syncedAt: new Date().toISOString(),
    success,
    failed,
    skipped,
    results,
  };

  // 写入 KV 缓存（即使部分失败也写入，成功的部分仍有价值）
  try {
    await env.CATALOG_CACHE.put(SYNCED_CATALOG_KEY, JSON.stringify(workCatalog), {
      expirationTtl: SYNCED_CATALOG_TTL,
    });
  } catch {
    // KV 写入失败不影响响应
  }

  return { result: batchResult, catalog: workCatalog };
}

/** 同步单个软件并更新 KV 缓存（用于 /api/sync/:id） */
export async function syncSingle(
  softwareId: string,
  localCatalog: SoftwareEntry[],
  env: Env,
): Promise<{ result: SyncResult; catalog: SoftwareEntry[] } | null> {
  // 优先从 KV 同步缓存读取工作副本（保留其他软件的上次同步结果）
  const cached = await env.CATALOG_CACHE.get<SoftwareEntry[]>(SYNCED_CATALOG_KEY, 'json');
  const workCatalog: SoftwareEntry[] = cached && Array.isArray(cached)
    ? JSON.parse(JSON.stringify(cached))
    : JSON.parse(JSON.stringify(localCatalog));

  const idx = workCatalog.findIndex((e) => e.id === softwareId);
  if (idx === -1) return null;

  const result = await syncOne(workCatalog[idx], env);

  if (result.ok) {
    try {
      await env.CATALOG_CACHE.put(SYNCED_CATALOG_KEY, JSON.stringify(workCatalog), {
        expirationTtl: SYNCED_CATALOG_TTL,
      });
    } catch {
      // ignore
    }
  }

  return { result, catalog: workCatalog };
}
