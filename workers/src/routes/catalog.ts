import { Hono } from 'hono';
import type { Env, SoftwareEntry, ErrorResponse, VersionInfo, VersionsResponse } from '../types';
import { softwareSlug } from '../../../shared/constants';
import { scoreEntry } from '../../../shared/search';
import localCatalog from '../data/catalog.json';
import { getSyncedCatalog, getSyncedSoftware, normalizeVersion, getSyncFailures } from '../sync';
import { buildVersionEvidence } from '../versionEvidence';
import { getReportsForDisplay, reportHideThreshold, isReportActive } from '../reportStore';
import { isGitHubLimited, noteGitHubResponse } from '../githubLimit';
import { createWeakEtag, matchesEtag } from '../httpCache';

/**
 * 目录路由
 *
 * 挂载于 `/api/catalog`：
 * - GET /              获取软件目录列表（支持 ?category= 与 ?q= 过滤）
 * - GET /:id           获取指定软件详情
 * - GET /:id/versions  获取指定软件的历史版本列表
 *
 * 数据获取优先级：
 *   1. KV 缓存 `catalog:full`（命中即用）
 *   2. env.UPSTREAM_API 非空时调用上游（5s 超时），失败回退本地
 *   3. env.UPSTREAM_API 为空时直接使用本地 ./data/catalog.json
 *   结果写入 KV，TTL 1 小时。
 */
const catalog = new Hono<{ Bindings: Env }>();

const CACHE_KEY = 'catalog:full:v6';
const CACHE_TTL = 3600; // 1 小时
const UPSTREAM_TIMEOUT_MS = 5000; // 5 秒
const VERSIONS_TIMEOUT_MS = 8000; // 8 秒
const VERSIONS_MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const VERSIONS_CACHE_TTL = 86400; // 24 小时
const VERSIONS_CACHE_CONTROL = 'public, max-age=3600, stale-while-revalidate=86400';
const VERSIONS_MAX = 10;
/** 目录列表/详情的边缘缓存：5 分钟。目录为静态数据，边缘缓存可减少 Worker 调用与 KV 读取。 */
const CATALOG_CACHE_CONTROL = 'public, max-age=300, stale-while-revalidate=600';

/**
 * 从上游 API 拉取目录，带 5 秒超时。
 * 返回 null 表示拉取失败，调用方应回退到本地目录。
 */
async function fetchUpstream(url: string): Promise<SoftwareEntry[] | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) {
      return null;
    }
    const data = await resp.json();
    if (!Array.isArray(data)) {
      return null;
    }
    return data as SoftwareEntry[];
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * 获取完整目录（带缓存）。
 * 优先级：
 *   1. SYNC_STORE 按条目同步快照（无 DO 时回退 KV `catalog:synced:v2`，含官网最新版本）
 *   2. KV 目录缓存 `catalog:full:v6`（向后兼容）
 *   3. UPSTREAM_API（若配置）
 *   4. 本地 catalog.json
 */
export async function getCatalog(env: Env): Promise<SoftwareEntry[]> {
  // 1. 优先使用同步后的目录（含官网最新版本号与多平台 URL）
  const synced = await getSyncedCatalog(env, localCatalog as SoftwareEntry[]);
  if (synced && synced.length > 0) {
    return synced;
  }

  // 2. 未配置上游时直接使用本地目录：本地 catalog.json 已随 Worker 打包，
  //    再写入 KV 只会白白消耗每日写入额度（免费版仅 1000 次/日）。
  if (!env.UPSTREAM_API) {
    return localCatalog as SoftwareEntry[];
  }

  // 3. 旧版上游目录缓存（仅配置 UPSTREAM_API 时需要）
  const cached = await env.CATALOG_CACHE.get<SoftwareEntry[]>(CACHE_KEY, 'json');
  if (cached) {
    return cached;
  }

  // 4. 上游拉取失败时回退本地目录
  const upstream = await fetchUpstream(env.UPSTREAM_API);
  const entries = upstream ?? (localCatalog as SoftwareEntry[]);
  // 5. 写入 KV 缓存（TTL 1 小时）
  try {
    await env.CATALOG_CACHE.put(CACHE_KEY, JSON.stringify(entries), {
      expirationTtl: CACHE_TTL,
    });
  } catch {
    // KV 写入失败不影响响应
  }

  return entries;
}

