/**
 * 在线工具：开发者常用纯函数
 *
 * 包含 JWT 解码、正则匹配、任意进制转换、颜色转换与随机 ID 生成。
 * 所有计算在浏览器本地完成，不请求任何服务。
 */

const textDecoder = new TextDecoder();

function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    throw new Error('Base64URL 解码失败，请检查内容是否完整');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export interface JwtDecoded {
  header: unknown;
  payload: Record<string, unknown>;
  signature: string;
}

/** 解码 JWT 的 header 与 payload（不校验签名） */
export function decodeJwt(token: string): JwtDecoded {
  const parts = token.trim().split('.');
  if (parts.length < 2) throw new Error('JWT 应至少包含 header.payload 两段');
  let header: unknown;
  let payload: unknown;
  try {
    header = JSON.parse(textDecoder.decode(base64UrlToBytes(parts[0])));
  } catch {
    throw new Error('JWT header 不是有效的 JSON');
  }
  try {
    payload = JSON.parse(textDecoder.decode(base64UrlToBytes(parts[1])));
  } catch {
    throw new Error('JWT payload 不是有效的 JSON');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('JWT payload 不是对象');
  }
  return { header, payload: payload as Record<string, unknown>, signature: parts[2] ?? '' };
}

export interface RegexMatch {
  index: number;
  value: string;
  groups: string[];
}

/**
 * 在文本中执行正则匹配；自动补上 g 标志以列出全部结果。
 * 匹配上限 10000 条，避免空匹配或极端正则拖死页面。
 */
export function testRegex(pattern: string, flags: string, text: string): RegexMatch[] {
  if (!pattern) return [];
  const enabled = flags.replace(/[gy]/g, '');
  const regex = new RegExp(pattern, `${enabled}g`);
  const matches: RegexMatch[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    matches.push({
      index: match.index,
      value: match[0],
      groups: match.slice(1).map((group) => group ?? ''),
    });
    if (match[0] === '') regex.lastIndex++;
    if (matches.length >= 10000) break;
  }
  return matches;
}

/** 把任意进制的字符串解析为 BigInt（支持负数与 2-36 进制） */
export function parseBigIntRadix(value: string, base: number): bigint {
  if (base < 2 || base > 36) throw new Error('进制需在 2-36 之间');
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) throw new Error('请输入数字');
  const negative = trimmed.startsWith('-');
  const body = negative ? trimmed.slice(1) : trimmed;
  if (!body) throw new Error('请输入数字');
  let result = 0n;
  const radix = BigInt(base);
  for (const char of body) {
    const digit = Number.parseInt(char, 36);
    if (!Number.isFinite(digit) || digit < 0 || digit >= base) {
      throw new Error(`字符「${char}」不属于 ${base} 进制`);
    }
    result = result * radix + BigInt(digit);
  }
  return negative ? -result : result;
}

export function bigIntToRadix(value: bigint, base: number): string {
  if (base < 2 || base > 36) throw new Error('进制需在 2-36 之间');
  return value.toString(base);
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export function normalizeHex(input: string): string {
  const value = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(value)) {
    return `#${value.split('').map((char) => char + char).join('').toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(value)) return `#${value.toLowerCase()}`;
  throw new Error('请输入 3 位或 6 位十六进制颜色，如 #4f46e5');
}

export function hexToRgb(hex: string): RgbColor {
  const normalized = normalizeHex(hex).slice(1);
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const clamp = (value: number) => Math.max(0, Math.min(255, Math.round(value)));
  return `#${[r, g, b].map((value) => clamp(value).toString(16).padStart(2, '0')).join('')}`;
}

export interface HslColor {
  h: number;
  s: number;
  l: number;
}

export function rgbToHsl({ r, g, b }: RgbColor): HslColor {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: Math.round(l * 100) };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: Math.round((h / 6) * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function hslToRgb({ h, s, l }: HslColor): RgbColor {
  const hue = ((h % 360) + 360) % 360;
  const saturation = Math.max(0, Math.min(100, s)) / 100;
  const lightness = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lightness - c / 2;
  let rgb: [number, number, number];
  if (hue < 60) rgb = [c, x, 0];
  else if (hue < 120) rgb = [x, c, 0];
  else if (hue < 180) rgb = [0, c, x];
  else if (hue < 240) rgb = [0, x, c];
  else if (hue < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return {
    r: Math.round((rgb[0] + m) * 255),
    g: Math.round((rgb[1] + m) * 255),
    b: Math.round((rgb[2] + m) * 255),
  };
}

/** 生成 UUID v4 */
export function generateUuidV4(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** 生成 ULID（10 位时间戳 + 16 位随机，Crockford Base32） */
export function generateUlid(): string {
  let time = Date.now();
  let timePart = '';
  for (let i = 0; i < 10; i++) {
    timePart = CROCKFORD[time % 32] + timePart;
    time = Math.floor(time / 32);
  }
  const random = crypto.getRandomValues(new Uint8Array(16));
  const randomPart = Array.from(random, (byte) => CROCKFORD[byte % 32]).join('');
  return timePart + randomPart;
}

/** 生成指定长度的随机短 ID（大小写字母 + 数字） */
export function generateShortId(length = 12): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  // 256 与字符集长度不整除时存在极小偏差，短 ID 场景可接受
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}
