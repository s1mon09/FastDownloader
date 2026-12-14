import { describe, expect, it } from 'vitest';
import {
  isChecksumAssetName,
  isSignatureAssetName,
  parseChecksumManifest,
  pickChecksum,
} from '../src/checksumManifest';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
const HASH_C = 'c'.repeat(64);

describe('校验和清单解析', () => {
  it('解析 GNU 风格多文件清单', () => {
    const map = parseChecksumManifest(
      `${HASH_A}  tool-win.zip\n${HASH_B}  tool-linux.tar.gz\n`,
    );
    expect(map.get('tool-win.zip')).toBe(HASH_A);
    expect(map.get('tool-linux.tar.gz')).toBe(HASH_B);
  });

  it('支持二进制模式前缀 * 与大小写混合的哈希', () => {
    const map = parseChecksumManifest(`${HASH_A.toUpperCase()} *tool.zip\n`);
    expect(pickChecksum(map, 'TOOL.ZIP')).toBe(HASH_A);
  });

  it('解析 BSD / OpenSSL 风格', () => {
    const map = parseChecksumManifest(`SHA256 (tool.pkg) = ${HASH_B}\n`);
    expect(pickChecksum(map, 'tool.pkg')).toBe(HASH_B);
  });

  it('跳过 PGP clearsign 的签名块', () => {
    const content = [
      '-----BEGIN PGP SIGNED MESSAGE-----',
      'Hash: SHA256',
      '',
      `${HASH_A}  tool.zip`,
      '-----BEGIN PGP SIGNATURE-----',
      'iQIzBAEBCAAdFiEEsomebase64thatlookslikehex',
      '-----END PGP SIGNATURE-----',
    ].join('\n');
    const map = parseChecksumManifest(content);
    expect(pickChecksum(map, 'tool.zip')).toBe(HASH_A);
  });

  it('只接受 64 位哈希，忽略 SHA-512 行', () => {
    const map = parseChecksumManifest(`${'d'.repeat(128)}  tool.zip\n${HASH_C}  tool.zip\n`);
    expect(map.get('tool.zip')).toBe(HASH_C);
  });

  it('单文件纯摘要可匹配任意文件名，但多文件清单不猜', () => {
    expect(pickChecksum(parseChecksumManifest(`${HASH_A}\n`), 'tool.zip')).toBe(HASH_A);
    const multi = parseChecksumManifest(`${HASH_A}  a.zip\n${HASH_B}  b.zip\n`);
    expect(pickChecksum(multi, 'c.zip')).toBeNull();
  });

  it('文件名带目录前缀时按 basename 匹配', () => {
    const map = parseChecksumManifest(`${HASH_A}  ./dist/tool.zip\n`);
    expect(pickChecksum(map, 'tool.zip')).toBe(HASH_A);
  });

  it('兼容 UTF-16LE 编码的清单（字符间夹 NUL）', () => {
    const line = `${HASH_B} *PowerShell-7.7.0-win-x64.zip\r\n`;
    const utf16 = [...line].map((ch) => `${ch}\u0000`).join('');
    const map = parseChecksumManifest(utf16);
    expect(pickChecksum(map, 'PowerShell-7.7.0-win-x64.zip')).toBe(HASH_B);
  });
});

describe('校验和资产名识别', () => {
  it.each([
    'SHA256SUMS',
    'checksums.txt',
    'fzf_0.74.4_checksums.txt',
    'npp.8.9.8.1.checksums.sha256',
    'deno-x86_64-unknown-linux-gnu.zip.sha256sum',
    'frp_sha256_checksums.txt',
    'tool.zip.sha256',
  ])('识别 %s', (name) => {
    expect(isChecksumAssetName(name)).toBe(true);
  });

  it.each(['tool-1.2.3-win64.zip', 'checksum-setup.exe', 'notes.txt', 'tool.zip.asc'])(
    '不误判 %s',
    (name) => {
      expect(isChecksumAssetName(name)).toBe(false);
    },
  );

  it('区分签名文件', () => {
    expect(isSignatureAssetName('tool.zip.asc')).toBe(true);
    expect(isSignatureAssetName('checksums.txt.sig')).toBe(true);
    expect(isSignatureAssetName('provenance.intoto.jsonl')).toBe(true);
    expect(isSignatureAssetName('tool.zip')).toBe(false);
  });
});