/**
 * 为目录条目注入失效上报状态。
 *
 * 读取聚合上报数据（单 key `reports:v1`），对累计达阈值（默认 5）且仍在
 * 有效期（默认 14 天）内的软件标记 `unavailable: true`，并附上
 * `reportCount` 供前端展示上报次数。过期上报不再压住软件，便于自动恢复。
 * 用 hasOwnProperty 读取计数，避免 `__proto__` / `constructor` 等原型链键被误判。
 */
export async function withReportStatus(env: Env, entries: SoftwareEntry[]): Promise<SoftwareEntry[]> {
  const reports = await getReportsForDisplay(env);
  const threshold = reportHideThreshold(env);
  return entries.map((e) => {
    const syncType = e.versionSync?.type ?? 'static';
    const rec = Object.prototype.hasOwnProperty.call(reports.software, e.id)
      ? reports.software[e.id]
      : undefined;
    if (!rec || !rec.count) return { ...e, syncType };
    return {
      ...e,
      syncType,
      reportCount: rec.count,
      // 目录里的静态标记（上游无直连安装包）必须保留：
      // 若仅按上报数重算，1~4 条上报就会把已标记的条目「复活」成可用。
      unavailable:
        Boolean(e.unavailable) || (rec.count >= threshold && isReportActive(env, rec)),
    };
  });
}

/**
 * 列表响应裁剪。
 *
 * platformUrls / urlTemplates / versionSync / architectureUrls 只服务两处：
 * 同步器（服务端内部）与下载弹窗（打开单个软件时）。列表接口一次性下发 248 条，
 * 这四项合计约 156 KB，占整个响应的 55%，而卡片渲染完全不读。
 *
 * 因此列表只保留卡片字段，下载所需模板改由 `GET /api/catalog/:id` 按需提供
 * （前端在打开弹窗时补齐，见 DownloadDialog）。同步器读取的是 KV/本地目录，
 * 不经过本函数，不受影响。
 */
export function toListEntry(entry: SoftwareEntry): SoftwareEntry {
  const trimmed: SoftwareEntry = { ...entry };
  delete trimmed.platformUrls;
  delete trimmed.urlTemplates;
  delete trimmed.versionSync;
  delete trimmed.architectureUrls;
  return trimmed;
}

/**
 * 列表内容签名：只取会影响卡片展示与交互的字段。
 *
 * ETag 用它推导，避免为 120 KB 的响应体做一次完整序列化哈希；
 * 描述文案这类不改变版本的事实变更不参与签名，可以让 304 命中得更久。
 */
export function listSignature(entries: SoftwareEntry[]): string {
  return entries
    .map((e) => [
      e.id,
      e.version,
      e.syncType ?? '',
      e.lastSyncedAt ?? '',
      e.reportCount ?? 0,
      e.unavailable ? 1 : 0,
      e.size,
      e.sha256 ?? '',
      e.platforms.join('/'),
      e.category,
    ].join(':'))
    .join('|');
}

/**
 * GET /api/catalog
 *
 * 查询参数：
 * - category: 按类别过滤（精确匹配）
 * - q:        关键词搜索，支持空格分隔多关键词（AND 语义），
 *             匹配 name / id / category（含中文类别标签）/ vendor / platforms / description 与别名表；
 *             排序权重与前端共用 shared/search，name 命中优先于仅命中 description
 */
