import { describe, expect, it } from 'vitest';
import {
  base64ToBytes,
  base64ToText,
  bytesToBase64,
  bytesToHex,
  decodeUrlComponent,
  encodeUrlComponent,
  hexToBytes,
  hexToText,
  textToBase64,
  textToHex,
} from './encoding';

describe('编码转换', () => {
  it('Base64 文本往返支持中文与 emoji', () => {
    const text = '镜像下载加速平台 · FastDownloader 🚀';
    expect(base64ToText(textToBase64(text))).toBe(text);
  });

  it('Base64 解码兼容 URL-safe 与缺少补位', () => {
    const bytes = new Uint8Array([0xfb, 0xff, 0x01, 0x02]);
    const standard = bytesToBase64(bytes);
    const urlSafe = standard.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(Array.from(base64ToBytes(urlSafe))).toEqual(Array.from(bytes));
  });

  it('非法 Base64 会给出可读错误', () => {
    expect(() => base64ToBytes('not base64!')).toThrow('不是有效的 Base64');
  });

  it('Hex 编解码往返一致', () => {
    const text = 'hello 世界';
    expect(hexToText(textToHex(text))).toBe(text);
    expect(Array.from(hexToBytes('0x00FF'))).toEqual([0, 255]);
    expect(bytesToHex(new Uint8Array([0, 255]))).toBe('00ff');
    expect(() => hexToBytes('abc')).toThrow('不是有效的十六进制');
  });

  it('URL 编解码往返一致，并识别不完整转义', () => {
    const text = 'a b&c=下载';
    expect(decodeUrlComponent(encodeUrlComponent(text))).toBe(text);
    expect(() => decodeUrlComponent('%E4%B8')).toThrow('不是有效的 URL 编码');
  });
});
