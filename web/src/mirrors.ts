/**
 * 多渠道镜像下载源定义与 URL 生成逻辑
 *
 * 核心原则：只显示能生成真实有效下载 URL 的源。
 * 镜像站源基于下载 URL 的域名/路径做规则映射，
 * 匹配到规则则返回镜像站 URL，否则返回 null（该源不显示）。
 *
 * 前后端规则保持一致（后端 download.ts 用同样规则做多源回退）。
 */
import type { SoftwareEntry, Platform } from './types';
import { getDownloadUrl } from './api';

/** 源类型，用于 UI 配色区分 */
export type SourceKind = 'recommended' | 'mirror' | 'official' | 'link';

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
}

/**
 * 可用镜像源列表
 *
 * 华为云镜像优先置顶（用户优先选择国内加速稳定镜像）
 * 总是显示：华为云镜像 / 本平台镜像 / 官方下载 / 官方主页
 * 条件显示：南京大学镜像（仅当下载 URL 命中规则映射时）
 */
export const MIRROR_SOURCES: MirrorSource[] = [
  { id: 'huawei',   name: '华为云镜像',   desc: '华为云开源镜像站，CDN 加速稳定，推荐优先使用', kind: 'recommended', badge: '推荐' },
  { id: 'platform', name: '本平台镜像', desc: '自动多源回退，备用加速', kind: 'mirror', badge: '镜像' },
  { id: 'nju',      name: '南京大学镜像', desc: '南京大学开源镜像站，教育网速度快', kind: 'mirror', badge: '镜像' },
  { id: 'official', name: '官方下载',     desc: '从软件官方服务器下载，可能较慢', kind: 'official', badge: '官方' },
  { id: 'homepage', name: '官方主页',     desc: '访问软件官方主页获取最新版本', kind: 'link', badge: '链接' },
];

/** 路径映射规则：匹配下载 URL 前缀 → 替换为镜像站前缀 */
interface PathRule {
  match: string;
  replace: string;
}

/** 华为云镜像站路径映射规则 */
const HUAWEI_RULES: PathRule[] = [
  { match: 'https://static.rust-lang.org/rustup', replace: 'https://mirrors.huaweicloud.com/rustup' },
  { match: 'https://nodejs.org/dist', replace: 'https://mirrors.huaweicloud.com/nodejs' },
  { match: 'https://go.dev/dl', replace: 'https://mirrors.huaweicloud.com/golang' },
  { match: 'https://www.python.org/ftp/python', replace: 'https://mirrors.huaweicloud.com/python' },
  { match: 'https://download-installer.cdn.mozilla.net/pub/firefox/releases', replace: 'https://mirrors.huaweicloud.com/mozilla/firefox/releases' },
];

/** 南京大学镜像站路径映射规则 */
const NJU_RULES: PathRule[] = [
  { match: 'https://static.rust-lang.org/rustup', replace: 'https://mirror.nju.edu.cn/rustup' },
  { match: 'https://nodejs.org/dist', replace: 'https://mirror.nju.edu.cn/nodejs-release' },
  { match: 'https://go.dev/dl', replace: 'https://mirror.nju.edu.cn/golang' },
  { match: 'https://www.python.org/ftp/python', replace: 'https://mirror.nju.edu.cn/python' },
];

/** 将规则应用到下载 URL，返回镜像站 URL；无匹配规则返回 null */
function applyRules(downloadUrl: string, rules: PathRule[]): string | null {
  for (const rule of rules) {
    if (downloadUrl.startsWith(rule.match)) {
      return downloadUrl.replace(rule.match, rule.replace);
    }
  }
  return null;
}

/**
 * 根据选中的平台解析软件的实际下载 URL。
 *
 * 优先级：
 *   1. platformUrls[platform]（后端同步器填充的多平台 URL）
 *   2. originalUrl（向后兼容，默认 Windows）
 */
export function resolveDownloadUrl(software: SoftwareEntry, platform: Platform): string {
  const url = software.platformUrls?.[platform];
  if (url) return url;
  return software.originalUrl;
}

/**
 * 根据镜像源与软件信息生成实际下载 URL。
 *
 * 返回 null 表示该源对此软件无有效 URL，调用方应过滤掉。
 *
 * @param platform  目标平台（windows/macos/linux），影响下载 URL 选择
 */
export function getMirrorUrl(source: MirrorSource, software: SoftwareEntry, platform: Platform = 'windows'): string | null {
  // 解析当前平台的下载 URL
  const downloadUrl = resolveDownloadUrl(software, platform);

  switch (source.id) {
    case 'platform':
      // 本平台镜像代理：附加 platform 查询参数
      return `${getDownloadUrl(software.id)}?platform=${platform}`;
    case 'official':
      return downloadUrl;
    case 'homepage':
      return software.homepage;
    case 'huawei':
      return applyRules(downloadUrl, HUAWEI_RULES);
    case 'nju':
      return applyRules(downloadUrl, NJU_RULES);
    default:
      return null;
  }
}
