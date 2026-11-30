/**
 * 在线工具：AES-256-GCM 文本 / 文件加解密
 *
 * 使用浏览器 Web Crypto（不依赖第三方库），密钥由密码经 PBKDF2
 * （SHA-256，21 万次迭代）派生。输出容器格式：
 *
 *   magic(6) "FDENC1" | salt(16) | iv(12) | AES-GCM 密文（含认证标签）
 *
 * 同一个模块同时服务于文本与文件场景；文本模式额外用 Base64 包装。
 */

const MAGIC = new TextEncoder().encode('FDENC1');
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const PBKDF2_ITERATIONS = 210_000;

function getCrypto(): Crypto {
  if (!globalThis.crypto?.subtle) {
    throw new Error('当前环境不支持 Web Crypto，请使用较新的浏览器或 HTTPS 访问');
  }
  return globalThis.crypto;
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const crypto = getCrypto();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    merged.set(part, offset);
    offset += part.length;
  }
  return merged;
}

/** 加密任意二进制数据，返回带自描述头部的容器 */
export async function encryptBytes(data: Uint8Array, password: string): Promise<Uint8Array> {
  if (!password) throw new Error('请输入密码');
  const crypto = getCrypto();
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const key = await deriveKey(password, salt);
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    data as BufferSource,
  );
  return concatBytes(MAGIC, salt, iv, new Uint8Array(cipher));
}

/** 解密 encryptBytes 生成的容器；密码错误或数据被篡改时会抛出错误 */
export async function decryptBytes(container: Uint8Array, password: string): Promise<Uint8Array> {
  if (!password) throw new Error('请输入密码');
  const headerLength = MAGIC.length + SALT_LENGTH + IV_LENGTH;
  if (container.length <= headerLength) throw new Error('密文长度不足或文件已损坏');
  for (let i = 0; i < MAGIC.length; i++) {
    if (container[i] !== MAGIC[i]) throw new Error('不是本站生成的加密文件');
  }
  const salt = container.subarray(MAGIC.length, MAGIC.length + SALT_LENGTH);
  const iv = container.subarray(MAGIC.length + SALT_LENGTH, headerLength);
  const cipher = container.subarray(headerLength);
  const key = await deriveKey(password, salt);
  try {
    const plain = await getCrypto().subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      cipher as BufferSource,
    );
    return new Uint8Array(plain);
  } catch {
    throw new Error('解密失败：密码错误或文件已被篡改');
  }
}

/** 加密文本，返回 Base64 容器（便于复制粘贴） */
export async function encryptText(text: string, password: string): Promise<string> {
  const container = await encryptBytes(new TextEncoder().encode(text), password);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < container.length; i += chunk) {
    binary += String.fromCharCode(...container.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** 解密 Base64 容器并返回文本 */
export async function decryptText(payload: string, password: string): Promise<string> {
  const normalized = payload.replace(/\s+/g, '');
  if (!normalized) throw new Error('请输入待解密的密文');
  let binary: string;
  try {
    binary = atob(normalized);
  } catch {
    throw new Error('密文不是有效的 Base64 字符串');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const plain = await decryptBytes(bytes, password);
  return new TextDecoder('utf-8').decode(plain);
}

/** 计算摘要，返回小写十六进制字符串 */
export async function hashBytes(
  algorithm: 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512',
  data: BufferSource,
): Promise<string> {
  const digest = await getCrypto().subtle.digest(algorithm, data);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function hashText(
  algorithm: 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512',
  text: string,
): Promise<string> {
  return hashBytes(algorithm, new TextEncoder().encode(text));
}
