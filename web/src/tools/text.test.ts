import { describe, expect, it } from 'vitest';
import { formatJson, generatePassword, minifyJson, parseTimestamp, passwordEntropy } from './text';

describe('JSON 工具', () => {
  it('格式化与压缩保持数据不变', () => {
    const input = '{"b":2,"a":[1,true,null]}';
    expect(formatJson(input, 2)).toBe('{\n  "b": 2,\n  "a": [\n    1,\n    true,\n    null\n  ]\n}');
    expect(minifyJson(formatJson(input, 4))).toBe(input);
  });

  it('解析失败时抛出带信息的错误', () => {
    expect(() => formatJson('{bad json}')).toThrow('JSON 解析失败');
    expect(() => formatJson('')).toThrow('请输入 JSON');
  });
});

describe('时间戳转换', () => {
  it('10 位按秒、13 位按毫秒解释', () => {
    expect(parseTimestamp('1700000000').milliseconds).toBe(1700000000000);
    expect(parseTimestamp('1700000000000').milliseconds).toBe(1700000000000);
    expect(parseTimestamp('2026-01-01T00:00:00.000Z').seconds).toBe(1767225600);
  });

  it('非法输入抛错', () => {
    expect(() => parseTimestamp('not a date')).toThrow('无法识别的时间格式');
  });
});

describe('密码生成', () => {
  it('遵守长度与字符集选项，并保证每类至少出现一次', () => {
    const password = generatePassword({
      length: 32,
      uppercase: true,
      lowercase: true,
      digits: true,
      symbols: true,
      excludeAmbiguous: true,
    });
    expect(password).toHaveLength(32);
    expect(/[A-Z]/.test(password)).toBe(true);
    expect(/[a-z]/.test(password)).toBe(true);
    expect(/[0-9]/.test(password)).toBe(true);
    expect(/[^A-Za-z0-9]/.test(password)).toBe(true);
    expect(/[0O1lI5S2Z]/.test(password)).toBe(false);
  });

  it('未选择字符类型时抛错，熵值随长度增长', () => {
    expect(() =>
      generatePassword({
        length: 16,
        uppercase: false,
        lowercase: false,
        digits: false,
        symbols: false,
        excludeAmbiguous: false,
      }),
    ).toThrow('请至少选择一种字符类型');
    expect(passwordEntropy('abcdefgh')).toBeGreaterThan(0);
    expect(passwordEntropy('a'.repeat(20))).toBeGreaterThan(passwordEntropy('a'.repeat(10)));
  });
});
