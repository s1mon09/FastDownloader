/**
 * 访问设备操作系统识别
 *
 * 供下载弹窗、环境变量配置、一键安装脚本、换源指南、文件校验等
 * 需要区分平台的位置复用：打开页面即按用户系统自动选中，无需手动选择。
 */
import type { Platform } from './types';

/** 平台展示名（统一文案，避免各处重复定义） */
export const PLATFORM_LABELS_FULL: Record<Platform, string> = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
};

/** 平台识别结果 */
export interface PlatformDetection {
  /** 识别到的平台；识别失败时为兜底平台 */
  platform: Platform;
  /** 是否识别成功（false 表示使用了兜底默认值） */
  detected: boolean;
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
  const platform = matchPlatform(readPlatformString());
  return platform ? { platform, detected: true } : { platform: fallback, detected: false };
}

/** 读取浏览器暴露的平台字符串：userAgentData 优先，其次 userAgent */
function readPlatformString(): string {
  const uaData = (navigator as Navigator & { userAgentData?: { platform?: string } })
    .userAgentData;
  // 未启用该 API 或返回 "Unknown" 时回退到 UA 字符串
  if (uaData?.platform && uaData.platform !== 'Unknown') return uaData.platform;
  return navigator.userAgent;
}

/**
 * 把平台字符串映射为受支持的三个平台之一。
 *
 * 注意顺序：macOS 的 UA 含 "Darwin"，而 "darwin" 里也含有子串 "win"，
 * 因此必须先判定 macOS，再判定 Windows。
 */
function matchPlatform(raw: string): Platform | null {
  const s = raw.toLowerCase();
  if (s.includes('mac') || s.includes('darwin') || s.includes('ipad') || s.includes('iphone')) {
    return 'macos';
  }
  if (s.includes('win')) return 'windows';
  if (
    s.includes('linux') ||
    s.includes('x11') ||
    s.includes('cros') ||
    s.includes('chrome os') ||
    s.includes('android') ||
    s.includes('bsd')
  ) {
    return 'linux';
  }
  return null;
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
