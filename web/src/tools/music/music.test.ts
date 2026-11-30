import CryptoJS from 'crypto-js';
import { describe, expect, it } from 'vitest';
import { decryptMusicBuffer, detectMusicFormat } from './index';
import { decryptNcm } from './ncm';
import { QmcDecoder } from './qmc';
import { QmcMapCipher, QmcStaticCipher } from './qmcCipher';

const textEncoder = new TextEncoder();

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    merged.set(part, offset);
    offset += part.length;
  }
  return merged;
}

function u32le(value: number): Uint8Array {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, true);
  return bytes;
}

function wordArrayToBytes(wordArray: CryptoJS.lib.WordArray): Uint8Array {
  const { words, sigBytes } = wordArray;
  const bytes = new Uint8Array(sigBytes);
  for (let i = 0; i < sigBytes; i++) bytes[i] = (words[i >>> 2] >>> (24 - (i % 4) * 8)) & 0xff;
  return bytes;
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

/** 按 NCM 文件结构合成一份测试文件（密钥与元数据均用标准 AES-ECB 加密） */
function buildNcmFile(): { file: Uint8Array; audio: Uint8Array } {
  const coreKey = CryptoJS.enc.Hex.parse('687a4852416d736f356b496e62617857');
  const metaKey = CryptoJS.enc.Hex.parse('2331346C6A6B5F215C5D2630553C2728');

  const songKey = new Uint8Array(16);
  for (let i = 0; i < songKey.length; i++) songKey[i] = i + 1;

  const keyPlain = concat([textEncoder.encode('neteasecloudmusic'), songKey]);
  const keyCipher = wordArrayToBytes(
    CryptoJS.AES.encrypt(CryptoJS.lib.WordArray.create(keyPlain), coreKey, {
      mode: CryptoJS.mode.ECB,
      padding: CryptoJS.pad.Pkcs7,
    }).ciphertext,
  );
  const keyXor = keyCipher.map((byte) => byte ^ 0x64);

  const meta = {
    musicName: '测试歌曲',
    artist: [['测试歌手', 1]],
    album: '测试专辑',
    format: 'mp3',
  };
  const metaCipher = CryptoJS.AES.encrypt(
    CryptoJS.enc.Utf8.parse(`music:${JSON.stringify(meta)}`),
    metaKey,
    { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.Pkcs7 },
  ).ciphertext;
  const metaRaw = textEncoder.encode(`163 key(Don't modify):${CryptoJS.enc.Base64.stringify(metaCipher)}`);
  const metaXor = metaRaw.map((byte) => byte ^ 0x63);

  const audio = concat([
    new Uint8Array([0x49, 0x44, 0x33]), // "ID3"
    new Uint8Array(64).fill(0x55),
  ]);
  const keyBox = buildKeyBox(songKey);
  const audioXor = audio.map((byte, index) => byte ^ keyBox[index & 0xff]);

  const file = concat([
    textEncoder.encode('CTENFDAM'),
    new Uint8Array([0x01, 0x70]),
    u32le(keyXor.length),
    keyXor,
    u32le(metaXor.length),
    metaXor,
    new Uint8Array(13), // CRC(4) + 间隔(1) + 封面长度(4) + 尾部(4)，无封面
    audioXor,
  ]);
  return { file, audio };
}

describe('NCM 解密', () => {
  it('还原音频、元数据与文件名', async () => {
    const first = buildNcmFile();
    const result = decryptNcm(first.file.buffer as ArrayBuffer);
    expect(Array.from(result.audio)).toEqual(Array.from(first.audio));
    expect(result.metadata).toMatchObject({
      title: '测试歌曲',
      artist: '测试歌手',
      album: '测试专辑',
      format: 'mp3',
    });

    // decryptNcm 会原地解密音频，统一入口用一份全新文件验证文件命名与格式识别
    const second = buildNcmFile();
    const unified = await decryptMusicBuffer('测试.ncm', second.file.buffer as ArrayBuffer);
    expect(unified.fileName).toBe('测试歌手 - 测试歌曲.mp3');
    expect(unified.mime).toBe('audio/mpeg');
    expect(Array.from(unified.bytes)).toEqual(Array.from(second.audio));
  });
});

describe('QMC 解密', () => {
  it('无密钥文件使用静态密码表，解码结果与原文一致', () => {
    const plain = new Uint8Array(1024);
    for (let i = 0; i < plain.length; i++) plain[i] = i & 0xff;
    const encrypted = plain.slice();
    new QmcStaticCipher().decrypt(encrypted, 0);

    // 尾部 4 字节密钥长度 >= 0x400 时走静态密码表分支
    const file = concat([encrypted, u32le(0x400)]);
    const decoder = new QmcDecoder(file);
    const output = decoder.decrypt();
    expect(Array.from(output.subarray(0, plain.length))).toEqual(Array.from(plain));
  });

  it('Map 密码往返一致', () => {
    const key = new Uint8Array([3, 1, 4, 1, 5, 9, 2, 6]);
    const plain = new Uint8Array(4096).map((_, index) => index & 0xff);
    const encrypted = plain.slice();
    new QmcMapCipher(key).decrypt(encrypted, 0);
    new QmcMapCipher(key).decrypt(encrypted, 0);
    expect(Array.from(encrypted)).toEqual(Array.from(plain));
  });

  it('识别文件格式并拒绝不支持的扩展名', async () => {
    expect(detectMusicFormat('a.bin', textEncoder.encode('CTENFDAM'))).toBe('ncm');
    expect(detectMusicFormat('a.qmcflac', new Uint8Array(8))).toBe('qmc');
    expect(detectMusicFormat('a.mp3', new Uint8Array(8))).toBeNull();
    await expect(decryptMusicBuffer('a.mp3', new ArrayBuffer(8))).rejects.toThrow('暂不支持');
  });

  it('STag 标记给出明确错误', () => {
    const file = concat([new Uint8Array(32), textEncoder.encode('STag')]);
    expect(() => new QmcDecoder(file)).toThrow('未内嵌密钥');
  });
});
