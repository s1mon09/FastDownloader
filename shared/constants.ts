/**
 * 前后端共享常量（单一真相来源）
 *
 * Workers (`workers/src`) 与 Web (`web/src`) 通过相对路径直接引用本文件，
 * 避免搜索别名、类别搜索标签、镜像路径规则在两处各存一份而逐渐漂移。
 * 仅包含纯数据/函数，不依赖 DOM、Workers Runtime 等任一端环境。
 */

/** 搜索别名表：常见缩写/俗称 → catalog 中的规范名称片段 */
export const SEARCH_ALIASES: Record<string, string> = {
  vscode: 'visual studio code',
  'vs code': 'visual studio code',
  'vs-code': 'visual studio code',
  vsc: 'visual studio code',
  java: 'openjdk',
  jdk: 'openjdk',
  '7z': '7-zip',
  nodejs: 'node.js',
  postgres: 'postgresql',
  psql: 'postgresql',
  mongo: 'mongodb',
  chrome: 'google chrome',
  ff: 'firefox',
  ie: 'microsoft edge',
  tb: 'jetbrains toolbox',
  intellij: 'jetbrains toolbox',
  pycharm: 'jetbrains toolbox',
  // 常见中文俗称/译名（catalog 描述中不一定出现，需显式映射）
  谷歌浏览器: 'google chrome',
  谷歌: 'google chrome',
  火狐: 'firefox',
  微软浏览器: 'microsoft edge',
  代码编辑器: 'editor',
};

/**
 * 搜索用类别标签（含同义词）。
 *
 * 与展示用 CATEGORY_LABELS 不同：这里额外加入同义词（如 language → "编程语言 语言"），
 * 让中文关键词（"浏览器"、"编程语言"）也能按类别命中。
 */
export const CATEGORY_SEARCH_LABELS: Record<string, string> = {
  language: '编程语言 语言',
  browser: '浏览器',
  editor: '编辑器 代码',
  tool: '开发工具 工具',
  runtime: '运行时',
  database: '数据库',
  devops: '运维 部署 容器',
  ai: '人工智能 AI',
};

/**
 * 去除版本号前缀 v/V
 */
export function stripV(version: string): string {
  return version.replace(/^v/i, '');
}

/**
 * 替换 URL 模板中的变量占位符
 *   {version}           原始版本号
 *   {version_no_v}      去除 v 前缀
 *   {version_v}         带 v 前缀
 *   {version_no_v_dot}  去除 v 前缀且去除点（如 26.02 → 2602）
 *
 * 前后端必须使用同一份实现：后端在同步/代理下载时替换，
 * 前端在生成镜像源链接时替换，否则链接会残留 {version} 而全部失效。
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

/** 平台类型（与前后端 Platform 保持一致的最小定义） */
export type UrlPlatform = 'windows' | 'macos' | 'linux';

/** 解析下载 URL 所需的最小字段集合 */
export interface PlatformUrlEntry {
  version: string;
  originalUrl: string;
  platformUrls?: Partial<Record<UrlPlatform, string>>;
}

/**
 * 解析某平台的实际下载 URL：优先 platformUrls[platform] 模板，
 * 回退 originalUrl，并统一替换版本号变量。
 *
 * 注意：platformUrls 是模板（含 {version} 等占位符），必须替换后才能请求，
 * 否则会得到字面量 {version} 的无效链接。
 */
export function resolvePlatformUrl(entry: PlatformUrlEntry, platform: UrlPlatform): string {
  const template = entry.platformUrls?.[platform] ?? entry.originalUrl;
  return replaceVars(template, entry.version);
}

/**
 * 路径映射规则：匹配下载 URL 前缀 → 替换为镜像站前缀。
 *
 * 默认为「纯前缀替换」（复刻上游目录结构的镜像站，如华为云/南大/TUNA）。
 * 对不复刻上游结构、自行按平台分目录平铺的镜像站（如阿里云 python-release），
 * 可配合 platforms + dropVersionDir 表达。
 */
export interface PathRule {
  /** 匹配的原始 URL 前缀 */
  match: string;
  /** 替换为的镜像站前缀 */
  replace: string;
  /** 仅对这些平台生效；省略表示不限平台 */
  platforms?: UrlPlatform[];
  /**
   * 替换前缀后，丢弃紧随其后的首个路径段（通常是版本目录）。
   * 例如 python.org 的 `/ftp/python/{version}/{file}` 在阿里云按 OS 平铺，
   * 丢掉 `/{version}/` 才能拼出镜像站真实路径。
   */
  dropVersionDir?: boolean;
}

