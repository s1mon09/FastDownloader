import { describe, expect, it } from 'vitest';
import { flipCoin, pickRandom, randomInt, rollDie } from './random';

describe('公平随机器', () => {
  it('randomInt 落在区间内', () => {
    for (let i = 0; i < 200; i++) {
      const value = randomInt(6);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(6);
    }
    expect(randomInt(0)).toBe(0);
  });

  it('骰子结果在 1-6，硬币只返回正反', () => {
    for (let i = 0; i < 50; i++) {
      expect(rollDie()).toBeGreaterThanOrEqual(1);
      expect(rollDie()).toBeLessThanOrEqual(6);
      expect(['正面', '反面']).toContain(flipCoin());
    }
  });

  it('抽签为空时返回 null', () => {
    expect(pickRandom([])).toBeNull();
    expect(['a', 'b', 'c']).toContain(pickRandom(['a', 'b', 'c']));
  });
});
