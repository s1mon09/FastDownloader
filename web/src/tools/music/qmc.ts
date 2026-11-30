/**
 * QMC（QQ 音乐加密文件）解密
 *
 * 支持 qmc0/qmc2/qmc3/qmc4/qmc6/qmc8/qmcflac/qmcogg/mflac/mgg 等扩展名，
 * 兼容三种尾部结构：
 * - 无内嵌密钥 → 静态密码表
 * - 旧版尾部 4 字节小端密钥长度 → 内嵌 Base64 密钥
 * - 新版 QTag / STag 标记
 *
 * 算法来自 MIT 许可的开源项目 unlock-music（1.10.x）。
 */

import { QmcMapCipher, QmcRC4Cipher, QmcStaticCipher, type QmcStreamCipher } from './qmcCipher';
import { qmcDeriveKey } from './qmcKey';

const textDecoder = new TextDecoder();
const COMMA = 0x2c;

export class QmcDecoder {
  private readonly file: Uint8Array;
  private readonly size: number;
  private decoded = false;
  private audioSize = 0;
  private cipher: QmcStreamCipher | null = null;
  private songIDValue: number | null = null;

  constructor(file: Uint8Array) {
    this.file = file;
    this.size = file.length;
    this.searchKey();
  }

  get songID(): number | null {
    return this.songIDValue;
  }

  decrypt(): Uint8Array {
    if (!this.cipher) throw new Error('未找到 QMC 密钥，无法解密');
    if (!this.audioSize || this.audioSize <= 0) throw new Error('QMC 音频长度异常');
    const audio = this.file.subarray(0, this.audioSize);
    if (!this.decoded) {
      this.cipher.decrypt(audio, 0);
      this.decoded = true;
    }
    return audio;
  }

  private searchKey(): void {
    if (this.size < 8) throw new Error('QMC 文件过小或已损坏');
    const last4 = this.file.subarray(this.size - 4);
    const tag = textDecoder.decode(last4);

    if (tag === 'STag') {
      // 新版本部分文件把密钥放在外部数据库，文件中只有标记
      throw new Error('该 QMC 文件未内嵌密钥（STag），无法在浏览器中解锁');
    }
    if (tag === 'QTag') {
      const sizeView = new DataView(this.file.buffer, this.file.byteOffset + this.size - 8, 4);
      const keySize = sizeView.getUint32(0, false);
      this.audioSize = this.size - keySize - 8;
      if (this.audioSize <= 0) throw new Error('QMC 密钥长度异常');
      const rawKey = this.file.subarray(this.audioSize, this.size - 8);
      const keyEnd = rawKey.findIndex((value) => value === COMMA);
      if (keyEnd < 0) throw new Error('QMC 密钥解析失败');
      this.setCipher(rawKey.subarray(0, keyEnd));
      const idBuf = rawKey.subarray(keyEnd + 1);
      const idEnd = idBuf.findIndex((value) => value === COMMA);
      const idText = textDecoder.decode(idEnd >= 0 ? idBuf.subarray(0, idEnd) : idBuf);
      const id = Number.parseInt(idText, 10);
      this.songIDValue = Number.isFinite(id) ? id : null;
      return;
    }

    const sizeView = new DataView(last4.buffer, last4.byteOffset, 4);
    const keySize = sizeView.getUint32(0, true);
    if (keySize < 0x400) {
      this.audioSize = this.size - keySize - 4;
      if (this.audioSize <= 0) throw new Error('QMC 密钥长度异常');
      this.setCipher(this.file.subarray(this.audioSize, this.size - 4));
    } else {
      // 极旧的文件没有附加密钥，使用固定密码表
      this.audioSize = this.size;
      this.cipher = new QmcStaticCipher();
    }
  }

  private setCipher(rawKey: Uint8Array): void {
    const key = qmcDeriveKey(rawKey);
    this.cipher = key.length > 300 ? new QmcRC4Cipher(key) : new QmcMapCipher(key);
  }
}
