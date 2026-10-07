/**
 * 访问设备操作系统识别
 *
 * 供下载弹窗、环境变量配置、一键安装脚本、换源指南、文件校验等
 * 需要区分平台的位置复用：打开页面即按用户系统自动选中，无需手动选择。
 */
import type { Platform } from './types';
import { resolveDeviceProfile } from '../../shared/device-detection';

/** 平台展示名（统一文案，避免各处重复定义） */
export const PLATFORM_LABELS_FULL: Record<Platform, string> = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
};

export type PlatformDetectionSource = 'detected' | 'manual' | 'unknown' | 'unsupported';

/** 平台识别结果 */
export interface PlatformDetection {
  /** 识别到的平台；识别失败时为兜底平台 */
  platform: Platform;
  /** 是否识别成功（false 表示使用了兜底默认值） */
  detected: boolean;
  /** 明确识别到 Android/iOS 等本站未提供原生桌面安装包的设备。 */
  unsupported?: boolean;
}

/**
 * 从浏览器信息推断操作系统。
 *
 * 依次尝试：
 * 1. `navigator.userAgentData.platform`：Chromium 系现代 API，不受 UA 冻结影响，最准确；
 * 2. `navigator.userAgent`：所有浏览器都有的兜底解析。
 *
 * 识别失败时返回兜底平台（默认 Windows，本站在桌面端以 Windows 用户为主）。
 */
export function detectPlatform(fallback: Platform = 'windows'): PlatformDetection {
  if (typeof navigator === 'undefined') return { platform: fallback, detected: false };
  const uaData = (navigator as Navigator & { userAgentData?: { platform?: string; mobile?: boolean } }).userAgentData;
  const userAgent = navigator.userAgent ?? '';
  const profile = resolveDeviceProfile({
    platformHint: uaData?.platform,
    mobileHint: uaData?.mobile,
    userAgent,
    legacyPlatform: navigator.platform ?? '',
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
  });
  if (profile.unsupportedMobile) {
    return { platform: fallback, detected: false, unsupported: true };
  }
  return profile.platform
    ? { platform: profile.platform, detected: true, unsupported: false }
    : { platform: fallback, detected: false, unsupported: false };
}

/**
 * 在软件支持的平台中挑选默认平台。
 *
 * 优先使用识别到的系统；若该软件不支持（例如 Linux 用户打开仅支持 Windows 的软件），
 * 则退回其支持的第一个平台，避免出现「没有任何平台被选中」的空状态。
 */
export function pickPlatform(
  detection: PlatformDetection,
  supported: readonly string[] | undefined | null,
): Platform {
  const list = (supported ?? []).filter(Boolean) as Platform[];
  if (list.length === 0) return detection.platform;
  return list.includes(detection.platform) ? detection.platform : list[0];
}

/* ---------- 平台偏好记忆（跨页面、跨会话） ---------- */

/** 用户手动选择的平台偏好存储键 */
const PLATFORM_PREF_KEY = 'ms_platform_pref';

/** 读取用户手动选择过的平台；未设置或值非法时返回 null */
export function readPlatformPref(): Platform | null {
  try {
    const v = localStorage.getItem(PLATFORM_PREF_KEY);
    if (v === 'windows' || v === 'macos' || v === 'linux') return v;
  } catch {
    /* localStorage 不可用（隐私模式等）时忽略 */
  }
  return null;
}

/** 记住用户手动选择的平台，之后各页面默认按此预设（优先于自动识别） */
export function rememberPlatform(platform: Platform): void {
  try {
    localStorage.setItem(PLATFORM_PREF_KEY, platform);
  } catch {
    /* ignore */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('device-profile-change'));
  }
}

/** 清除本机手动平台偏好，供用户主动恢复自动识别时使用。 */
export function clearPlatformPref(): void {
  try {
    localStorage.removeItem(PLATFORM_PREF_KEY);
  } catch {
    /* localStorage 不可用时忽略 */
  }
}

/**
 * 解析页面初始平台：优先用户上次手动选择，其次自动识别系统。
 *
 * 传入 supported（软件支持的平台列表）时，若偏好/识别到的平台不被支持，
 * 则回退到该列表的首个，避免出现没有任何平台被选中的空状态。
 */
export function resolveInitialPlatform(supported?: readonly string[] | null): Platform {
  const pref = readPlatformPref();
  const detection: PlatformDetection = pref
    ? { platform: pref, detected: true }
    : detectPlatform();
  return pickPlatform(detection, supported);
}

/** 判定平台支持所需的最小字段集合（与 SoftwareEntry 兼容） */
export interface PlatformSupportShape {
  platformUrls?: Partial<Record<Platform, string>>;
  platforms?: Platform[];
}

/**
 * 解析软件支持的平台列表。
 *
 * 判定优先级与下载弹窗一致：
 *   1. `platformUrls` 的 key（后端同步器按真实可下载 URL 填充，最能反映实际支持情况）；
 *   2. `platforms` 字段；
 *   3. 兜底为 Windows（本站在桌面端以 Windows 用户为主）。
 *
 * 用于首页「只看支持本机」筛选与卡片「本机不支持」标记，避免普通用户
 * 下载到无法在本机安装的软件。
 */
export function getSupportedPlatforms(software: PlatformSupportShape): Platform[] {
  const fromUrls = software.platformUrls
    ? (Object.keys(software.platformUrls) as Platform[])
    : [];
  if (fromUrls.length > 0) return fromUrls;
  if (software.platforms && software.platforms.length > 0) return software.platforms;
  return ['windows'];
}
