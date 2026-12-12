#!/usr/bin/env node
/**
 * 挖掘官方 SHA-256 校验和（可选实测验证）
 *
 * 目录里 240 多个条目没有校验和，人工一条条找来源不可持续。本脚本按「证据强度」
 * 从高到低依次尝试，命中即停：
 *
 *   1. 条目已配置的 versionSync.checksum（官方清单地址，最权威）
 *   2. GitHub Release 资产：同名校验和文件 → checksums/SHA256SUMS 汇总清单
 *      （走 releases/expanded_assets 页面，不消耗 GitHub API 配额）
 *   3. 厂商清单：go.dev 的 JSON、nodejs.org 的 SHASUMS256.txt
 *   4. 与安装包同目录的侧车文件：.sha256 / .sha256sum / .sigstore
 *      （Python 官方只发 .sigstore，其 messageDigest 就是 SHA-256）
 *
 * 匹配规则：清单里的文件名必须与安装包文件名完全一致（大小写不敏感），
 * 且 GitHub 场景下资产所属 tag 必须等于目录版本，避免把别的版本哈希挂进来。
 *
 * 默认只报告、不写入。加 --verify 会真的下载安装包重算 SHA-256 对比，
 * 这是唯一能证明「校验值可用」的方式，但流量较大，建议配合 --only 抽查。
 *
 * 用法：
 *   npm run mine:checksums                       # 只挖，不下载、不写回
 *   npm run mine:checksums -- --only=go-1.24.4,node-v24.18.0 --verify
 *   npm run mine:checksums -- --apply            # 写回 catalog（含 shared 镜像）
 *   npm run mine:checksums -- --apply --verify --max-mb=200 --budget-mb=3000
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isChecksumAssetName,
  isSignatureAssetName,
  parseChecksumManifest,
  pickChecksum,
} from '../workers/src/checksumManifest.ts';
import { replaceVars } from '../shared/constants.ts';
import { createPalette, formatMs, printHelp } from './lib/cli.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const catalogPath = join(root, 'workers', 'src', 'data', 'catalog.json');
const sharedPath = join(root, 'shared', 'catalog.json');

const UA = 'FastDownloader-checksum-miner/1.0 (+https://github.com)';
const MANIFEST_TIMEOUT = 20_000;
const DOWNLOAD_TIMEOUT = 180_000;
// go.dev 的全量清单约 2.3MB，其它清单通常几十 KB；超过 8MB 视为异常
const MANIFEST_MAX_BYTES = 8 * 1024 * 1024;

const args = new Map();
for (const arg of process.argv.slice(2)) {
  const [key, value = 'true'] = arg.replace(/^--/, '').split('=');
  args.set(key, value);
}
if (args.has('help')) {
  printHelp({
    usage: 'node scripts/mine-checksums.mjs [选项]',
    details: [
      '  --apply            写回 catalog.json（默认只报告）',
      '  --verify           下载安装包实测 SHA-256（默认不下载）',
      '  --only=id1,id2     只处理指定条目',
      '  --limit=20         最多处理 N 个条目（按目录顺序）',
      '  --include-has      连已有校验和的条目一起复核',
      '  --platform=a,b     只处理指定平台（默认三个都处理）',
      '  --max-mb=300       单个文件超过该体积则跳过实测',
      '  --budget-mb=4000   本轮实测总流量上限',
      '  --concurrency=4    并发条目数',
      '  --json=PATH        额外输出机器可读结果（可再用 --from=PATH 回填）',
      '  --from=PATH        跳过挖掘，直接使用上次 JSON 报告（需配合 --apply）',
      '  --strict           有实测不一致时以非零状态退出（CI 用）',
    ],
  });
}
const APPLY = args.has('apply');
const VERIFY = args.has('verify');
const INCLUDE_HAS = args.has('include-has');
const STRICT = args.has('strict');
const ONLY = new Set((args.get('only') ?? '').split(',').filter(Boolean));
const LIMIT = Number(args.get('limit') ?? 0);
const MAX_BYTES = Number(args.get('max-mb') ?? 300) * 1024 * 1024;
const CONCURRENCY = Math.max(1, Number(args.get('concurrency') ?? 4));
const JSON_PATH = args.get('json');
const FROM = args.get('from');
const PLATFORMS = (args.get('platform') ?? 'windows,macos,linux').split(',').filter(Boolean);
let budgetLeft = Number(args.get('budget-mb') ?? 4000) * 1024 * 1024;

const c = createPalette();
const started = Date.now();

function baseName(url) {
  try {
    const name = decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '');
    return name || '';
  } catch {
    return '';
  }
}

async function fetchText(url, timeout = MANIFEST_TIMEOUT, attempts = 2) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const resp = await fetch(url, {
        headers: { 'user-agent': UA },
        signal: AbortSignal.timeout(timeout),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const text = await resp.text();
      if (text.length > MANIFEST_MAX_BYTES) throw new Error('清单文件过大');
      return text;
    } catch (e) {
      if (attempt === attempts) throw e;
    }
  }
  return '';
}

/** GitHub Release 资产列表（expanded_assets 页面，不耗 API 配额） */
async function releaseAssets(repo, version, tagHint) {
  const tags = [...new Set([tagHint, `v${version}`, version].filter(Boolean))];
  for (const tag of tags) {
    try {
      const html = await fetchText(
        `https://github.com/${repo}/releases/expanded_assets/${encodeURIComponent(tag)}`,
        12000,
        1,
      );
      const assets = [];
      const re = /href="(\/[^"]+\/releases\/download\/([^/"]+)\/([^"/]+))"/g;
      for (const match of html.matchAll(re)) {
        const assetTag = decodeURIComponent(match[2]);
        // tag 不匹配说明页面回退到了别的版本，宁可放弃也不张冠李戴
        if (assetTag !== tag) continue;
        assets.push({
          name: decodeURIComponent(match[3]),
          url: `https://github.com${match[1]}`,
        });
      }
      if (assets.length > 0) return { tag, assets };
    } catch {
      // 尝试下一个 tag 形式
    }
  }
  return null;
}

