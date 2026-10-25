import {
  resolveDeviceProfile,
  type DeviceDetectionResult,
} from '../../shared/device-detection';

interface UserAgentDataHints {
  mobile?: boolean;
  platform?: string;
  architecture?: string;
  bitness?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<{
    platform?: string;
    architecture?: string;
    bitness?: string;
  }>;
}

export interface BrowserDeviceProfile extends DeviceDetectionResult {
  browserName: string;
  detectionMode: 'client-hints' | 'legacy-ua';
}

function detectBrowserName(userAgent: string): string {
  if (/edg\//i.test(userAgent)) return 'Microsoft Edge';
  if (/opr\//i.test(userAgent)) return 'Opera';
  if (/firefox\//i.test(userAgent)) return 'Firefox';
  if (/chrome\//i.test(userAgent) || /chromium\//i.test(userAgent)) return 'Chrome/Chromium';
  if (/safari\//i.test(userAgent) && !/chrome\//i.test(userAgent)) return 'Safari';
  return '兼容浏览器';
}

/**
 * Use browser-visible UA/Client Hints locally. High-entropy queries may fail or be unavailable;
 * fallback remains conservative and does not upload device information.
 */
export async function detectBrowserDeviceProfile(): Promise<BrowserDeviceProfile> {
  if (typeof navigator === 'undefined') {
    return { platform: null, architecture: null, unsupportedMobile: false, browserName: '未知浏览器', detectionMode: 'legacy-ua' };
  }

  const legacyNavigator = navigator as Navigator & {
    userAgentData?: UserAgentDataHints;
    oscpu?: string;
    cpuClass?: string;
  };
  const uaData = legacyNavigator.userAgentData;
  let hints: { platform?: string; architecture?: string; bitness?: string } = {};
  if (uaData?.getHighEntropyValues) {
    try {
      hints = await uaData.getHighEntropyValues(['platform', 'architecture', 'bitness']);
    } catch {
      // High-entropy hints are optional; continue with low-entropy hints and legacy UA.
    }
  }

  return {
    ...resolveDeviceProfile({
    platformHint: hints.platform ?? uaData?.platform,
    mobileHint: uaData?.mobile,
    userAgent: navigator.userAgent ?? '',
    legacyPlatform: navigator.platform ?? '',
    maxTouchPoints: Number.isFinite(navigator.maxTouchPoints) ? navigator.maxTouchPoints : 0,
    architectureHint: hints.architecture ?? uaData?.architecture,
    bitnessHint: hints.bitness ?? uaData?.bitness,
    legacyArchitectureHint: legacyNavigator.oscpu ?? legacyNavigator.cpuClass,
    }),
    browserName: detectBrowserName(navigator.userAgent ?? ''),
    detectionMode: hints.platform || hints.architecture || hints.bitness ? 'client-hints' : 'legacy-ua',
  };
}
