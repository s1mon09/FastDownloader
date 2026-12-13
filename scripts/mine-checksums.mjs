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
      '  --no-api           不调用 GitHub API（默认会用它取 asset digest，最权威）',
      '  --api-only         只查 GitHub API digest（省配额，配合 GITHUB_TOKEN 全量扫）',
      '  --api-delay=450    GitHub API 请求间隔（毫秒，无 token 默认 450）',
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
const NO_API = args.has('no-api');
const API_ONLY = args.has('api-only');
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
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

/**
 * GitHub Release 资产的 digest（GitHub 侧算好的 sha256，比解析校验和文件更权威）。
 *
 * 匿名配额 60 次/小时且按出口 IP 计，有 GITHUB_TOKEN 时 5000 次；每个 repo+tag
 * 只发一次请求，同 repo 的多个条目复用缓存。配额耗尽后整轮停用 API，后续条目
 * 退回 HTML 资产页与校验和文件，避免整轮卡死或把剩余配额烧在错误重试上。
 */
const apiCache = new Map();
const apiState = { blocked: false, resetAt: 0, remaining: null, calls: 0 };

const API_DELAY = Math.max(0, Number(args.get('api-delay') ?? (GITHUB_TOKEN ? 150 : 450)));
let lastApiCall = 0;

/** 无认证时 GitHub 对连续请求有二级限流，请求之间必须留间隔 */
async function apiThrottle() {
  const wait = lastApiCall + API_DELAY - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastApiCall = Date.now();
}

async function githubReleaseDigests(repo, tag) {
  const key = `${repo}@${tag}`;
  if (apiCache.has(key)) return apiCache.get(key);
  if (NO_API || apiState.blocked) return null;
  const headers = { accept: 'application/vnd.github+json', 'user-agent': UA };
  if (GITHUB_TOKEN) headers.authorization = `Bearer ${GITHUB_TOKEN}`;
  const url = `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`;
  let resp;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await apiThrottle();
      apiState.calls++;
      resp = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
    } catch {
      apiCache.set(key, null);
      return null;
    }
    const remaining = Number(resp.headers.get('x-ratelimit-remaining') ?? -1);
    if (remaining >= 0) apiState.remaining = remaining;
    if ((resp.status === 403 || resp.status === 429) && remaining > 0 && attempt === 0) {
      // 二级限流（配额未耗尽）：退避一次再试，别把整轮 API 关掉
      await new Promise((resolve) => setTimeout(resolve, 6000));
      continue;
    }
    break;
  }
  if (resp.status === 403 || resp.status === 429) {
    const remaining = Number(resp.headers.get('x-ratelimit-remaining') ?? 0);
    if (remaining <= 0) {
      apiState.blocked = true;
      apiState.resetAt = Number(resp.headers.get('x-ratelimit-reset') ?? 0) * 1000;
    }
    apiCache.set(key, null);
    return null;
  }
  if (!resp.ok) {
    apiCache.set(key, null);
    return null;
  }
  const json = await resp.json();
  const digests = new Map();
  const assets = [];
  for (const asset of json.assets ?? []) {
    if (typeof asset?.digest === 'string' && asset.digest.startsWith('sha256:')) {
      digests.set(asset.name, asset.digest.slice(7));
    }
    if (typeof asset?.browser_download_url === 'string') {
      assets.push({ name: String(asset.name), url: asset.browser_download_url });
    }
  }
  const release = { digests, assets };
  apiCache.set(key, release);
  return release;
}

/** 通用 GitHub API 读取（带节流与配额熔断），失败返回 null */
async function githubApiJson(url) {
  if (NO_API || apiState.blocked) return null;
  const headers = { accept: 'application/vnd.github+json', 'user-agent': UA };
  if (GITHUB_TOKEN) headers.authorization = `Bearer ${GITHUB_TOKEN}`;
  try {
    await apiThrottle();
    apiState.calls++;
    const resp = await fetch(url, { headers, signal: AbortSignal.timeout(12000) });
    if (resp.status === 403 || resp.status === 429) {
      const remaining = Number(resp.headers.get('x-ratelimit-remaining') ?? 0);
      if (remaining <= 0) {
        apiState.blocked = true;
        apiState.resetAt = Number(resp.headers.get('x-ratelimit-reset') ?? 0) * 1000;
      }
      return null;
    }
    return resp.ok ? await resp.json() : null;
  } catch {
    return null;
  }
}

