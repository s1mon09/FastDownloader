/**
 * 下载失效上报的工作量证明（Proof-of-Work）
 *
 * 目的：让「上报失效」只能从能执行 JS 的网页里发起 —— 客户端必须先算出一个
 * SHA-256 前导零难题的 nonce 才能提交，脚本批量刷接口就必须为每次上报付出真实算力。
 *
 * 设计要点：
 * - 纯函数、零依赖、两端共用（前端求解 / Worker 校验），避免依赖与算法漂移。
 * - 不引入服务端状态与密钥：难题输入绑定 softwareId + deviceId + 时间桶，
 *   服务端只接受当前时间窗 ±1 个桶的解，nonce 最多约 30 分钟后失效，
 *   避免一次计算被长期复用或提前囤积。
 * - 重复上报仍由 reportStore 的设备/IP 去重兜底。
 * - 内置同步 SHA-256（工作量证明只需哈希原像，不涉及密钥等敏感材料）。
 */

/** 工作量证明协议版本，改动输入格式时递增，避免新旧端混用出错 */
export const POW_VERSION = 'v2';

/** 时间桶宽度：10 分钟；服务端接受当前桶及前后各一桶，容忍时钟偏差 */
export const POW_WINDOW_MS = 10 * 60_000;

/** 当前时间桶序号（客户端与服务端各自按本地时间计算） */
export function powTimeBucket(now = Date.now()): number {
  return Math.floor(now / POW_WINDOW_MS);
}

/** 默认难度（前导零比特数）：~2^15 次哈希，现代设备约 30–100ms，用户无感 */
export const DEFAULT_POW_DIFFICULTY = 15;

/** SHA-256 轮常量 */
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** 32 位循环右移 */
function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

/** 计算字节串的 SHA-256 摘要（32 字节） */
export function sha256Bytes(message: Uint8Array): Uint8Array {
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);

  const len = message.length;
  const bitLen = len * 8;
  const totalLen = (((len + 8) >> 6) + 1) << 6; // 补 0x80 + 8 字节长度，凑齐 64 字节块
  const buf = new Uint8Array(totalLen);
  buf.set(message);
  buf[len] = 0x80;
  // 长度以大端 64 位写入（JS 安全整数可覆盖到 2^53 位，足够）
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  buf[totalLen - 8] = (hi >>> 24) & 0xff;
  buf[totalLen - 7] = (hi >>> 16) & 0xff;
  buf[totalLen - 6] = (hi >>> 8) & 0xff;
  buf[totalLen - 5] = hi & 0xff;
  buf[totalLen - 4] = (lo >>> 24) & 0xff;
  buf[totalLen - 3] = (lo >>> 16) & 0xff;
  buf[totalLen - 2] = (lo >>> 8) & 0xff;
  buf[totalLen - 1] = lo & 0xff;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let t = 0; t < 16; t++) {
      const i = offset + t * 4;
      w[t] = (buf[i] << 24) | (buf[i + 1] << 16) | (buf[i + 2] << 8) | buf[i + 3];
    }
    for (let t = 16; t < 64; t++) {
      const x = w[t - 15];
      const y = w[t - 2];
      const s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3);
      const s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
    }

    let a = H[0], b = H[1], c = H[2], d = H[3];
    let e = H[4], f = H[5], g = H[6], h = H[7];
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + w[t]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + temp1) | 0;
      d = c; c = b; b = a; a = (temp1 + temp2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0;
    H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0;
    H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }

  const digest = new Uint8Array(32);
  for (let i = 0; i < 8; i++) {
    digest[i * 4] = (H[i] >>> 24) & 0xff;
    digest[i * 4 + 1] = (H[i] >>> 16) & 0xff;
    digest[i * 4 + 2] = (H[i] >>> 8) & 0xff;
    digest[i * 4 + 3] = H[i] & 0xff;
  }
  return digest;
}

/** 计算 UTF-8 字符串的 SHA-256 十六进制摘要（小写，64 字符） */
export function sha256Hex(input: string): string {
  const digest = sha256Bytes(new TextEncoder().encode(input));
  let out = '';
  for (let i = 0; i < digest.length; i++) {
    out += digest[i].toString(16).padStart(2, '0');
  }
  return out;
}

/** 统计摘要的前导零比特数 */
export function countLeadingZeroBits(bytes: Uint8Array): number {
  let bits = 0;
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];
    if (byte === 0) {
      bits += 8;
      continue;
    }
    for (let mask = 0x80; mask > 0; mask >>= 1) {
      if (byte & mask) return bits;
      bits++;
    }
  }
  return bits;
}

/** 构造难题输入：绑定软件、设备身份与时间桶，使不同组合/时段的解互不复用 */
export function buildPowInput(softwareId: string, deviceId: string, bucket: number): string {
  return `${POW_VERSION}:${softwareId}:${deviceId}:${bucket}`;
}

/** 求解：返回满足难度要求的 nonce，失败（超过上限）返回 -1 */
export function solvePow(input: string, difficulty: number, maxAttempts = 1 << 24): number {
  for (let nonce = 0; nonce < maxAttempts; nonce++) {
    const digest = sha256Bytes(new TextEncoder().encode(`${input}:${nonce}`));
    if (countLeadingZeroBits(digest) >= difficulty) return nonce;
  }
  return -1;
}

/** 校验：nonce 与输入算出的摘要前导零比特数是否达标 */
export function verifyPow(input: string, nonce: number, difficulty: number): boolean {
  if (!Number.isInteger(nonce) || nonce < 0) return false;
  const digest = sha256Bytes(new TextEncoder().encode(`${input}:${nonce}`));
  return countLeadingZeroBits(digest) >= difficulty;
}