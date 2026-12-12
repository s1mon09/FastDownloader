/**
 * 镜像下载加速平台 - 共享类型定义
 *
 * 这些类型同时被路由处理函数与后续任务（目录聚合、下载代理、镜像测速）使用。
 * 维护时请保持字段与 shared/catalog.json、shared/guides.json 的结构一致。
 */

/** 软件类别 */
export type SoftwareCategory =
  | 'language'
  | 'browser'
  | 'editor'
  | 'tool'
  | 'office'
  | 'cli'
  | 'database'
  | 'runtime'
  | 'devops'
  | 'ai'
  | 'security'
  | 'media'
  | 'network'
  | 'system'
  | 'web';

/** 支持的平台标识 */
export type Platform = 'windows' | 'macos' | 'linux';

/** 安装包架构；universal 表示厂商提供的跨芯片通用安装包 */
export type Architecture = 'x64' | 'arm64' | 'x86' | 'universal';

/**
 * 各平台下载 URL 配置
 *
 * URL 中支持以下变量占位符，运行时由同步器替换：
 *   {version}       软件版本号（如 3.12.0）
 *   {version_no_v}  去除 v 前缀的版本号
 *   {version_v}     带 v 前缀的版本号
 */
export interface PlatformUrls {
  windows?: string;
  macos?: string;
  linux?: string;
}

/** 明确区分系统与 CPU 架构的官方下载链接；仅录入经核实的资产 */
export type ArchitectureUrls = Partial<
  Record<Platform, Partial<Record<Architecture, string>>>
>;

/**
 * 版本同步源配置
 *
 * 描述如何从官网/GitHub 自动获取最新版本号与各平台下载链接。
 * 同步器根据 type 字段选择不同的抓取策略。
 */
