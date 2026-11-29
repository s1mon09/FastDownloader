#!/usr/bin/env node
/**
 * 目录健康检查（逐个软件）
 *
 * 目的：回答「每一个软件现在还能不能下载、版本源还能不能读到」，
 * 而不是只看单个 /api/health 聚合指标。
 *
 * 默认检查：
 *   1. workers 与 shared 两份 catalog 是否一致（不一致会导致线上列表与预渲染 SEO 页面版本不同）；
 *   2. 每个条目各平台、各架构下载地址是否可达（HEAD，失败时用 Range GET 兜底）；
 *   3. 自动同步覆盖率（还有多少条目是 static）。
 *
 * 可选 `--sync`：逐个抓取 text / json-api 版本源，对比目录版本是否漂移。
 * 可选 `--github`（需配合 `--sync`）：额外检查 github-releases 条目的最新 tag
 * 与资产名（assetMatch），能发现「版本更新但安装包改名」导致的自动更新静默失效。
 * GitHub API 匿名配额仅 60 次/小时，条目较多时请设置环境变量 `GITHUB_TOKEN`。
 *
 * 用法：
 *   node scripts/check-catalog.mjs
 *   node scripts/check-catalog.mjs --sync
 *   node scripts/check-catalog.mjs --sync --github
 *   $env:GITHUB_TOKEN="ghp_xxx"; node scripts/check-catalog.mjs --sync --github
 *   node scripts/check-catalog.mjs --only=wechat,bandizip,opera-106.0.4998.19
 *   node scripts/check-catalog.mjs --json > report.json
 *
 * 退出码：存在 404/410 等确定性失效链接，或两份 catalog 不一致时返回 1。
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const workerCatalogPath = join(root, 'workers', 'src', 'data', 'catalog.json');
const sharedCatalogPath = join(root, 'shared', 'catalog.json');

const args = new Map();
for (const arg of process.argv.slice(2)) {
  const [key, value = 'true'] = arg.replace(/^--/, '').split('=');
  args.set(key, value);
}
const TIMEOUT = Number(args.get('timeout') ?? 10000);
const CONCURRENCY = Math.max(1, Number(args.get('concurrency') ?? 10));
const CHECK_SYNC = args.has('sync');
const CHECK_GITHUB = args.has('github');
const GITHUB_TOKEN = process.env.GITHUB_TOKEN ?? '';
const JSON_OUT = args.has('json');
const STRICT = args.has('strict');
const ONLY = new Set(
  (args.get('only') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);

const workerCatalog = JSON.parse(readFileSync(workerCatalogPath, 'utf8'));
const sharedCatalog = JSON.parse(readFileSync(sharedCatalogPath, 'utf8'));
const catalog = Array.isArray(workerCatalog) ? workerCatalog : [];

const { replaceVars } = await import(pathToFileURL(join(root, 'shared', 'constants.ts')).href);
const PLATFORMS = ['windows', 'macos', 'linux'];

/** 受控并发：避免上百个请求同时发出被上游风控 */
async function mapLimit(list, limit, fn) {
  const results = new Array(list.length);
  let next = 0;
  async function worker() {
    while (next < list.length) {
      const index = next++;
      results[index] = await fn(list[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
  return results;
}

/**
 * 硬超时兜底：个别主机的 TLS/响应体可能不响应 AbortSignal，导致 fetch 永久挂起。
 * 这里与 fetch 自身的 AbortController 双重保险，超时直接返回兜底值，保证整批检查能结束。
 */
function withHardTimeout(promise, ms, fallback) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
    // 已完成的请求不应阻止进程退出
    timer.unref?.();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * 探测单个 URL。
 *
 * HEAD 最省流量，但部分 CDN/WAF 会拒绝 HEAD（403/405/501）甚至直接断开；
 * 这类情况用 `Range: bytes=0-0` 的 GET 再试一次，拿到响应头后立即取消响应体。
 * 只有 404/410/400 这类确定性状态才算 broken，超时/5xx/403 记为 unknown，
 * 避免把上游风控误报成失效链接。
 */
async function probe(url) {
  async function request(method) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT);
    try {
      const resp = await fetch(url, {
        method,
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent': 'MirrorDownloadStation-CatalogCheck/1.0',
          ...(method === 'GET' ? { Range: 'bytes=0-0' } : {}),
        },
      });
      const status = resp.status;
      await resp.body?.cancel().catch(() => {});
      return { status };
    } finally {
      clearTimeout(timer);
    }
  }

  try {
    const head = await request('HEAD');
    if (head.status >= 200 && head.status < 400) return { status: head.status, verdict: 'ok' };
    if ([403, 405, 501, 429].includes(head.status)) {
      try {
        const get = await request('GET');
        if (get.status >= 200 && get.status < 400) return { status: get.status, verdict: 'ok' };
        return { status: get.status, verdict: classify(get.status) };
      } catch (e) {
        return { status: 0, verdict: 'unknown', error: errText(e) };
      }
    }
    return { status: head.status, verdict: classify(head.status) };
  } catch (e) {
    // HEAD 网络失败时，GET 再给一次机会（部分服务器直接 reset HEAD 连接）
    try {
      const get = await request('GET');
      return { status: get.status, verdict: classify(get.status) };
    } catch (e2) {
      return { status: 0, verdict: 'unknown', error: errText(e2) };
    }
  }
}

function classify(status) {
  if (status >= 200 && status < 400) return 'ok';
  if ([404, 410, 400].includes(status)) return 'broken';
  return 'unknown';
}

function errText(e) {
  return e instanceof Error ? `${e.name}: ${e.message}` : String(e);
}

/** 版本比较：只用于报告漂移方向，不参与写回 */
function compareVersions(a, b) {
  const pa = a.replace(/^[a-zA-Z]+/, '').split(/[._+-]/).map((x) => (/^\d+$/.test(x) ? Number(x) : 0));
  const pb = b.replace(/^[a-zA-Z]+/, '').split(/[._+-]/).map((x) => (/^\d+$/.test(x) ? Number(x) : 0));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

function getByPath(obj, path) {
  let cur = obj;
  for (const key of path.split('.')) {
    if (cur == null) return undefined;
    cur = cur[key];
  }
  return cur;
}

function pickFromArray(data, where) {
  const list = Array.isArray(data) ? data : [];
  const [field, expected] = Object.entries(where)[0] ?? [];
  if (!field) return undefined;
  const isRegex = typeof expected === 'string' && expected.startsWith('^');
  const re = isRegex ? new RegExp(expected) : null;
  return list.find((item) => {
    const value = item?.[field];
    if (re) return typeof value === 'string' && re.test(value);
    return value === expected;
  });
}

const HTML_PAGE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

/** 以浏览器 UA 抓取 HTML 页面；失败返回 {error}，不抛异常 */
async function fetchPageText(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'User-Agent': HTML_PAGE_UA, Accept: '*/*' },
    });
    if (!resp.ok) return { error: `HTTP ${resp.status}` };
    return { text: await resp.text() };
  } catch (e) {
    return { error: errText(e) };
  } finally {
    clearTimeout(timer);
  }
}

