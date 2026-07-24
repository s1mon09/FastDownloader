/**
 * HTML 目录列表解析器
 * 兼容 apache/nginx 目录列表，提取版本号和下载链接
 */
import type { VersionInfo } from './types';

/** 格式化文件大小 */
function formatSize(bytes: number): string {
  if (bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let size = bytes;
  while (size >= 1024 && i < units.length - 1) {
    size /= 1024;
    i++;
  }
  return `${size.toFixed(1)} ${units[i]}`;
}

/** 比较版本号（降序） */
function compareVersion(a: string, b: string): number {
  const parseVer = (v: string) => v.split(/[.\-+]/).map((x) => parseInt(x, 10) || 0);
  const pa = parseVer(a);
  const pb = parseVer(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da !== db) return db - da;
  }
  return 0;
}

/** 从文件名提取版本号 */
function extractVersion(fileName: string, softwareId: string): string | null {
  const patterns: Record<string, RegExp[]> = {
    python: [/python-(\d+\.\d+\.\d+)/, /(\d+\.\d+\.\d+)/],
    node: [/node-v(\d+\.\d+\.\d+)/, /v(\d+\.\d+\.\d+)/],
    go: [/go(\d+\.\d+\.\d+)/, /(\d+\.\d+\.\d+)/],
    rust: [/rust-(\d+\.\d+\.\d+)/, /(\d+\.\d+\.\d+)/],
    git: [/Git-(\d+\.\d+\.\d+)/, /(\d+\.\d+\.\d+\.\d+)/, /(\d+\.\d+\.\d+)/],
    docker: [/docker-(\d+\.\d+\.\d+)/, /(\d+\.\d+\.\d+)/],
    dotnet: [/dotnet-runtime-(\d+\.\d+\.\d+)/, /(\d+\.\d+\.\d+)/],
  };
  const regs = patterns[softwareId];
  if (!regs) return null;
  for (const re of regs) {
    const match = fileName.match(re);
    if (match) return match[1];
  }
  return null;
}

/** 提取平台和架构信息 */
function extractPlatform(fileName: string): { platform: string; arch: string } {
  const lower = fileName.toLowerCase();
  let platform = 'unknown';
  let arch = 'unknown';
  if (lower.includes('win') || lower.includes('windows')) platform = 'Windows';
  else if (lower.includes('mac') || lower.includes('darwin') || lower.includes('osx')) platform = 'macOS';
  else if (lower.includes('linux')) platform = 'Linux';
  // .exe 文件默认是 Windows
  else if (lower.endsWith('.exe') || lower.endsWith('.msi')) platform = 'Windows';

  if (lower.includes('x64') || lower.includes('amd64') || lower.includes('x86_64')) arch = 'x64';
  else if (lower.includes('arm64') || lower.includes('aarch64')) arch = 'arm64';
  else if (lower.includes('x86') || lower.includes('32-bit') || lower.includes('i386')) arch = 'x86';
  // amd64.exe / -64-bit 默认 x64
  else if (lower.includes('64-bit') || lower.includes('64bit')) arch = 'x64';
  return { platform, arch };
}

/** 各软件的文件匹配规则 */
function getFilePattern(softwareId: string): RegExp | null {
  const patterns: Record<string, RegExp> = {
    python: /python-[\d.]+-amd64\.exe$/i,
    node: /node-v[\d.]+-x64\.msi$/i,
    go: /go[\d.]+\.windows-amd64\.(msi|zip)$/i,
    rust: /rust-[\d.]+-x86_64-pc-windows-msvc\.(exe|msi|zip)$/i,
    git: /Git-[\d.]+-64-bit\.exe$/i,
    docker: /docker-[\d.]+-ce[\w.-]+\.exe$/i,
    dotnet: /dotnet-runtime-[\d.]+-win-x64\.zip$/i,
  };
  return patterns[softwareId] || null;
}

/** 是否为二级目录结构（版本目录 → 文件） */
function isTwoLevelStructure(softwareId: string): boolean {
  return ['python', 'node', 'rust', 'openjdk'].includes(softwareId);
}

/** 版本目录匹配正则（兼容相对路径 3.12.0/ 和绝对路径 /python/3.12.0/） */
function getVersionDirPattern(softwareId: string): RegExp | null {
  const patterns: Record<string, RegExp> = {
    python: /(\d+\.\d+\.\d+)\/?$/,
    node: /(v\d+\.\d+\.\d+)\/?$/,
    rust: /(\d+\.\d+\.\d+)\/?$/,
    openjdk: /(\d+(\.\d+)*([_+]\d+)?(u\d+)?)\/?$/,
  };
  return patterns[softwareId] || null;
}

/**
 * 从目录列表 HTML 提取版本目录（二级结构的第一级）
 * 返回版本号和目录 URL 的数组
 */
