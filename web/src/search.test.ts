import { describe, it, expect } from 'vitest';
import { highlight, findSimilarSoftware } from './search';
import type { SoftwareEntry } from './types';

const items = [
  { id: 'python-3.14.6', name: 'Python' },
  { id: 'node-v24.18.0', name: 'Node.js' },
  { id: 'vscode-1.105.0', name: 'Visual Studio Code' },
  { id: 'git-2.51.0', name: 'Git' },
] as SoftwareEntry[];

describe('findSimilarSoftware', () => {
  it('拼写有误时仍能推荐相近软件（pythn → Python）', () => {
    expect(findSimilarSoftware(items, 'pythn').map((i) => i.name)).toEqual(['Python']);
  });

  it('多关键词部分命中即可推荐（vs code → Visual Studio Code）', () => {
    const names = findSimilarSoftware(items, 'vs code').map((i) => i.name);
    expect(names).toContain('Visual Studio Code');
  });

  it('完全无关的查询不给出误导性推荐', () => {
    expect(findSimilarSoftware(items, 'zzzzqqqq')).toEqual([]);
  });

  it('空查询返回空数组', () => {
    expect(findSimilarSoftware(items, '   ')).toEqual([]);
  });
});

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
