import type { Platform } from './types';
import type { DeviceArchitecture } from './architecture';
import { architectureLabel } from './architecture';
import { PLATFORM_LABELS_FULL } from './platform';

/**
 * 同一台设备在按钮、提示和卡片里的写法此前各不相同：
 * 「Windows x64」「Windows · x64 · 64 位」「Windows · x64」三种混用。
 * 统一为两种粒度——短标签给按钮（省空间），完整标签给说明文案（能看懂）。
 */
export function deviceShortLabel(platform: Platform, architecture?: DeviceArchitecture | null): string {
  const base = PLATFORM_LABELS_FULL[platform];
  if (!architecture) return base;
  return `${base} · ${architecture}`;
}

export function deviceFullLabel(platform: Platform, architecture?: DeviceArchitecture | null): string {
  const base = PLATFORM_LABELS_FULL[platform];
  return architecture ? `${base} · ${architectureLabel(architecture, platform)}` : base;
}
