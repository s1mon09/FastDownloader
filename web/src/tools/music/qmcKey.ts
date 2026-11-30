/**
 * QMC v2 密钥派生
 *
 * 算法来自 MIT 许可的开源项目 unlock-music（1.10.x）：
 * 密钥文件通常是一段 Base64 文本；部分版本会带 "QQMusic EncV2,Key:" 前缀，
 * 需要先用两把固定 TEA 密钥连续解密，再 Base64 解码。
 */

import { base64ToBytes } from '../encoding';
import { TeaCipher } from './tea';

const SALT_LEN = 2;
const ZERO_LEN = 7;

const textDecoder = new TextDecoder();

/** 把 QMC 文件尾部保存的原始密钥文本派生成实际异或密钥 */
export function qmcDeriveKey(raw: Uint8Array): Uint8Array {
  let rawDec = base64ToBytes(textDecoder.decode(raw));
  if (rawDec.length < 16) throw new Error('QMC 密钥长度不足');

  rawDec = decryptV2Key(rawDec);

  const simpleKey = simpleMakeKey(106, 8);
  const teaKey = new Uint8Array(16);
  for (let i = 0; i < 8; i++) {
    teaKey[i << 1] = simpleKey[i];
    teaKey[(i << 1) + 1] = rawDec[i];
  }
  const sub = decryptTencentTea(rawDec.subarray(8), teaKey);
  rawDec.set(sub, 8);
  return rawDec.subarray(0, 8 + sub.length);
}

function simpleMakeKey(salt: number, length: number): number[] {
  const keyBuf: number[] = [];
  for (let i = 0; i < length; i++) {
    const tmp = Math.tan(salt + i * 0.1);
    keyBuf[i] = 0xff & (Math.abs(tmp) * 100.0);
  }
  return keyBuf;
}

const MIX_KEY_1 = new Uint8Array([
  0x33, 0x38, 0x36, 0x5a, 0x4a, 0x59, 0x21, 0x40, 0x23, 0x2a, 0x24, 0x25, 0x5e, 0x26, 0x29, 0x28,
]);
const MIX_KEY_2 = new Uint8Array([
  0x2a, 0x2a, 0x23, 0x21, 0x28, 0x23, 0x24, 0x25, 0x26, 0x5e, 0x61, 0x31, 0x63, 0x5a, 0x2c, 0x54,
]);

function decryptV2Key(key: Uint8Array): Uint8Array {
  const header = 'QQMusic EncV2,Key:';
  if (key.length < 18 || textDecoder.decode(key.subarray(0, 18)) !== header) {
    return key;
  }
  let out = decryptTencentTea(key.subarray(18), MIX_KEY_1);
  out = decryptTencentTea(out, MIX_KEY_2);
  const decoded = base64ToBytes(textDecoder.decode(out));
  if (decoded.length < 16) throw new Error('QMC EncV2 密钥解析失败');
  return decoded;
}

function decryptTencentTea(inBuf: Uint8Array, key: Uint8Array): Uint8Array {
  if (inBuf.length % 8 !== 0) throw new Error('QMC 密钥分组长度异常');
  if (inBuf.length < 16) throw new Error('QMC 密钥数据过短');

  const blk = new TeaCipher(key, 32);
  const tmpBuf = new Uint8Array(8);
  const tmpView = new DataView(tmpBuf.buffer);

  blk.decrypt(tmpView, new DataView(inBuf.buffer, inBuf.byteOffset, 8));

  const padLen = tmpBuf[0] & 0x7;
  // 格式：PadLen(1) + Padding(0-7) + Salt(2) + Body + Zero(7)
  const outLen = inBuf.length - 1 - padLen - SALT_LEN - ZERO_LEN;
  if (outLen < 0) throw new Error('QMC 密钥数据损坏');
  const outBuf = new Uint8Array(outLen);

  let ivPrev: Uint8Array = new Uint8Array(8);
  let ivCur: Uint8Array = inBuf.subarray(0, 8);
  let inBufPos = 8;
  let tmpIdx = 1 + padLen;

  const cryptBlock = () => {
    ivPrev = ivCur;
    ivCur = inBuf.subarray(inBufPos, inBufPos + 8);
    for (let j = 0; j < 8; j++) tmpBuf[j] ^= ivCur[j];
    blk.decrypt(tmpView, tmpView);
    inBufPos += 8;
    tmpIdx = 0;
  };

  // 跳过 Salt
  for (let i = 1; i <= SALT_LEN; ) {
    if (tmpIdx < 8) {
      tmpIdx++;
      i++;
    } else {
      cryptBlock();
    }
  }

  let outPos = 0;
  while (outPos < outLen) {
    if (tmpIdx < 8) {
      outBuf[outPos] = tmpBuf[tmpIdx] ^ ivPrev[tmpIdx];
      outPos++;
      tmpIdx++;
    } else {
      cryptBlock();
    }
  }

  for (let i = 1; i <= ZERO_LEN; i++) {
    if (tmpBuf[tmpIdx] !== ivPrev[tmpIdx]) throw new Error('QMC 密钥校验失败');
  }
  return outBuf;
}
