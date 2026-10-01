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

/** 路径映射规则：匹配下载 URL 前缀 → 替换为镜像站前缀 */
export interface PathRule {
  match: string;
  replace: string;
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