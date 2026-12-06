import { describe, expect, it } from 'vitest';
import type { SoftwareEntry } from '../types';
import { buildFeed } from './UpdatesPage';

const baseSoftware: SoftwareEntry = {
  id: 'test-tool',
  name: '测试工具',
  description: '测试用软件条目',
  category: 'tool',
  version: '1.2.3',
  originalUrl: 'https://example.test/download',
  mirrorUrl: '/download/test-tool',
  size: 1024,
  sha256: '',
  platforms: ['windows'],
  vendor: 'Example',
  homepage: 'https://example.test',
};

describe('最近更新同步状态', () => {
  it('将 static 条目标记为人工维护，且不伪造同步时间', () => {
    const [entry] = buildFeed([{ ...baseSoftware, syncType: 'static' }]);

    expect(entry.isManual).toBe(true);
    expect(entry.relativeLabel).toBe('');
    expect(entry.timestamp).toBe(0);
  });

  it('自动同步条目继续按真实同步时间展示，不标记人工维护', () => {
    const [entry] = buildFeed([{
      ...baseSoftware,
      syncType: 'github-releases',
      lastSyncedAt: '2026-10-28T16:10:31.590Z',
    }]);

    expect(entry.isManual).toBe(false);
    expect(entry.timestamp).toBe(Date.parse('2026-10-28T16:10:31.590Z'));
    expect(entry.relativeLabel).not.toBe('');
    expect(entry.syncLabel).not.toBe('');
  });

  it('有发行时间时同时保留软件更新时间和目录同步时间', () => {
    const [entry] = buildFeed([{
      ...baseSoftware,
      releaseDate: '2026-10-20',
      syncType: 'github-releases',
      lastSyncedAt: '2026-10-28T16:10:31.590Z',
    }]);

    expect(entry.isRelease).toBe(true);
    expect(entry.dateLabel).not.toBe('');
    expect(entry.syncLabel).not.toBe('');
  });
});
