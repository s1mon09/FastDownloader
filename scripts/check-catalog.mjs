#!/usr/bin/env node
/**
 * 目录健康检查（逐个软件）
 *
 * 目的：回答「每一个软件现在还能不能下载、版本源还能不能读到」，
 * 而不是只看单个 /api/health 聚合指标。
 *
 * 默认检查：
 *   1. workers 与 shared 两份 catalog 是否一致（不一致会导致线上列表与预渲染 SEO 页面版本不同）；
 *   2. 每个条目各平台下载地址是否可达（HEAD，失败时用 Range GET 兜底）；
 *   3. 自动同步覆盖率（还有多少条目是 static）。
 *
 * 可选 `--sync`：逐个抓取 text / json-api 版本源，对比目录版本是否漂移
 * （GitHub Releases 条目跳过，避免匿名 60/h 配额被本脚本打满）。
 *
 * 用法：
 *   node scripts/check-catalog.mjs
 *   node scripts/check-catalog.mjs --sync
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

/** 抓取 text / json-api 版本源；失败返回 {error}，不抛异常 */
async function fetchSourceVersion(entry, sync) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  try {
    const resp = await fetch(sync.url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'MirrorDownloadStation-CatalogCheck/1.0',
        Accept: sync.type === 'json-api' ? 'application/json' : '*/*',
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
    const root = sync.pick?.where ? pickFromArray(data, sync.pick.where) : data;
    let version = getByPath(root, sync.jsonPath?.version);
    if (typeof version === 'string' && sync.pick?.extract) {
      const matched = new RegExp(sync.pick.extract).exec(version);
      if (!matched) return { error: 'pick.extract did not match' };
      version = matched[1] ?? matched[0];
    }
    if (typeof version !== 'string') return { error: `jsonPath ${sync.jsonPath?.version} not found` };
    return { version };
  } catch (e) {
    return { error: errText(e) };
  } finally {
    clearTimeout(timer);
  }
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
  for (const platform of PLATFORMS) {
    const template = entry.platformUrls?.[platform];
    if (!template) continue;
    const url = replaceVars(template, entry.version);
    if (url.includes('{')) {
      linkTargets.push({ id: entry.id, platform, url, status: 0, verdict: 'broken', error: 'unresolved template' });
      continue;
    }
    linkTargets.push({ id: entry.id, platform, url });
  }
}
const linkResults = await mapLimit(linkTargets, CONCURRENCY, async (target) => {
  if (target.verdict === 'broken') return target;
  const result = await probe(target.url);
  return { ...target, ...result };
});

// ---------- 3. 版本源漂移（可选） ----------
let versionResults = [];
if (CHECK_SYNC) {
  const syncTargets = catalog.filter((entry) => {
    if (ONLY.size > 0 && !ONLY.has(entry.id)) return false;
    const sync = entry.versionSync;
    return sync && (sync.type === 'text' || sync.type === 'json-api') && sync.url;
  });
  versionResults = await mapLimit(syncTargets, CONCURRENCY, async (entry) => {
    const fetched = await fetchSourceVersion(entry, entry.versionSync);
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
}

// ---------- 4. 汇总 ----------
const broken = linkResults.filter((r) => r.verdict === 'broken');
const unknown = linkResults.filter((r) => r.verdict === 'unknown');
const ok = linkResults.filter((r) => r.verdict === 'ok');
const staticEntries = catalog.filter((e) => !e.versionSync || e.versionSync.type === 'static');
const syncedEntries = catalog.length - staticEntries.length;
const drift = versionResults.filter((r) => r.drift === 'behind' || r.drift === 'ahead');
const sourceFailures = versionResults.filter((r) => r.error);

const report = {
  generatedAt: new Date().toISOString(),
  catalog: {
    total: catalog.length,
    autoSync: syncedEntries,
    static: staticEntries.length,
    staticIds: staticEntries.map((e) => e.id),
    sharedConsistent: consistency.ok,
  },
  links: {
    checked: linkResults.length,
    ok: ok.length,
    unknown: unknown.length,
    broken: broken.length,
  },
  versions: CHECK_SYNC
    ? {
        checked: versionResults.length,
        match: versionResults.filter((r) => r.drift === 'match').length,
        drift: drift.length,
        failed: sourceFailures.length,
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
  console.log(`[catalog-check] 目录 ${catalog.length} 条：自动同步 ${syncedEntries} 条，static ${staticEntries.length} 条`);
  console.log(`[catalog-check] 下载链接 ${linkResults.length} 个：ok ${ok.length}，unknown ${unknown.length}，broken ${broken.length}`);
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
      `[catalog-check] 版本源 ${versionResults.length} 个：match ${report.versions.match}，drift ${drift.length}，failed ${sourceFailures.length}`,
    );
    for (const item of drift) {
      console.log(`  DRIFT ${item.id}: 目录 ${item.catalog} → 源 ${item.source} (${item.drift})`);
    }
    for (const item of sourceFailures) {
      console.log(`  SOURCE-FAIL ${item.id}: ${item.error}`);
    }
  }
  if (staticEntries.length > 0) {
    console.log(`[catalog-check] static 条目（无机器可读版本源，需人工维护）：${staticEntries.map((e) => e.id).join(', ')}`);
  }
}

const failed =
  !consistency.ok ||
  broken.length > 0 ||
  (STRICT && (unknown.length > 0 || drift.length > 0 || sourceFailures.length > 0));
process.exit(failed ? 1 : 0);
