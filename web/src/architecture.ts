import type { Architecture, Platform, SoftwareEntry } from './types';
import {
  getAvailableArchitectures,
  recommendArchitectureForDevice,
  supportsArchitectureForDevice,
} from '../../shared/constants';
import { detectBrowserDeviceProfile } from './deviceDetection';

export type DeviceArchitecture = Extract<Architecture, 'x64' | 'arm64'>;

export const DEVICE_PROFILE_CHANGE_EVENT = 'device-profile-change';
const ARCHITECTURE_PREF_KEY = 'ms_architecture_pref';
const DEVICE_ARCHITECTURES: Record<Platform, DeviceArchitecture[]> = {
  windows: ['x64', 'arm64'],
  macos: ['arm64', 'x64'],
  linux: ['x64', 'arm64'],
};

/** 在本机选择器中展示的架构选项。 */
export function getDeviceArchitectureOptions(platform: Platform): DeviceArchitecture[] {
  return DEVICE_ARCHITECTURES[platform];
}

/** 架构包名称按目标系统翻译成用户容易识别的表达。 */
export function architectureLabel(architecture: Architecture, platform?: Platform): string {
  if (architecture === 'universal') {
    return platform === 'macos' ? '通用版 · Intel 与 Apple 芯片' : '通用版 · 兼容多种芯片';
  }
  if (architecture === 'arm64') {
    return platform === 'macos' ? 'Apple 芯片 · ARM64' : 'ARM64 · 64 位';
  }
  if (architecture === 'x64') {
    return platform === 'macos' ? 'Intel 芯片 · x64' : 'x64 · 64 位';
  }
  return 'x86 · 32 位';
}

/** 目录中该系统明确提供的包架构；未录入架构数据时返回空数组。 */
export function getArchitectureOptions(
  software: Pick<SoftwareEntry, 'architectureUrls'>,
  platform: Platform,
): Architecture[] {
  return getAvailableArchitectures(software, platform) as Architecture[];
}

/** 仅推荐精确匹配设备芯片或官方通用包；绝不把其他架构静默当成兼容包。 */
export function recommendPackageArchitecture(
  software: Pick<SoftwareEntry, 'architectureUrls'>,
  platform: Platform,
  deviceArchitecture: DeviceArchitecture | null,
): Architecture | null {
  return recommendArchitectureForDevice(software, platform, deviceArchitecture) as Architecture | null;
}

/** 当条目显式记录了架构支持时，严格按架构筛选；未记录则只按系统筛选。 */
export function supportsDeviceArchitecture(
  software: Pick<SoftwareEntry, 'architectureUrls'>,
  platform: Platform,
  architecture: DeviceArchitecture | null | undefined,
): boolean {
  return supportsArchitectureForDevice(software, platform, architecture);
}

/** 从本机读取用户手动选择的芯片架构。 */
export function readArchitecturePref(): DeviceArchitecture | null {
  try {
    const value = localStorage.getItem(ARCHITECTURE_PREF_KEY);
    if (value === 'x64' || value === 'arm64') return value;
  } catch {
    /* localStorage 不可用时忽略 */
  }
  return null;
}

/** 保存用户芯片偏好，并通知同页中的首页与下载弹窗同步更新。 */
export function rememberArchitecture(architecture: DeviceArchitecture): void {
  try {
    localStorage.setItem(ARCHITECTURE_PREF_KEY, architecture);
  } catch {
    /* ignore */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DEVICE_PROFILE_CHANGE_EVENT));
  }
}

/** 清除本机手动芯片偏好，供用户主动恢复自动识别时使用。 */
export function clearArchitecturePref(): void {
  try {
    localStorage.removeItem(ARCHITECTURE_PREF_KEY);
  } catch {
    /* localStorage 不可用时忽略 */
  }
}

/**
 * 尽可能从高熵 Client Hints 识别 CPU 架构。
 * Safari 等浏览器会把 Apple Silicon 的 UA 伪装成 Intel Mac，故不凭 MacIntel 猜测 x64。
 */
export async function detectBrowserArchitecture(): Promise<DeviceArchitecture | null> {
  const profile = await detectBrowserDeviceProfile();
  return profile.architecture;
}