catalog.get('/', async (c) => {
  const category = c.req.query('category');
  const q = c.req.query('q');

  let entries = await getCatalog(c.env);

  // 家族成员（hidden）不进入列表；仅经家族父条目 / 直链访问。
  // 置于 category/q 过滤之前，使分类筛选与搜索同样排除hidden成员。
  entries = entries.filter((e) => !e.hidden);

  if (category) {
    entries = entries.filter((e) => e.category === category);
  }
  if (q && q.trim()) {
    // 打分与前端共用 shared/search（字段权重一致），AND 语义与整体别名优先的行为
    // 也与 Web 端完全对齐；同分保持 catalog 原序（稳定排序）。
    const indexed = entries
      .map((e, i) => ({ e, i, s: scoreEntry(e, q) }))
      .filter((x) => x.s >= 0);
    indexed.sort((a, b) => a.s - b.s || a.i - b.i);
    entries = indexed.map((x) => x.e);
  }

  const withStatus = await withReportStatus(c.env, entries);
  const list = withStatus.map(toListEntry);

  // 协商缓存：目录 5 分钟后浏览器会回源校验，内容未变时只回 304（约 200 字节），
  // 不必重新下载 120+ KB 的 JSON。ETag 只用影响列表展示的字段生成，
  // 描述文本微调之类的同版本变更不影响命中。
  const etag = createWeakEtag([category ?? null, q ?? null, listSignature(list)]);
  c.header('Cache-Control', CATALOG_CACHE_CONTROL);
  c.header('ETag', etag);
  if (matchesEtag(c.req.header('If-None-Match'), etag)) return c.body(null, 304);

  return c.json(list);
});

/**
 * GET /api/catalog/:id
 *
 * 返回单个软件详情，未找到返回 404。
 */
catalog.get('/:id', async (c) => {
  const id = c.req.param('id');
  const entry = await getSyncedSoftware(c.env, localCatalog as SoftwareEntry[], id);

  if (!entry) {
    return c.json(
      { error: 'not_found', message: `软件不存在: ${id}` } satisfies ErrorResponse,
      404,
    );
  }

  // 家族父条目：按 members 顺序展开成员条目，供前端版本选择器直接渲染。
  // 成员虽 hidden（不在网格中），但需在此完整返回其版本/平台/厂商等信息。
  let payload: SoftwareEntry = entry;
  if (entry.family && entry.members?.length) {
    const entries = await getCatalog(c.env);
    const byId = new Map(entries.map((e) => [e.id, e]));
    const memberEntries = entry.members
      .map((memberId) => byId.get(memberId))
      .filter((m): m is SoftwareEntry => Boolean(m));
    payload = { ...entry, memberEntries };
  }

  c.header('Cache-Control', CATALOG_CACHE_CONTROL);
  const [withStatus] = await withReportStatus(c.env, [payload]);
  // 详情页附带版本新鲜度证据：说明「当前版本是否可视为最新」以及依据
  const failures = await getSyncFailures(c.env);
  const versionEvidence = buildVersionEvidence(payload, failures[payload.id]);
  return c.json({ ...withStatus, versionEvidence });
});

/**
 * 带超时的 fetch（用于历史版本抓取）。
 * 非 2xx 响应或网络错误时抛出，交由路由层 catch 后标记 fallback。
 */