export interface VersionSync {
  /**
   * 同步源类型：
   * - github-releases  GitHub Releases API（最常用，自动解析 tag_name 与 assets）
   * - github-tags      GitHub Tags API（无 Release、但有版本 tag 的仓库）
   * - json-api         通用 JSON API（配合 jsonPath 解析）
   * - text             纯文本 / HTML 抓取（配合 regex 从响应中提取版本号）
   * - html-assets      HTML 页面抓取：同时提取版本号与各平台完整下载地址
   *                    （适用于 Windows/macOS/Linux 链接分散在不同页面的官网）
   * - redirect         跟随稳定「最新版」下载地址的跳转，从最终 URL 提取版本号
   *                    （适用于下载链接始终指向 latest、但跳转目标含版本号的官网）
   * - static           静态版本（不同步，使用 catalog 中固定版本）
   */
  type: 'github-releases' | 'github-tags' | 'json-api' | 'text' | 'html-assets' | 'redirect' | 'static';
  /** GitHub repo（type=github-releases / github-tags 时使用），例如 "oven-sh/bun" */
  repo?: string;
  /** GitHub release tag 的可选提取正则（取第 1 个捕获组），用于剥离发行渠道/平台构建后缀 */
  releaseTagExtract?: string;
  /**
   * GitHub tag 名称提取正则（type=github-tags 时使用）
   *
   * 对 tag 列表逐页扫描，取第一个存在匹配的页面，再从中按版本号数值取最大。
   * 常用于无 Release、但 tag 内嵌版本号的仓库（如 mysql/mysql-server 的
   * `mysql-9.7.4.1`）。取第 1 个捕获组作为版本号；无捕获组时取整个匹配。
   */
  tagRegex?: string;
  /** 抓取 URL（type=json-api / text 时使用） */
  url?: string;
  /**
   * 版本提取正则（type=text 时使用）
   *
   * 正则对响应文本（HTML 或纯文本）执行，取「第 1 个捕获组」作为版本号。
   * 编译时自动附加 `s`（dotAll）标志，使 `.` 可跨行匹配。
   * 仅适用于「页面/文本中有稳定版本串」的上游（如 FileZilla 官网新闻、
   * nmap dist 目录列表）；页面结构不稳定时不要使用。
   */
  regex?: string;
  /** 文本源中发行日期的正则（取第 1 个捕获组；应匹配 ISO 日期或时间） */
  releaseDateRegex?: string;
  /**
   * 文本源请求的自定义 User-Agent（可选）
   *
   * 部分上游（如 FileZilla）会对非 curl 的 UA 直接返回 403，
   * 但内容本身是公开可读的静态页面/订阅源；配置后可正常抓取版本号。
   */
  userAgent?: string;
  /**
   * 多候选取最高版本（type=text 可选）
   *
   * 目录 listing / 下载页常同时列出多个版本（如 Blender 目录含
   * 5.2.0 / 5.2.1 / 5.2.2），默认取「第 1 个匹配」可能命中较旧版本。
   * 开启后在所有匹配中按版本号数值取最大，避免同步出「降级」。
   */
  highest?: boolean;
  /**
   * 允许版本号回退（默认 false）
   *
   * 默认情况下，纯数字版本（如 1.2.3）被上游回报为更旧版本时同步会报错并保留旧值，
   * 防止上游抖动把目录整体降级。少数条目例外：上游曾把更高版本误标为 Stable
   * 后又修正（如 Chrome for Testing 把 Beta 版本短暂当作 Stable 发布），
   * 此时目录会永远卡在更高版本、且驱动与用户的浏览器主版本不匹配。
   * 该条目可显式打开此开关接受回退，回退仍会写入同步 warning 供巡检发现。
   */
  allowRollback?: boolean;
  /**
   * JSON 路径配置（type=json-api 时使用）
   * 使用简单的点分路径，例如 "latest.version"
   */
  jsonPath?: {
    version?: string;
  };
  /** JSON 响应中所选版本的发行日期点分路径，例如 "latestReleaseDate" 或 "date" */
  releaseDatePath?: string;
  /**
   * 版本字段为数组时的连接符（type=json-api，默认 `.`）
   *
   * 部分接口把版本拆成数字数组（如 Azul Zulu 的 `java_version: [21,0,13,1]`），
   * 直接取值不是字符串；配置后按连接符拼成 `21.0.13.1`。
   */
  versionJoin?: string;
  /**
   * 平台资产选择（type=json-api 可选）
   *
   * 接口一次返回多平台文件条目时（如 Azul Zulu 同一响应内含 win/macos/linux
   * 三种 zip），按 where 挑出各平台元素，再用 urlPath 取该元素的下载地址。
   * 未配置时仍使用 platformUrls 模板 + {version} 替换。
   */
  platformPick?: Partial<
    Record<Platform, {
      where: Record<string, string | number | boolean>;
      urlPath: string;
    }>
  >;
  /**
   * 版本提取正则（type=html-assets / redirect / github-releases 时使用）
   *
   * html-assets 对页面文本执行，redirect 对最终跳转地址执行；
   * github-releases 对 assetMatch 命中的资产文件名执行（适用于 tag 只描述
   * 发行渠道、与安装包内版本号不一致的仓库，如 Dragonwell）。
   * 取「第 1 个捕获组」作为版本号（无捕获组时取整个匹配）。
   */
  versionRegex?: string;
  /**
   * 各平台下载地址抓取规则（type=html-assets 时使用）
   *
   * regex 从页面文本中捕获完整下载地址（取第 1 个捕获组，无捕获组时取整个匹配）；
   * url 可选，用于「不同平台链接分散在不同页面」的官网（如 VirtualBox 的
   * Linux 下载单独放在 Linux_Downloads 页面），缺省使用 sync.url。
   */
  assets?: Partial<Record<Platform, { url?: string; regex: string }>>;
  /**
   * 列表元素选择器（type=json-api 可选）
   *
   * 部分接口返回「全量列表且顺序不可控、版本字段不是版本串」，
   * 无法用单纯的点分路径取值。此时用 where 挑出目标元素
   * （字符串以 `^` 开头视为正则，其余为严格相等），
   * 再从该元素按 jsonPath 取值；extract 可进一步用正则从长字符串
   * （如 "Python 3.14.8"）中提取纯版本号。
   */
  pick?: {
    /**
     * 列表所在路径（可选）
     *
     * 当列表嵌套在对象属性下（如 `{ releases: [...] }`）时，
     * 先用 from 定位到该数组，再对数组应用 where 筛选。
     * 缺省表示响应本身就是数组。
     */
    from?: string;
    where?: Record<string, string | number | boolean>;
    extract?: string;
  };
  /**
   * 资源名称匹配规则（type=github-releases 时使用）
   * 用于从 release.assets 中匹配各平台的下载文件
   * 留空则使用 platformUrls 模板 + {version} 替换
   */
  assetMatch?: {
    windows?: string;
    macos?: string;
    linux?: string;
  };
  /**
   * 校验和资源匹配规则（type=github-releases 时使用）
   *
   * 正则匹配 release.assets 中的「校验和文件」名称（如
   * `^OpenJDK25U-jdk_x64_windows_hotspot_.*\.zip\.sha256\.txt$`），
   * 同步器会下载该文件内容并解析出 SHA256 写入 checksums。
   */
  checksumMatch?: {
    windows?: string;
    macos?: string;
    linux?: string;
  };
  /**
   * 校验和文本文件来源（type=json-api / static 时使用）
   *
   * 某些官方源将各平台校验和汇总在一个文本文件中（如 Node.js 的
   * `SHASUMS256.txt`），格式为「<hash>  <filename>」多行。
   * url 支持 {version} 等模板变量；fileMatch 用正则从所有行中挑出各平台行。
   */
  checksum?: {
    url: string;
    fileMatch?: {
      windows?: string;
      macos?: string;
      linux?: string;
    };
  };
  /**
   * 校验和 JSON 来源（type=json-api 时使用）
   *
   * 部分 JSON API 在文件列表内联了 sha256（如 Go 的 `?mode=json`，
   * `0.files[].{filename,sha256}`）。用 array 指定数组路径，
   * 再用 match 正则按 filename 挑出各平台条目。
   */
  checksumJson?: {
    array: string;
    filenameField?: string;
    hashField?: string;
    match: {
      windows?: string;
      macos?: string;
      linux?: string;
    };
  };
  /**
   * 校验和签名侧车（type=json-api / text 时使用）
   *
   * 有的厂商既不发校验和清单，也不在 JSON 里带哈希，而是给每个安装包附一个
   * Sigstore bundle（`<url>.sigstore`，messageDigest 即 SHA-256）或
   * `<url>.sha256`。置为 true 后，同步器按各平台下载 URL 探测这两种侧车。
   * 目前 Python 官方属于前者。
   */
  checksumSidecar?: boolean;
}

