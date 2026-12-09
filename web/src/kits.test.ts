import { describe, expect, it } from 'vitest';
import catalog from '../../shared/catalog.json';
import { KITS, buildKitShareText, resolveKit } from './kits';
import type { SoftwareEntry } from './types';

const entries = catalog as SoftwareEntry[];

/**
 * 清单只记软件名，名字写错不会报错、只会在页面上静默少一项。
 * 这里用真实目录逐条核对，避免「清单看起来正常、实际少装一半」。
 */
describe('装机清单', () => {
  it('每个条目的软件名都能在目录中找到', () => {
    const names = new Set(entries.map((software) => software.name.trim().toLowerCase()));
    for (const kit of KITS) {
      const missing = kit.items.filter((item) => !names.has(item.trim().toLowerCase()));
      expect(missing, `${kit.name} 缺少：${missing.join('、')}`).toEqual([]);
    }
  });

  it('同一张清单里没有重复条目', () => {
    for (const kit of KITS) {
      expect(new Set(kit.items).size).toBe(kit.items.length);
    }
  });

  it('每张清单至少 5 款软件，避免「清单」只是一两个链接', () => {
    for (const kit of KITS) {
      expect(kit.items.length).toBeGreaterThanOrEqual(5);
    }
  });

  it('按平台过滤：Windows 清单在 macOS 上全部归入不支持', () => {
    const windowsKit = KITS.find((kit) => kit.id === 'windows-essential');
    expect(windowsKit).toBeTruthy();
    const onMac = resolveKit(windowsKit!, entries, 'macos');
    expect(onMac.available).toEqual([]);
    expect(onMac.unsupported.length).toBe(windowsKit!.items.length);
    expect(onMac.totalSize).toBe(0);
  });

  it('合计体积只统计当前平台可用条目', () => {
    for (const kit of KITS) {
      for (const platform of ['windows', 'macos', 'linux'] as const) {
        const resolved = resolveKit(kit, entries, platform);
        const expected = resolved.available.reduce((sum, software) => sum + (software.size || 0), 0);
        expect(resolved.totalSize).toBe(expected);
        expect(resolved.available.every((software) => software.platforms.includes(platform))).toBe(true);
      }
    }
  });

  it('镜像侧标记不可用的软件不进入下载队列', () => {
    const patched = entries.map((software) =>
      software.name === 'Git' ? { ...software, unavailable: true } : software,
    );
    const resolved = resolveKit(KITS[0], patched, 'windows');
    expect(resolved.available.some((software) => software.name === 'Git')).toBe(false);
    expect(resolved.unavailable.map((software) => software.name)).toContain('Git');
  });

  it('保持清单里的顺序，与目录原始顺序无关', () => {
    const kit = KITS[0];
    const resolved = resolveKit(kit, entries, 'windows');
    expect(resolved.available.map((software) => software.name)).toEqual(
      kit.items.filter((name) => resolved.available.some((software) => software.name === name)),
    );
  });
});

describe('清单分享文本', () => {
  it('首行写明清单、平台与合计体积，末尾落到同平台的清单页', () => {
    const kit = resolveKit(KITS[0], entries, 'windows');
    const text = buildKitShareText(kit, 'windows', 'https://example.com');
    const lines = text.split('\n');
    expect(lines[0]).toContain(KITS[0].name);
    expect(lines[0]).toContain('Windows');
    expect(text).toContain('https://example.com/kits/?p=windows');
    // 正文每条一行，条数与本平台可用条目一致
    expect(lines.filter((line) => /^\d+\. /.test(line))).toHaveLength(kit.available.length);
  });

  it('不把当前平台装不了的软件写进正文，只补一句说明', () => {
    const kit = resolveKit(KITS[0], entries, 'linux');
    const text = buildKitShareText(kit, 'linux', 'https://example.com');
    const body = text.split('\n').filter((line) => /^\d+\. /.test(line));
    expect(body).toHaveLength(kit.available.length);
    for (const software of kit.unsupported) {
      expect(body.some((line) => line.includes(`. ${software.name} `))).toBe(false);
    }
    if (kit.unsupported.length > 0) expect(text).toContain(`另有 ${kit.unsupported.length} 款`);
  });

  it('不同平台生成不同链接', () => {
    const macText = buildKitShareText(resolveKit(KITS[0], entries, 'macos'), 'macos');
    expect(macText).toContain('/kits/?p=macos');
    expect(macText).not.toContain('/kits/?p=windows');
  });
});