async function fetchTextWithTimeout(
  url: string,
  timeoutMs = VERSIONS_TIMEOUT_MS,
  env?: Env,
): Promise<string> {
  const isGitHub = url.startsWith('https://api.github.com');
  // 配额已耗尽：直接失败，让调用方立刻走 Atom 发布流，不再发起注定 403 的请求
  if (isGitHub && isGitHubLimited()) {
    throw new Error('GitHub API rate limit active');
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {
      'User-Agent': 'MirrorDownloadStation/1.0 (https://github.com/mirror-download-station)',
    };
    // GitHub API 需专用 Accept；注入 Token 可把匿名 60/h 提升到 5000/h，
    // 否则共享出口 IP 极易被限流，导致历史版本时有时无。
    if (isGitHub) {
      headers['Accept'] = 'application/vnd.github+json';
      if (env?.GITHUB_TOKEN) headers['Authorization'] = `Bearer ${env.GITHUB_TOKEN}`;
    }
    const resp = await fetch(url, { signal: controller.signal, headers });
    if (isGitHub) noteGitHubResponse(resp);
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} for ${url}`);
    }
    if (!resp.body) return '';

    const reader = resp.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > VERSIONS_MAX_RESPONSE_BYTES) {
          void reader.cancel().catch(() => {});
          throw new Error(`Response too large for ${url}`);
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder().decode(bytes);
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = VERSIONS_TIMEOUT_MS,
  env?: Env,
): Promise<T> {
  return JSON.parse(await fetchTextWithTimeout(url, timeoutMs, env)) as T;
}

/**
 * 去除前缀 v/V（用于 Node.js 版本号归一化比较）。
 */
function stripV(version: string): string {
  return version.replace(/^v/i, '');
}

/**
 * 按软件类型与版本号生成镜像站下载 URL。
 *
 * 仅对有明确镜像规则的软件（Python / Node.js / Go / Rust）返回有效 URL，
 * 其他软件（VSCode / OpenJDK / Chrome 等）返回空对象，前端回退为官方下载。
 */
function buildMirrorUrls(
  softwareName: string,
  version: string,
): { huawei?: string; nju?: string } {
  const v = stripV(version).trim();
  switch (softwareName) {
    case 'Python': {
      const file = `python-${v}-amd64.exe`;
      return {
        huawei: `https://mirrors.huaweicloud.com/python/${v}/${file}`,
        nju: `https://mirror.nju.edu.cn/python/${v}/${file}`,
      };
    }
    case 'Node.js': {
      // Node.js 版本号在镜像站保留 v 前缀
      const vTag = `v${v}`;
      const file = `node-${vTag}-x64.msi`;
      return {
        huawei: `https://mirrors.huaweicloud.com/nodejs/${vTag}/${file}`,
        nju: `https://mirror.nju.edu.cn/nodejs-release/${vTag}/${file}`,
      };
    }
    case 'Go': {
      const goVer = v.startsWith('go') ? v : `go${v}`;
      const file = `${goVer}.windows-amd64.msi`;
      return {
        huawei: `https://mirrors.huaweicloud.com/golang/${file}`,
      };
    }
    case 'Rust': {
      return {
        huawei: `https://mirrors.huaweicloud.com/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe`,
      };
    }
    default:
      return {};
  }
}