/**
 * 软件目录条目
 *
 * 对应 `GET /api/catalog` 返回数组中的每一项，描述单个可下载软件的完整元数据。
 */
export interface SoftwareEntry {
  /** 软件唯一标识，例如 "python-3.12.0" */
  id: string;
  /** 软件展示名称，例如 "Python" */
  name: string;
  /** 软件描述，用于前端展示 */
  description: string;
  /** 类别，例如 "language"、"browser"、"editor"、"tool"、"database"、"runtime"、"devops"、"ai" */
  category: string;
  /** 版本号，例如 "3.12.0" */
  version: string;
  /** 上游发布该版本的日期/时间（ISO 8601；来源不提供时为空） */
  releaseDate?: string;
  /** 原始下载地址（上游源，向后兼容；优先使用 platformUrls） */
  originalUrl: string;
  /** 镜像下载地址（经 Worker 代理加速后的地址） */
  mirrorUrl: string;
  /** 文件大小，单位字节 */
  size: number;
  /** SHA256 校验和，用于下载完成后校验完整性（等价于 checksums.windows，向后兼容） */
  sha256: string;
  /**
   * 各平台 SHA256 校验和（由同步器从官方校验和文件解析）
   * 各平台安装包不同，校验和也不同，故按平台分别存储。
   */
  checksums?: Partial<Record<Platform, string>>;
  /** 支持的平台列表，例如 ["windows","macos","linux"] */
  platforms: string[];
  /** 软件厂商/维护方 */
  vendor: string;
  /** 官方主页 */
  homepage: string;
  /** 在线工具：无安装包，直接在网页使用；size 为 0、mirrorUrl 为空，/download 拒绝代理 */
  webTool?: boolean;
  /**
   * 各平台下载 URL 模板（支持 {version} / {version_no_v} / {version_v} 变量）
   * 同步器会替换变量并覆盖 originalUrl。
   * 留空时回退到 originalUrl（仅 Windows）。
   */
  platformUrls?: PlatformUrls;
  /**
   * 同步器内部保留的原始 URL 模板（含 {version} 等占位符）。
   *
   * platformUrls 会被同步结果覆盖为具体版本地址，若不留存模板，
   * 下次同步拿到新版本号时只能对「旧的具体地址」做替换，导致版本号更新
   * 而下载链接永远停在旧版本。该字段由同步器维护，不对外展示。
   */
  urlTemplates?: PlatformUrls;
  /** 按系统与 CPU 架构区分的官方下载模板；未配置时继续使用 platformUrls */
  architectureUrls?: ArchitectureUrls;
  /**
   * 版本同步源配置。留空表示静态版本，不同步。
   */
  versionSync?: VersionSync;
  /**
   * 运行时下载地址解析器（可选）。
   *
   * 上游直链是一次性签名地址、无法写死进 catalog 时，按此标识在下载请求
   * 现场换取真实地址（见 `downloadResolvers.ts`）。
   * - `techpowerup-gpuz`：TechPowerUp GPU-Z（下载页表单两步换取）
   */
  downloadResolver?: 'techpowerup-gpuz';
  /**
   * 是否提供历史版本选择，默认 true。
   *
   * 少数软件的下载 URL 无法被 `resolveVersionedPlatformUrl` 安全重建
   * （如 Git 的 tag 含 `.windows.1` 后缀、7-Zip 的文件名把版本号压成无点形式），
   * 按版本整串替换会拼出错误链接，故显式关闭，避免下载到错误文件。
   */
  historicalVersions?: boolean;
  /**
   * 安装包类型，默认 'offline'（完整安装包）。
   * 'bootstrapper' 表示「在线引导安装器」：体积很小，运行后需联网下载程序主体，
   * 与页面上标称的完整包大小不符，需在 UI 明确提示。
   */
  installerType?: 'offline' | 'bootstrapper';
  /** 安装器提示文案（installerType='bootstrapper' 时展示，覆盖默认文案） */
  installerNote?: string;
  /** 最后同步时间（ISO 字符串），由同步器写入 */
  lastSyncedAt?: string;
  /** 同步策略类型，供前端区分自动同步状态与人工维护条目 */
  syncType?: VersionSync['type'];
  /**
   * 用户提交的「下载失效」报告数（由后端从 KV 聚合，仅目录/详情接口返回）。
   * 不写入 catalog.json，属于运行时统计字段。
   */
  reportCount?: number;
  /** 是否因失效报告达到阈值被标记为「暂不可用」。
   * 前端据此在列表中置底并加标签，但不阻止下载（可能是临时故障）。
   */
  unavailable?: boolean;
  /** 家族父条目：聚合多个变体成员（如 OpenJDK 的多个大版本） */
  family?: boolean;
  /** 家族父条目上的成员 id 列表（有序，用于选择器展示顺序） */
  members?: string[];
  /** 成员条目：所属家族 id（如 'openjdk'） */
  familyId?: string;
  /** 成员条目：从主列表/网格中隐藏，仅经家族页或直链访问 */
  hidden?: boolean;
  /** 家族父条目：服务端在 /api/catalog/:id 中按 members 顺序展开的成员条目 */
  memberEntries?: SoftwareEntry[];
  /** 是否为长期支持（LTS）版本；仅具备该概念的软件（如 OpenJDK / Node.js）设置 */
  lts?: boolean;
}

