import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchGlobalChecksums, inferChecksumMatch } from '../src/sync';
import type { Env } from '../src/types';

const HASH = 'a'.repeat(64);

const assets = [
  { name: 'tool-1.2.3-win64.zip', browser_download_url: 'https://dl.example/tool-win.zip' },
  { name: 'tool-1.2.3-win64.zip.sha256', browser_download_url: 'https://dl.example/tool-win.sha256' },
  { name: 'tool-1.2.3-linux.tar.gz', browser_download_url: 'https://dl.example/tool-linux.tar.gz' },
  { name: 'SHA256SUMS.txt', browser_download_url: 'https://dl.example/SHA256SUMS.txt' },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('自动推断校验和文件', () => {
  it('识别与安装包同名的 .sha256 资产', () => {
    const match = inferChecksumMatch(assets, {
      windows: 'https://dl.example/tool-win.zip',
      linux: 'https://dl.example/tool-linux.tar.gz',
    });
    expect(match?.windows).toContain('tool-1\\.2\\.3-win64\\.zip');
    expect(match?.linux).toBeUndefined();
  });

  it('没有校验和资产时返回 undefined', () => {
    expect(
      inferChecksumMatch(
        [{ name: 'tool.zip', browser_download_url: 'https://dl.example/tool.zip' }],
        { windows: 'https://dl.example/tool.zip' },
      ),
    ).toBeUndefined();
  });

  it('从全局 SHA256SUMS 文件解析各平台校验值', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(`${HASH}  tool-1.2.3-linux.tar.gz\n${'b'.repeat(64)}  other.zip\n`, {
          status: 200,
        }),
      ),
    );
    const checksums = await fetchGlobalChecksums(
      assets,
      {
        windows: 'https://dl.example/tool-win.zip',
        linux: 'https://dl.example/tool-linux.tar.gz',
      },
      {} as Env,
    );
    expect(checksums.linux).toBe(HASH);
    // 清单里没有 Windows 文件名时不臆造校验值
    expect(checksums.windows).toBeUndefined();
  });
});
