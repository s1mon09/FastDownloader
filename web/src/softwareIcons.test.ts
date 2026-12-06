import { describe, expect, it } from 'vitest';
import { softwareIconUrl } from './softwareIcons';

describe('softwareIconUrl', () => {
  it('精确匹配已收录条目', () => {
    expect(softwareIconUrl('python-3.14.6')).toBe('/software-icons/python.svg');
  });

  it('版本化条目回退到品牌 slug', () => {
    expect(softwareIconUrl('openjdk-25.0.3')).toBe('/software-icons/openjdk.svg');
  });

  it('兼容无连字符的历史版本条目', () => {
    expect(softwareIconUrl('openjdk21')).toBe('/software-icons/openjdk.svg');
  });

  it('未收录品牌返回 null', () => {
    expect(softwareIconUrl('unknown-tool-1.0.0')).toBeNull();
  });
});