/** 策略 2a：按资产名取 GitHub 计算的 digest（命中即最可信） */
async function fromGithubDigest(target, repo, tags, pageDigests) {
  if (!repo) return null;
  // 资产页直接标了 sha256:<hash>，先用它，省一次 API 配额
  const fromPage =
    pageDigests?.get(target.filename) ??
    [...(pageDigests ?? [])].find(([name]) => name.toLowerCase() === target.filename.toLowerCase())?.[1];
  if (fromPage) return { hash: fromPage, source: 'GitHub 资产摘要' };
  for (const tag of tags) {
    const release = await githubReleaseDigests(repo, tag);
    if (!release) continue;
    const exact = release.digests.get(target.filename);
    const loose = exact
      ? null
      : [...release.digests].find(([name]) => name.toLowerCase() === target.filename.toLowerCase())?.[1];
    const hash = exact ?? loose;
    if (hash) return { hash, source: 'GitHub asset digest' };
  }
  return null;
}

/**
 * 策略 2b：API 返回的资产列表里找官方校验和文件。
 *
 * 老 Release 的资产没有 digest（GitHub 只对较新上传的资产计算），但常带
 * `xxx.zip.sha256.txt`。这里复用同一个 release 响应，不再额外消耗配额。
 */
async function fromGithubApiFile(target, repo, tags) {
  if (!repo) return null;
  const lower = target.filename.toLowerCase();
  for (const tag of tags) {
    const release = await githubReleaseDigests(repo, tag);
    if (!release || release.assets.length === 0) continue;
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
      .slice(0, 3);
    for (const candidate of candidates) {
      try {
        // 校验和文件在 objects.githubusercontent.com，跨境链路比 API 慢，多给点时间
        const map = parseChecksumManifest(await fetchText(candidate.url, 20000, 3));
        const sidecar = candidate.name.toLowerCase().startsWith(`${lower}.`);
        const hash = pickChecksum(map, target.filename)
          ?? (sidecar && map.size === 1 ? [...map.values()][0] : null);
        if (hash) return { hash, source: `GitHub 资产 ${candidate.name}` };
      } catch {
        // 单个资产失败不影响下一个
      }
    }
  }
  return null;
}