/** 语义化版本号（X.Y.Z 三段式）降序比较 */
function compareVersionDesc(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const diff = (pb[i] || 0) - (pa[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Python 历史版本
 *
 * 数据源（优先）：https://www.python.org/api/v2/downloads/release/?is_published=true
 * 响应为数组，每项含 `name`（如 "Python 3.14.6"）、`release_date`（ISO8601）与
 * `pre_release`（是否预发布）。名称正则只接受 `Python X.Y.Z` 三段式并排除
 * `pre_release`，既能拿到每个版本的发布日期，也避免把 3.16.0a1 这类预发布当正式版。
 *
 * 兜底：python.org API 对 Cloudflare Workers 历史上不稳定，失败时退回华为云镜像的
 * 目录列表（HTML 解析版本目录名）。镜像目录名不含 a1/b1/rc 后缀（`3.16.0/` 实际就是
 * 3.16.0a1 的目录），故额外用「低于当前正式版」过滤，避免对外给出 404 的安装包链接；
 * 目录 mtime 并非发布日，故兜底路径不填充 date。
 */
async function fetchPythonVersions(currentVersion: string): Promise<VersionInfo[]> {
  try {
    const data = await fetchJsonWithTimeout<Array<{
      name?: string;
      release_date?: string;
      pre_release?: boolean;
    }>>('https://www.python.org/api/v2/downloads/release/?is_published=true');
    if (Array.isArray(data)) {
      const seen = new Set<string>();
      const released: { version: string; date?: string }[] = [];
      for (const item of data) {
        if (item.pre_release === true || typeof item.name !== 'string') continue;
        const match = /^Python (\d+\.\d+\.\d+)$/.exec(item.name);
        if (!match) continue;
        const version = match[1];
        if (version === currentVersion || seen.has(version)) continue;
        seen.add(version);
        released.push({ version, date: item.release_date });
      }
      if (released.length > 0) {
        released.sort((a, b) => compareVersionDesc(a.version, b.version));
        return released.slice(0, VERSIONS_MAX).map((v) => ({
          version: v.version,
          date: v.date,
          url: `https://www.python.org/ftp/python/${v.version}/python-${v.version}-amd64.exe`,
        }));
      }
    }
  } catch {
    // 忽略：退回镜像目录列表
  }
  return fetchPythonVersionsFromMirror(currentVersion);
}

/** Python 历史版本兜底：华为云镜像目录列表（HTML 解析） */
async function fetchPythonVersionsFromMirror(currentVersion: string): Promise<VersionInfo[]> {
  const html = await fetchTextWithTimeout('https://mirrors.huaweicloud.com/python/');
  // 匹配目录链接，支持相对(href="3.12.0/")和绝对(href="https://.../python/3.12.0/")URL
  const versionRegex = /href="[^"]*?(\d+\.\d+\.\d+)\/"/g;
  const versions: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = versionRegex.exec(html)) !== null) {
    versions.push(match[1]);
  }
  if (versions.length === 0) return [];
  const hasCurrent = /^\d+\.\d+\.\d+$/.test(currentVersion);
  return versions
    .filter((v) => v !== currentVersion && (!hasCurrent || compareVersionDesc(v, currentVersion) > 0))
    .sort(compareVersionDesc)
    .slice(0, VERSIONS_MAX)
    .map((v) => ({
      version: v,
      url: `https://www.python.org/ftp/python/${v}/python-${v}-amd64.exe`,
    }));
}

/**
 * Node.js 历史版本
 *
 * 数据源：https://nodejs.org/dist/index.json
 * 响应为数组，每项含 `version`（带 v 前缀，如 "v20.10.0"）与 `date`。
 */
async function fetchNodeVersions(currentVersion: string): Promise<VersionInfo[]> {
  const data = await fetchJsonWithTimeout<Array<{ version: string; date?: string }>>(
    'https://nodejs.org/dist/index.json',
  );
  if (!Array.isArray(data)) return [];
  const current = stripV(currentVersion);
  return data
    .filter((item) => item.version && stripV(item.version) !== current)
    .slice(0, VERSIONS_MAX)
    .map((item) => ({
      version: item.version,
      date: item.date,
      url: `https://nodejs.org/dist/${item.version}/node-${item.version}-x64.msi`,
    }));
}

/**
 * Go 历史版本
 *
 * 数据源：https://go.dev/dl/?mode=json
 * 响应为 `[{ version, stable, files: [...] }]`，version 形如 "go1.24.4"。
 */
async function fetchGoVersions(currentVersion: string): Promise<VersionInfo[]> {
  const data = await fetchJsonWithTimeout<Array<{
    version: string;
    stable: boolean;
  }>>('https://go.dev/dl/?mode=json');
  if (!Array.isArray(data)) return [];
  const current = currentVersion.replace(/^go/i, '');
  return data
    .filter((item) => {
      if (!item.stable || !item.version) return false;
      return item.version.replace(/^go/i, '') !== current;
    })
    .slice(0, VERSIONS_MAX)
    .map((item) => {
      const ver = item.version.replace(/^go/i, '');
      return {
        version: ver,
        url: `https://go.dev/dl/go${ver}.windows-amd64.msi`,
      };
    });
}

/**
 * 提取 Temurin 版本的核心三段（major.minor.patch）。
 * 用于跨格式比较，例：
 *   "jdk-25.0.4.1+1"     → "25.0.4"
 *   "25.0.4+101.0.LTS"   → "25.0.4"
 * 两者指向同一发布，核心段一致即可判定为"当前版本"。
 */
function temurinCoreVersion(v: string): string {
  const m = v.match(/\d+(?:\.\d+){0,2}/);
  return m ? m[0] : v;
}

