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

export type BrowserDeviceProfile = DeviceDetectionResult;

/**
 * Use browser-visible UA/Client Hints locally. High-entropy queries may fail or be unavailable;
 * fallback remains conservative and does not upload device information.
 */
export async function detectBrowserDeviceProfile(): Promise<BrowserDeviceProfile> {
  if (typeof navigator === 'undefined') {
    return { platform: null, architecture: null, unsupportedMobile: false };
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

  return resolveDeviceProfile({
    platformHint: hints.platform ?? uaData?.platform,
    mobileHint: uaData?.mobile,
    userAgent: navigator.userAgent ?? '',
    legacyPlatform: navigator.platform ?? '',
    maxTouchPoints: Number.isFinite(navigator.maxTouchPoints) ? navigator.maxTouchPoints : 0,
    architectureHint: hints.architecture ?? uaData?.architecture,
    bitnessHint: hints.bitness ?? uaData?.bitness,
    legacyArchitectureHint: legacyNavigator.oscpu ?? legacyNavigator.cpuClass,
  });
}
