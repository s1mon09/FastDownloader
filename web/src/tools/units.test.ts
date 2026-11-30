import { describe, expect, it } from 'vitest';
import { convertUnit, formatUnitResult } from './units';

describe('单位换算', () => {
  it('长度与数据单位', () => {
    expect(convertUnit(1, 'length', 'km', 'm')).toBe(1000);
    expect(convertUnit(1, 'data', 'GB', 'MB')).toBe(1024);
    expect(convertUnit(1024, 'data', 'MB', 'GB')).toBe(1);
  });

  it('温度换算', () => {
    expect(convertUnit(100, 'temperature', 'C', 'F')).toBe(212);
    expect(convertUnit(32, 'temperature', 'F', 'C')).toBe(0);
    expect(convertUnit(0, 'temperature', 'C', 'K')).toBeCloseTo(273.15, 5);
  });

  it('非法输入报错', () => {
    expect(() => convertUnit(Number.NaN, 'length', 'm', 'km')).toThrow('有效数字');
    expect(() => convertUnit(1, 'length', 'unknown', 'm')).toThrow('不支持的单位');
  });

  it('结果格式化不出现浮点尾差', () => {
    expect(formatUnitResult(0.1 + 0.2)).toBe('0.3');
    expect(formatUnitResult(1000)).toBe('1000');
    expect(formatUnitResult(1e-12)).toContain('e-12');
  });
});
