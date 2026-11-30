import { afterEach, describe, expect, it } from 'vitest';
import {
  PROFILE_KEYS,
  PROFILE_VERSION,
  buildProfileExport,
  importProfileText,
} from './profileData';
import { getDownloadHistory } from './downloads';

afterEach(() => {
  localStorage.clear();
  window.dispatchEvent(new Event('downloads-change'));
});

describe('profile export/import', () => {
  it('导出当前本机数据并可无损导入', () => {
    const favorites = JSON.stringify([{ id: 'python-3.14.6', name: 'Python', version: '3.14.6' }]);
    const downloads = JSON.stringify([{
      id: 'git',
      name: 'Git',
      category: 'devops',
      version: '2.51.0',
      platform: 'windows',
      source: '本平台镜像',
      downloadedAt: 1_800_000_000_000,
    }]);
    const searchHistory = JSON.stringify(['python', 'node']);
    localStorage.setItem(PROFILE_KEYS.favorites, favorites);
    localStorage.setItem(PROFILE_KEYS.downloads, downloads);
    localStorage.setItem(PROFILE_KEYS.searchHistory, searchHistory);
    localStorage.setItem(PROFILE_KEYS.platform, 'linux');

    const backup = buildProfileExport();
    expect(backup.app).toBe('mirror-station');
    expect(backup.version).toBe(PROFILE_VERSION);

    localStorage.clear();
    const result = importProfileText(JSON.stringify(backup));

    expect(result.imported).toBe(4);
    expect(result.skipped).toBe(0);
    expect(localStorage.getItem(PROFILE_KEYS.favorites)).toBe(favorites);
    expect(localStorage.getItem(PROFILE_KEYS.platform)).toBe('linux');
  });

  it('跳过结构损坏或未知的字段，不写入坏数据', () => {
    const text = JSON.stringify({
      app: 'mirror-station',
      version: PROFILE_VERSION,
      exportedAt: new Date().toISOString(),
      data: {
        [PROFILE_KEYS.favorites]: '{"not":"an array"}',
        [PROFILE_KEYS.downloads]: JSON.stringify([{ id: 'broken' }]),
        [PROFILE_KEYS.platform]: 'android',
        unknown_key: 'value',
      },
    });
    const result = importProfileText(text);
    expect(result.imported).toBe(0);
    expect(result.skipped).toBe(4);
    expect(localStorage.getItem(PROFILE_KEYS.favorites)).toBeNull();
    expect(localStorage.getItem(PROFILE_KEYS.downloads)).toBeNull();
  });

  it('读取下载历史时过滤坏记录并限制为最近 20 条', () => {
    const valid = {
      id: 'tool-0',
      name: 'Tool',
      category: 'devops',
      version: '1.0.0',
      platform: 'windows',
      source: '本平台镜像',
      downloadedAt: 1_800_000_000_000,
    };
    const records = Array.from({ length: 25 }, (_, index) => ({
      ...valid,
      id: `tool-${index}`,
      downloadedAt: valid.downloadedAt + index,
    }));
    localStorage.setItem(PROFILE_KEYS.downloads, JSON.stringify([
      { id: 'broken' },
      ...records,
      { ...valid, downloadedAt: Number.MAX_VALUE },
    ]));
    window.dispatchEvent(new Event('downloads-change'));

    const history = getDownloadHistory();
    expect(history).toHaveLength(20);
    expect(history[0].id).toBe('tool-0');
    expect(history[19].id).toBe('tool-19');
  });

  it('拒绝非本站备份文件与更新的备份版本', () => {
    expect(() => importProfileText('not json')).toThrow(/JSON/);
    expect(() =>
      importProfileText(JSON.stringify({ app: 'other-app', version: 1, data: {} })),
    ).toThrow(/本站/);
    expect(() =>
      importProfileText(
        JSON.stringify({ app: 'mirror-station', version: PROFILE_VERSION + 1, data: {} }),
      ),
    ).toThrow(/版本/);
  });
});
