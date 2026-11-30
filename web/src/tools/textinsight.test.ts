import { describe, expect, it } from 'vitest';
import { convertCase, convertNaming, splitWords, textStats } from './textinsight';

describe('文本统计', () => {
  it('统计中英文、行数、段落与字节数', () => {
    const stats = textStats('你好 world\n\nhello');
    expect(stats.chars).toBe(15);
    expect(stats.cjk).toBe(2);
    expect(stats.words).toBe(2);
    expect(stats.lines).toBe(3);
    expect(stats.paragraphs).toBe(2);
    expect(stats.charsNoSpaces).toBe(12);
    expect(stats.bytes).toBe(19);
  });

  it('空文本返回零值', () => {
    const stats = textStats('');
    expect(stats.chars).toBe(0);
    expect(stats.lines).toBe(0);
    expect(stats.paragraphs).toBe(0);
    expect(stats.readingMinutes).toBe(0);
  });
});

describe('大小写与命名转换', () => {
  it('大小写模式', () => {
    expect(convertCase('hello world', 'upper')).toBe('HELLO WORLD');
    expect(convertCase('HELLO World', 'lower')).toBe('hello world');
    expect(convertCase('hello world', 'title')).toBe('Hello World');
    expect(convertCase('hello. world', 'sentence')).toBe('Hello. World');
  });

  it('拆词兼容 camel / snake / kebab', () => {
    expect(splitWords('fooBar-baz_qux HTTP')).toEqual(['foo', 'bar', 'baz', 'qux', 'http']);
  });

  it('命名风格转换', () => {
    const input = 'foo bar-baz_qux';
    expect(convertNaming(input, 'camel')).toBe('fooBarBazQux');
    expect(convertNaming(input, 'pascal')).toBe('FooBarBazQux');
    expect(convertNaming(input, 'snake')).toBe('foo_bar_baz_qux');
    expect(convertNaming(input, 'kebab')).toBe('foo-bar-baz-qux');
    expect(convertNaming(input, 'constant')).toBe('FOO_BAR_BAZ_QUX');
    expect(convertNaming(input, 'title')).toBe('Foo Bar Baz Qux');
  });

  it('中文输入没有可拆分的英文词时保持原样', () => {
    expect(convertNaming('文本处理', 'camel')).toBe('文本处理');
  });
});
