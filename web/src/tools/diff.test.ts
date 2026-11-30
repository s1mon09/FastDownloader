import { describe, expect, it } from 'vitest';
import { diffLines, diffStats, DIFF_MAX_LINES } from './diff';

describe('文本按行对比', () => {
  it('识别新增、删除与未变化行', () => {
    const lines = diffLines('a\nb\nc', 'a\nc\nd');
    expect(lines.map((line) => `${line.type}:${line.text}`)).toEqual([
      'same:a',
      'del:b',
      'same:c',
      'add:d',
    ]);
    expect(diffStats(lines)).toEqual({ added: 1, removed: 1, unchanged: 2 });
  });

  it('内容完全相同时全部为 same', () => {
    const lines = diffLines('x\ny', 'x\ny');
    expect(lines.every((line) => line.type === 'same')).toBe(true);
  });

  it('超过行数上限时给出提示', () => {
    const huge = new Array(DIFF_MAX_LINES + 1).fill('line').join('\n');
    expect(() => diffLines(huge, 'a')).toThrow('最多');
  });
});