/**
 * 应用单条规则：不匹配或平台不符返回 null。
 * 命中时返回 `rule.replace` + （可选丢弃版本目录后的）剩余路径。
 */
export function applyRule(url: string, rule: PathRule, platform?: UrlPlatform): string | null {
  if (!url.startsWith(rule.match)) return null;
  if (rule.platforms && (!platform || !rule.platforms.includes(platform))) return null;
  let rest = url.slice(rule.match.length);
  if (rule.dropVersionDir) rest = rest.replace(/^\/[^/]+/, '');
  return rule.replace + rest;
}

/** 依次尝试规则表，返回首个命中的镜像 URL；无匹配返回 null */
export function applyRules(url: string, rules: PathRule[], platform?: UrlPlatform): string | null {
  for (const rule of rules) {
    const mapped = applyRule(url, rule, platform);
    if (mapped !== null) return mapped;
  }
  return null;
}

/** 华为云镜像站路径映射规则 */
export const HUAWEI_RULES: PathRule[] = [
  { match: 'https://static.rust-lang.org/rustup', replace: 'https://mirrors.huaweicloud.com/rustup' },
  { match: 'https://nodejs.org/dist', replace: 'https://mirrors.huaweicloud.com/nodejs' },
  { match: 'https://go.dev/dl', replace: 'https://mirrors.huaweicloud.com/golang' },
  { match: 'https://www.python.org/ftp/python', replace: 'https://mirrors.huaweicloud.com/python' },
  { match: 'https://download-installer.cdn.mozilla.net/pub/firefox/releases', replace: 'https://mirrors.huaweicloud.com/mozilla/firefox/releases' },
  { match: 'https://repo.anaconda.com/miniconda', replace: 'https://mirrors.huaweicloud.com/anaconda/miniconda' },
  { match: 'https://services.gradle.org/distributions', replace: 'https://mirrors.huaweicloud.com/gradle' },
  { match: 'https://archive.apache.org/dist', replace: 'https://mirrors.huaweicloud.com/apache' },
  { match: 'https://download.redis.io/releases', replace: 'https://mirrors.huaweicloud.com/redis' },
];

/** 南京大学镜像站路径映射规则 */
export const NJU_RULES: PathRule[] = [
  { match: 'https://static.rust-lang.org/rustup', replace: 'https://mirror.nju.edu.cn/rustup' },
  { match: 'https://nodejs.org/dist', replace: 'https://mirror.nju.edu.cn/nodejs-release' },
  { match: 'https://go.dev/dl', replace: 'https://mirror.nju.edu.cn/golang' },
  { match: 'https://www.python.org/ftp/python', replace: 'https://mirror.nju.edu.cn/python' },
  { match: 'https://services.gradle.org/distributions', replace: 'https://mirror.nju.edu.cn/gradle' },
];

/**
 * 清华 TUNA 镜像站路径映射规则
 *
 * 目前只覆盖 Python：python.org 的安装包 CDN 对 Cloudflare 出口 IP 不友好，
 * 而华为云镜像对新版本有 1-3 天同步延迟（如 3.14.8 尚未同步），
 * 此时代理会因「三个候选源同时不可用」返回 502。TUNA 同步最快，
 * 作为额外候选源可消除该空窗。仅保留已验证可达的路径，避免产生无效链接。
 */
export const TUNA_RULES: PathRule[] = [
  { match: 'https://www.python.org/ftp/python', replace: 'https://mirrors.tuna.tsinghua.edu.cn/python' },
];

/**
 * 阿里云 python-release 镜像规则
 *
 * 阿里云不复刻 python.org 目录结构，而是按操作系统分目录平铺存储
 * （windows/ macos/ source/），故用 platforms + dropVersionDir 表达。
 * 阿里云为商业 CDN，Cloudflare 出口可达；当华为云镜像尚未同步最新版本
 * （如 3.14.8）时，可作为代理下载的兜底候选源，避免出现 502 空窗。
 */
export const ALIYUN_RULES: PathRule[] = [
  { match: 'https://www.python.org/ftp/python', replace: 'https://mirrors.aliyun.com/python-release/windows', platforms: ['windows'], dropVersionDir: true },
  { match: 'https://www.python.org/ftp/python', replace: 'https://mirrors.aliyun.com/python-release/macos', platforms: ['macos'], dropVersionDir: true },
  { match: 'https://www.python.org/ftp/python', replace: 'https://mirrors.aliyun.com/python-release/source', platforms: ['linux'], dropVersionDir: true },
];