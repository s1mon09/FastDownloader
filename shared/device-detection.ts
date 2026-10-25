import type { UrlPlatform } from './constants';

export type DetectedDeviceArchitecture = 'x64' | 'arm64';

export interface DeviceDetectionInput {
  /** UA-CH low/high entropy platform hint, when available. */
  platformHint?: string;
  /** UA-CH low entropy mobile hint. */
  mobileHint?: boolean;
  userAgent?: string;
  legacyPlatform?: string;
  maxTouchPoints?: number;
  architectureHint?: string;
  bitnessHint?: string;
  /** Legacy navigator.oscpu / navigator.cpuClass value, available in older browsers. */
  legacyArchitectureHint?: string;
}

export interface DeviceDetectionResult {
  /** Only operating systems supported by the desktop catalog; unknown/mobile is null. */
  platform: UrlPlatform | null;
  /** Only explicit x64/ARM64-compatible CPU information; unknown is null. */
  architecture: DetectedDeviceArchitecture | null;
  unsupportedMobile: boolean;
}

/** Android/iOS devices, or an explicit UA-CH mobile hint, are not desktop download targets. */
export function isUnsupportedMobilePlatform(raw?: string, mobileHint = false): boolean {
  return mobileHint || /android|iphone|ipad|ipod|\bios\b|windows phone|windows mobile|iemobile/i.test(raw ?? '');
}

function isChromeOSPlatform(raw?: string): boolean {
  return /\bcros\b|chrome\s*os/i.test(raw ?? '');
}

/** Normalize public platform strings to the desktop systems supported by the catalog. */
export function normalizePlatformString(raw?: string): UrlPlatform | null {
  if (!raw || isUnsupportedMobilePlatform(raw) || isChromeOSPlatform(raw)) return null;
  const value = raw.toLowerCase();
  // Check macOS first; Darwin also contains the substring "win".
  if (value.includes('mac') || value.includes('darwin')) return 'macos';
  if (value.includes('win')) return 'windows';
  if (
    value.includes('linux')
    || value.includes('x11')
  ) {
    return 'linux';
  }
  return null;
}

/** Parse only explicitly reported 64-bit architecture; never infer from ambiguous ARM/x86 labels. */
export function normalizeDeviceArchitecture(
  raw?: string,
  bitness?: string,
): DetectedDeviceArchitecture | null {
  // Contradictory hints fail closed rather than recommending a potentially incompatible binary.
  if (bitness === '32') return null;
  const value = (raw ?? '').toLowerCase();
  if (value.includes('arm64') || value.includes('aarch64')) return 'arm64';
  if (value === 'arm' && bitness === '64') return 'arm64';
  if (value === 'x86') return bitness === '64' ? 'x64' : null;
  if (value.includes('x86_64') || value.includes('amd64') || value === 'x64') return 'x64';
  return null;
}

/**
 * Resolve browser-visible hints in a deterministic order. Mobile and iPad desktop-mode checks
 * take precedence over platform/CPU strings so a phone never receives a desktop recommendation.
 */
export function resolveDeviceProfile(input: DeviceDetectionInput): DeviceDetectionResult {
  const userAgent = input.userAgent ?? '';
  const candidates = [input.platformHint, userAgent, input.legacyPlatform]
    .filter((value): value is string => Boolean(value) && value !== 'Unknown');
  const ipadDesktopUserAgent = /macintosh/i.test(userAgent) && (input.maxTouchPoints ?? 0) > 1;
  const unsupportedMobile = ipadDesktopUserAgent
    || isUnsupportedMobilePlatform(input.platformHint, input.mobileHint)
    || candidates.some((value) => isUnsupportedMobilePlatform(value));
  const chromeOS = candidates.some((value) => isChromeOSPlatform(value));

  const platform = unsupportedMobile || chromeOS
    ? null
    : candidates.map(normalizePlatformString).find((value): value is UrlPlatform => value !== null) ?? null;
  const architecture = unsupportedMobile
    ? null
    : normalizeDeviceArchitecture(input.architectureHint, input.bitnessHint)
      ?? normalizeDeviceArchitecture(input.legacyArchitectureHint, input.bitnessHint)
      ?? normalizeDeviceArchitecture(userAgent);

  return { platform, architecture, unsupportedMobile };
}