/** 策略 1：条目显式配置的官方清单 */
async function fromExplicit(entry, target) {
  const cfg = entry.versionSync?.checksum;
  if (!cfg?.url) return null;
  const url = replaceVars(cfg.url, entry.version);
  const text = await fetchText(url, 25000, 3);
  const pattern = cfg.fileMatch?.[target.platform];
  if (pattern) {
    let re;
    try {
      re = new RegExp(replaceVars(pattern, entry.version));
    } catch {
      re = null;
    }
    // fileMatch 可能带目录（如 Mozilla 的 win64/zh-CN/…），要匹配整行而非 basename
    const line = re ? text.split(/\r?\n/).find((l) => re.test(l)) : undefined;
    const hash = line ? [...parseChecksumManifest(line).values()][0] : null;
    if (hash) return { hash, source: '配置清单' };
  }
  const hash = pickChecksum(parseChecksumManifest(text), target.filename);
  return hash ? { hash, source: '配置清单' } : null;
}

/** 策略 2：GitHub Release 资产中的校验和文件 */
async function fromGithub(entry, target, release) {
  if (!release) return null;
  const lower = target.filename.toLowerCase();
  const candidates = release.assets
    .filter((a) => isChecksumAssetName(a.name) && !isSignatureAssetName(a.name))
    .sort((a, b) => {
      const score = (name) => {
        const n = name.toLowerCase();
        if (n.startsWith(`${lower}.`)) return 0;
        if (/checksums?|sha256sums?/.test(n)) return 1;
        return 2;
      };
      return score(a.name) - score(b.name);
    })
    .slice(0, 4);
  for (const candidate of candidates) {
    try {
      const map = parseChecksumManifest(await fetchText(candidate.url, 8000, 1));
      // 侧车文件（xxx.zip.sha256.txt）偶尔写的是包内路径名而非资产名，
      // 只要文件只有一行哈希，就可以安全地认为它属于该资产
      const sidecar = candidate.name.toLowerCase().startsWith(`${lower}.`);
      const hash = pickChecksum(map, target.filename)
        ?? (sidecar && map.size === 1 ? [...map.values()][0] : null);
      if (hash) return { hash, source: `GitHub 资产 ${candidate.name}` };
    } catch {
      // 单个资产失败不影响下一个
    }
  }
  return null;
}

