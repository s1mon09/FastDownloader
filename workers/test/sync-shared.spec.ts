import { describe, expect, it } from 'vitest';
import {
  extractJsonVersion,
  findArrayItem,
  getByPath,
  normalizeVersion,
} from '../../shared/sync';

describe('shared sync metadata helpers', () => {
  it('normalizes product and v prefixes without damaging prefix-less versions', () => {
    expect(normalizeVersion('v1.2.3')).toBe('1.2.3');
    expect(normalizeVersion('jdk-25.0.4.1+1')).toBe('25.0.4.1+1');
    expect(normalizeVersion('VeraCrypt_1.26.29')).toBe('1.26.29');
    expect(normalizeVersion('go1.24.4')).toBe('go1.24.4');
  });

  it('reads nested object paths and numeric array indexes', () => {
    const data = { releases: [{ java_version: [21, 0, 13, 1] }] };
    expect(getByPath(data, 'releases.0.java_version')).toEqual([21, 0, 13, 1]);
    expect(getByPath(data, 'releases.1.java_version')).toBeUndefined();
    expect(getByPath(data, '')).toBeUndefined();
  });

  it('matches every where condition and supports regex conditions', () => {
    const data = [
      { os: 'windows', arch: 'x64', stable: false },
      { os: 'windows', arch: 'arm64', stable: true },
    ];
    expect(findArrayItem(data, { os: 'windows', arch: 'arm64' })).toBe(data[1]);
    expect(findArrayItem(data, { os: '^win', stable: true })).toBe(data[1]);
    expect(findArrayItem(data, { os: 'linux' })).toBeUndefined();
    expect(findArrayItem({}, { os: 'windows' })).toBeUndefined();
  });

  it('joins array versions, applies extract, and rejects extract mismatches', () => {
    expect(extractJsonVersion({ version: [21, 0, 13, 1] }, 'version')).toBe('21.0.13.1');
    expect(extractJsonVersion({ version: [21, 0, 13, 1] }, 'version', { versionJoin: '-' }))
      .toBe('21-0-13-1');
    expect(extractJsonVersion({ version: 'Python 3.14.8' }, 'version', { extract: '(\\d+\\.\\d+\\.\\d+)' }))
      .toBe('3.14.8');
    expect(() => extractJsonVersion({ version: 'latest' }, 'version', { extract: '(\\d+)' }))
      .toThrow('did not match extract');
    expect(extractJsonVersion({}, 'version')).toBeUndefined();
  });
});
