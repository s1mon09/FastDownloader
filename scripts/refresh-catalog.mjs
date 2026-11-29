#!/usr/bin/env node
/**
 * 刷新仓库内 catalog 的版本快照（可选写回）
 *
 * 背景：线上 cron 会把最新版本写入 KV，但仓库里的 `workers/src/data/catalog.json`
 * 是构建期预渲染与冷启动的兜底数据，长期不更新会让静态页面的版本号越来越旧。
 * 本脚本按条目自己的 versionSync（text / json-api）抓取最新版本，并在写回前
 * 逐个探测新版本下载地址，只有「所有平台都可达」的条目才会更新，避免把不可用
 * 的版本写进目录。
 *
 * 安全策略：
 * - 默认只做 dry-run，必须显式 `--apply` 才写入；
 * - 只处理 text / json-api 源（GitHub Releases 走 API 配额，留给线上同步）；
 * - 平台 URL 含旧版本字面量且无法安全替换时整条跳过；
 * - 版本变更后清空旧校验和（旧哈希必然失效），由线上同步重新填充；
 * - 写入后自动同步到 `shared/catalog.json`。
 *
 * 用法：
 *   node scripts/refresh-catalog.mjs                    # 预览
 *   node scripts/refresh-catalog.mjs --apply            # 写入
 *   node scripts/refresh-catalog.mjs --only=python-3.14.6,firefox-150.0.3
 *   node scripts/refresh-catalog.mjs --apply --timeout=15000 --concurrency=6
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const catalogPath = join(root, 'workers', 'src', 'data', 'catalog.json');
const sharedPath = join(root, 'shared', 'catalog.json');

const args = new Map();
for (const arg of process.argv.slice(2)) {
  const [key, value = 'true'] = arg.replace(/^--/, '').split('=');
  args.set(key, value);
}
const TIMEOUT = Number(args.get('timeout') ?? 12000);
const CONCURRENCY = Math.max(1, Number(args.get('concurrency') ?? 6));
const APPLY = args.has('apply');
const ONLY = new Set(
  (args.get('only') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);

const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
const PLATFORMS = ['windows', 'macos', 'linux'];
const { replaceVars } = await import(pathToFileURL(join(root, 'shared', 'constants.ts')).href);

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

function errText(e) {
  return e instanceof Error ? `${e.name}: ${e.message}` : String(e);
}

function versionParts(v) {
  return v
    .replace(/^[a-zA-Z]+/, '')
    .split(/[._+-]/)
    .map((x) => (/^\d+$/.test(x) ? Number(x) : 0));
}

/** 与 Worker 的 normalizeVersion 一致：剥离产品名前缀（jdk-/VeraCrypt_）与 v 前缀 */
function normalizeVersion(v) {
  return String(v)
    .trim()
    .replace(/^[A-Za-z]+[-_](?=v?\d)/, '')
    .replace(/^v(?=\d)/i, '');
}

/** 与 check-catalog / Worker 一致的版本比较 */
function compareVersions(a, b) {
  const pa = versionParts(a);
  const pb = versionParts(b);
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

function pickFromArray(list, where) {
  const [field, expected] = Object.entries(where)[0] ?? [];
  if (!field) return undefined;
  const re = typeof expected === 'string' && expected.startsWith('^') ? new RegExp(expected) : null;
  return (Array.isArray(list) ? list : []).find((item) => {
    const value = item?.[field];
    if (re) return typeof value === 'string' && re.test(value);
    return value === expected;
  });
}

/** 抓取 text / json-api 版本源 */
async function fetchSourceVersion(sync) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  try {
    const resp = await fetch(sync.url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'MirrorDownloadStation-CatalogRefresh/1.0',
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
    const data = await resp.json();
    const listRoot = sync.pick?.from ? getByPath(data, sync.pick.from) : data;
    const root = sync.pick?.where ? pickFromArray(listRoot, sync.pick.where) : listRoot;
    let version = getByPath(root, sync.jsonPath?.version);
    if (typeof version === 'string' && sync.pick?.extract) {
      const matched = new RegExp(sync.pick.extract).exec(version);
      if (!matched) return { error: 'pick.extract did not match' };
      version = matched[1] ?? matched[0];
    }
    if (typeof version !== 'string') return { error: 'version not found' };
    return { version };
  } catch (e) {
    return { error: errText(e) };
  } finally {
    clearTimeout(timer);
  }
}

/** HEAD 优先、失败时 Range GET 兜底 */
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
          'User-Agent': 'MirrorDownloadStation-CatalogRefresh/1.0',
          ...(method === 'GET' ? { Range: 'bytes=0-0' } : {}),
        },
      });
      const status = resp.status;
      await resp.body?.cancel().catch(() => {});
      return status;
    } finally {
      clearTimeout(timer);
    }
  }
  try {
    const head = await request('HEAD');
    if (head >= 200 && head < 400) return true;
    if ([403, 405, 501, 429].includes(head)) {
      const get = await request('GET');
      return get >= 200 && get < 400;
    }
    return false;
  } catch {
    try {
      const get = await request('GET');
      return get >= 200 && get < 400;
    } catch {
      return false;
    }
  }
}

