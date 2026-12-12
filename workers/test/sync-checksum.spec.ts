import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checksumsFromAssetDigests,
  fetchGlobalChecksums,
  fetchSidecarChecksums,
  inferChecksumMatch,
  parseSigstoreDigest,
} from '../src/sync';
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


describe('校验和侧车（Sigstore / .sha256）', () => {
  // HASH 是 32 个 0xaa 字节，base64 由 atob/btoa 生成，避免依赖 Node 类型
  const digest = btoa(String.fromCharCode(...new Array(32).fill(0xaa)));

  it('从 Sigstore bundle 的 messageDigest 取 SHA-256', () => {
    const bundle = JSON.stringify({
      messageSignature: { messageDigest: { algorithm: 'SHA2_256', digest } },
    });
    expect(parseSigstoreDigest(bundle)).toBe(HASH);
    expect(parseSigstoreDigest('{"messageSignature":{}}')).toBeNull();
    expect(parseSigstoreDigest('not json')).toBeNull();
  });

  it('按平台探测侧车，签名文件缺失时回退 .sha256', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('tool-1.2.3.exe.sigstore')) {
          return new Response(
            JSON.stringify({ messageSignature: { messageDigest: { algorithm: 'SHA2_256', digest } } }),
            { status: 200 },
          );
        }
        if (url.endsWith('tool-1.2.3.pkg.sha256')) {
          return new Response(`${'c'.repeat(64)}\n`, { status: 200 });
        }
        return new Response('not found', { status: 404 });
      }),
    );

    const checksums = await fetchSidecarChecksums(
      {
        windows: 'https://dl.example/tool-{version}.exe',
        macos: 'https://dl.example/tool-{version}.pkg',
      },
      '1.2.3',
      {} as Env,
    );
    expect(checksums.windows).toBe(HASH);
    expect(checksums.macos).toBe('c'.repeat(64));
    expect(checksums.linux).toBeUndefined();
  });
});

describe('Release 资产 digest', () => {
  it('取 sha256: 前缀的 digest，null / 其它算法忽略', () => {
    const assets = [
      { name: 'tool.exe', browser_download_url: 'https://dl.example/tool.exe', digest: `sha256:${HASH}` },
      { name: 'tool.pkg', browser_download_url: 'https://dl.example/tool.pkg', digest: null },
      { name: 'tool.tar.gz', browser_download_url: 'https://dl.example/tool.tar.gz', digest: `sha512:${'e'.repeat(128)}` },
    ];
    const checksums = checksumsFromAssetDigests(assets, {
      windows: 'https://dl.example/tool.exe',
      macos: 'https://dl.example/tool.pkg',
      linux: 'https://dl.example/tool.tar.gz',
    });
    expect(checksums).toEqual({ windows: HASH });
  });
});
