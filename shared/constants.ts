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
  // 新增软件的俗称映射
  视频下载: 'yt-dlp',
  下载视频: 'yt-dlp',
  文本搜索: 'ripgrep',
  代码搜索: 'ripgrep',
  // BT 下载客户端的中文俗称
  比特彗星: 'bitcomet',
  彗星: 'bitcomet',
  // 命令行工具（cli 类别）
  json: 'jq',
  json处理: 'jq',
  json格式化: 'jq',
  本地大模型: 'ollama',
  大模型: 'ollama',
  本地模型: 'ollama',
  llm: 'ollama',
  模糊查找: 'fzf',
  模糊搜索: 'fzf',
  文件查找: 'fd',
  查找文件: 'fd',
  文本高亮: 'bat',
  语法高亮: 'bat',
  git图形: 'lazygit',
  git界面: 'lazygit',
  git终端: 'lazygit',
  diff: 'delta',
  差异对比: 'delta',
  olap: 'duckdb',
  sql分析: 'duckdb',
  pwsh: 'powershell',
  vim: 'neovim',
  // 新增：DevOps / 命令行工具俗称
  k8s: 'k9s',
  k8s管理: 'k9s',
  集群管理: 'k9s',
  k8s包管理: 'helm',
  tf: 'terraform',
  基础设施即代码: 'terraform',
  compose: 'docker compose',
  容器编排: 'docker compose',
  gh: 'github cli',
  github命令: 'github cli',
  // 高频国内软件：中文名 / 拼音 / 常见叫法
  weixin: 'wechat',
  微信: 'wechat',
  微信电脑版: 'wechat',
  微信客户端: 'wechat',
  yasuo: 'bandizip',
  解压: 'bandizip',
  解压缩: 'bandizip',
  解压软件: 'bandizip',
  // 按用途/拼音找软件（用户往往只记得「干什么」，不记得软件名）
  liulanqi: 'chrome',
  浏览器: 'chrome',
  jietu: 'sharex',
  截图: 'sharex',
  截图工具: 'sharex',
  火焰截图: 'flameshot',
  贴图: 'snipaste',
  截图贴图: 'snipaste',
  取色: 'snipaste',
  卸载: 'geek uninstaller',
  卸载工具: 'geek uninstaller',
  强力卸载: 'geek uninstaller',
  批量卸载: 'bulk crap uninstaller',
  bcuninstaller: 'bulk crap uninstaller',
  bofangqi: 'vlc',
  播放器: 'vlc',
  视频播放: 'vlc',
  xuniji: 'virtualbox',
  虚拟机: 'virtualbox',
  yuancheng: 'anydesk',
  远程控制: 'anydesk',
  远程桌面: 'anydesk',
  视频会议: 'zoom',
  会议: 'zoom',
  在线会议: 'zoom',
  网课: 'zoom',
  mima: 'keepassxc',
  密码管理: 'keepassxc',
  密码管理器: 'keepassxc',
  zhuabao: 'wireshark',
  抓包: 'wireshark',
  抓包工具: 'wireshark',
  pingmu: 'obs-studio',
  录屏: 'obs-studio',
  录屏软件: 'obs-studio',
  shujuku: 'dbeaver',
  数据库: 'dbeaver',
  数据库工具: 'dbeaver',
  // 常用软件的中文/拼音/用途叫法（按「用户想干什么」映射到具体软件）
  记事本: 'notepad++',
  npp: 'notepad++',
  notepad: 'notepad++',
  压缩: '7-zip',
  压缩软件: '7-zip',
  解压工具: 'bandizip',
  电报: 'telegram',
  纸飞机: 'telegram',
  dianbao: 'telegram',
  笔记: 'obsidian',
  笔记软件: 'obsidian',
  知识库: 'obsidian',
  biji: 'obsidian',
  文献: 'zotero',
  文献管理: 'zotero',
  文献管理软件: 'zotero',
  剪辑: 'kdenlive',
  视频剪辑: 'kdenlive',
  jianji: 'kdenlive',
  无损剪辑: 'losslesscut',
  录gif: 'screentogif',
  gif录制: 'screentogif',
  pdf: 'sumatrapdf',
  pdf阅读器: 'sumatrapdf',
  看图: 'xnview',
  图片查看: 'xnview',
  图片浏览: 'xnview',
  硬件检测: 'cpu-z',
  显卡检测: 'gpu-z',
  温度监控: 'hwmonitor',
  硬件监控: 'hwmonitor',
  启动盘: 'rufus',
  u盘启动: 'rufus',
  制作启动盘: 'rufus',
  镜像写入: 'etcher',
  局域网传输: 'localsend',
  文件传输: 'localsend',
  局域网: 'localsend',
  文件同步: 'syncthing',
  网盘同步: 'syncthing',
  下载器: 'motrix',
  下载工具: 'motrix',
  多线程下载: 'aria2',
  命令行下载: 'aria2',
  文件搜索: 'everything',
  搜索文件: 'everything',
  终端: 'windows terminal',
  进程管理: 'sysinternals',
  加密: 'veracrypt',
  磁盘加密: 'veracrypt',
  文件加密: 'cryptomator',
  加密软件: 'veracrypt',
  代理客户端: 'clash verge rev',
  // 办公套件
  办公: 'libreoffice',
  办公软件: 'libreoffice',
  office: 'libreoffice',
  文档: 'libreoffice',
  表格: 'libreoffice',
  演示文稿: 'libreoffice',
  幻灯片: 'libreoffice',
  word: 'libreoffice',
  excel: 'libreoffice',
  ppt: 'libreoffice',
  docx: 'libreoffice',
  xlsx: 'libreoffice',
  // 办公套件（含 ONLYOFFICE）
  onlyoffice: 'onlyoffice',
  在线办公: 'onlyoffice',
  协同办公: 'onlyoffice',
  飞书: 'feishu',
  lark: 'feishu',
  feishu: 'feishu',
  钉钉: 'dingtalk',
  dingtalk: 'dingtalk',
  阿里办公: 'dingtalk',
  // 电子书 / 学习记忆 / 大纲笔记
  电子书: 'calibre',
  电子书管理: 'calibre',
  电子书转换: 'calibre',
  压缩工具: 'peazip',
  mac解压: 'keka',
  mac播放器: 'iina',
  背单词: 'anki',
  记忆卡片: 'anki',
  闪卡: 'anki',
  大纲笔记: 'logseq',
  双向链接: 'logseq',
  // 桌面效率与系统增强
  自动化脚本: 'autohotkey',
  按键精灵: 'autohotkey',
  ahk: 'autohotkey',
  磁盘空间: 'windirstat',
  空间分析: 'windirstat',
  磁盘占用: 'windirstat',
  win11任务栏: 'explorerpatcher',
  经典任务栏: 'explorerpatcher',
  任务栏增强: 'explorerpatcher',
  任务栏透明: 'translucenttb',
  透明任务栏: 'translucenttb',
  任务栏搜索: 'everythingtoolbar',
  任务栏文件搜索: 'everythingtoolbar',
  开始菜单: 'open-shell',
  经典开始菜单: 'open-shell',
  剪贴板: 'ditto',
  剪贴板历史: 'ditto',
  复制历史: 'ditto',
  窗口管理: 'rectangle',
  分屏: 'rectangle',
  窗口布局: 'rectangle',
  窗口切换: 'alttab',
  切换窗口: 'alttab',
  系统监控: 'stats',
  菜单栏监控: 'stats',
  // 服务端与云资源
  web服务器: 'caddy',
  反向代理: 'caddy',
  自动https: 'caddy',
  tofu: 'opentofu',
  // 数据库客户端 / 编辑器 / 下载器 / 播放器
  heidisql: 'heidisql',
  mariadb: 'heidisql',
  开源vscode: 'vscodium',
  多协议下载: 'gopeed',
  磁力下载: 'gopeed',
  mpc: 'mpc-hc',
  'mpc-hc': 'mpc-hc',
  mpv播放器: 'mpv',
  // 流程图 / 图表
  流程图: 'draw.io desktop',
  思维导图: 'draw.io desktop',
  架构图: 'draw.io desktop',
  白板: 'draw.io desktop',
  画图: 'draw.io desktop',
  图表: 'draw.io desktop',
  drawio: 'draw.io desktop',
  diagram: 'draw.io desktop',
  // 三维建模 / 单片机开发
  三维建模: 'freecad',
  '3d建模': 'freecad',
  建模: 'freecad',
  cad: 'freecad',
  单片机: 'arduino ide',
  开发板: 'arduino ide',
  // 文件对比 / 快速预览 / 网速监控
  文件对比: 'winmerge',
  对比工具: 'winmerge',
  合并工具: 'winmerge',
  快速预览: 'quicklook',
  空格预览: 'quicklook',
  预览工具: 'quicklook',
  网速: 'trafficmonitor',
  网速监控: 'trafficmonitor',
  流量监控: 'trafficmonitor',
  网络监控: 'trafficmonitor',
  任务栏网速: 'trafficmonitor',
  // 快速启动器
  启动器: 'flow launcher',
  快速启动: 'flow launcher',
  快捷启动: 'flow launcher',
  launcher: 'flow launcher',
  spotlight: 'flow launcher',
  alfred: 'flow launcher',
  // 图片放大 / 超分辨率
  图片放大: 'upscayl',
  放大图片: 'upscayl',
  无损放大: 'upscayl',
  图片增强: 'upscayl',
  超分: 'upscayl',
  upscaler: 'upscayl',
  // RGB 灯效控制
  灯控: 'openrgb',
  灯效: 'openrgb',
  rgb: 'openrgb',
  键盘灯: 'openrgb',
  主板灯: 'openrgb',
  风扇灯: 'openrgb',
  // 图床 / 翻译 / 输入法 / 壁纸
  图床: 'picgo',
  图片上传: 'picgo',
  翻译: 'pot',
  划词翻译: 'pot',
  文字识别: 'pot',
  ocr: 'pot',
  输入法: 'weasel',
  小狼毫: 'weasel',
  rime: 'weasel',
  壁纸: 'lively',
  动态壁纸: 'lively',
  // 常用系统与运维意图
  磁盘分析: 'windirstat',
  ssh: 'putty',
  sftp: 'filezilla',
  ftp: 'filezilla',
  建站: 'caddy',
  网盘: 'rclone',
  // 游戏串流 / 防火墙 / 备份
  串流: 'sunshine',
  游戏串流: 'sunshine',
  远程串流: 'sunshine',
  串流服务端: 'sunshine',
  串流客户端: 'moonlight',
  串流播放: 'moonlight',
  防火墙: 'simplewall',
  网络防火墙: 'simplewall',
  出站防火墙: 'simplewall',
  备份: 'duplicati',
  文件备份: 'duplicati',
  自动备份: 'duplicati',
  增量备份: 'duplicati',
  加密备份: 'duplicati',
  // 图片编辑 / 绘画（此前搜索「修图」无结果）
  修图: 'gimp',
  修图软件: 'gimp',
  照片编辑: 'gimp',
  图像编辑: 'gimp',
  图片编辑: 'gimp',
  绘画: 'krita',
  数字绘画: 'krita',
  // 安全 / 字体（此前搜索「杀毒」「字体」无结果）
  杀毒: 'clamav',
  杀毒软件: 'clamav',
  反病毒: 'clamav',
  病毒扫描: 'clamav',
  病毒检测: 'clamav',
  antivirus: 'clamav',
  字体: 'fontforge',
  字体编辑: 'fontforge',
  字体设计: 'fontforge',
  造字: 'fontforge',
  字形编辑: 'fontforge',
  压缩图片: 'caesium',
  批量压缩: 'caesium',
  数据恢复: 'testdisk',
  误删恢复: 'testdisk',
  分区修复: 'testdisk',
  // 在线工具（web 类别）：按「用户想做什么」映射到具体站点
  在线ps: 'photopea',
  在线修图: 'photopea',
  ps网页版: 'photopea',
  在线抠图: 'remove.bg',
  抠图: 'remove.bg',
  去背景: 'remove.bg',
  去除背景: 'remove.bg',
  图片加密: 'hiddenpix',
  图片解密: 'hiddenpix',
  图像加密: 'hiddenpix',
  在线白板: 'excalidraw',
  白板协作: 'excalidraw',
  代码截图: 'carbon',
  代码配图: 'carbon',
  画流程图: 'draw.io desktop',
  画思维导图: 'draw.io desktop',
  在线流程图: 'processon',
  在线思维导图: 'processon',
  在线json格式化: 'json.cn',
  正则测试: 'regex101',
  正则表达式: 'regex101',
  在线正则: 'regex101',
  图片转base64: 'base64 image',
  base64图片: 'base64 image',
  在线转换: 'convertio',
  格式转换: 'convertio',
  在线pdf: 'ilovepdf',
  pdf转换: 'ilovepdf',
  pdf工具: 'pdf24',
  二维码生成: '草料二维码',
  在线工具箱: 'tool.lu',
  大文件传输: '文叔叔',
  在线传文件: '文叔叔',
  传大文件: '文叔叔',
  加密传输: 'wormhole',
  音乐解密: 'unlock music',
  qq音乐解密: 'unlock music',
  网易云解密: 'unlock music',
  ncm解密: 'unlock music',
  qmc解密: 'unlock music',
  github趋势: 'ossinsight',
  github排行: 'ossinsight',
  github排名: 'ossinsight',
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
  editor: '编辑器 代码 代码编辑器 文本编辑器',
  tool: '开发工具 工具',
  office: '办公 办公软件 办公套件 文档 表格 演示 协作 会议',
  cli: '命令行 终端 CLI 命令 开发工具',
  runtime: '运行时',
  database: '数据库',
  devops: '运维 部署 容器',
  ai: '人工智能 AI',
  security: '安全 隐私 加密 密码',
  media: '多媒体 音视频 图像',
  network: '网络 抓包 传输 代理 远程',
  system: '系统 磁盘 效率 增强 维护',
  // 不再把「浏览器」算作在线工具的标签：搜「浏览器」要的是浏览器本体，
  // 不是「在浏览器里打开的工具」
  web: '在线工具 网页工具 在线 免安装 网站',
};