/**
 * GitHub Release 资产列表（expanded_assets 页面，不耗 API 配额）。
 *
 * 页面里每个资产旁边都标了 GitHub 计算的摘要（`sha256:<hash>`），老 Release
 * 也可能有；直接拿它当哈希，比再调 API 或解析校验和文件都稳。资产名从
 * `aria-label="Copy to clipboard digest for <name>"` 取，避免和相邻行串台。
 */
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
      const digests = new Map();
      const digestRe = /aria-label="Copy to clipboard digest for ([^"]+)"[^>]*?value="sha256:([a-f0-9]{64})"/g;
      for (const match of html.matchAll(digestRe)) {
        const name = match[1]
          .replace(/&amp;/g, '&')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>');
        if (!digests.has(name)) digests.set(name, match[2]);
      }
      if (assets.length > 0) return { tag, assets, digests };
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
  if ((host.endsWith('mozilla.net') || host.endsWith('mozilla.org')) && host !== 'download.mozilla.org') {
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
  if (host === 'storage.googleapis.com' && target.url.includes('flutter_infra_release')) {
    // Flutter 的发布清单里每条都带 sha256（archive 名即文件名）
    const os = target.platform === 'windows' ? 'windows' : target.platform === 'macos' ? 'macos' : 'linux';
    const list = JSON.parse(
      await fetchText(
        `https://storage.googleapis.com/flutter_infra_release/releases/releases_${os}.json`,
        20000,
        1,
      ),
    );
    const releases = list.releases ?? [];
    const rel =
      releases.find((r) => r?.version === target.version) ??
      releases.find((r) => baseName(String(r?.archive ?? '')) === target.filename);
    const hash = typeof rel?.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(rel.sha256) ? rel.sha256 : null;
    return hash ? { hash, source: 'Flutter 发布清单' } : null;
  }
  if (host === 'nodejs.org') {
    const version = String(target.version).replace(/^v/, '');
    const map = parseChecksumManifest(
      await fetchText(`https://nodejs.org/dist/v${version}/SHASUMS256.txt`, 8000, 1),
    );
    const hash = pickChecksum(map, target.filename);
    return hash ? { hash, source: 'nodejs.org 清单' } : null;
  }
  if (host === 'download.mozilla.org') {
    // 文件名由 mozillaDownloadName 还原，这里只负责按 en-US 过滤后匹配
    const product = /[?&]product=(thunderbird|firefox)-/.exec(target.url)?.[1];
    const version = String(target.version);
    if (!product) return null;
    const text = await fetchText(
      `https://archive.mozilla.org/pub/${product}/releases/${version}/SHA256SUMS`,
      20000,
      2,
    );
    // 同一文件名在几十种语言目录下重复出现，必须只取 en-US，否则会拿到别的语言包哈希
    const enUs = text.split(/\r?\n/).filter((line) => line.includes('/en-US/'));
    const hash = pickChecksum(parseChecksumManifest(enUs.join('\n')), target.filename);
    return hash ? { hash, source: `mozilla.org ${product} SHA256SUMS` } : null;
  }
  if (host === 'the.earth.li' && target.url.includes('/putty/')) {
    const map = parseChecksumManifest(
      await fetchText(`https://the.earth.li/~sgtatham/putty/${target.version}/sha256sums`, 12000, 2),
    );
    const hash = pickChecksum(map, target.filename);
    return hash ? { hash, source: 'putty sha256sums' } : null;
  }
  if (host === 'update.code.visualstudio.com') {
    // VS Code 的更新接口按 commit 取，返回体里直接给了 sha256hash
    const segments = new URL(target.url).pathname.split('/').filter(Boolean);
    const [version, platform] = segments;
    if (!version || !platform) return null;
    const latestUrl = `https://update.code.visualstudio.com/api/update/${platform}/stable/latest`;
    const latest = JSON.parse(await fetchText(latestUrl, 12000, 1));
    let info = latest?.productVersion === version ? latest : null;
    if (!info) {
      // 目录版本落后于线上时，先按 tag 找 commit，再查该 commit 的元数据
      const ref = await githubApiJson(
        `https://api.github.com/repos/microsoft/vscode/git/ref/tags/${encodeURIComponent(version)}`,
      );
      const commit = ref?.object?.sha;
      if (!commit) return null;
      info = JSON.parse(
        await fetchText(`https://update.code.visualstudio.com/api/update/${platform}/stable/${commit}`, 12000, 1),
      );
    }
    const hash = typeof info?.sha256hash === 'string' ? info.sha256hash.toLowerCase() : null;
    return hash && /^[a-f0-9]{64}$/.test(hash) ? { hash, source: 'VS Code 更新接口' } : null;
  }
  return null;
}

/**
 * 策略 4：安装包同目录的侧车文件。
 *
 * 探测全部并发（不存在才是常态），每个平台取第一个命中；串行探测在
 * 没有侧车的厂商上会白等 3×5 个超时，单条目就能拖满一分钟。
 */
const SIDECARS = ['.sigstore', '.sha256', '.sha256.txt', '.sha256sum', '.sha256sums', '.checksums.sha256'];

/**
 * 国内镜像只同步安装包，不同步校验和文件（对 .sha256 常返回 200 的 HTML 软 404），
 * 因此在镜像上探不到时回退到上游原站。路径一一对应，文件名不变。
 */
const MIRROR_FALLBACKS = [
  [
    /^https:\/\/mirrors\.huaweicloud\.com\/libreoffice\/libreoffice\//,
    'https://download.documentfoundation.org/libreoffice/',
  ],
];

