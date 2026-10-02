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
import type { PathRule } from '../../shared/constants';
import { HUAWEI_RULES, NJU_RULES, resolvePlatformUrl } from '../../shared/constants';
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
 * 本平台镜像置顶推荐：它由服务端并发竞争全部候选源（官方 / 华为云 / 南大），
 * 取首个可用的源，因此不受「镜像站尚未同步最新版本」影响，始终可用。
 * 华为云 / 南京大学为镜像站直链，镜像站对新版本通常有 1-3 天同步延迟，
 * 直链可能暂时 404，故不再标记为推荐但仍保留供选择。
 *
 * 条件显示：南京大学镜像（仅当下载 URL 命中规则映射时）
 */
export const MIRROR_SOURCES: MirrorSource[] = [
  { id: 'platform', name: '本平台镜像', desc: '服务端并发竞争多源（官方/华为云/南大），取最快可用源，最稳定', kind: 'recommended', badge: '推荐' },
  { id: 'huawei',   name: '华为云镜像',   desc: '华为云开源镜像站直链，CDN 加速稳定（新版本可能有 1-3 天同步延迟）', kind: 'mirror', badge: '镜像' },
  { id: 'nju',      name: '南京大学镜像', desc: '南京大学开源镜像站直链，教育网速度快（新版本可能有同步延迟）', kind: 'mirror', badge: '镜像' },
  { id: 'official', name: '官方下载',     desc: '从软件官方服务器下载，可能较慢', kind: 'official', badge: '官方' },
  { id: 'homepage', name: '官方主页',     desc: '访问软件官方主页获取最新版本', kind: 'link', badge: '链接' },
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
 *   1. platformUrls[platform]（模板，需替换 {version} 等变量）
 *   2. originalUrl（向后兼容，默认 Windows）
 *
 * 注意：platformUrls 是模板而非成品 URL，未经 replaceVars 替换会得到
 * 含字面量 {version} 的无效链接（镜像站链接会因此全部 404）。
 */
export function resolveDownloadUrl(software: SoftwareEntry, platform: Platform): string {
  return resolvePlatformUrl(software, platform);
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