/**
 * 判断条目能否安全升级：
 * - 模板里含占位符 → 可渲染；
 * - 稳定的 latest 地址（不含旧版本号）→ 可直接沿用；
 * - 含旧版本字面量且无占位符 → 无法安全改写，跳过。
 */
function renderPlatformUrls(entry, nextVersion) {
  const templates = { ...(entry.urlTemplates ?? {}) };
  const rendered = {};
  for (const platform of PLATFORMS) {
    const template = templates[platform] ?? entry.platformUrls?.[platform];
    if (!template) continue;
    // 记录实际使用的模板，避免下次刷新时只剩解析后的具体地址
    templates[platform] = template;
    const candidate = replaceVars(template, nextVersion);
    if (candidate.includes('{')) return { error: `${platform}: unresolved template` };
    // 渲染结果仍包含旧版本号，说明该平台地址是写死的，无法跟随版本
    if (candidate === template && template.includes(entry.version)) {
      return { error: `${platform}: hardcoded version` };
    }
    rendered[platform] = candidate;
  }
  if (Object.keys(rendered).length === 0) return { error: 'no platform url' };
  return { rendered, templates };
}

/** 架构地址若含旧版本字面量且无占位符，说明无法安全跟随，跳过该条目 */
function architectureIsSafe(entry, nextVersion) {
  for (const [platform, assets] of Object.entries(entry.architectureUrls ?? {})) {
    for (const [arch, template] of Object.entries(assets ?? {})) {
      if (!template) continue;
      const candidate = replaceVars(template, nextVersion);
      if (candidate.includes('{')) return `${platform}/${arch}: unresolved template`;
      if (candidate === template && template.includes(entry.version)) {
        return `${platform}/${arch}: hardcoded version`;
      }
    }
  }
  return null;
}

const targets = catalog.filter((entry) => {
  if (ONLY.size > 0 && !ONLY.has(entry.id)) return false;
  const sync = entry.versionSync;
  return sync && (sync.type === 'text' || sync.type === 'json-api') && sync.url;
});

const results = await mapLimit(targets, CONCURRENCY, async (entry) => {
  const fetched = await fetchSourceVersion(entry.versionSync);
  if (fetched.error) return { id: entry.id, action: 'skip', reason: fetched.error };
  const nextVersion = normalizeVersion(fetched.version);
  if (!nextVersion) return { id: entry.id, action: 'skip', reason: 'empty version' };
  if (compareVersions(nextVersion, entry.version) <= 0) {
    return { id: entry.id, action: 'current', version: entry.version };
  }

  const rendered = renderPlatformUrls(entry, nextVersion);
  if (rendered.error) return { id: entry.id, action: 'skip', reason: rendered.error };
  const archError = architectureIsSafe(entry, nextVersion);
  if (archError) return { id: entry.id, action: 'skip', reason: `architecture ${archError}` };

  for (const [platform, url] of Object.entries(rendered.rendered)) {
    const ok = await probe(url);
    if (!ok) return { id: entry.id, action: 'skip', reason: `${platform} url unreachable` };
  }

  return {
    id: entry.id,
    action: 'update',
    from: entry.version,
    to: nextVersion,
    urls: rendered.rendered,
    templates: rendered.templates,
  };
});

const updates = results.filter((r) => r.action === 'update');
const skipped = results.filter((r) => r.action === 'skip');
const current = results.filter((r) => r.action === 'current');

console.log(
  `[catalog-refresh] 检查 ${results.length} 条：可更新 ${updates.length}，已最新 ${current.length}，跳过 ${skipped.length}${APPLY ? '（写入）' : '（预览）'}`,
);
for (const item of updates) {
  console.log(`  UPDATE ${item.id}: ${item.from} → ${item.to}`);
}
for (const item of skipped) {
  console.log(`  SKIP   ${item.id}: ${item.reason}`);
}

if (APPLY && updates.length > 0) {
  const now = new Date().toISOString();
  for (const item of updates) {
    const entry = catalog.find((e) => e.id === item.id);
    if (!entry) continue;
    entry.version = item.to;
    // 与线上同步保持一致：保存原始模板，写入解析后的具体地址，originalUrl 跟随 windows
    if (item.templates && Object.keys(item.templates).length > 0) {
      entry.urlTemplates = { ...(entry.urlTemplates ?? {}), ...item.templates };
    }
    entry.platformUrls = { ...(entry.platformUrls ?? {}), ...item.urls };
    if (item.urls.windows) entry.originalUrl = item.urls.windows;
    // 版本变化后旧哈希必然失效：清空，交给线上同步重新填充
    delete entry.checksums;
    entry.sha256 = '';
    entry.lastSyncedAt = now;
  }
  const output = `${JSON.stringify(catalog, null, 2)}\n`;
  writeFileSync(catalogPath, output);
  writeFileSync(sharedPath, output);
  console.log(`[catalog-refresh] 已写入 ${updates.length} 条，并同步 shared/catalog.json`);
} else if (APPLY) {
  console.log('[catalog-refresh] 没有可更新条目，未写入文件');
}