/** 抓取 text / json-api / html-assets 版本源；失败返回 {error}，不抛异常 */
async function fetchSourceVersion(entry, sync) {
  if (sync.type === 'html-assets') {
    const page = await fetchPageText(sync.url);
    if (page.error) return { error: page.error };
    const matched = new RegExp(sync.versionRegex, 's').exec(page.text);
    if (!matched) return { error: 'versionRegex did not match' };
    const assets = {};
    for (const [platform, rule] of Object.entries(sync.assets ?? {})) {
      if (!rule?.regex) continue;
      let text = page.text;
      if (rule.url && rule.url !== sync.url) {
        const sub = await fetchPageText(rule.url);
        if (sub.error) return { error: `assets.${platform}: ${sub.error}` };
        text = sub.text;
      }
      const assetMatch = new RegExp(rule.regex, 's').exec(text);
      if (!assetMatch) return { error: `assets.${platform}.regex did not match` };
      assets[platform] = assetMatch[1] ?? assetMatch[0];
    }
    return { version: matched[1] ?? matched[0], assets };
  }

  if (sync.type === 'redirect') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT);
    try {
      const resp = await fetch(sync.url, {
        signal: controller.signal,
        redirect: 'follow',
        headers: { 'User-Agent': HTML_PAGE_UA },
      });
      const finalUrl = resp.url || sync.url;
      await resp.body?.cancel().catch(() => {});
      if (!resp.ok) return { error: `HTTP ${resp.status}` };
      const matched = new RegExp(sync.versionRegex, 's').exec(finalUrl);
      if (!matched) return { error: 'versionRegex did not match final URL' };
      return { version: matched[1] ?? matched[0] };
    } catch (e) {
      return { error: errText(e) };
    } finally {
      clearTimeout(timer);
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  try {
    const resp = await fetch(sync.url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'MirrorDownloadStation-CatalogCheck/1.0',
        // 与 Worker 同步器一致：发送通配 Accept。部分源（如 zotero.org）对
        // `Accept: application/json` 直接返回 406，通配值兼容性最好且不影响 JSON 解析。
        Accept: '*/*',
      },
    });
    if (!resp.ok) return { error: `HTTP ${resp.status}` };
    if (sync.type === 'text') {
      const text = await resp.text();
      const re = new RegExp(sync.regex, 'gs');
      const found = [];
      let m;
      while ((m = re.exec(text)) && found.length < 500) {
        if (m[1]) found.push(m[1]);
      }
      if (found.length === 0) return { error: 'regex did not match' };
      if (sync.highest) {
        found.sort(compareVersions);
        return { version: found.at(-1) };
      }
      return { version: found[0] };
    }
    // json-api
    const data = await resp.json();
    // pick.from 指定列表所在路径（如 releases / releases-index），缺省表示响应本身是数组
    const listRoot = sync.pick?.from ? getByPath(data, sync.pick.from) : data;
    // 与 Worker 同步器一致：显式 pick.where 优先，否则复用 windows 平台规则
    const where = sync.pick?.where ?? sync.platformPick?.windows?.where;
    const root = where ? pickFromArray(listRoot, where) : listRoot;
    let version = getByPath(root, sync.jsonPath?.version);
    if (Array.isArray(version)) version = version.join(sync.versionJoin ?? '.');
    if (typeof version === 'string' && sync.pick?.extract) {
      const matched = new RegExp(sync.pick.extract).exec(version);
      if (!matched) return { error: 'pick.extract did not match' };
      version = matched[1] ?? matched[0];
    }
    if (typeof version !== 'string') return { error: `jsonPath ${sync.jsonPath?.version} not found` };
    const assets = {};
    for (const [platform, rule] of Object.entries(sync.platformPick ?? {})) {
      const item = pickFromArray(listRoot, rule.where);
      if (!item) return { error: `platformPick.${platform} did not match` };
      const url = getByPath(item, rule.urlPath);
      if (typeof url !== 'string' || !url) {
        return { error: `platformPick.${platform}.urlPath ${rule.urlPath} not found` };
      }
      assets[platform] = url;
    }
    return { version, assets: Object.keys(assets).length > 0 ? assets : undefined };
  } catch (e) {
    return { error: errText(e) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 读取 GitHub 最新正式版 tag 与资产名，用于检查 github-releases 条目。
 *
 * 匿名调用受 60 次/小时限制；未配置 GITHUB_TOKEN 时会提前提示，
 * 建议在 CI / 本地导出 token 后再启用 `--github`。
 */
async function fetchGitHubRelease(entry) {
  const repo = entry.versionSync?.repo;
  if (!repo) return { error: 'missing repo' };
  const headers = {
    'User-Agent': 'MirrorDownloadStation-CatalogCheck/1.0',
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (GITHUB_TOKEN) headers.Authorization = `Bearer ${GITHUB_TOKEN}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  try {
    const resp = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers,
      signal: controller.signal,
    });
    if (!resp.ok) {
      const hint = resp.status === 403 || resp.status === 429 ? '（可能触发匿名配额限制）' : '';
      return { error: `HTTP ${resp.status}${hint}` };
    }
    const data = await resp.json();
    const rawTag = String(data.tag_name ?? '');
    let version = rawTag;
    if (entry.versionSync.releaseTagExtract) {
      const matched = new RegExp(entry.versionSync.releaseTagExtract).exec(rawTag);
      if (!matched) return { error: 'releaseTagExtract did not match' };
      version = matched[1] ?? matched[0];
    }
    // 与 Worker 的 normalizeVersion 保持一致：剥离产品名前缀（jdk-/VeraCrypt_/bun-v）与 v 前缀
    version = version
      .trim()
      .replace(/^[A-Za-z]+[-_](?=v?\d)/, '')
      .replace(/^v(?=\d)/i, '');
    if (!version) return { error: 'empty tag' };
    const assets = Array.isArray(data.assets)
      ? data.assets.map((asset) => String(asset?.name ?? ''))
      : [];
    // 与 Worker 一致：tag 只描述发行渠道时，从 assetMatch 命中的资产文件名提取版本
    if (entry.versionSync.versionRegex) {
      const patterns = entry.versionSync.assetMatch ?? {};
      const matchedName = ['windows', 'macos', 'linux']
        .map((platform) => {
          const pattern = patterns[platform];
          if (!pattern) return undefined;
          return assets.find((name) => new RegExp(pattern).test(name));
        })
        .find(Boolean);
      if (!matchedName) return { error: 'versionRegex 需要至少一个 assetMatch 命中' };
      const matched = new RegExp(entry.versionSync.versionRegex).exec(matchedName);
      if (!matched) return { error: 'versionRegex did not match asset name' };
      version = matched[1] ?? matched[0];
    }
    return { version, assets };
  } catch (e) {
    return { error: errText(e) };
  } finally {
    clearTimeout(timer);
  }
}

/** 用 assetMatch 规则检查最新 release 是否仍包含各平台安装包 */
function findMissingAssets(entry, assets) {
  const patterns = entry.versionSync?.assetMatch;
  if (!patterns || assets.length === 0) return [];
  const missing = [];
  for (const [platform, pattern] of Object.entries(patterns)) {
    if (!pattern) continue;
    let re;
    try {
      re = new RegExp(pattern);
    } catch {
      missing.push(`${platform}(invalid pattern)`);
      continue;
    }
    if (!assets.some((name) => re.test(name))) missing.push(platform);
  }
  return missing;
}

// ---------- 1. 两份 catalog 一致性 ----------
const consistency =
  JSON.stringify(workerCatalog) === JSON.stringify(sharedCatalog)
    ? { ok: true }
    : { ok: false, message: 'workers 与 shared 的 catalog.json 不一致（改完需复制到 shared）' };

// ---------- 2. 下载链接可达性 ----------
const linkTargets = [];
for (const entry of catalog) {
  if (ONLY.size > 0 && !ONLY.has(entry.id)) continue;
  // 运行时解析条目由下方专用流程检查，静态模板必然 404，不参与常规探测
  if (entry.downloadResolver) continue;
  /** 同一条目的同一地址只探测一次（平台默认地址常与某个架构地址相同） */
  const seen = new Set();
  for (const platform of PLATFORMS) {
    const template = entry.platformUrls?.[platform];
    if (!template) continue;
    const url = replaceVars(template, entry.version);
    if (url.includes('{')) {
      linkTargets.push({ id: entry.id, platform, url, status: 0, verdict: 'broken', error: 'unresolved template' });
      continue;
    }
    seen.add(url);
    linkTargets.push({ id: entry.id, platform, url });
  }
  // 多架构链接单独探测：arm64/x86 安装包可能在新版本中缺失或改名
  for (const [platform, assets] of Object.entries(entry.architectureUrls ?? {})) {
    for (const [arch, template] of Object.entries(assets ?? {})) {
      if (!template) continue;
      const url = replaceVars(template, entry.version);
      if (seen.has(url)) continue;
      seen.add(url);
      if (url.includes('{')) {
        linkTargets.push({
          id: entry.id,
          platform,
          arch,
          url,
          status: 0,
          verdict: 'broken',
          error: 'unresolved template',
        });
        continue;
      }
      linkTargets.push({ id: entry.id, platform, arch, url });
    }
  }
}
const linkResults = await mapLimit(linkTargets, CONCURRENCY, async (target) => {
  if (target.verdict === 'broken') return target;
  const result = await withHardTimeout(
    probe(target.url),
    TIMEOUT + 2000,
    { status: 0, verdict: 'unknown', error: 'hard timeout' },
  );
  return { ...target, ...result };
});

// ---------- 2.5 运行时解析条目（直链为一次性签名，无法静态探测） ----------
// 与 workers/src/downloadResolvers.ts 保持同一流程：下载页 → 选版本 → 选镜像服务器。
const RESOLVER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

async function postForm(url, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  try {
    return await fetch(url, {
      method: 'POST',
      body,
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent': RESOLVER_UA,
        Referer: url,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function probeTechPowerUpGpuZ(entry) {
  const page = 'https://www.techpowerup.com/download/techpowerup-gpu-z/';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT);
    let html;
    try {
      const resp = await fetch(page, {
        signal: controller.signal,
        headers: { 'User-Agent': RESOLVER_UA, Accept: 'text/html' },
      });
      if (!resp.ok) return { status: resp.status, verdict: 'unknown', error: `page HTTP ${resp.status}` };
      html = await resp.text();
    } finally {
      clearTimeout(timer);
    }
    // 与 Worker 解析器一致：按 <li class="file"> 块匹配文件名，再取块内隐藏 id
    const expected = `GPU-Z.${entry.version}.exe`;
    let id = null;
    for (const block of html.matchAll(/<li class="file[\s\S]*?<\/li>/g)) {
      const filename = /class="filename"[^>]*>([^<]+)</.exec(block[0])?.[1]?.trim();
      if (filename === expected) {
        id = /name="id"\s+value="(\d+)"/.exec(block[0])?.[1] ?? null;
        break;
      }
    }
    if (!id) {
      return { status: 0, verdict: 'broken', error: `下载页未列出 ${expected}` };
    }
    const serverRes = await postForm(page, `id=${id}`);
    if (!serverRes.ok) return { status: serverRes.status, verdict: 'unknown', error: 'server list unavailable' };
    const serverHtml = await serverRes.text();
    const serverIds = [...serverHtml.matchAll(/name="server_id"\s+value="(\d+)"/g)].map((m) => m[1]);
    for (const serverId of serverIds.slice(0, 4)) {
      const redirectRes = await postForm(page, `id=${id}&server_id=${serverId}`);
      const location = redirectRes.headers.get('Location');
      await redirectRes.body?.cancel().catch(() => {});
      if (!location) continue;
      if (!/^https:\/\/us\d+-dl\.techpowerup\.com\/files\/[^/]+\/\d+\//.test(location)) continue;
      const result = await probe(location);
      return { ...result, resolverUrl: location };
    }
    return { status: 0, verdict: 'unknown', error: 'no mirror server returned a file URL' };
  } catch (e) {
    return { status: 0, verdict: 'unknown', error: errText(e) };
  }
}

const resolverTargets = catalog.filter((entry) => {
  if (ONLY.size > 0 && !ONLY.has(entry.id)) return false;
  return entry.downloadResolver === 'techpowerup-gpuz';
});
const resolverResults = (await mapLimit(resolverTargets, 2, async (entry) => {
  const result = await withHardTimeout(
    probeTechPowerUpGpuZ(entry),
    TIMEOUT * 5,
    { status: 0, verdict: 'unknown', error: 'hard timeout' },
  );
  return { id: entry.id, platform: entry.platforms?.[0] ?? 'windows', ...result };
})).map((item) => ({ ...item, url: item.resolverUrl ?? 'resolver:techpowerup-gpuz' }));

// ---------- 3. 版本源漂移（可选） ----------
let versionResults = [];
if (CHECK_SYNC) {
  const syncTargets = catalog.filter((entry) => {
    if (ONLY.size > 0 && !ONLY.has(entry.id)) return false;
    const sync = entry.versionSync;
    if (!sync || !sync.url) return false;
    return sync.type === 'text' || sync.type === 'json-api' || sync.type === 'html-assets' || sync.type === 'redirect';
  });
  versionResults = await mapLimit(syncTargets, CONCURRENCY, async (entry) => {
    const fetched = await withHardTimeout(
      fetchSourceVersion(entry, entry.versionSync),
      TIMEOUT + 2000,
      { error: 'hard timeout' },
    );
    if (fetched.error) {
      return { id: entry.id, catalog: entry.version, error: fetched.error };
    }
    const delta = compareVersions(fetched.version, entry.version);
    return {
      id: entry.id,
      catalog: entry.version,
      source: fetched.version,
      drift: delta === 0 ? 'match' : delta > 0 ? 'behind' : 'ahead',
    };
  });

  // GitHub Releases 条目：匿名配额 60/h，故仅在显式 --github 时检查。
  // 除版本漂移外，还核对最新 release 是否仍包含 assetMatch 命中的安装包，
  // 能提前发现「版本更新了但资产改名」这类会让自动更新静默失效的问题。
  if (CHECK_GITHUB) {
    const ghTargets = catalog.filter((entry) => {
      if (ONLY.size > 0 && !ONLY.has(entry.id)) return false;
      const sync = entry.versionSync;
      return sync?.type === 'github-releases' && sync.repo;
    });
    const ghResults = await mapLimit(ghTargets, 3, async (entry) => {
      const fetched = await withHardTimeout(
        fetchGitHubRelease(entry),
        TIMEOUT + 4000,
        { error: 'hard timeout' },
      );
      if (fetched.error) {
        return { id: entry.id, catalog: entry.version, error: fetched.error };
      }
      const delta = compareVersions(fetched.version, entry.version);
      const assetMissing = findMissingAssets(entry, fetched.assets ?? []);
      return {
        id: entry.id,
        catalog: entry.version,
        source: fetched.version,
        drift: delta === 0 ? 'match' : delta > 0 ? 'behind' : 'ahead',
        ...(assetMissing.length > 0 ? { assetMissing } : {}),
      };
    });
    versionResults = [...versionResults, ...ghResults];
  }
}

// ---------- 4. 汇总 ----------
const allLinkResults = [...linkResults, ...resolverResults];
const broken = allLinkResults.filter((r) => r.verdict === 'broken');
const unknown = allLinkResults.filter((r) => r.verdict === 'unknown');
const ok = allLinkResults.filter((r) => r.verdict === 'ok');
// 在线工具没有安装包与版本源，单列统计，避免混进「static 条目需人工维护」清单
const webToolEntries = catalog.filter((e) => e.webTool);
const staticEntries = catalog.filter(
  (e) => !e.webTool && (!e.versionSync || e.versionSync.type === 'static'),
);
const syncedEntries = catalog.filter((e) => e.versionSync && e.versionSync.type !== 'static').length;
const drift = versionResults.filter((r) => r.drift === 'behind' || r.drift === 'ahead');
const sourceFailures = versionResults.filter((r) => r.error);
const assetIssues = versionResults.filter((r) => Array.isArray(r.assetMissing) && r.assetMissing.length > 0);

const report = {
  generatedAt: new Date().toISOString(),
  catalog: {
    total: catalog.length,
    autoSync: syncedEntries,
    static: staticEntries.length,
    staticIds: staticEntries.map((e) => e.id),
    webTools: webToolEntries.length,
    webToolIds: webToolEntries.map((e) => e.id),
    sharedConsistent: consistency.ok,
  },
  links: {
    checked: allLinkResults.length,
    ok: ok.length,
    unknown: unknown.length,
    broken: broken.length,
    resolverEntries: resolverResults.length,
  },
  versions: CHECK_SYNC
    ? {
        checked: versionResults.length,
        match: versionResults.filter((r) => r.drift === 'match').length,
        drift: drift.length,
        failed: sourceFailures.length,
        assetIssues: assetIssues.length,
        githubChecked: CHECK_GITHUB,
        details: versionResults,
      }
    : null,
  brokenLinks: broken,
  unknownLinks: unknown,
  consistency,
};

if (JSON_OUT) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`[catalog-check] 目录 ${catalog.length} 条：自动同步 ${syncedEntries} 条，static ${staticEntries.length} 条，在线工具 ${webToolEntries.length} 条`);
  console.log(`[catalog-check] 下载链接 ${allLinkResults.length} 个：ok ${ok.length}，unknown ${unknown.length}，broken ${broken.length}`);
  if (resolverResults.length > 0) {
    console.log(`[catalog-check] 运行时解析条目 ${resolverResults.length} 个：${resolverResults.map((r) => `${r.id}=${r.verdict}`).join(', ')}`);
  }
  if (!consistency.ok) console.log(`[catalog-check] ✗ ${consistency.message}`);
  for (const item of broken) {
    console.log(`  BROKEN ${item.id} [${item.platform}] ${item.status || item.error || ''} ${item.url}`);
  }
  if (unknown.length > 0 && STRICT) {
    for (const item of unknown) {
      console.log(`  UNKNOWN ${item.id} [${item.platform}] ${item.status || item.error || ''} ${item.url}`);
    }
  }
  if (CHECK_SYNC) {
    console.log(
      `[catalog-check] 版本源 ${versionResults.length} 个：match ${report.versions.match}，drift ${drift.length}，failed ${sourceFailures.length}，asset-missing ${assetIssues.length}`,
    );
    if (CHECK_GITHUB && !GITHUB_TOKEN) {
      console.log('[catalog-check] 提示：GitHub 条目使用匿名配额（60 次/小时），检查较多条目时请设置 GITHUB_TOKEN');
    }
    for (const item of drift) {
      console.log(`  DRIFT ${item.id}: 目录 ${item.catalog} → 源 ${item.source} (${item.drift})`);
    }
    for (const item of sourceFailures) {
      console.log(`  SOURCE-FAIL ${item.id}: ${item.error}`);
    }
    for (const item of assetIssues) {
      console.log(`  ASSET-MISSING ${item.id}: ${item.assetMissing.join(', ')}`);
    }
  }
  if (staticEntries.length > 0) {
    console.log(`[catalog-check] static 条目（无机器可读版本源，需人工维护）：${staticEntries.map((e) => e.id).join(', ')}`);
  }
}

const failed =
  !consistency.ok ||
  broken.length > 0 ||
  (STRICT && (unknown.length > 0 || drift.length > 0 || sourceFailures.length > 0 || assetIssues.length > 0));
process.exit(failed ? 1 : 0);
