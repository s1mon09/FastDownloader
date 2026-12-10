import { describe, expect, it } from 'vitest';
import { pickRelated, explainRelated } from './related';
import type { SoftwareEntry } from './types';

function entry(partial: Partial<SoftwareEntry> & { id: string; name: string }): SoftwareEntry {
  return {
    description: '',
    category: 'tool',
    version: '1.0.0',
    originalUrl: '',
    mirrorUrl: '',
    size: 0,
    sha256: '',
    platforms: ['windows'],
    vendor: '',
    homepage: '',
    lastSyncedAt: '2026-01-01',
    releaseDate: '2026-01-01',
    syncType: 'json-api',
    reportCount: 0,
    unavailable: false,
    ...partial,
  } as SoftwareEntry;
}

const catalog: SoftwareEntry[] = [
  entry({
    id: 'vscode', name: 'Visual Studio Code', category: 'editor', vendor: 'Microsoft Corporation',
    description: 'Microsoft 开源跨平台代码编辑器，支持丰富的扩展生态。',
  }),
  entry({
    id: 'cursor', name: 'Cursor', category: 'editor', vendor: 'Anysphere Inc.',
    description: 'AI 代码编辑器，内置智能补全与对话。',
  }),
  entry({
    id: 'notepad', name: 'Notepad++', category: 'editor', vendor: 'Don Ho',
    description: '轻量文本编辑器，支持语法高亮与多标签。',
  }),
  entry({
    id: 'vim', name: 'Vim', category: 'editor', vendor: 'Vim Project',
    description: '终端里的经典文本编辑器。',
  }),
  entry({
    id: 'edge', name: 'Microsoft Edge', category: 'browser', vendor: 'Microsoft Corporation',
    description: 'Microsoft Edge 浏览器，基于 Chromium 内核。',
  }),
  entry({
    id: 'docker', name: 'Docker Desktop', category: 'tool', vendor: 'Docker Inc.',
    description: '容器化应用的桌面运行环境。',
  }),
  entry({
    id: 'compose', name: 'Docker Compose', category: 'tool', vendor: 'Docker Inc.',
    description: '用 YAML 编排多个 Docker 容器。',
  }),
  entry({
    id: 'chromedriver', name: 'ChromeDriver', category: 'tool', vendor: 'Google LLC',
    description: 'Chrome 浏览器自动化驱动，供 Selenium 控制浏览器。',
  }),
  entry({
    id: '7zip', name: '7-Zip', category: 'system', vendor: 'Igor Pavlov',
    description: '开源压缩解压工具，支持 7z、zip、rar。',
  }),
  entry({
    id: 'bandizip', name: 'Bandizip', category: 'system', vendor: 'Bandisoft',
    description: '轻量压缩解压软件，支持多种格式。',
  }),
  entry({
    id: 'monitor', name: 'TrafficMonitor', category: 'system', vendor: 'zzzz',
    description: '任务栏网速与 CPU 监控小工具。',
  }),
];

describe('pickRelated', () => {
  it('优先推荐内容相似的同类软件，而不是目录里排在后面的无关条目', () => {
    const related = pickRelated(catalog[0], catalog, { limit: 3 });
    expect(related.map((item) => item.id)).toEqual(['cursor', 'notepad', 'vim']);
  });

  it('同厂商不能压过内容相似：VS Code 的相关里 Edge 排在编辑器之后', () => {
    const related = pickRelated(catalog[0], catalog, { limit: 4 });
    const ids = related.map((item) => item.id);
    expect(ids).toContain('cursor');
    if (ids.includes('edge')) {
      expect(ids.indexOf('edge')).toBeGreaterThan(ids.indexOf('notepad'));
    }
  });

  it('候选明确提到当前产品时允许跨类（Docker Compose 之于 Docker）', () => {
    const related = pickRelated(catalog[5], catalog, { limit: 3 });
    expect(related[0].id).toBe('compose');
  });

  it('配件（driver）不会占据主产品的相关位', () => {
    const chrome = entry({
      id: 'chrome', name: 'Google Chrome', category: 'browser', vendor: 'Google LLC',
      description: 'Google Chrome 浏览器独立安装包。',
    });
    const related = pickRelated(chrome, [...catalog, chrome], { limit: 4 });
    expect(related.map((item) => item.id)).not.toContain('chromedriver');
  });

  it('相关条目不足时用同类别补足，但不含自己', () => {
    const related = pickRelated(catalog[8], catalog, { limit: 5 });
    const ids = related.map((item) => item.id);
    expect(ids[0]).toBe('bandizip');
    expect(ids).not.toContain('7zip');
    expect(ids.length).toBe(2);
    // 补足项必须同类别：不会把 editor / browser 塞进来
    expect(ids.every((id) => catalog.find((s) => s.id === id)?.category === 'system')).toBe(true);
  });

  it('excludeIds 用于排除家族里的其他版本', () => {
    const related = pickRelated(catalog[0], catalog, { limit: 3, excludeIds: ['cursor'] });
    expect(related.map((item) => item.id)).not.toContain('cursor');
  });

  it('同一套装机清单里的软件获得加成', () => {
    const a = entry({ id: 'node', name: 'Node.js', category: 'language', description: 'JavaScript 运行时。' });
    const b = entry({ id: 'git', name: 'Git', category: 'tool', description: '分布式版本控制。' });
    const c = entry({ id: 'terminal', name: 'Windows Terminal', category: 'language', description: '现代终端。' });
    const list = [a, b, c];
    const withoutKit = pickRelated(a, list, { limit: 2, excludeIds: ['git'] });
    const withKit = pickRelated(a, list, { limit: 2, kits: [['Node.js', 'Git']] });
    expect(withoutKit.map((item) => item.id)).toEqual(['terminal']);
    // 清单共现的 Git 描述里没有任何与 Node.js 重合的词，仍应被放行并进入推荐
    expect(withKit.map((item) => item.id)).toContain('git');
  });

  it('相似度全为 0 时不硬凑：宁可少给也不给跨类无关项', () => {
    const solo = entry({ id: 'solo', name: 'Solo Tool', category: 'ai', description: '独有的描述文字。' });
    const matches = explainRelated(solo, [solo, ...catalog]);
    expect(matches).toEqual([]);
  });

  it('索引按目录数组缓存，重复调用结果一致', () => {
    const first = pickRelated(catalog[0], catalog, { limit: 3 });
    const second = pickRelated(catalog[0], catalog, { limit: 3 });
    expect(second.map((item) => item.id)).toEqual(first.map((item) => item.id));
  });
});
