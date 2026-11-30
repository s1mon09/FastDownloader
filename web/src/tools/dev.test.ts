import { describe, expect, it } from 'vitest';
import {
  bigIntToRadix,
  decodeJwt,
  generateShortId,
  generateUlid,
  generateUuidV4,
  hexToRgb,
  hslToRgb,
  normalizeHex,
  parseBigIntRadix,
  rgbToHex,
  rgbToHsl,
  testRegex,
} from './dev';

function toBase64Url(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('JWT 解码', () => {
  it('解析 header 与 payload', () => {
    const token = [
      toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' })),
      toBase64Url(JSON.stringify({ sub: '123', name: '测试', exp: 1700000000 })),
      'signature',
    ].join('.');
    const decoded = decodeJwt(token);
    expect(decoded.header).toMatchObject({ alg: 'HS256' });
    expect(decoded.payload).toMatchObject({ sub: '123', name: '测试' });
    expect(decoded.signature).toBe('signature');
  });

  it('格式错误时给出可读提示', () => {
    expect(() => decodeJwt('abc')).toThrow('JWT 应至少包含');
    expect(() => decodeJwt('a.b.c')).toThrow('header 不是有效的 JSON');
  });
});

describe('正则测试', () => {
  it('返回全部匹配与捕获组', () => {
    const matches = testRegex('(\\d+)', '', 'a1 b22 c333');
    expect(matches.map((match) => match.value)).toEqual(['1', '22', '333']);
    expect(matches[1].groups).toEqual(['22']);
    expect(matches[1].index).toBe(4);
  });

  it('空匹配不会造成死循环', () => {
    const matches = testRegex('a*', '', 'bbb');
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.length).toBeLessThan(10000);
  });
});

describe('进制转换', () => {
  it('支持常见进制与负数', () => {
    expect(parseBigIntRadix('ff', 16)).toBe(255n);
    expect(parseBigIntRadix('11111111', 2)).toBe(255n);
    expect(parseBigIntRadix('-1010', 2)).toBe(-10n);
    expect(bigIntToRadix(255n, 16)).toBe('ff');
    expect(bigIntToRadix(-10n, 2)).toBe('-1010');
  });

  it('非法字符与进制范围会报错', () => {
    expect(() => parseBigIntRadix('2', 2)).toThrow('不属于 2 进制');
    expect(() => parseBigIntRadix('10', 1)).toThrow('2-36');
    expect(() => bigIntToRadix(1n, 40)).toThrow('2-36');
  });
});

describe('颜色转换', () => {
  it('HEX 归一化与 RGB 互转', () => {
    expect(normalizeHex('#ABC')).toBe('#aabbcc');
    expect(hexToRgb('#ff0000')).toEqual({ r: 255, g: 0, b: 0 });
    expect(rgbToHex({ r: 0, g: 255, b: 0 })).toBe('#00ff00');
    expect(() => normalizeHex('red')).toThrow('十六进制');
  });

  it('RGB 与 HSL 往返接近原值', () => {
    const rgb = { r: 79, g: 70, b: 229 };
    const hsl = rgbToHsl(rgb);
    const back = hslToRgb(hsl);
    // HSL 展示值取整后回转存在 ±3 的舍入误差
    expect(Math.abs(back.r - rgb.r)).toBeLessThanOrEqual(3);
    expect(Math.abs(back.g - rgb.g)).toBeLessThanOrEqual(3);
    expect(Math.abs(back.b - rgb.b)).toBeLessThanOrEqual(3);
  });
});

describe('唯一 ID 生成', () => {
  it('UUID v4 格式正确', () => {
    expect(generateUuidV4()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('ULID 为 26 位 Crockford Base32', () => {
    expect(generateUlid()).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });

  it('短 ID 长度可控且不含易混淆字符', () => {
    const id = generateShortId(16);
    expect(id).toHaveLength(16);
    expect(id).not.toMatch(/[0O1lI]/);
  });
});
