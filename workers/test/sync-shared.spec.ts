import { describe, expect, it } from 'vitest';
import {
  comparePlainNumericVersions,
  compareVersions,
  extractJsonVersion,
  extractVersionFromText,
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

  it('uses Worker version ordering for suffixes and plain numeric rollback checks', () => {
    expect(compareVersions('26.9.4-10', '26.9.4-2')).toBeLessThan(0);
    expect(compareVersions('25.0.4.1+2', '25.0.4.1+10')).toBeGreaterThan(0);
    expect(compareVersions('1.0.beta', '1.0')).toBeGreaterThan(0);
    expect(comparePlainNumericVersions('1.2', '1.2.0')).toBe(0);
    expect(comparePlainNumericVersions('1.2.0', '1.10.0')).toBeLessThan(0);
  });

  it('extracts text versions with Worker capture, highest, and error semantics', () => {
    expect(extractVersionFromText('Version: 5.2.2', 'Version: [\\d.]+', false, 'example'))
      .toBe('Version: 5.2.2');
    expect(extractVersionFromText('v1.0 1.0', 'v?\\d+\\.\\d+', true, 'example'))
      .toBe('v1.0');
    expect(extractVersionFromText('x-26.9.4-10\nx-26.9.4-2', 'x-(\\S+)', true, 'example'))
      .toBe('26.9.4-2');
    expect(() => extractVersionFromText('no version', 'v(\\d+)', false, 'example'))
      .toThrow('did not match any version in example');
    expect(() => extractVersionFromText('', '[', false, 'example'))
      .toThrow('Invalid text regex');
  });
});