/**
 * OpenJDK (Eclipse Temurin) 历史版本
 *
 * 数据源：https://api.adoptium.net/v3/assets/feature_releases/{featureVersion}/ga
 * 注意路径中的 /ga（正式版）不可省略，否则接口返回 404。
 * 从 currentVersion 提取 feature version（如 "25.0.4.1+1" / "jdk-25.0.4.1+1" → 25）。
 */
async function fetchOpenJDKVersions(currentVersion: string): Promise<VersionInfo[]> {
  // 版本号可能是纯 semver 或 GitHub tag（jdk-25.0.4.1+1），用首个数字段作 feature version
  const featureMatch = /(\d+)/.exec(currentVersion);
  if (!featureMatch) return [];
  const featureVersion = featureMatch[1];
  const data = await fetchJsonWithTimeout<Array<{
    version_data?: { semver?: string };
    timestamp?: string;
    binaries?: Array<{
      os?: string;
      architecture?: string;
      package?: { link?: string };
    }>;
  }>>(`https://api.adoptium.net/v3/assets/feature_releases/${featureVersion}/ga?heap_size=normal&image_type=jdk`);
  if (!Array.isArray(data)) return [];
  const current = temurinCoreVersion(currentVersion);
  return data
    .filter((item) => {
      const semver = item.version_data?.semver;
      if (!semver) return false;
      return temurinCoreVersion(semver) !== current;
    })
    .slice(0, VERSIONS_MAX)
    .map((item) => {
      const semver = item.version_data!.semver!;
      // 优先取 Windows x64 直链，缺失时回退到 Temurin 下载页
      const win = (item.binaries ?? []).find(
        (b) => b.os === 'windows' && b.architecture === 'x64',
      );
      return {
        version: semver,
        date: item.timestamp,
        url: win?.package?.link
          || `https://adoptium.net/temurin/releases?version=${encodeURIComponent(semver)}`,
      };
    });
}

/**
 * Visual Studio Code 历史版本
 *
 * 数据源：https://update.code.visualstudio.com/api/releases/stable
 * 响应为版本号字符串数组（如 ["1.95.0", ...]），无日期。
 */
async function fetchVscodeVersions(currentVersion: string): Promise<VersionInfo[]> {
  const data = await fetchJsonWithTimeout<unknown>(
    'https://update.code.visualstudio.com/api/releases/stable',
  );
  if (!Array.isArray(data)) return [];
  return data
    .filter((v) => typeof v === 'string' && v !== currentVersion)
    .slice(0, VERSIONS_MAX)
    .map((v) => ({
      version: v,
      url: `https://update.code.visualstudio.com/${v}/win32-x64/stable`,
    }));
}

/** 软件 name → 历史版本 fetcher 映射。未列出的软件视为无对应 API。 */
const VERSION_FETCHERS: Record<string, (currentVersion: string) => Promise<VersionInfo[]>> = {
  Python: fetchPythonVersions,
  'Node.js': fetchNodeVersions,
  Go: fetchGoVersions,
  OpenJDK: fetchOpenJDKVersions,
  'Visual Studio Code': fetchVscodeVersions,
};

/**
 * 通用 GitHub Releases 历史版本
 *
 * 适用于所有 versionSync.type === 'github-releases' 且配置了 repo 的软件，
 * 无需逐个硬编码 fetcher。核心是复用同步器的 normalizeVersion 规则把 tag
 * 归一化为版本号（v1.61.101 → 1.61.101、bun-v1.4.2 → 1.4.2），
 * 与 entry.version 保持同一「风格」，从而保证前端按版本整串重建 URL 时能正确替换。
 *
 * url 字段：优先用 versionSync.assetMatch 从该 release 的 assets 中匹配出对应
 * 平台文件的直链，匹配不到时回退到 release 页面（该字段仅用于展示/跳转，
 * 实际下载链接由前端按版本重建生成）。
 */