/** 类别元信息：侧边栏筛选与说明文案的单一真相源（顺序即展示顺序） */
export interface CategoryMeta {
  /** 类别 key（空串表示「全部软件」） */
  key: string;
  /** 展示名称 */
  label: string;
  /** 一句话说明 */
  desc: string;
}

export const CATEGORY_META: CategoryMeta[] = [
  { key: '', label: '全部软件', desc: '浏览全部收录软件' },
  { key: 'language', label: '编程语言', desc: '语言编译器与官方发行版，如 Python、Node.js、Go、OpenJDK' },
  { key: 'runtime', label: '运行时', desc: '程序运行环境与依赖运行时' },
  { key: 'editor', label: '编辑器', desc: '代码编辑与集成开发环境' },
  { key: 'cli', label: '命令行工具', desc: '终端里使用的提效工具' },
  { key: 'tool', label: '开发工具', desc: '构建、调试、协作等开发辅助工具' },
  { key: 'web', label: '在线工具', desc: '浏览器打开即用、无需下载安装的在线工具' },
  { key: 'office', label: '办公协作', desc: '办公套件、文档协作与视频会议工具' },
  { key: 'devops', label: '运维工具', desc: '容器、部署与运维工具' },
  { key: 'database', label: '数据库', desc: '数据库与数据管理客户端' },
  { key: 'browser', label: '浏览器', desc: '主流浏览器与驱动' },
  { key: 'network', label: '网络工具', desc: '抓包、传输、远程连接与代理工具' },
  { key: 'system', label: '系统工具', desc: '系统维护、磁盘与效率增强工具' },
  { key: 'security', label: '安全隐私', desc: '加密、密码与隐私保护工具' },
  { key: 'media', label: '多媒体', desc: '音视频播放、剪辑与图像处理' },
  { key: 'ai', label: 'AI/ML', desc: '本地大模型与 AI 应用' },
];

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
 *   {version_major_minor} 主版本.次版本（如 9.7.4.1 → 9.7；用于下载目录只有大版本号的上游）
 *   {version_no_v_dot}  去除 v 前缀且去除点（如 26.02 → 2602）
 *
 * 前后端必须使用同一份实现：后端在同步/代理下载时替换，
 * 前端在生成镜像源链接时替换，否则链接会残留 {version} 而全部失效。
 */
