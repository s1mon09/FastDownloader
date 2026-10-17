/**
 * 共享类型定义
 *
 * 由后端 (Cloudflare Workers `workers/src`) 与 Web 前端 (`web/src`) 共同消费，
 * 作为契约的"单一真相来源"。
 *
 * 实际运行时两端会各复制一份副本（Workers 通过 `workers/src/types.ts`，
 * Web 通过 `web/src/types.ts`），修改本文件后请同步两端的副本。
 */

/** 软件类别 */
export type SoftwareCategory =
  | 'language'
  | 'browser'
  | 'editor'
  | 'tool'
  | 'cli'
  | 'database'
  | 'runtime'
  | 'devops'
  | 'ai'
  | 'security'
  | 'media'
  | 'network'
  | 'system';

/** 支持的目标平台 */
export type Platform = 'windows' | 'macos' | 'linux';

/** 软件目录条目 */
export interface SoftwareEntry {
  /** 唯一标识，建议格式 `<name>-<version>`，例如 `python-3.12.0` */
  id: string;
  /** 软件显示名称 */
  name: string;
  /** 软件描述 */
  description: string;
  /** 软件类别 */
  category: SoftwareCategory;
  /** 版本号 */
  version: string;
  /** 上游发布该版本的日期/时间（ISO 8601；无法核实则不设置） */
  releaseDate?: string;
  /** 原始下载地址（上游源） */
  originalUrl: string;
  /** 镜像下载相对路径，例如 `/download/python-3.12.0` */
  mirrorUrl: string;
  /** 文件大小（字节） */
  size: number;
  /** SHA256 校验和，留空时由系统填充 */
  sha256: string;
  /** 支持的平台列表 */
  platforms: Platform[];
  /** 软件厂商/维护方 */
  vendor: string;
  /** 官方主页 */
  homepage: string;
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
  /** 版本号 */
  version: string;
  /** 发布日期（ISO 字符串，部分源不提供） */
  date?: string;
  /** 官方下载 URL */
  url: string;
  /** 各镜像站对应的下载 URL（按软件类型规则生成，无规则时为 undefined） */
  mirrorUrls?: {
    huawei?: string;
    nju?: string;
  };
}

/** 历史版本响应（`GET /api/catalog/:id/versions`） */
export interface VersionsResponse {
  /** 当前 catalog 中记录的版本号 */
  current: string;
  /** 历史版本列表（最多 10 个） */
  versions: VersionInfo[];
  /** 是否使用了 fallback（fetcher 失败时为 true，此时 versions 为空） */
  fallback: boolean;
  /** 软件官方主页，用于无版本 API 时引导用户前往 */
  homepage: string;
}

/** 单个镜像源选项（多镜像支持） */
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

/** 包管理器换源指南条目 */
export interface GuideEntry {
  /** 包管理器标识，例如 `pip` */
  manager: string;
  /** 显示名称，例如 `pip (Python)` */
  displayName: string;
  /** 包管理器说明 */
  description: string;
  /** 默认/首选镜像源 URL（向后兼容） */
  mirror: string;
  /** 换源命令列表（默认镜像，向后兼容） */
  commands: string[];
  /** 配置文件内容（默认镜像，向后兼容） */
  configFile: string;
  /** 配置文件路径（按平台区分） */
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

/** 换源指南列表项（`/api/guides` 返回的精简结构） */
export interface GuideListItem {
  manager: string;
  displayName: string;
  description: string;
  /** 镜像源数量 */
  mirrorsCount?: number;
}

/** `/api/guides` 接口返回结构 */
export interface GuidesListResponse {
  data: GuideListItem[];
  total: number;
}

/** 目录查询参数（`GET /api/catalog`） */
export interface CatalogQuery {
  /** 按类别过滤，例如 "language" */
  category?: string;
  /** 关键词搜索，匹配 name 或 description */
  q?: string;
}

/** 统一错误响应体 */
export interface ErrorResponse {
  error: string;
  message: string;
}

/** 软件目录集合 */
export type SoftwareCatalog = SoftwareEntry[];

/** 换源指南集合 */
export type GuideCollection = GuideEntry[];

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

/** 平台标签的中英文映射 */
export const PLATFORM_LABELS: Record<Platform, string> = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
};