function upstreamUrls(url) {
  const out = [];
  for (const [pattern, replacement] of MIRROR_FALLBACKS) {
    if (pattern.test(url)) out.push(url.replace(pattern, replacement));
  }
  return out;
}

async function probeSidecar(target, suffix) {
  const sigstore = suffix.startsWith('.sigstore');
  for (const base of [target.url, ...upstreamUrls(target.url)]) {
    try {
      // Sigstore bundle 是唯一来源（如 Python），给它更宽的超时与一次重试
      const text = await fetchText(`${base}${suffix}`, sigstore ? 12000 : 6000, sigstore ? 2 : 1);
      if (sigstore) {
        const bundle = JSON.parse(text);
        const digest = bundle?.messageSignature?.messageDigest;
        if (digest?.algorithm === 'SHA2_256' && typeof digest.digest === 'string') {
          const hex = Buffer.from(digest.digest, 'base64').toString('hex');
          if (/^[a-f0-9]{64}$/.test(hex)) {
            return { platform: target.platform, hash: hex, source: `Sigstore 签名 ${suffix}` };
          }
        }
        continue;
      }
      const map = parseChecksumManifest(text);
      const hash = pickChecksum(map, target.filename) ?? (map.size === 1 ? [...map.values()][0] : null);
      if (hash) return { platform: target.platform, hash, source: `侧车 ${suffix}` };
    } catch {
      // 侧车不存在是常态，继续下一个候选
    }
  }
  return null;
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

/**
 * 策略 4b：安装包所在目录下的汇总清单。
 *
 * VirtualBox、FileZilla 这类只在目录里放一个 SHA256SUMS，文件名不带扩展。
 * 同目录只拉一次，再按文件名分配；匹配不到就当作没有，绝不取「第一行」。
 */
const DIR_MANIFESTS = ['SHA256SUMS', 'SHA256SUMS.txt', 'sha256sums.txt', 'checksums.txt'];

async function probeDirManifests(targets) {
  const byPlatform = {};
  const dirs = new Map();
  for (const target of targets) {
    const cut = target.url.lastIndexOf('/');
    if (cut < 0) continue;
    const dir = target.url.slice(0, cut + 1);
    if (!dirs.has(dir)) dirs.set(dir, []);
    dirs.get(dir).push(target);
  }
  for (const [dir, list] of dirs) {
    const maps = await Promise.all(
      DIR_MANIFESTS.map(async (name) => {
        try {
          return { name, map: parseChecksumManifest(await fetchText(dir + name, 8000, 1)) };
        } catch {
          return null;
        }
      }),
    );
    for (const item of maps) {
      if (!item || item.map.size === 0) continue;
      for (const target of list) {
        if (byPlatform[target.platform]) continue;
        const hash = pickChecksum(item.map, target.filename);
        if (hash) byPlatform[target.platform] = { hash, source: `同目录 ${item.name}` };
      }
      if (list.every((t) => byPlatform[t.platform])) break;
    }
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

/** 从 GitHub 直链反推 repo（部分条目 versionSync 不是 github-releases，但资产在 GitHub） */
function repoFromUrl(url) {
  const match = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases\/download\//i.exec(url);
  return match ? match[1] : null;
}

/**
 * 从 GitHub 资产直链反推 release tag（比拿版本号猜 vX / X 可靠）。
 *
 * 部分仓库用带斜杠的 tag（kustomize/v5.8.3），所以取「download/ 之后、资产名
 * 之前」的整段，而不是第一个路径段。
 */
function tagFromUrl(url, repo) {
  const escaped = repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`^https://github\\.com/${escaped}/releases/download/(.+)/[^/]+$`, 'i').exec(url);
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * Mozilla 的下载链接是 `?product=&os=&lang=` 查询串，路径里没有文件名。
 * 它的安装包命名是固定的，按 os 还原出文件名，供清单匹配与日志使用。
 */
function mozillaDownloadName(url, version) {
  const product = /[?&]product=(thunderbird|firefox)-/.exec(url)?.[1];
  const os = /[?&]os=([\w-]+)/.exec(url)?.[1];
  if (!product || !os) return '';
  const v = String(version);
  if (product === 'thunderbird') {
    if (os === 'win64' || os === 'win32') return `Thunderbird Setup ${v}.exe`;
    if (os === 'osx') return `Thunderbird ${v}.dmg`;
    if (os === 'linux64') return `thunderbird-${v}.tar.xz`;
  }
  if (product === 'firefox') {
    if (os === 'win64' || os === 'win32') return `Firefox Setup ${v}.exe`;
    if (os === 'osx') return `Firefox ${v}.dmg`;
    if (os === 'linux64') return `firefox-${v}.tar.xz`;
  }
  return '';
}

function platformTargets(entry) {
  const urls = { ...(entry.platformUrls ?? {}) };
  // originalUrl 兜底只对 Windows 条目成立：macOS 专属条目的 originalUrl 是 .dmg，
  // 当成 windows 会把同一个哈希挂到错误平台
  const platforms = new Set(entry.platforms ?? ['windows', 'macos', 'linux']);
  if (!urls.windows && entry.originalUrl && platforms.has('windows')) urls.windows = entry.originalUrl;
  return ['windows', 'macos', 'linux']
    .filter((p) => PLATFORMS.includes(p) && typeof urls[p] === 'string' && urls[p])
    .map((platform) => {
      const url = resolveUrl(urls[platform], entry.version);
      return {
        platform,
        url,
        filename: baseName(url) || mozillaDownloadName(url, entry.version),
        version: entry.version,
      };
    });
}

async function mineEntry(entry) {
  const targets = platformTargets(entry);
  if (targets.length === 0) return { id: entry.id, skipped: '无下载链接' };

  const repo =
    (entry.versionSync?.type === 'github-releases' ? entry.versionSync.repo : null) ??
    targets.map((t) => repoFromUrl(t.url)).find(Boolean) ??
    null;
  const tagHint = repo ? targets.map((t) => tagFromUrl(t.url, repo)).find(Boolean) ?? null : null;
  const tags = [...new Set([tagHint, `v${entry.version}`, String(entry.version)].filter(Boolean))];
  const release =
    repo && !API_ONLY ? await releaseAssets(repo, entry.version, tagHint).catch(() => null) : null;
  const signatures = release
    ? release.assets.filter((a) => isSignatureAssetName(a.name)).map((a) => a.name)
    : [];

  // GitHub 资产的校验和文件已在 release 页列过，只有直链厂商才值得探侧车与同目录清单
  const isGithubUrl = targets.some((t) => /^https:\/\/github\.com\//i.test(t.url));
  const sidecars = isGithubUrl || API_ONLY ? {} : await probeSidecars(targets);
  const dirMaps = isGithubUrl || API_ONLY ? {} : await probeDirManifests(targets);

  const found = {};
  for (const target of targets) {
    if (!target.filename) continue;
    let hit = null;
    const strategies = [
      () => fromExplicit(entry, target),
      () => fromGithubDigest(target, repo, tags, release?.digests),
      () => fromGithubApiFile(target, repo, tags),
      () => fromGithub(entry, target, release),
      () => fromVendor(target),
    ];
    for (const strategy of API_ONLY ? strategies.slice(1, 3) : strategies) {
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
    if (!hit && dirMaps[target.platform]) {
      const { hash, source } = dirMaps[target.platform];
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
  // 已有 sha256 但缺平台哈希的条目同样要挖：只给 Windows 填过、macOS/Linux
  // 仍空着的情况很常见，用 sha256 是否存在当开关会永远补不上。
  const needsHash = (entry) => {
    const platforms = entry.platforms ?? [];
    if (platforms.length === 0) return !entry.sha256;
    return platforms.some((platform) => !entry.checksums?.[platform]);
  };
  let rows = catalog.filter((entry) => {
    if (entry.webTool || entry.unavailable) return false;
    if (ONLY.size > 0) return ONLY.has(entry.id);
    return INCLUDE_HAS || needsHash(entry);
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
