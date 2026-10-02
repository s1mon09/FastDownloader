import { API_BASE } from './api';

/**
 * GitHub 加速工具函数
 *
 * 负责解析用户粘贴的 GitHub 地址、判定其类型，并生成各类加速链接：
 * - 本平台代理（/api/gh，GET 流式转发，支持断点续传）
 * - 第三方公共加速前缀（ghproxy.net 等，同时支持 git clone）
 * - jsDelivr CDN（仅仓库内文件，不适用于 Releases 资产）
 */

/** GitHub 地址类型 */
export type GhKind = 'release' | 'archive' | 'raw' | 'blob' | 'repo' | 'gist' | 'other';

/** 解析结果 */
export interface GhParsed {
  kind: GhKind;
  /** 类型的中文说明 */
  kindLabel: string;
  /** 是否可由本平台代理直接下载（仓库/目录类无法代理） */
  proxyable: boolean;
  /** 可代理时的规范化 URL（blob 会被转换为 raw），否则为空串 */
  proxyUrl: string;
  /** 文件名（无则空串） */
  filename: string;
  /** git clone 地址；无法推导时为 null */
  cloneUrl: string | null;
  /** jsDelivr CDN 地址；不适用时为 null */
  jsdelivrUrl: string | null;
}

/** 公共 GitHub 加速前缀（第三方线路，作为本平台之外的备用选择） */
export interface GhProxyPrefix {
  id: string;
  name: string;
  prefix: string;
  note: string;
}

/**
 * 公共加速前缀列表。
 *
 * 这些是社区维护的公共 gh-proxy 实例，可用于 downloads 与 git clone。
 * 公共实例可用性会随时间变化，因此在本平台代理之外作为备用线路提供。
 */
export const GH_PROXY_PREFIXES: GhProxyPrefix[] = [
  { id: 'ghproxy-net', name: 'ghproxy.net', prefix: 'https://ghproxy.net/', note: '社区维护，支持 Releases 与 raw' },
  { id: 'gh-proxy', name: 'gh-proxy.com', prefix: 'https://gh-proxy.com/', note: '社区维护，支持 Releases 与 raw' },
  { id: 'ghfast', name: 'ghfast.top', prefix: 'https://ghfast.top/', note: '备用线路，偶发限速' },
  { id: 'llkk', name: 'gh.llkk.cc', prefix: 'https://gh.llkk.cc/', note: '备用线路' },
];

/** 拼接第三方加速前缀（公共实例均接受「前缀 + 原始 URL」的形式） */
export function withGhPrefix(prefix: string, githubUrl: string): string {
  return `${prefix}${githubUrl}`;
}

/**
 * 本平台代理地址。
 * inline=true 时不带 Content-Disposition，可用于 <script src> 等需要原样内容引用的场景。
 */
export function platformProxyUrl(githubUrl: string, inline = false): string {
  const q = new URLSearchParams({ url: githubUrl });
  if (inline) q.set('inline', '1');
  return `${API_BASE}/api/gh?${q.toString()}`;
}

const RE_RELEASE =
  /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/releases\/(?:download\/[^/]+|latest\/download)\/(.+?)\/?$/i;
const RE_ARCHIVE = /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/archive\/(.+?)\/?$/i;
const RE_CODELOAD = /^https?:\/\/codeload\.github\.com\/([^/]+)\/([^/]+)\/(.+?)\/?$/i;
const RE_RAW_PATH = /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/raw\/([^/]+)\/(.+?)\/?$/i;
const RE_BLOB = /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+?)\/?$/i;
const RE_RAW_HOST = /^https?:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+?)\/?$/i;
const RE_REPO = /^https?:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/i;
const RE_GIST = /^https?:\/\/(?:gist\.github\.com|gist\.githubusercontent\.com)\/(.+?)\/?$/i;
const RE_GITHUB = /^https?:\/\/(?:www\.)?github\.com\//i;
const RE_CODELOAD_HOST = /^https?:\/\/codeload\.github\.com\//i;
const RE_RAW_HOST_PREFIX = /^https?:\/\/raw\.githubusercontent\.com\//i;

/** 从路径中取最后一段作为文件名 */
function baseName(p: string): string {
  const seg = p.split('/').filter(Boolean).pop() ?? '';
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
}

/** 生成 jsDelivr 地址（仅仓库内文件可用，Releases 资产不支持） */
function jsdelivr(owner: string, repo: string, ref: string, path: string): string {
  return `https://cdn.jsdelivr.net/gh/${owner}/${repo}@${ref}/${path}`;
}

/**
 * 解析 GitHub 地址。
 *
 * 返回 null 表示不是 GitHub 地址；返回结果的 kind 为 'other' 表示是 GitHub 域名
 * 但非受支持的具体类型（如 Releases 列表页、Issue、Pull Request）。
 */