/** 策略 3：厂商自己的机器可读清单 */
async function fromVendor(target) {
  let host = '';
  try {
    host = new URL(target.url).hostname;
  } catch {
    return null;
  }
  if (host === 'go.dev' || host === 'golang.org') {
    const list = JSON.parse(await fetchText('https://go.dev/dl/?mode=json&include=all', 15000, 1));
    const release = Array.isArray(list)
      ? list.find((r) => r?.version === `go${target.version}` || r?.version === target.version)
      : null;
    if (!release?.files) return null;
    const file = release.files.find((f) => f?.filename === target.filename);
    return typeof file?.sha256 === 'string' ? { hash: file.sha256, source: 'go.dev JSON' } : null;
  }
  if (host.endsWith('mozilla.net') || host.endsWith('mozilla.org')) {
    // Mozilla 每个版本目录下有 SHA256SUMS（相对路径 + 哈希），按文件名匹配
    const product = /\/pub\/(firefox|thunderbird)\//.exec(target.url)?.[1];
    if (!product) return null;
    const map = parseChecksumManifest(
      await fetchText(
        `https://download-installer.cdn.mozilla.net/pub/${product}/releases/${target.version}/SHA256SUMS`,
        15000,
        1,
      ),
    );
    const hash = pickChecksum(map, target.filename);
    return hash ? { hash, source: `mozilla.org ${product}` } : null;
  }
  if (host === 'nodejs.org') {
    const version = String(target.version).replace(/^v/, '');
    const map = parseChecksumManifest(
      await fetchText(`https://nodejs.org/dist/v${version}/SHASUMS256.txt`, 8000, 1),
    );
    const hash = pickChecksum(map, target.filename);
    return hash ? { hash, source: 'nodejs.org 清单' } : null;
  }
  return null;
}

/**
 * 策略 4：安装包同目录的侧车文件。
 *
 * 探测全部并发（不存在才是常态），每个平台取第一个命中；串行探测在
 * 没有侧车的厂商上会白等 3×5 个超时，单条目就能拖满一分钟。
 */
const SIDECARS = ['.sigstore', '.sha256', '.sha256sum'];

async function probeSidecar(target, suffix) {
  const sigstore = suffix.startsWith('.sigstore');
  try {
    // Sigstore bundle 是唯一来源（如 Python），给它更宽的超时与一次重试
    const text = await fetchText(`${target.url}${suffix}`, sigstore ? 12000 : 6000, sigstore ? 2 : 1);
    if (suffix.startsWith('.sigstore')) {
      const bundle = JSON.parse(text);
      const digest = bundle?.messageSignature?.messageDigest;
      if (digest?.algorithm === 'SHA2_256' && typeof digest.digest === 'string') {
        const hex = Buffer.from(digest.digest, 'base64').toString('hex');
        if (/^[a-f0-9]{64}$/.test(hex)) {
          return { platform: target.platform, hash: hex, source: `Sigstore 签名 ${suffix}` };
        }
      }
      return null;
    }
    const map = parseChecksumManifest(text);
    const hash = pickChecksum(map, target.filename) ?? (map.size === 1 ? [...map.values()][0] : null);
    return hash ? { platform: target.platform, hash, source: `侧车 ${suffix}` } : null;
  } catch {
    return null;
  }
}

async function probeSidecars(targets) {
  const hits = await Promise.all(
    targets.flatMap((target) => SIDECARS.map((suffix) => probeSidecar(target, suffix))),
  );
  const byPlatform = {};
  for (const hit of hits) {
    if (hit && !byPlatform[hit.platform]) byPlatform[hit.platform] = hit;
  }
  return byPlatform;
}

