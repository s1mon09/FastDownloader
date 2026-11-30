/**
 * 在线工具：编码转换核心逻辑
 *
 * 全部在前端本地执行，不发起网络请求。Base64 / Hex 均按 UTF-8 处理，
 * 避免直接使用 btoa 时对中文抛出 InvalidCharacterError。
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

/** 把二进制数据编码为标准 Base64（分块处理，避免大文件触发调用栈溢出） */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * 解码 Base64，兼容 URL-safe 字符（- _）与缺少的补位符。
 * 输入含非法字符时抛出可读错误，便于界面直接展示。
 */
export function base64ToBytes(input: string): Uint8Array {
  const normalized = input
    .replace(/\s+/g, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) {
    throw new Error('不是有效的 Base64 字符串');
  }
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    throw new Error('不是有效的 Base64 字符串');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function textToBase64(text: string): string {
  return bytesToBase64(textEncoder.encode(text));
}

export function base64ToText(input: string): string {
  return textDecoder.decode(base64ToBytes(input));
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes(input: string): Uint8Array {
  const normalized = input.replace(/\s+/g, '').replace(/^0x/i, '');
  if (normalized.length === 0) return new Uint8Array(0);
  if (normalized.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(normalized)) {
    throw new Error('不是有效的十六进制字符串（长度需为偶数）');
  }
  const bytes = new Uint8Array(normalized.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(normalized.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function textToHex(text: string): string {
  return bytesToHex(textEncoder.encode(text));
}

export function hexToText(input: string): string {
  return textDecoder.decode(hexToBytes(input));
}

export function encodeUrlComponent(text: string): string {
  return encodeURIComponent(text);
}

export function decodeUrlComponent(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    throw new Error('不是有效的 URL 编码字符串（存在不完整的 % 转义）');
  }
}
