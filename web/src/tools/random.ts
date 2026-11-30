/**
 * 在线工具：公平随机器
 *
 * 统一使用 crypto.getRandomValues + 拒绝采样，避免 Math.random 的取模偏差。
 */

/** 返回 [0, maxExclusive) 内的均匀随机整数 */
export function randomInt(maxExclusive: number): number {
  if (!Number.isFinite(maxExclusive) || maxExclusive <= 0) return 0;
  const max = Math.floor(maxExclusive);
  const limit = Math.floor(0xffffffff / max) * max;
  const buffer = new Uint32Array(1);
  for (let attempt = 0; attempt < 64; attempt++) {
    crypto.getRandomValues(buffer);
    if (buffer[0] < limit) return buffer[0] % max;
  }
  return buffer[0] % max;
}

export function pickRandom<T>(items: readonly T[]): T | null {
  if (items.length === 0) return null;
  return items[randomInt(items.length)];
}

export function rollDie(sides = 6): number {
  return randomInt(sides) + 1;
}

export function flipCoin(): '正面' | '反面' {
  return randomInt(2) === 0 ? '正面' : '反面';
}