/** 下载并重算 SHA-256；超限返回 skipped 而不是抛错 */
async function hashRemote(url, capBytes) {
  const resp = await fetch(url, {
    headers: { 'user-agent': UA },
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const type = resp.headers.get('content-type') ?? '';
  if (type.startsWith('text/html')) throw new Error('返回了 HTML 页面');
  const size = Number(resp.headers.get('content-length') ?? 0);
  if (size > capBytes) return { skipped: true, size };
  const hash = createHash('sha256');
  let total = 0;
  for await (const chunk of resp.body) {
    total += chunk.length;
    if (total > capBytes) {
      await resp.body.cancel().catch(() => {});
      return { skipped: true, size: total };
    }
    hash.update(chunk);
  }
  return { hash: hash.digest('hex'), size: total };
}

/** catalog 里的 platformUrls 可能仍是 {version} 模板，按同步器的同一套规则展开 */
function resolveUrl(url, version) {
  return replaceVars(url, String(version));
}

/** 从 GitHub 资产直链反推 release tag（比拿版本号猜 vX / X 可靠） */
function tagFromUrl(url, repo) {
  const escaped = repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`^https://github\\.com/${escaped}/releases/download/([^/]+)/`, 'i').exec(url);
  return match ? decodeURIComponent(match[1]) : null;
}

function platformTargets(entry) {
  const urls = { ...(entry.platformUrls ?? {}) };
  if (!urls.windows && entry.originalUrl) urls.windows = entry.originalUrl;
  return ['windows', 'macos', 'linux']
    .filter((p) => PLATFORMS.includes(p) && typeof urls[p] === 'string' && urls[p])
    .map((platform) => {
      const url = resolveUrl(urls[platform], entry.version);
      return { platform, url, filename: baseName(url), version: entry.version };
    });
}

async function mineEntry(entry) {
  const targets = platformTargets(entry);
  if (targets.length === 0) return { id: entry.id, skipped: '无下载链接' };

  const repo = entry.versionSync?.type === 'github-releases' ? entry.versionSync.repo : null;
  const tagHint = repo ? targets.map((t) => tagFromUrl(t.url, repo)).find(Boolean) ?? null : null;
  const release = repo ? await releaseAssets(repo, entry.version, tagHint).catch(() => null) : null;
  const signatures = release
    ? release.assets.filter((a) => isSignatureAssetName(a.name)).map((a) => a.name)
    : [];

  // GitHub 资产的校验和文件已经列过，侧车探测只对直链厂商有意义；
  // release 页拉取失败时也不再去 github.com 上逐个试侧车（大概率被限流）
  const sidecars = release || repo ? {} : await probeSidecars(targets);

  const found = {};
  for (const target of targets) {
    if (!target.filename) continue;
    let hit = null;
    for (const strategy of [
      () => fromExplicit(entry, target),
      () => fromGithub(entry, target, release),
      () => fromVendor(target),
    ]) {
      try {
        hit = await strategy();
      } catch {
        hit = null;
      }
      if (hit) break;
    }
    if (!hit && sidecars[target.platform]) {
      const { hash, source } = sidecars[target.platform];
      hit = { hash, source };
    }
    if (hit) found[target.platform] = { ...hit, target };
  }

  const result = {
    id: entry.id,
    name: entry.name,
    version: entry.version,
    checksums: {},
    sources: {},
    verify: {},
    signatures,
  };
  for (const [platform, item] of Object.entries(found)) {
    result.checksums[platform] = item.hash;
    result.sources[platform] = item.source;
    if (VERIFY) {
      const cap = Math.min(MAX_BYTES, budgetLeft);
      if (cap <= 0) {
        result.verify[platform] = 'skipped';
        continue;
      }
      try {
        const out = await hashRemote(item.target.url, cap);
        if (out.skipped) {
          result.verify[platform] = 'skipped';
        } else {
          budgetLeft -= out.size;
          result.verify[platform] = out.hash === item.hash ? 'ok' : `mismatch(${out.hash.slice(0, 12)})`;
        }
      } catch (e) {
        result.verify[platform] = `error(${String(e.message ?? e).slice(0, 40)})`;
      }
    }
  }
  return result;
}

function applyResults(results) {
  const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
  const byId = new Map(catalog.map((entry) => [entry.id, entry]));
  let touched = 0;
  let platforms = 0;
  for (const result of results) {
    const entry = byId.get(result.id);
    if (!entry) continue;
    const usable = Object.entries(result.checksums ?? {}).filter(([platform]) => {
      const verdict = (result.verify ?? {})[platform];
      return verdict === undefined || verdict === 'ok' || verdict === 'skipped';
    });
    if (usable.length === 0) continue;
    entry.checksums = { ...(entry.checksums ?? {}) };
    for (const [platform, hash] of usable) {
      if (entry.checksums[platform] === hash) continue;
      entry.checksums[platform] = hash;
      platforms++;
    }
    entry.sha256 = entry.checksums.windows ?? entry.sha256 ?? '';
    touched++;
  }
  if (touched === 0) return { touched, platforms };
  const json = `${JSON.stringify(catalog, null, 2)}\n`;
  writeFileSync(catalogPath, json, 'utf8');
  writeFileSync(sharedPath, json, 'utf8');
  return { touched, platforms };
}

function printRow(result) {
  const parts = Object.entries(result.checksums).map(([platform, hash]) => {
    const verdict = result.verify[platform];
    const mark =
      verdict === 'ok' ? c.green('实测通过')
      : verdict === undefined ? c.dim('仅清单')
      : verdict === 'skipped' ? c.yellow('未实测')
      : c.red(verdict);
    const source = result.sources[platform];
    return `${platform}:${hash.slice(0, 8)}… ${c.dim(source)} ${mark}`;
  });
  console.log(`  ${c.bold(result.id.padEnd(26))} ${parts.join('  ')}`);
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} 超时`)), ms);
  });
  promise.catch(() => {}); // 超时后原任务仍可能失败，避免未处理拒绝
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function main() {
  // 先挖掘、后审阅、再写回：--from 直接复用上次 --json 的报告
  if (FROM) {
    const payload = JSON.parse(readFileSync(FROM, 'utf8'));
    const results = Array.isArray(payload) ? payload : (payload.results ?? []);
    console.log(`\n${c.bold('校验和回填')} ${results.length} 条结果${APPLY ? ' · 写回' : ''}`);
    const mismatched = printSummary(results);
    if (STRICT && mismatched.length > 0) process.exitCode = 1;
    return;
  }

  const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
  let rows = catalog.filter((entry) => {
    if (entry.webTool || entry.unavailable) return false;
    if (ONLY.size > 0) return ONLY.has(entry.id);
    return INCLUDE_HAS || !entry.sha256;
  });
  if (LIMIT > 0) rows = rows.slice(0, LIMIT);

  console.log(
    `\n${c.bold('校验和挖掘')} ${rows.length} 个条目 · ${VERIFY ? `实测上限 ${MAX_BYTES / 1048576}MB/文件` : '不下载'}${APPLY ? ' · 写回' : ''}\n`,
  );

  const results = [];
  for (let i = 0; i < rows.length; i += CONCURRENCY) {
    const batch = rows.slice(i, i + CONCURRENCY);
    const done = await Promise.all(
      batch.map((entry) =>
        withTimeout(mineEntry(entry), 100_000, entry.id).catch((e) => ({
          id: entry.id,
          skipped: String(e.message ?? e),
        })),
      ),
    );
    for (const result of done) {
      results.push(result);
      if (Object.keys(result.checksums ?? {}).length > 0) printRow(result);
    }
    process.stdout.write(c.dim(`\r  进度 ${Math.min(i + CONCURRENCY, rows.length)}/${rows.length}`));
  }
  console.log('');

  printSummary(results);

  if (JSON_PATH) {
    writeFileSync(
      JSON_PATH,
      `${JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2)}\n`,
      'utf8',
    );
    console.log(c.dim(`  JSON → ${JSON_PATH}`));
  }
}

/** 汇总并（在 --apply 时）写回；返回不一致清单供 --strict 判断 */
function printSummary(results) {
  const mined = results.filter((r) => Object.keys(r.checksums ?? {}).length > 0);
  const verified = results.filter((r) => Object.values(r.verify ?? {}).includes('ok'));
  const mismatched = results.flatMap((r) =>
    Object.entries(r.verify ?? {}).filter(([, v]) => String(v).startsWith('mismatch')).map(([p]) => `${r.id}/${p}`),
  );
  const signed = results.filter((r) => (r.signatures ?? []).length > 0);

  console.log(
    `\n${c.green(`✓ ${mined.length} 个条目挖到校验和`)}` +
      (VERIFY ? ` · 实测通过 ${verified.length}` : '') +
      (mismatched.length ? c.red(` · 不一致 ${mismatched.length}`) : '') +
      (signed.length ? ` · 带签名文件 ${signed.length}` : ''),
  );
  if (mismatched.length > 0) console.log(`  不一致：${mismatched.join(', ')}`);

  if (APPLY) {
    const { touched, platforms } = applyResults(results);
    console.log(`✓ 已写入 ${touched} 个条目、${platforms} 个平台校验和（含 shared 镜像）`);
    if (touched > 0) console.log(c.dim('  提示：下次 npm run ci 会校验目录结构；部署前记得提交。'));
  } else if (mined.length > 0) {
    console.log(c.dim(`  未写入；确认无误后加 --apply（${formatMs(Date.now() - started)}）`));
  }

  if (STRICT && mismatched.length > 0) process.exitCode = 1;
  return mismatched;
}

await main();
