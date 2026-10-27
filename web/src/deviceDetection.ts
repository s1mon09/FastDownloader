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
  browserVersion: string | null;
  detectionMode: 'client-hints' | 'legacy-ua';
  confidence: 'high' | 'medium' | 'low';
}

function detectBrowser(userAgent: string): { name: string; version: string | null } {
  const patterns: Array<[RegExp, string]> = [
    [/edg\/([\d.]+)/i, 'Microsoft Edge'],
    [/opr\/([\d.]+)/i, 'Opera'],
    [/samsungbrowser\/([\d.]+)/i, 'Samsung Internet'],
    [/firefox\/([\d.]+)/i, 'Firefox'],
    [/fxios\/([\d.]+)/i, 'Firefox iOS'],
    [/crios\/([\d.]+)/i, 'Chrome iOS'],
    [/(?:chrome|chromium)\/([\d.]+)/i, 'Chrome/Chromium'],
    [/version\/([\d.]+).*safari\//i, 'Safari'],
  ];
  for (const [pattern, name] of patterns) {
    const match = userAgent.match(pattern);
    if (match) return { name, version: match[1] ?? null };
  }
  return { name: '兼容浏览器', version: null };
}

/**
 * Use browser-visible UA/Client Hints locally. High-entropy queries may fail or be unavailable;
 * fallback remains conservative and does not upload device information.
 */
export async function detectBrowserDeviceProfile(): Promise<BrowserDeviceProfile> {
  if (typeof navigator === 'undefined') {
    return {
      platform: null,
      architecture: null,
      unsupportedMobile: false,
      browserName: '未知浏览器',
      browserVersion: null,
      detectionMode: 'legacy-ua',
      confidence: 'low',
    };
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

  const browser = detectBrowser(navigator.userAgent ?? '');
  const detectionMode = hints.platform || hints.architecture || hints.bitness ? 'client-hints' : 'legacy-ua';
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
    browserName: browser.name,
    browserVersion: browser.version,
    detectionMode,
    confidence: detectionMode === 'client-hints'
      ? 'high'
      : browser.name === '兼容浏览器' ? 'low' : 'medium',
  };
}