export function parseGithubUrl(input: string): GhParsed | null {
  const raw = input.trim();
  if (!raw) return null;
  if (!RE_GITHUB.test(raw) && !RE_RAW_HOST_PREFIX.test(raw) && !RE_CODELOAD_HOST.test(raw) && !RE_GIST.test(raw)) {
    return null;
  }

  // Releases 资产直链（支持 /releases/download/<tag>/<file> 与 /releases/latest/download/<file>）
  let m = RE_RELEASE.exec(raw);
  if (m) {
    const [, owner, repo, file] = m;
    return {
      kind: 'release',
      kindLabel: 'Release 资产',
      proxyable: true,
      proxyUrl: raw,
      filename: baseName(file),
      cloneUrl: `https://github.com/${owner}/${repo}.git`,
      jsdelivrUrl: null,
    };
  }

  // 源码归档（zip / tar.gz）
  m = RE_ARCHIVE.exec(raw);
  if (m) {
    const [, owner, repo, rest] = m;
    return {
      kind: 'archive',
      kindLabel: '源码归档',
      proxyable: true,
      proxyUrl: raw,
      filename: baseName(rest),
      cloneUrl: `https://github.com/${owner}/${repo}.git`,
      jsdelivrUrl: null,
    };
  }

  // codeload.github.com 归档直链（浏览器「Download ZIP」实际请求的地址）
  m = RE_CODELOAD.exec(raw);
  if (m) {
    const [, owner, repo, rest] = m;
    const segs = rest.split('/');
    const type = segs[0].toLowerCase(); // zip | tar.gz
    const ref = segs[segs.length - 1];
    const ext = type === 'tar.gz' ? 'tar.gz' : 'zip';
    return {
      kind: 'archive',
      kindLabel: '源码归档',
      proxyable: true,
      proxyUrl: raw,
      filename: `${repo}-${ref}.${ext}`,
      cloneUrl: `https://github.com/${owner}/${repo}.git`,
      jsdelivrUrl: null,
    };
  }

  // github.com/owner/repo/raw/ref/path → 规范化到 raw.githubusercontent.com
  m = RE_RAW_PATH.exec(raw);
  if (m) {
    const [, owner, repo, ref, path] = m;
    return {
      kind: 'raw',
      kindLabel: '源码文件 (raw)',
      proxyable: true,
      proxyUrl: `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${path}`,
      filename: baseName(path),
      cloneUrl: `https://github.com/${owner}/${repo}.git`,
      jsdelivrUrl: jsdelivr(owner, repo, ref, path),
    };
  }

  // raw.githubusercontent.com 直链
  m = RE_RAW_HOST.exec(raw);
  if (m) {
    const [, owner, repo, ref, path] = m;
    return {
      kind: 'raw',
      kindLabel: '源码文件 (raw)',
      proxyable: true,
      proxyUrl: raw,
      filename: baseName(path),
      cloneUrl: `https://github.com/${owner}/${repo}.git`,
      jsdelivrUrl: jsdelivr(owner, repo, ref, path),
    };
  }

  // blob 页面地址 → 转换为 raw（用户常直接复制浏览器地址栏）
  m = RE_BLOB.exec(raw);
  if (m) {
    const [, owner, repo, ref, path] = m;
    const canonical = `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${path}`;
    return {
      kind: 'blob',
      kindLabel: '源码文件 (已由 blob 转为 raw)',
      proxyable: true,
      proxyUrl: canonical,
      filename: baseName(path),
      cloneUrl: `https://github.com/${owner}/${repo}.git`,
      jsdelivrUrl: jsdelivr(owner, repo, ref, path),
    };
  }

  // Gist
  m = RE_GIST.exec(raw);
  if (m) {
    return {
      kind: 'gist',
      kindLabel: 'Gist 代码片段',
      proxyable: true,
      proxyUrl: raw,
      filename: baseName(m[1]),
      cloneUrl: null,
      jsdelivrUrl: null,
    };
  }

  // 仓库主页 → 仅提供 clone 加速
  m = RE_REPO.exec(raw);
  if (m) {
    const [, owner, repo] = m;
    return {
      kind: 'repo',
      kindLabel: '代码仓库',
      proxyable: false,
      proxyUrl: '',
      filename: '',
      cloneUrl: `https://github.com/${owner}/${repo}.git`,
      jsdelivrUrl: null,
    };
  }

  // 其他 GitHub 页面（Issues / PR / Releases 列表等）
  return {
    kind: 'other',
    kindLabel: 'GitHub 页面',
    proxyable: false,
    proxyUrl: '',
    filename: '',
    cloneUrl: null,
    jsdelivrUrl: null,
  };
}