async function fetchGithubReleasesVersions(entry: SoftwareEntry, env: Env): Promise<VersionInfo[]> {
  const repo = entry.versionSync?.repo;
  if (!repo) return [];
  const releases = await fetchJsonWithTimeout<Array<{
    tag_name?: string;
    published_at?: string;
    prerelease?: boolean;
    draft?: boolean;
    assets?: Array<{ name?: string; browser_download_url?: string }>;
  }>>(
    `https://api.github.com/repos/${repo}/releases?per_page=${VERSIONS_MAX * 3}`,
    VERSIONS_TIMEOUT_MS,
    env,
  );
  if (!Array.isArray(releases)) return [];

  // assetMatch 是按「文件名」匹配各平台安装包的正则；这里取首个可用的用于挑 url
  const assetMatch = entry.versionSync?.assetMatch;
  const assetPattern = assetMatch?.windows ?? assetMatch?.macos ?? assetMatch?.linux;
  const assetRe = assetPattern ? new RegExp(assetPattern) : null;

  const seen = new Set<string>();
  const out: VersionInfo[] = [];
  for (const rel of releases) {
    if (!rel.tag_name || rel.draft || rel.prerelease) continue;
    const version = normalizeVersion(rel.tag_name);
    if (!version || version === entry.version || seen.has(version)) continue;
    seen.add(version);
    const asset = assetRe
      ? (rel.assets ?? []).find((a) => a.name && assetRe.test(a.name))
      : undefined;
    out.push({
      version,
      date: rel.published_at,
      url: asset?.browser_download_url
        ?? `https://github.com/${repo}/releases/tag/${encodeURIComponent(rel.tag_name)}`,
    });
    if (out.length >= VERSIONS_MAX) break;
  }
  return out;
}

/** 预发布标签后缀（Atom 流不区分正式的预发布标记，只能按常见命名过滤） */
const PRERELEASE_TAG_RE = /[-.](rc|alpha|beta|pre|preview|dev|nightly|canary)\d*$/i;

/**
 * GitHub 官方 Atom 发布流兜底
 *
 * 数据源：https://github.com/{repo}/releases.atom
 * 这是 GitHub 的静态订阅源，**不消耗 API 速率配额**，因此可在匿名配额
 * （60/h，Cloudflare 出口 IP 共享）被限流时继续提供历史版本。
 * 代价是条目不含 assets 直链、也不区分预发布，故按常见标签后缀过滤预发布。
 */
async function fetchGithubReleasesAtom(entry: SoftwareEntry, env: Env): Promise<VersionInfo[]> {
  const repo = entry.versionSync?.repo;
  if (!repo) return [];
  const xml = await fetchTextWithTimeout(
    `https://github.com/${repo}/releases.atom`,
    VERSIONS_TIMEOUT_MS,
    env,
  );
  const out: VersionInfo[] = [];
  const seen = new Set<string>();
  // 每个 <entry> 一个发布，从 <link ... href=".../releases/tag/XXX"> 提取 tag
  for (const block of xml.split('<entry>').slice(1)) {
    const link = block.match(/href="([^"]*\/releases\/tag\/[^"]+)"/);
    if (!link) continue;
    const rawTag = decodeURIComponent(link[1].split('/releases/tag/')[1] ?? '');
    if (!rawTag || PRERELEASE_TAG_RE.test(rawTag)) continue;
    const version = normalizeVersion(rawTag);
    if (!version || version === entry.version || seen.has(version)) continue;
    seen.add(version);
    const updated = block.match(/<updated>([^<]+)<\/updated>/);
    out.push({
      version,
      date: updated?.[1],
      url: `https://github.com/${repo}/releases/tag/${encodeURIComponent(rawTag)}`,
    });
    if (out.length >= VERSIONS_MAX) break;
  }
  return out;
}