/** 历史版本信息 */
export interface VersionInfo {
  version: string;
  date?: string;
  url: string;
  /** 各镜像站对应的下载 URL（按软件类型规则生成，无规则时为 undefined） */
  mirrorUrls?: {
    huawei?: string;
    nju?: string;
  };
}

/** 历史版本响应 */
export interface VersionsResponse {
  current: string;
  versions: VersionInfo[];
  fallback: boolean;
  homepage: string;
  /** 该条目在上游同步（cron）时写入的时间（ISO），供前端展示「数据同步于」 */
  syncedAt?: string;
}

/**
 * 镜像测速条目
 *
 * 对应 `GET /api/mirror-test` 返回的镜像源配置。
 * 字段与 `shared/guides.json`、`shared/types.ts` 保持一致。
 */
export interface GuideEntry {
  /** 包管理器标识，例如 "pip"、"npm"、"yarn" */
  manager: string;
  /** 显示名称，例如 "pip (Python)" */
  displayName: string;
  /** 包管理器说明 */
  description: string;
  /** 镜像源 URL */
  mirror: string;
  /** 换源命令列表，按顺序执行 */
  commands: string[];
  /** 配置文件内容，可写入对应配置文件 */
  configFile: string;
  /** 配置文件路径，按平台区分 */
  configPath: {
    windows: string;
    macos: string;
    linux: string;
  };
  /** 回滚命令 */
  rollback: string;
  /** 多镜像源选项列表 */
  mirrors?: MirrorOption[];
}

/**
 * 单个镜像源选项
 *
 * 用于 GuideEntry.mirrors 数组中，描述一个备选镜像源及其对应的换源命令与配置。
 */
export interface MirrorOption {
  /** 镜像名称，例如 "清华大学" */
  name: string;
  /** 镜像源 URL */
  url: string;
  /** 换源命令列表（针对此镜像） */
  commands: string[];
  /** 配置文件内容（针对此镜像） */
  configFile: string;
  /** 镜像提供方描述 */
  provider?: string;
}

/**
 * 目录查询参数
 *
 * `GET /api/catalog` 支持的查询字符串参数。
 */
