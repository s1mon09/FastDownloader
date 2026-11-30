/**
 * 在线工具：文本统计与命名风格转换
 */

export interface TextStats {
  chars: number;
  charsNoSpaces: number;
  words: number;
  cjk: number;
  lines: number;
  paragraphs: number;
  bytes: number;
  readingMinutes: number;
}

const ENGLISH_WORD_RE = /[A-Za-z0-9][A-Za-z0-9_'-]*/g;
const CJK_RE = /[\u3400-\u4dbf\u4e00-\u9fff]/g;

export function textStats(text: string): TextStats {
  const chars = Array.from(text).length;
  const charsNoSpaces = Array.from(text.replace(/\s/g, '')).length;
  const words = (text.match(ENGLISH_WORD_RE) ?? []).length;
  const cjk = (text.match(CJK_RE) ?? []).length;
  const lines = text ? text.split(/\r?\n/).length : 0;
  const paragraphs = text.split(/\r?\n\s*\r?\n/).filter((part) => part.trim()).length;
  const bytes = new TextEncoder().encode(text).length;
  // 中文约 300 字/分钟，英文约 200 词/分钟
  const readingMinutes = cjk / 300 + words / 200;
  return {
    chars,
    charsNoSpaces,
    words,
    cjk,
    lines,
    paragraphs,
    bytes,
    readingMinutes: Math.round(readingMinutes * 10) / 10,
  };
}

export type CaseMode = 'upper' | 'lower' | 'title' | 'sentence';

export function convertCase(text: string, mode: CaseMode): string {
  switch (mode) {
    case 'upper':
      return text.toUpperCase();
    case 'lower':
      return text.toLowerCase();
    case 'title':
      return text.replace(/\b([A-Za-z])/g, (char) => char.toUpperCase());
    case 'sentence':
      return text
        .toLowerCase()
        .replace(/(^\s*[a-z])|([.!?]\s+[a-z])/g, (match) => match.toUpperCase());
  }
}

export type NameStyle = 'camel' | 'pascal' | 'snake' | 'kebab' | 'constant' | 'title';

export const NAME_STYLES: Array<{ id: NameStyle; label: string; sample: string }> = [
  { id: 'camel', label: 'camelCase', sample: 'fooBarBaz' },
  { id: 'pascal', label: 'PascalCase', sample: 'FooBarBaz' },
  { id: 'snake', label: 'snake_case', sample: 'foo_bar_baz' },
  { id: 'kebab', label: 'kebab-case', sample: 'foo-bar-baz' },
  { id: 'constant', label: 'CONSTANT_CASE', sample: 'FOO_BAR_BAZ' },
  { id: 'title', label: 'Title Case', sample: 'Foo Bar Baz' },
];

/** 拆词：兼容 camelCase、snake_case、kebab-case 与空格分隔 */
export function splitWords(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .map((word) => word.trim())
    .filter(Boolean)
    .map((word) => word.toLowerCase());
}

export function convertNaming(input: string, style: NameStyle): string {
  const words = splitWords(input);
  if (words.length === 0) return input.trim();
  switch (style) {
    case 'camel':
      return words[0] + words.slice(1).map((word) => word[0].toUpperCase() + word.slice(1)).join('');
    case 'pascal':
      return words.map((word) => word[0].toUpperCase() + word.slice(1)).join('');
    case 'snake':
      return words.join('_');
    case 'kebab':
      return words.join('-');
    case 'constant':
      return words.join('_').toUpperCase();
    case 'title':
      return words.map((word) => word[0].toUpperCase() + word.slice(1)).join(' ');
  }
}