export function parseVersionDirectories(
  html: string,
  baseUrl: string,
  softwareId: string
): { version: string; dirUrl: string }[] {
  const dirPattern = getVersionDirPattern(softwareId);
  if (!dirPattern) return [];

  const hrefRegex = /href=["']([^"']+)["']/gi;
  const results: { version: string; dirUrl: string }[] = [];
  const seen = new Set<string>();
  let match: RegExpExecArray | null;

  while ((match = hrefRegex.exec(html)) !== null) {
    const href = match[1];
    // 跳过父目录和排序链接
    if (href.startsWith('?') || href.startsWith('../') || href === '/') continue;
    // 跳过文件（含扩展名的非目录链接）
    if (/\.\w{2,5}$/.test(href) && !href.endsWith('/')) continue;

    const verMatch = href.match(dirPattern);
    if (!verMatch) continue;

    const version = verMatch[1];
    if (seen.has(version)) continue;
    seen.add(version);

    let dirUrl: string;
    try {
      dirUrl = new URL(href, baseUrl).toString();
    } catch {
      continue;
    }

    results.push({ version, dirUrl });
  }

  // 按版本号降序（最新在前），取最近 20 个
  // compareVersion(a, b) 返回正数表示 a 更新（降序排列）
  results.sort((a, b) => compareVersion(a.version, b.version));
  return results.slice(0, 20);
}

/** 获取二级结构标识 */
export function needsTwoLevelFetch(softwareId: string): boolean {
  return isTwoLevelStructure(softwareId);
}

/**
 * 解析目录列表 HTML，提取版本和下载链接
 * 适用于 apache/nginx autoindex 格式
 */
export function parseDirectoryListing(html: string, baseUrl: string, softwareId: string): VersionInfo[] {
  const filePattern = getFilePattern(softwareId);
  if (!filePattern) return [];

  // 提取所有 href 链接
  const hrefRegex = /href=["']([^"']+)["']/gi;
  const matches: VersionInfo[] = [];
  const seen = new Set<string>();
  let match: RegExpExecArray | null;

  while ((match = hrefRegex.exec(html)) !== null) {
    const href = match[1];

    // 跳过父目录和排序链接
    if (href.startsWith('?') || href.startsWith('../') || href === '/') continue;

    // 检查是否匹配目标文件模式
    if (!filePattern.test(href)) continue;

    // 拼接完整 URL（处理相对/绝对路径）
    let fullUrl: string;
    try {
      fullUrl = new URL(href, baseUrl).toString();
    } catch {
      continue;
    }

    // 提取文件名
    const fileName = decodeURIComponent(fullUrl.split('/').pop() || href);

    // 去重
    if (seen.has(fileName)) continue;
    seen.add(fileName);

    // 提取版本号
    const version = extractVersion(fileName, softwareId);
    if (!version) continue;

    // 提取平台和架构
    const { platform, arch } = extractPlatform(fileName);

    matches.push({
      version,
      fileName,
      url: fullUrl,
      sizeBytes: 0,
      sizeDisplay: '—',
      platform,
      arch,
    });
  }

  // 按版本号降序排序（最新在前），最多返回 100 个
  matches.sort((a, b) => compareVersion(a.version, b.version));
  return matches.slice(0, 100);
}

/**
 * 解析 JSON API 响应（Chrome / VS Code）
 */
export function parseJsonApi(data: any, softwareId: string): VersionInfo[] {
  if (softwareId === 'chrome') {
    return parseChromeJson(data);
  }
  if (softwareId === 'vscode') {
    return parseVscodeJson(data);
  }
  return [];
}

/** 解析 Chrome for Testing JSON */
function parseChromeJson(data: any): VersionInfo[] {
  const versions: VersionInfo[] = [];
  const list = data?.versions;
  if (!Array.isArray(list)) return [];

  // 取最近 30 个版本
  const recent = list.slice(-30).reverse();

  for (const v of recent) {
    const version = v.version;
    if (!version) continue;
    const downloads = v.downloads?.chrome;
    if (!Array.isArray(downloads)) continue;

    for (const d of downloads) {
      if (d.platform !== 'win64' && d.platform !== 'win32') continue;
      const url = d.url;
      if (!url) continue;
      const fileName = url.split('/').pop() || 'chrome.exe';
      versions.push({
        version,
        fileName,
        url,
        sizeBytes: 0,
        sizeDisplay: '—',
        platform: 'Windows',
        arch: d.platform === 'win64' ? 'x64' : 'x86',
      });
    }
  }

  // 去重（同一版本同平台只保留一个）
  const seen = new Set<string>();
  return versions.filter((v) => {
    const key = `${v.version}-${v.arch}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** 解析 VS Code releases API */
function parseVscodeJson(data: any): VersionInfo[] {
  // VS Code API 返回的是版本号数组或对象
  const versions: VersionInfo[] = [];
  if (Array.isArray(data)) {
    // 取最近 20 个版本
    const recent = data.slice(0, 20);
    for (const v of recent) {
      const version = typeof v === 'string' ? v : v?.version;
      if (!version) continue;
      // VS Code 稳定版下载链接模板
      const url = `https://update.code.visualstudio.com/${version}/win32-x64-user/stable`;
      versions.push({
        version,
        fileName: `VSCodeUserSetup-x64-${version}.exe`,
        url,
        sizeBytes: 0,
        sizeDisplay: '—',
        platform: 'Windows',
        arch: 'x64',
      });
    }
  }
  return versions;
}