export interface CatalogQuery {
  /** 按类别过滤，例如 "language" */
  category?: string;
  /** 关键词搜索，匹配 name 或 description */
  q?: string;
}

/**
 * 统一错误响应体
 */
export interface ErrorResponse {
  error: string;
  message: string;
}

/**
 * Worker 运行时环境绑定
 *
 * 通过 `c.env` 访问，包含环境变量与 KV 命名空间。
 */
export interface Env {
  /** 上游 API 地址，未配置时为空字符串，此时回退到内置目录 */
  UPSTREAM_API: string;
  /** KV 命名空间：缓存软件目录与换源配置，TTL 1 小时 */
  CATALOG_CACHE: KVNamespace;
  /** SQLite-backed Durable Object：原子维护下载统计与失效反馈；legacy 阶段协调安全迁移。 */
  AGGREGATE_STORE: DurableObjectNamespace;
  /**
   * SQLite-backed Durable Object：原子维护定时同步状态（游标/健康度/失败记录/重试队列）
   * 与按条目保存的目录快照；未绑定时同步器回退到旧 KV key，便于本地开发与单元测试。
   */
  SYNC_STORE?: DurableObjectNamespace;
  /** GitHub Personal Access Token（用于 Releases API 提升速率限制到 5000/h，未配置时为匿名 60/h） */
  GITHUB_TOKEN?: string;
  /** 同步触发密钥（手动调用 /api/sync 时需携带的 Bearer token） */
  SYNC_TOKEN?: string;
  /** CORS 允许的 origin 白名单（逗号分隔），未配置时使用内置默认值 */
  ALLOWED_ORIGINS?: string;
  /**
   * 原生速率限制绑定（wrangler.toml 中 [[unsafe.bindings]] type="ratelimit"）。
   * 用于下载接口限流：原子计数、跨实例精确、不消耗 KV 配额。未配置时跳过限流。
   */
  DOWNLOAD_RATE_LIMIT?: RateLimit;
  /**
   * 上报接口专用限流绑定（每 IP 每分钟 5 次），与下载限流分离，
   * 防止失效上报被单 IP 爆破。未配置时跳过该层限流。
   */
  REPORT_RATE_LIMIT?: RateLimit;
  /**
   * 下载源健康探测专用限流绑定。该接口会同时探测多个上游，生产环境必须配置并在
   * 绑定异常时拒绝请求，避免作为公开的镜像扫描放大器。
   */
  SOURCE_HEALTH_RATE_LIMIT?: RateLimit;
  /**
   * 同步链接探测逃生口：设置为 '1' 或 'true' 时跳过同步前的下载链接可达性探测，
   * 直接写入按模板生成的新链接。当探测因上游风控/限流大面积误判时可临时启用。
   */
  SYNC_SKIP_PROBE?: string;
  /**
   * 「下载失效」自动置底阈值：同一软件累计达到该数量的不同上报者即在列表标记「暂不可用」。
   * 未配置或非法时回退默认值 5。
   */
  REPORT_HIDE_THRESHOLD?: string;
  /**
   * 上报接口的工作量证明难度（前导零比特数）。未配置时回退默认 15；
   * 设为 0 可关闭 PoW 校验（应急用）。
   */
  REPORT_POW_DIFFICULTY?: string;
  /**
   * 失效上报服务端复核开关：默认开启。设为 '0' 或 'false' 时关闭，
   * 上报不再探测候选源，直接按用户反馈计数。
   */
  REPORT_VERIFY?: string;
  /**
   * 失效上报的有效期（天）：只有最近这么多天内的上报才参与「暂不可用」判定。
   * 未配置时回退默认值 14，避免临时故障永久压住软件。
   */
  REPORT_ACTIVE_DAYS?: string;
  /**
   * Analytics Engine 数据集绑定：接收前端 RUM（Core Web Vitals）数据点。
   * 采用结构化类型，避免依赖 Workers 全局类型定义；未绑定时 RUM 路由降级为日志。
   */
  RUM?: {
    writeDataPoint(event: {
      blobs?: (string | null)[];
      doubles?: number[];
      indexes?: string[];
    }): void;
  };
}

/** 类别标签的中英文映射 */
export const CATEGORY_LABELS: Record<string, string> = {
  language: '编程语言',
  browser: '浏览器',
  editor: '编辑器',
  tool: '开发工具',
  cli: '命令行工具',
  database: '数据库',
  runtime: '运行时',
  devops: '运维工具',
  ai: 'AI/ML',
  security: '安全隐私',
  media: '多媒体',
  network: '网络工具',
  system: '系统工具',
};
