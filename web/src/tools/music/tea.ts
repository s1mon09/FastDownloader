/**
 * TEA 分组密码（TypeScript 移植）
 *
 * 移植自 golang.org/x/crypto/tea（BSD-3-Clause），仅用于兼容 QQ 音乐
 * QMC v2 密钥文件的历史私有格式，不用于任何新数据加密。
 * 原始实现：https://go.dev/LICENSE
 */

export class TeaCipher {
  static readonly BlockSize = 8;
  static readonly KeySize = 16;
  static readonly delta = 0x9e3779b9;
  static readonly numRounds = 64;

  private readonly k0: number;
  private readonly k1: number;
  private readonly k2: number;
  private readonly k3: number;
  private readonly rounds: number;

  constructor(key: Uint8Array, rounds: number = TeaCipher.numRounds) {
    if (key.length !== 16) throw new Error('TEA 密钥长度必须为 16 字节');
    if ((rounds & 1) !== 0) throw new Error('TEA 轮数必须为偶数');
    const view = new DataView(key.buffer, key.byteOffset, key.byteLength);
    this.k0 = view.getUint32(0, false);
    this.k1 = view.getUint32(4, false);
    this.k2 = view.getUint32(8, false);
    this.k3 = view.getUint32(12, false);
    this.rounds = rounds;
  }

  decrypt(dst: DataView, src: DataView): void {
    let v0 = src.getUint32(0, false);
    let v1 = src.getUint32(4, false);
    let sum = (TeaCipher.delta * this.rounds) / 2;
    for (let i = 0; i < this.rounds / 2; i++) {
      v1 -= ((v0 << 4) + this.k2) ^ (v0 + sum) ^ ((v0 >>> 5) + this.k3);
      v0 -= ((v1 << 4) + this.k0) ^ (v1 + sum) ^ ((v1 >>> 5) + this.k1);
      sum -= TeaCipher.delta;
    }
    dst.setUint32(0, v0, false);
    dst.setUint32(4, v1, false);
  }
}
