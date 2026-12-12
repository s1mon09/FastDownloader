/**
 * 浏览器驱动（ChromeDriver / geckodriver / msedgedriver）与本机浏览器的主版本匹配判断。
 *
 * 驱动只能控制同主版本的浏览器：Chrome 159 只能配 ChromeDriver 159.x。
 * 用户在站点上通常不知道自己的浏览器版本，这里从 UA 里读出来直接告诉他对不对得上，
 * 避免下载完才在 Selenium 里看到 session not created。
 */
import type { SoftwareEntry } from './types';

export type DriverKind = 'chrome' | 'firefox' | 'edge';

/** 驱动 → 它要驱动的浏览器在 UA 中的名称（与 deviceDetection.detectBrowser 的返回值对齐） */
const DRIVER_RULES: Array<{ kind: DriverKind; driverName: RegExp; browserNames: string[] }> = [
  { kind: 'chrome', driverName: /chrome\s*driver/i, browserNames: ['Chrome/Chromium'] },
  { kind: 'firefox', driverName: /gecko\s*driver/i, browserNames: ['Firefox', 'Firefox iOS'] },
  { kind: 'edge', driverName: /(?:ms)?edge\s*driver/i, browserNames: ['Microsoft Edge'] },
];

export const DRIVER_BROWSER_LABEL: Record<DriverKind, string> = {
  chrome: 'Chrome',
  firefox: 'Firefox',
  edge: 'Edge',
};

/** 从软件条目判断它是不是某个浏览器的驱动 */
export function driverKindOf(software: Pick<SoftwareEntry, 'id' | 'name'>): DriverKind | null {
  const haystack = `${software.name ?? ''} ${software.id ?? ''}`;
  return DRIVER_RULES.find((rule) => rule.driverName.test(haystack))?.kind ?? null;
}

/** 取版本串的主版本号（"159.0.8154.59" → 159）；解析不出返回 null */
export function majorVersionOf(version: string | null | undefined): number | null {
  if (!version) return null;
  const match = /^(\d+)/.exec(version.trim());
  if (!match) return null;
  const major = Number(match[1]);
  return Number.isFinite(major) && major > 0 ? major : null;
}

export interface DriverMatch {
  kind: DriverKind;
  /** 浏览器展示名，如 Chrome */
  browserLabel: string;
  /** 本机浏览器主版本 */
  browserMajor: number;
  /** 目录里当前驱动的主版本 */
  driverMajor: number;
  /** 主版本是否一致 */
  matched: boolean;
}

/**
 * 判断当前驱动是否与本机浏览器匹配。
 *
 * 返回 null 的三种情况：不是浏览器驱动、本机浏览器不是它要驱动的那一款、版本无法解析。
 * 调用方只在拿到结果时给出提示，避免在无关软件上打扰用户。
 */
export function evaluateDriverMatch(
  software: Pick<SoftwareEntry, 'id' | 'name' | 'version'>,
  profile: { browserName: string; browserVersion: string | null },
): DriverMatch | null {
  const kind = driverKindOf(software);
  if (!kind) return null;

  const rule = DRIVER_RULES.find((item) => item.kind === kind)!;
  if (!rule.browserNames.includes(profile.browserName)) return null;

  const browserMajor = majorVersionOf(profile.browserVersion);
  const driverMajor = majorVersionOf(software.version);
  if (browserMajor === null || driverMajor === null) return null;

  return {
    kind,
    browserLabel: DRIVER_BROWSER_LABEL[kind],
    browserMajor,
    driverMajor,
    matched: browserMajor === driverMajor,
  };
}
