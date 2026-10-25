/**
 * 多渠道镜像下载源定义与 URL 生成逻辑
 *
 * 核心原则：只显示能生成真实有效下载 URL 的源。
 * 镜像站源基于下载 URL 的域名/路径做规则映射，
 * 匹配到规则则返回镜像站 URL，否则返回 null（该源不显示）。
 *
 * 前后端规则保持一致（后端 download.ts 用同样规则做多源回退）。
 */
import type { SoftwareEntry, Platform, Architecture } from './types';
import {
  HUAWEI_RULES,
  NJU_RULES,
  TUNA_RULES,
  ALIYUN_RULES,
  TENCENT_RULES,
  NPMMIRROR_RULES,
  BFSU_RULES,
  SJTU_RULES,
  USTC_RULES,
  GHPROXY_RULES,
  GHPROXY_NET_RULES,
  applyRules,
  resolveArchitectureUrl,
  resolvePlatformUrl,
  resolveVersionedArchitectureUrl,
  resolveVersionedPlatformUrl,
  softwareSlug,
} from '../../shared/constants';
import { getDownloadUrl } from './api';

/** 源类型，用于 UI 配色区分 */
export type SourceKind = 'recommended' | 'mirror' | 'official' | 'link';

/** 源分组：普通用户 / 开发者（GitHub Release 加速等） */
export type SourceGroup = 'user' | 'dev';

/** 单个镜像渠道的元信息 */
export interface MirrorSource {
  /** 渠道唯一标识 */
  id: string;
  /** 渠道显示名称 */
  name: string;
  /** 渠道描述 */
  desc: string;
  /** 源类型（用于徽章配色） */
  kind: SourceKind;
  /** 徽章文字 */
  badge: string;
  /** 分组，缺省为普通用户 */
  group?: SourceGroup;
}

/**
 * 可用镜像源列表
 *
 * 本平台镜像置顶推荐：它由服务端并发竞争全部候选源
 * （官方 / 华为云 / 南大 / TUNA / 阿里云 / 腾讯云），取首个可用的源，
 * 因此不受「镜像站尚未同步最新版本」影响，始终可用。
 * 华为云 / 南京大学 / 阿里云 / 腾讯云 / npmmirror / 北外 / 上交 / 中科大为镜像站直链，
 * 镜像站对新版本通常有 1-3 天同步延迟，直链可能暂时 404，故不标记为推荐但仍保留供选择。
 *
 * 条件显示：镜像站直链仅当下载 URL 命中规则映射时才展示
 * （如南京大学/阿里云/腾讯云目前只覆盖部分软件）。
 */
export const MIRROR_SOURCES: MirrorSource[] = [
  { id: 'platform', name: '推荐下载', desc: '自动在官方源与国内镜像间挑选可用源，无需自己选', kind: 'recommended', badge: '推荐' },
  { id: 'huawei',   name: '华为云',   desc: '华为云镜像站直连，速度稳定；新版本可能晚 1-3 天', kind: 'mirror', badge: '镜像' },
  { id: 'nju',      name: '南京大学', desc: '教育网镜像，校园网内很快；新版本可能晚几天', kind: 'mirror', badge: '镜像' },
  { id: 'tuna',     name: '清华 TUNA', desc: '清华大学镜像站，教育网与北方线路较快', kind: 'mirror', badge: '镜像' },
  { id: 'aliyun',   name: '阿里云',   desc: '阿里云镜像站直连，商业 CDN，通常最稳', kind: 'mirror', badge: '镜像' },
  { id: 'tencent',  name: '腾讯云',   desc: '腾讯云镜像站直连，国内速度快；新版本可能晚 1-3 天', kind: 'mirror', badge: '镜像' },
  { id: 'npmmirror', name: 'npmmirror', desc: '淘宝 CDN 镜像，国内节点多；覆盖 Node.js / Python 等', kind: 'mirror', badge: '镜像' },
  { id: 'bfsu',     name: '北外镜像', desc: '北京外国语大学镜像站，Node.js / Python 直连速度快', kind: 'mirror', badge: '镜像' },
  { id: 'sjtu',     name: '上交镜像', desc: '上海交大镜像站，覆盖 Node.js 与 rustup', kind: 'mirror', badge: '镜像' },
  { id: 'ustc',     name: '中科大镜像', desc: '中科大镜像站，覆盖 Firefox / Gradle / Maven / Redis', kind: 'mirror', badge: '镜像' },
  { id: 'ghproxy',  name: 'GitHub 加速', desc: 'GitHub Release 资产加速节点，适合开发者与官方源受限的网络', kind: 'mirror', badge: '开发者', group: 'dev' },
  { id: 'ghproxynet', name: 'GitHub 加速 2', desc: '备用 GitHub Release 加速节点，主加速节点波动时可切换', kind: 'mirror', badge: '开发者', group: 'dev' },
  { id: 'official', name: '官方原版', desc: '从软件官方服务器下载，总是最新版，但国内可能很慢', kind: 'official', badge: '官方' },
  { id: 'homepage', name: '访问官网', desc: '前往软件官方主页获取最新版本', kind: 'link', badge: '官网' },
];

