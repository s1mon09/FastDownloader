/**
 * NCM（网易云音乐加密文件）解密
 *
 * 文件结构：8 字节魔数 "CTENFDAM" → 2 字节跳过 → AES-128-ECB 加密的
 * RC4 密钥盒 → AES 加密的元数据 → 封面长度/封面 → 音频帧。
 *
 * NCM 里的 AES 使用 ECB 模式且只用于解出文件自带的密钥与元数据，
 * 这里使用 crypto-js 完成单次解密；真正的音频异或由本地 RC4 密钥盒完成。
 *
 * 算法参考 MIT 许可的开源项目 unlock-music（1.10.x）。
 */

import CryptoJS from 'crypto-js';
import { sniffAudioExt } from './formats';

const MAGIC = [0x43, 0x54, 0x45, 0x4e, 0x46, 0x44, 0x41, 0x4d]; // CTENFDAM
const CORE_KEY = CryptoJS.enc.Hex.parse('687a4852416d736f356b496e62617857');
const META_KEY = CryptoJS.enc.Hex.parse('2331346C6A6B5F215C5D2630553C2728');

export interface NcmMetadata {
  title?: string;
  artist?: string;
  album?: string;
  format?: string;
}

export interface NcmResult {
  audio: Uint8Array;
  metadata: NcmMetadata;
}

const textDecoder = new TextDecoder();

function aesEcbDecrypt(cipherText: Uint8Array, key: CryptoJS.lib.WordArray): CryptoJS.lib.WordArray {
  const cipherParams = {
    ciphertext: CryptoJS.lib.WordArray.create(cipherText),
  } as unknown as CryptoJS.lib.CipherParams;
  return CryptoJS.AES.decrypt(cipherParams, key, {
    mode: CryptoJS.mode.ECB,
    padding: CryptoJS.pad.Pkcs7,
  });
}

/** 把 crypto-js WordArray 转为 Uint8Array，避免依赖 Node Buffer */
function wordArrayToBytes(wordArray: CryptoJS.lib.WordArray): Uint8Array {
  const { words, sigBytes } = wordArray;
  const bytes = new Uint8Array(sigBytes);
  for (let i = 0; i < sigBytes; i++) {
    bytes[i] = (words[i >>> 2] >>> (24 - (i % 4) * 8)) & 0xff;
  }
  return bytes;
}

function readMetadata(bytes: Uint8Array, offset: number): { metadata: NcmMetadata; nextOffset: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (offset + 4 > bytes.length) throw new Error('NCM 元数据长度缺失');
  const metaLength = view.getUint32(offset, true);
  offset += 4;
  if (metaLength === 0) return { metadata: {}, nextOffset: offset };
  if (offset + metaLength > bytes.length) throw new Error('NCM 元数据长度异常');

  const cipherText = new Uint8Array(metaLength);
  for (let i = 0; i < metaLength; i++) cipherText[i] = bytes[offset + i] ^ 0x63;
  offset += metaLength;

  try {
    const b64Text = textDecoder.decode(cipherText.subarray(22));
    const cipherParams = {
      ciphertext: CryptoJS.enc.Base64.parse(b64Text),
    } as unknown as CryptoJS.lib.CipherParams;
    const decrypted = CryptoJS.AES.decrypt(cipherParams, META_KEY, {
      mode: CryptoJS.mode.ECB,
      padding: CryptoJS.pad.Pkcs7,
    }).toString(CryptoJS.enc.Utf8);
    const labelIndex = decrypted.indexOf(':');
    const raw = labelIndex >= 0 ? decrypted.slice(labelIndex + 1) : decrypted;
    const json = JSON.parse(raw) as Record<string, unknown>;
    const source = (json.mainMusic ?? json) as Record<string, unknown>;
    const artists = Array.isArray(source.artist)
      ? source.artist
          .map((item) => (Array.isArray(item) ? String(item[0] ?? '') : String(item ?? '')))
          .filter(Boolean)
          .join('; ')
      : undefined;
    return {
      metadata: {
        title: typeof source.musicName === 'string' ? source.musicName : undefined,
        artist: artists || undefined,
        album: typeof source.album === 'string' ? source.album : undefined,
        format: typeof source.format === 'string' ? source.format.toLowerCase() : undefined,
      },
      nextOffset: offset,
    };
  } catch {
    // 元数据损坏不应阻断音频解密，只是无法展示歌曲信息
    return { metadata: {}, nextOffset: offset };
  }
}

function buildKeyBox(keyData: Uint8Array): Uint8Array {
  const box = new Uint8Array(256);
  for (let i = 0; i < 256; i++) box[i] = i;

  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (box[i] + j + keyData[i % keyData.length]) & 0xff;
    [box[i], box[j]] = [box[j], box[i]];
  }

  const keyBox = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const index = (i + 1) & 0xff;
    const si = box[index];
    const sj = box[(index + si) & 0xff];
    keyBox[i] = box[(si + sj) & 0xff];
  }
  return keyBox;
}

export function decryptNcm(buffer: ArrayBuffer): NcmResult {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 10) throw new Error('NCM 文件过小或已损坏');
  for (let i = 0; i < MAGIC.length; i++) {
    if (bytes[i] !== MAGIC[i]) throw new Error('不是有效的 NCM 文件');
  }

  const view = new DataView(buffer);
  let offset = 10;

  if (offset + 4 > bytes.length) throw new Error('NCM 密钥长度缺失');
  const keyLength = view.getUint32(offset, true);
  offset += 4;
  if (keyLength === 0 || offset + keyLength > bytes.length) throw new Error('NCM 密钥长度异常');

  const keyCipher = new Uint8Array(keyLength);
  for (let i = 0; i < keyLength; i++) keyCipher[i] = bytes[offset + i] ^ 0x64;
  offset += keyLength;

  const keyPlain = wordArrayToBytes(aesEcbDecrypt(keyCipher, CORE_KEY));
  // 解密结果前 17 字节为固定标识 "neteasecloudmusic"
  const keyData = keyPlain.subarray(17);
  if (keyData.length === 0) throw new Error('NCM 密钥解析失败');
  const keyBox = buildKeyBox(keyData);

  const { metadata, nextOffset } = readMetadata(bytes, offset);
  offset = nextOffset;

  // 跳过 4 字节 CRC、1 字节间隔、4 字节封面长度、封面数据与 4 字节尾部标记
  if (offset + 9 > bytes.length) throw new Error('NCM 封面信息缺失');
  const coverLength = view.getUint32(offset + 5, true);
  offset += coverLength + 13;
  if (offset >= bytes.length) throw new Error('NCM 音频数据缺失');

  const audio = bytes.subarray(offset);
  for (let i = 0; i < audio.length; i++) audio[i] ^= keyBox[i & 0xff];

  const format = metadata.format || sniffAudioExt(audio);

  return { audio, metadata: { ...metadata, format } };
}