export function replaceVars(template: string, version: string): string {
  const noV = stripV(version);
  const withV = version.startsWith('v') ? version : `v${version}`;
  const noDot = noV.replace(/\./g, '');
  const coreParts = noV.split('.');
  const majorMinor = coreParts.length >= 2 ? `${coreParts[0]}.${coreParts[1]}` : noV;
  return template
    .replaceAll('{version_major_minor}', majorMinor)
    .replaceAll('{version_no_v_dot}', noDot)
    .replaceAll('{version_no_v}', noV)
    .replaceAll('{version_v}', withV)
    .replaceAll('{version}', version);
}

/** 平台类型（与前后端 Platform 保持一致的最小定义） */
export type UrlPlatform = 'windows' | 'macos' | 'linux';

/** 安装包架构；universal 表示跨 CPU 架构通用安装包 */
export type UrlArchitecture = 'x64' | 'arm64' | 'x86' | 'universal';

/** 解析下载 URL 所需的最小字段集合 */
export interface PlatformUrlEntry {
  version: string;
  originalUrl: string;
  platformUrls?: Partial<Record<UrlPlatform, string>>;
  /**
   * 原始 URL 模板（含 {version} 等占位符），由同步器留存。
   * platformUrls 可能已被覆盖为具体版本的成品地址；重建历史版本时优先用该模板，
   * 这样即使链接与版本号短暂不同步，也能按任意版本正确拼接。
   */
  urlTemplates?: Partial<Record<UrlPlatform, string>>;
  architectureUrls?: Partial<
    Record<UrlPlatform, Partial<Record<UrlArchitecture, string>>>
  >;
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

/** 按架构解析官方下载 URL；未维护架构数据时兼容回退到平台默认 URL。 */
export function resolveArchitectureUrl(
  entry: PlatformUrlEntry,
  platform: UrlPlatform,
  architecture: UrlArchitecture,
): string | null {
  const platformAssets = entry.architectureUrls?.[platform];
  if (!platformAssets) return resolvePlatformUrl(entry, platform);
  const template = platformAssets[architecture] ?? platformAssets.universal;
  return template ? replaceVars(template, entry.version) : null;
}

const DOWNLOAD_ARCHITECTURE_ORDER: UrlArchitecture[] = ['x64', 'arm64', 'x86', 'universal'];

/** 返回目录中为该系统明确配置的架构资产。 */
export function getAvailableArchitectures(
  entry: Pick<PlatformUrlEntry, 'architectureUrls'>,
  platform: UrlPlatform,
): UrlArchitecture[] {
  const assets = entry.architectureUrls?.[platform];
  if (!assets) return [];
  return DOWNLOAD_ARCHITECTURE_ORDER.filter((architecture) => Boolean(assets[architecture]));
}

/** 只推荐精确匹配设备芯片或官方通用包；未知/不匹配时不猜。 */
export function recommendArchitectureForDevice(
  entry: Pick<PlatformUrlEntry, 'architectureUrls'>,
  platform: UrlPlatform,
  deviceArchitecture: 'x64' | 'arm64' | null,
): UrlArchitecture | null {
  const options = getAvailableArchitectures(entry, platform);
  if (options.length === 0) return null;
  if (deviceArchitecture && options.includes(deviceArchitecture)) return deviceArchitecture;
  return options.includes('universal') ? 'universal' : null;
}

/** 设备芯片未知或目录无架构数据时只按系统判断；否则仅接受匹配架构或通用包。 */
export function supportsArchitectureForDevice(
  entry: Pick<PlatformUrlEntry, 'architectureUrls'>,
  platform: UrlPlatform,
  architecture: 'x64' | 'arm64' | null | undefined,
): boolean {
  if (!architecture) return true;
  const assets = entry.architectureUrls?.[platform];
  if (!assets || Object.keys(assets).length === 0) return true;
  return Boolean(assets[architecture] || assets.universal);
}

/**
 * 按「指定版本」重建某平台的实际下载 URL（用于历史版本下载）。
 *
 * 与 `resolvePlatformUrl` 的区别：本函数接受一个非当前的请求版本号。
 * 实现方式是在「当前版本的成品 URL」中，把当前版本串整体替换为请求版本串——
 * 之所以不在模板上做替换，是因为同步器会把 platformUrls 模板提前展开为成品 URL
 * 写入 KV（占位符已丢失），按成品 URL 重建对「模板态 / 展开态」两种目录都成立。
 *
 * 两道守卫，避免生成错误链接：
 *   1. 前缀风格对齐：当前版本可能带字母前缀（如 `go1.24.4` / `v1.96.60`），
 *      请求版本可能不带或带不同前缀，替换前统一为当前版本的前缀风格，
 *      避免拼出 `go1.24.4`→`1.24.3`（缺 go）之类的无效链接。
 *   2. 版本串必须真实出现在 URL 中：OpenJDK 的 GitHub 资产直链、rust 的 `latest`
 *      等 URL 不含当前版本串，无法安全重建，此时返回 null 表示「不支持按版本下载」，
 *      调用方应回退或不显示该入口，避免下载到错误版本。
 *
 * @returns 重建后的 URL；请求版本等于当前版本时返回当前 URL；不支持时返回 null
 */
export function resolveVersionedPlatformUrl(
  entry: PlatformUrlEntry,
  platform: UrlPlatform,
  requestedVersion: string,
): string | null {
  // 优先用同步器留存的原始模板：直接替换占位符即可得到任意版本的正确地址，
  // 不依赖「当前成品链接里必须出现当前版本号」，避免链接短暂陈旧时历史版本功能失效。
  const template = entry.urlTemplates?.[platform];
  if (template && template.includes('{version')) {
    if (!requestedVersion || requestedVersion === entry.version) {
      return replaceVars(template, entry.version);
    }
    if (!/\d/.test(requestedVersion.replace(/^[a-zA-Z]+/, ''))) return null;
    return replaceVars(template, requestedVersion);
  }
  const base = resolvePlatformUrl(entry, platform);
  if (!requestedVersion || requestedVersion === entry.version) return base;
  // 提取当前版本的字母前缀（如 "go" / "v"），并剥离请求版本可能自带的前缀
  const prefix = /^[a-zA-Z]+/.exec(entry.version)?.[0] ?? '';
  const numeric = requestedVersion.replace(/^[a-zA-Z]+/, '');
  // 请求版本必须含数字，否则无法构成有效版本号（如 "latest"）
  if (!/\d/.test(numeric)) return null;
  // GitHub Release 资产：版本在 tag 与文件名里写法不同（+ → %2B/_、去连字符），
  // 且目录版本可能与链接版本短暂不同步，统一交给专用重建逻辑。
  if (/^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/download\//.test(base)) {
    return rebuildGitHubAssetUrl(base, requestedVersion);
  }
  // 当前版本串必须真实出现在 URL 中，否则无法安全重建（如不含版本号的静态链接）
  if (!base.includes(entry.version)) return null;
  const rebuilt = base.replaceAll(entry.version, prefix + numeric);
  return rebuilt === base ? null : rebuilt;
}

/** GitHub Release 资产 URL 的版本重建（目录版本与链接版本不一致时的兜底） */
function rebuildGitHubAssetUrl(base: string, requestedVersion: string): string | null {
  // 只在 `/releases/download/` 之后（tag 段与资产文件名）做替换，
  // 避免误改仓库名里的数字（如 tool10 → tool20）
  const headMatch = /^(https:\/\/github\.com\/[^/]+\/[^/]+)\/releases\/download\//.exec(base);
  if (!headMatch) return null;
  const head = headMatch[0];
  const tail = base.slice(head.length);
  // Release tag 段：jdk-21.0.12.1%2B1 / jdk8u504-b01
  const tagMatch = /^([^/]+)\//.exec(tail);
  if (!tagMatch) return null;
  let current: string;
  try {
    current = decodeURIComponent(tagMatch[1]);
  } catch {
    return null;
  }
  const target = requestedVersion.replace(/^[a-zA-Z]+/, '');
  if (!/\d/.test(current) || !/\d/.test(target)) return null;
  // Release tag 保留原有前缀（jdk- / jdk / v），只替换其中的版本部分
  const tagPrefix = /^[^0-9]*/.exec(tagMatch[1])?.[0] ?? '';
  const currentCore = current.slice(tagPrefix.length);
  const targetCore = target.replace(/^jdk-?/i, '');

  // 同一版本在 URL 中的多种写法：
  //   - 路径里的 tag 段：保留前缀，版本部分 URL 编码（+ → %2B）
  //   - 文件名里的版本：+ → _（21.0.12.1_1）、去掉连字符（8u504b01）
  const pairs: Array<[string, string]> = [
    [tagMatch[1], tagPrefix + encodeURIComponent(targetCore)],
    [currentCore.replace(/\+/g, '_'), targetCore.replace(/\+/g, '_')],
    [currentCore.replace(/[-.]/g, ''), targetCore.replace(/[-.]/g, '')],
    [currentCore, targetCore],
  ];
  let rebuiltTail = tail;
  for (const [from, to] of pairs) {
    if (from && from !== to) rebuiltTail = rebuiltTail.replaceAll(from, to);
  }
  return rebuiltTail === tail ? null : head + rebuiltTail;
}

/** 按架构重建历史版本下载 URL；只接受目录中明确维护的资产。 */
export function resolveVersionedArchitectureUrl(
  entry: PlatformUrlEntry,
  platform: UrlPlatform,
  architecture: UrlArchitecture,
  requestedVersion: string,
): string | null {
  const platformAssets = entry.architectureUrls?.[platform];
  if (!platformAssets) return resolveVersionedPlatformUrl(entry, platform, requestedVersion);
  const template = platformAssets[architecture] ?? platformAssets.universal;
  if (!template) return null;
  const architectureEntry: PlatformUrlEntry = {
    ...entry,
    originalUrl: template,
    platformUrls: { ...entry.platformUrls, [platform]: template },
    // 架构资产模板同样带版本占位符，需覆盖平台级模板，否则会优先按平台模板拼错架构包
    urlTemplates: { ...entry.urlTemplates, [platform]: template },
  };
  return resolveVersionedPlatformUrl(architectureEntry, platform, requestedVersion);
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

/**
 * 华为云镜像站路径映射规则
 *
 * 说明：不提供 go / rustup 规则——
 *   - go 镜像已停更（最新仅 go1.21.9），无法覆盖当前版本；
 *   - rustup 已下线：`/rustup/dist/...` 返回 404，`/rust-static/dist/...` 会返回
 *     状态 200 的 HTML 门户页（并非安装包，属于无效链接，实测已确认）。
 * 二者改由南京大学 / 阿里云规则覆盖。
 */
export const HUAWEI_RULES: PathRule[] = [
  { match: 'https://nodejs.org/dist', replace: 'https://mirrors.huaweicloud.com/nodejs' },
  { match: 'https://www.python.org/ftp/python', replace: 'https://mirrors.huaweicloud.com/python' },
  { match: 'https://download-installer.cdn.mozilla.net/pub/firefox/releases', replace: 'https://mirrors.huaweicloud.com/mozilla/firefox/releases' },
  { match: 'https://repo.anaconda.com/miniconda', replace: 'https://mirrors.huaweicloud.com/anaconda/miniconda' },
  { match: 'https://services.gradle.org/distributions', replace: 'https://mirrors.huaweicloud.com/gradle' },
  { match: 'https://archive.apache.org/dist', replace: 'https://mirrors.huaweicloud.com/apache' },
  { match: 'https://download.redis.io/releases', replace: 'https://mirrors.huaweicloud.com/redis' },
];

/**
 * 南京大学镜像站路径映射规则
 *
 * 说明：rustup 镜像真实路径为 `/rustup/rustup/dist/...`（非 `/rustup/dist/...`），
 * 需两级 `rustup` 目录才能命中（实测 `/rustup/dist/...` 返回 404）。
 */
export const NJU_RULES: PathRule[] = [
  { match: 'https://static.rust-lang.org/rustup', replace: 'https://mirror.nju.edu.cn/rustup/rustup' },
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
 * 阿里云开源镜像站路径映射规则
 *
 * 阿里云为商业 CDN，Cloudflare 出口可达；当华为云镜像尚未同步最新版本
 * （如 3.14.8）时，可作为代理下载的兜底候选源，避免出现 502 空窗。
 *
 * 覆盖范围仅限「实测路径可命中」的软件：
 *   - Python：阿里云不复刻 python.org 结构，而是按 OS 平铺
 *     （windows/ macos/ source/），故用 platforms + dropVersionDir 表达。
 *   - Go / Node.js / rustup：复刻上游结构（Go 扁平、Node 为 nodejs-release、
 *     rustup 为 /rustup/rustup/dist/...）。
 * 未覆盖的软件（如 gradle / maven）经实测路径布局不同或目录陈旧，不提供规则。
 */
export const ALIYUN_RULES: PathRule[] = [
  { match: 'https://www.python.org/ftp/python', replace: 'https://mirrors.aliyun.com/python-release/windows', platforms: ['windows'], dropVersionDir: true },
  { match: 'https://www.python.org/ftp/python', replace: 'https://mirrors.aliyun.com/python-release/macos', platforms: ['macos'], dropVersionDir: true },
  { match: 'https://www.python.org/ftp/python', replace: 'https://mirrors.aliyun.com/python-release/source', platforms: ['linux'], dropVersionDir: true },
  { match: 'https://go.dev/dl', replace: 'https://mirrors.aliyun.com/golang' },
  { match: 'https://nodejs.org/dist', replace: 'https://mirrors.aliyun.com/nodejs-release' },
  { match: 'https://static.rust-lang.org/rustup', replace: 'https://mirrors.aliyun.com/rustup/rustup' },
];

/**
 * 腾讯云镜像站路径映射规则
 *
 * 腾讯云为商业 CDN，国内直连速度优秀，且对 Cloudflare Workers 出口可达
 * （可服务端探测），因此既作为代理竞争候选源，也纳入 302 重定向目标。
 *
 * 仅覆盖实测路径可命中的软件（国内网络实测均返回 206）：
 *   - Node.js：镜像目录为 nodejs-release（非上游的 dist），并复刻上游版本子目录结构。
 *   - rustup：镜像真实路径为 /rustup/rustup/dist/...（与南大一致，需两级 rustup 目录）。
 *   - gradle：镜像目录为 gradle，复刻上游 distributions 结构。
 * 未覆盖的软件（如 go / python / maven）经实测目录结构不同或路径 404，不提供规则。
 */
export const TENCENT_RULES: PathRule[] = [
  { match: 'https://nodejs.org/dist', replace: 'https://mirrors.cloud.tencent.com/nodejs-release' },
  { match: 'https://static.rust-lang.org/rustup', replace: 'https://mirrors.cloud.tencent.com/rustup/rustup' },
  { match: 'https://services.gradle.org/distributions', replace: 'https://mirrors.cloud.tencent.com/gradle' },
];

/**
 * npmmirror（淘宝）二进制镜像路径映射规则
 *
 * 覆盖两类「官方源国内不可达 / 不稳定」的二进制。npmmirror 均按原始目录结构镜像，
 * 仅需替换 URL 前缀即可命中（实测所有平台均返回 206）：
 *   - chrome-for-testing：ChromeDriver 仅托管在 storage.googleapis.com，
 *     该域名国内常连接被重置 / 请求超时，会导致代理下载 502。
 *   - GitHub Releases：bun / deno / git-for-windows 的官方资产在 Cloudflare
 *     Workers 出口访问 GitHub 时经常超时（实测 uv 等 GitHub 直链稳定 502），
 *     改走 npmmirror 可稳定命中。npmmirror 版本目录名与 GitHub tag 完全一致
 *     （如 bun-v1.4.2 / v1.39.0 / v2.54.0.windows.1），故为纯前缀替换。
 *   - Node.js / Python：npmmirror 的 binaries 目录复刻上游版本结构，
 *     跨 Windows / macOS / Linux 实测均返回 206。
 */
export const NPMMIRROR_RULES: PathRule[] = [
  { match: 'https://storage.googleapis.com/chrome-for-testing-public', replace: 'https://cdn.npmmirror.com/binaries/chrome-for-testing' },
  { match: 'https://github.com/oven-sh/bun/releases/download', replace: 'https://cdn.npmmirror.com/binaries/bun' },
  { match: 'https://github.com/denoland/deno/releases/download', replace: 'https://cdn.npmmirror.com/binaries/deno' },
  { match: 'https://github.com/git-for-windows/git/releases/download', replace: 'https://cdn.npmmirror.com/binaries/git-for-windows' },
  { match: 'https://nodejs.org/dist', replace: 'https://cdn.npmmirror.com/binaries/node' },
  { match: 'https://www.python.org/ftp/python', replace: 'https://cdn.npmmirror.com/binaries/python' },
];

/**
 * 北京外国语大学镜像站路径映射规则
 *
 * 复刻上游目录结构，国内直连速度好；目前实测 Node.js 与 Python 的所有平台
 * 安装包均返回 206，作为新版本同步延迟时的补充候选源。
 */
export const BFSU_RULES: PathRule[] = [
  { match: 'https://nodejs.org/dist', replace: 'https://mirrors.bfsu.edu.cn/nodejs-release' },
  { match: 'https://www.python.org/ftp/python', replace: 'https://mirrors.bfsu.edu.cn/python' },
];

/**
 * 上海交通大学镜像站路径映射规则
 *
 * 实测 Node.js（nodejs-release）与 rustup（rust-static/rustup）路径可命中，
 * 覆盖 Windows / macOS / Linux；仅保留已验证可达的路径。
 */
export const SJTU_RULES: PathRule[] = [
  { match: 'https://nodejs.org/dist', replace: 'https://mirror.sjtu.edu.cn/nodejs-release' },
  { match: 'https://static.rust-lang.org/rustup', replace: 'https://mirror.sjtu.edu.cn/rust-static/rustup' },
];

/**
 * GitHub Release 资产加速节点
 *
 * GitHub 官方域名在国内经常很慢甚至不可达，但大量软件的官方安装包都托管在
 * GitHub Releases。以下节点以「前缀转发」方式提供加速，适合开发者与国内用户
 * 直接下载官方文件（不改变文件内容，仍可用 SHA256 校验）。
 * 节点稳定性随运营状况波动，服务端探测会把不可用节点自动沉底，不影响主流程。
 */
export const GHPROXY_RULES: PathRule[] = [
  { match: 'https://github.com', replace: 'https://gh-proxy.com/https://github.com' },
];

/** GitHub Release 加速备用节点（实测可返回完整文件与 Content-Length） */
export const GHPROXY_NET_RULES: PathRule[] = [
  { match: 'https://github.com', replace: 'https://ghproxy.net/https://github.com' },
];

/**
 * 中科大镜像站路径映射规则
 *
 * 实测 Firefox、Gradle、Maven、Redis 路径可命中（Windows / macOS / Linux），
 * 作为华为云在这些软件上的补充候选源。Node / Python / rustup 路径不可用，
 * 不提供对应规则。
 */
export const USTC_RULES: PathRule[] = [
  { match: 'https://download-installer.cdn.mozilla.net/pub/firefox/releases', replace: 'https://mirrors.ustc.edu.cn/mozilla/firefox/releases' },
  { match: 'https://services.gradle.org/distributions', replace: 'https://mirrors.ustc.edu.cn/gradle' },
  { match: 'https://archive.apache.org/dist', replace: 'https://mirrors.ustc.edu.cn/apache' },
];

/**
 * 可 302 重定向的国内镜像站域名（按偏好排序，顺序即优先级）
 *
 * 仅纳入「Cloudflare Workers 出口可达、可服务端探测」的镜像站：
 * 实测华为云、腾讯云从 Workers 出口可正常探测并命中；而南京大学 / 清华 TUNA
 * 虽对国内客户端很快（7+ MB/s），但 Workers 出口探测失败（不可达/被拒），
 * 无法在重定向前确认目标文件是否存在，故只保留为代理竞争阶段的候选源，
 * 不作为重定向目标（避免把客户端引向 404）。
 *
 * 实测（国内网络，8MB 文件）：华为云直连可达 7+ MB/s，而经 Worker 中转约 3 MB/s，
 * 故国内客户端下载时优先 302 重定向到该镜像站，绕开 Worker 中转提速。
 * 华为云规则覆盖软件最多，排在首位；腾讯云作为第二偏好补充。
 *
 * gh-proxy.com / ghproxy.net 为 GitHub Release 资产加速节点（实测可返回完整文件
 * 与 Content-Length，Workers 出口可探测），仅对 GitHub 来源的候选源生效
 * （GHPROXY_RULES / GHPROXY_NET_RULES 只改写 github.com URL）。
 * GitHub 托管的软件此前无任何重定向目标、全部经 Worker 流式中转——多线程下载器
 * 的每个分块请求都会消耗一次 Worker 调用；改为 302 后仅首个请求经过 Worker，
 * 后续分块由客户端直连加速节点，显著节省 Workers 每日请求额度。
 */
export const CN_REDIRECT_HOSTS: string[] = [
  'mirrors.huaweicloud.com',
  'mirrors.cloud.tencent.com',
  'gh-proxy.com',
  'ghproxy.net',
];

/** 从具体 URL 中提取 hostname（占位符应已替换，非模板） */
export function hostFromUrl(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

/**
 * 由稳定 id 推导「版本无关」的下载别名（slug）。
 *
 * catalog 的 id 内嵌了首次收录时的版本号（如 `python-3.14.6`），而版本会随每日
 * 同步更新；id 出于链接稳定考虑保持不变，导致下载链接里出现过期版本号（用户可见
 * 的 `/download/python-3.14.6` 与页面显示的 3.14.8 不一致）。
 *
 * slug 去掉 id 末尾的版本段，使链接与版本解耦：
 *   `python-3.14.6` → `python`、`node-v24.18.0` → `node`、`rust-latest` → `rust-latest`
 * 下载路由同时接受 id 与 slug，旧链接保持可用。
 */
export function softwareSlug(id: string): string {
  // 日期版本（如 FontForge 的 2025-10-09）需整段剥离，否则会只去掉末尾的日，
  // 得到 fontforge-2025-10 这种错误 slug；随后再处理常规版本后缀。
  return id.replace(/-\d{4}-\d{2}-\d{2}$/, '').replace(/-v?\d[\w.]*$/, '') || id;
}

/**
 * 按偏好顺序从候选 URL 中挑选重定向目标。
 *
 * preference 为域名优先序列（默认可重定向的国内镜像站），返回首个命中的 URL；
 * 无命中返回 null（调用方应回退到代理流式下载）。
 */
export function pickRedirectTarget(
  urls: string[],
  preference: string[] = CN_REDIRECT_HOSTS,
): string | null {
  for (const host of preference) {
    const hit = urls.find((u) => hostFromUrl(u) === host);
    if (hit) return hit;
  }
  return null;
}