/**
 * GET /api/catalog/:id/versions
 *
 * 返回指定软件的历史版本列表：
 * - software 不存在 → 404
 * - 命中 KV `versions:{id}` → 直接返回
 * - 版本来源：优先按 software.name 匹配专用 fetcher；否则对
 *   versionSync.type === 'github-releases' 的软件走通用 GitHub Releases fetcher
 * - 显式关闭历史版本（historicalVersions === false）或两种来源都不适用时，
 *   返回空 versions + fallback:false
 * - fetcher 抛错时返回空 versions + fallback:true（且不写缓存）
 * - 成功时写入 KV `versions:{id}`，TTL 24 小时
 */
catalog.get('/:id/versions', async (c) => {
  const id = c.req.param('id');
  const entry = await getSyncedSoftware(c.env, localCatalog as SoftwareEntry[], id);

  if (!entry) {
    return c.json(
      { error: 'not_found', message: `软件不存在: ${id}` } satisfies ErrorResponse,
      404,
    );
  }

  // v8：缓存键包含当前版本，发版后不再复用旧 current 的历史列表。
  const cacheKey = `versions:v8:${encodeURIComponent(entry.id)}:${encodeURIComponent(entry.version)}`;

  // 1. KV 缓存命中
  let cached: VersionsResponse | null = null;
  try {
    cached = await c.env.CATALOG_CACHE.get<VersionsResponse>(cacheKey, 'json');
  } catch (error) {
    console.warn(
      `[catalog] history cache unavailable for ${id}; refreshing from source`,
      error instanceof Error ? error.message : String(error),
    );
  }
  if (cached) {
    c.header('Cache-Control', VERSIONS_CACHE_CONTROL);
    return c.json(cached satisfies VersionsResponse);
  }

  // 2. 选择版本来源：
  //    a. 按软件名精确匹配的专用 fetcher（需要定制解析逻辑的软件）
  //    b. 通用 GitHub Releases fetcher（覆盖所有 github-releases 配置的软件）
  const fetcher = VERSION_FETCHERS[entry.name];
  const useGithub =
    !fetcher && entry.versionSync?.type === 'github-releases' && !!entry.versionSync.repo;
  if (entry.historicalVersions === false || (!fetcher && !useGithub)) {
    const response: VersionsResponse = {
      current: entry.version,
      versions: [],
      fallback: false,
      homepage: entry.homepage,
      syncedAt: entry.lastSyncedAt,
    };
    c.header('Cache-Control', VERSIONS_CACHE_CONTROL);
    return c.json(response satisfies VersionsResponse);
  }

  // 3. 调用 fetcher；失败则 fallback:true（不写缓存）
  let versions: VersionInfo[] = [];
  let fallback = false;
  try {
    if (fetcher) {
      versions = await fetcher(entry.version);
    } else {
      try {
        versions = await fetchGithubReleasesVersions(entry, c.env);
      } catch {
        // GitHub API 匿名配额易被限流：回退到不消耗配额的 Atom 发布流
        versions = await fetchGithubReleasesAtom(entry, c.env);
      }
    }
  } catch {
    fallback = true;
    versions = [];
  }

  // 3.5 为每个版本填充 mirrorUrls（按软件类型与版本号规则映射）
  if (!fallback && versions.length > 0) {
    versions = versions.map((v) => ({
      ...v,
      mirrorUrls: buildMirrorUrls(entry.name, v.version),
    }));
  }

  const response: VersionsResponse = {
    current: entry.version,
    versions,
    fallback,
    homepage: entry.homepage,
    syncedAt: entry.lastSyncedAt,
  };

  // 4. 成功结果写入 KV（失败结果不缓存），写入异常不影响响应
  if (!fallback) {
    try {
      await c.env.CATALOG_CACHE.put(cacheKey, JSON.stringify(response), {
        expirationTtl: VERSIONS_CACHE_TTL,
      });
    } catch {
      // KV 写入失败不影响响应
    }
  }

  // fallback 响应不缓存（避免边缘缓存住失败结果）；成功响应可缓存 1 小时
  c.header('Cache-Control', fallback ? 'no-cache, no-store, must-revalidate' : VERSIONS_CACHE_CONTROL);
  return c.json(response satisfies VersionsResponse);
});

export default catalog;
