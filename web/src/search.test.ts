import { describe, it, expect } from 'vitest';
import { highlight } from './search';

describe('highlight', () => {
  it('剔除意图词后按关键词高亮（python 下载 → Python）', () => {
    expect(highlight('Python', 'python 下载')).toBe('<mark class="hl">Python</mark>');
    expect(highlight('Python', 'python下载')).toBe('<mark class="hl">Python</mark>');
  });

  it('别名文本同样高亮（vscode → Visual Studio Code）', () => {
    expect(highlight('Visual Studio Code', 'vscode')).toBe(
      '<mark class="hl">Visual Studio Code</mark>',
    );
  });

  it('只标记命中的片段且保留原文大小写', () => {
    expect(highlight('Python 3.14', 'python')).toBe(
      '<mark class="hl">Python</mark> 3.14',
    );
  });

  it('别名整体命中时整段高亮（chrome → Google Chrome）', () => {
    expect(highlight('Google Chrome', 'chrome')).toBe(
      '<mark class="hl">Google Chrome</mark>',
    );
  });

  it('对原文做 HTML 转义，避免注入', () => {
    expect(highlight('<Python>', 'python')).toBe(
      '&lt;<mark class="hl">Python</mark>&gt;',
    );
  });

  it('空查询原样返回（仅转义）', () => {
    expect(highlight('C&C', '  ')).toBe('C&amp;C');
  });
});
