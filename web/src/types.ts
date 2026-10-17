/**
 * 镜像下载加速平台 - 前端 TypeScript 类型定义
 *
 * 与后端 /shared/types.ts 保持一致，供前端各页面消费。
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

/** 安装包架构；universal 表示同一安装包可运行于多种 CPU 架构 */
export type Architecture = 'x64' | 'arm64' | 'x86' | 'universal';

/** 各平台下载 URL 配置 */
export interface PlatformUrls {
  windows?: string;
  macos?: string;
  linux?: string;
}

/** 明确区分系统与 CPU 架构的官方下载链接 */
export type ArchitectureUrls = Partial<
  Record<Platform, Partial<Record<Architecture, string>>>
>;

/** 软件目录条目 */
export interface SoftwareEntry {
  /** 唯一标识，例如 `python-3.12.0` */
  id: string;
  /** 软件显示名称 */
  name: string;
  /** 软件描述 */
  description: string;
  /** 软件类别 */
  category: SoftwareCategory;
  /** 版本号 */
  version: string;
  /** 上游发布该版本的日期/时间（ISO 8601；来源不提供时为空） */
  releaseDate?: string;
  /** 原始下载地址（上游源） */
  originalUrl: string;
  /** 镜像下载相对路径，例如 `/download/python-3.12.0` */
  mirrorUrl: string;
  /** 文件大小（字节） */
  size: number;
  /** SHA256 校验和（等价于 checksums.windows，向后兼容） */
  sha256: string;
  /** 各平台 SHA256 校验和（由后端同步器从官方校验和文件解析） */
  checksums?: Partial<Record<Platform, string>>;
  /** 支持的平台列表 */
  platforms: Platform[];
  /** 软件厂商/维护方 */
  vendor: string;
  /** 官方主页 */
  homepage: string;
  /** 各平台下载 URL（由后端同步器填充，优先于 originalUrl） */
  platformUrls?: PlatformUrls;
  /** 按系统与 CPU 架构区分的官方下载 URL 模板 */
  architectureUrls?: ArchitectureUrls;
  /** 是否提供历史版本选择，默认 true（false 表示 URL 无法按版本安全重建） */
  historicalVersions?: boolean;
  /** 安装包类型，默认 'offline'；'bootstrapper' 表示在线引导安装器（非完整离线包） */
  installerType?: 'offline' | 'bootstrapper';
  /** 安装器提示文案（installerType='bootstrapper' 时展示） */
  installerNote?: string;
  /** 最后同步时间（ISO 字符串） */
  lastSyncedAt?: string;
  /** 累计失效上报次数（由后端注入，仅在 > 0 时存在） */
  reportCount?: number;
  /** 是否因失效上报达阈值被标记为「暂不可用」（由后端注入） */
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

/** 包管理器换源指南条目（支持多镜像） */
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

/** 换源指南列表项（/api/guides 返回的精简结构） */
export interface GuideListItem {
  manager: string;
  displayName: string;
  description: string;
  /** 镜像源数量 */
  mirrorsCount?: number;
}

/** /api/guides 接口返回结构 */
export interface GuidesListResponse {
  data: GuideListItem[];
  total: number;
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

/** 平台标签的中英文映射 */
export const PLATFORM_LABELS: Record<Platform, string> = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
};