/**
 * 根据选中的平台解析软件的实际下载 URL。
 *
 * 优先级：
 *   1. platformUrls[platform]（模板，需替换 {version} 等变量）
 *   2. originalUrl（向后兼容，默认 Windows）
 *
 * 注意：platformUrls 是模板而非成品 URL，未经 replaceVars 替换会得到
 * 含字面量 {version} 的无效链接（镜像站链接会因此全部 404）。
 */
export function resolveDownloadUrl(
  software: SoftwareEntry,
  platform: Platform,
  architecture?: Architecture | null,
  version?: string,
): string | null {
  const useVersion = Boolean(version && version !== software.version);
  if (architecture) {
    return useVersion
      ? resolveVersionedArchitectureUrl(software, platform, architecture, version!)
      : resolveArchitectureUrl(software, platform, architecture);
  }
  return useVersion
    ? resolveVersionedPlatformUrl(software, platform, version!)
    : resolvePlatformUrl(software, platform);
}

/**
 * 判断某软件在指定平台是否支持「按历史版本下载」。
 *
 * 版本重建依赖 platformUrls 中的版本占位符：模板不含占位符时（如 OpenJDK 的
 * GitHub 资产直链）无法重建出目标版本 URL，此时不提供版本选择，避免下载到错误版本。
 */
export function supportsVersionedDownload(
  software: SoftwareEntry,
  platform: Platform,
  version: string,
  architecture?: Architecture | null,
): boolean {
  if (!version || version === software.version) return true;
  return architecture
    ? resolveVersionedArchitectureUrl(software, platform, architecture, version) !== null
    : resolveVersionedPlatformUrl(software, platform, version) !== null;
}

/**
 * 根据镜像源与软件信息生成实际下载 URL。
 *
 * 返回 null 表示该源对此软件无有效 URL，调用方应过滤掉。
 *
 * @param platform  目标平台（windows/macos/linux），影响下载 URL 选择
 * @param version   可选，指定历史版本；缺省或等于当前版本时按当前版本处理
 * @param architecture 可选，指定架构；传入后推荐代理会只从目录中的对应资产选择
 */
export function getMirrorUrl(
  source: MirrorSource,
  software: SoftwareEntry,
  platform: Platform = 'windows',
  version?: string,
  architecture?: Architecture | null,
): string | null {
  const useVersion = !!version && version !== software.version;
  // 指定历史版本时按版本重建官方 URL；不支持重建（null）时，除本平台镜像外的源均不可用
  const downloadUrl = useVersion
    ? resolveDownloadUrl(software, platform, architecture, version)
    : resolveDownloadUrl(software, platform, architecture);

  switch (source.id) {
    case 'platform': {
      // 本平台镜像代理：用「版本无关 slug」构造链接，避免链接里出现 id 内嵌的过期版本号
      // （如 /download/python-3.14.6 与页面显示的 3.14.8 不一致），路由同时接受 id 与 slug
      const params = new URLSearchParams({ platform });
      if (architecture) params.set('arch', architecture);
      if (useVersion) params.set('version', version!);
      return `${getDownloadUrl(softwareSlug(software.id))}?${params.toString()}`;
    }
    case 'official':
      return downloadUrl;
    case 'homepage':
      return software.homepage;
    case 'huawei':
      return downloadUrl ? applyRules(downloadUrl, HUAWEI_RULES, platform) : null;
    case 'nju':
      return downloadUrl ? applyRules(downloadUrl, NJU_RULES, platform) : null;
    case 'tuna':
      return downloadUrl ? applyRules(downloadUrl, TUNA_RULES, platform) : null;
    case 'aliyun':
      return downloadUrl ? applyRules(downloadUrl, ALIYUN_RULES, platform) : null;
    case 'tencent':
      return downloadUrl ? applyRules(downloadUrl, TENCENT_RULES, platform) : null;
    case 'npmmirror':
      return downloadUrl ? applyRules(downloadUrl, NPMMIRROR_RULES, platform) : null;
    case 'bfsu':
      return downloadUrl ? applyRules(downloadUrl, BFSU_RULES, platform) : null;
    case 'sjtu':
      return downloadUrl ? applyRules(downloadUrl, SJTU_RULES, platform) : null;
    case 'ustc':
      return downloadUrl ? applyRules(downloadUrl, USTC_RULES, platform) : null;
    case 'ghproxy':
      return downloadUrl ? applyRules(downloadUrl, GHPROXY_RULES, platform) : null;
    case 'ghproxynet':
      return downloadUrl ? applyRules(downloadUrl, GHPROXY_NET_RULES, platform) : null;
    default:
      return null;
  }
}
