import { describe, expect, it } from 'vitest';
import { driverKindOf, evaluateDriverMatch, majorVersionOf } from './browserDriver';

describe('driverKindOf', () => {
  it('按名称识别三类浏览器驱动，不误判普通浏览器', () => {
    expect(driverKindOf({ id: 'chromedriver-154.0.8037.92', name: 'ChromeDriver' })).toBe('chrome');
    expect(driverKindOf({ id: 'geckodriver', name: 'GeckoDriver' })).toBe('firefox');
    expect(driverKindOf({ id: 'msedgedriver', name: 'Microsoft Edge Driver' })).toBe('edge');
    expect(driverKindOf({ id: 'chrome', name: 'Google Chrome' })).toBeNull();
    expect(driverKindOf({ id: 'vscode', name: 'Visual Studio Code' })).toBeNull();
  });
});

describe('majorVersionOf', () => {
  it('取主版本号，空值与异常返回 null', () => {
    expect(majorVersionOf('159.0.8154.59')).toBe(159);
    expect(majorVersionOf('160')).toBe(160);
    expect(majorVersionOf('')).toBeNull();
    expect(majorVersionOf(null)).toBeNull();
    expect(majorVersionOf('latest')).toBeNull();
    expect(majorVersionOf('0.0.1')).toBeNull();
  });
});

describe('evaluateDriverMatch', () => {
  const driver = { id: 'chromedriver-160', name: 'ChromeDriver', version: '160.0.8195.19' };

  it('主版本一致时 matched 为 true', () => {
    const result = evaluateDriverMatch(driver, { browserName: 'Chrome/Chromium', browserVersion: '160.0.0.0' });
    expect(result).toMatchObject({ kind: 'chrome', browserMajor: 160, driverMajor: 160, matched: true });
  });

  it('主版本不一致时 matched 为 false，并保留双方主版本', () => {
    const result = evaluateDriverMatch(driver, { browserName: 'Chrome/Chromium', browserVersion: '159.0.0.0' });
    expect(result).toMatchObject({ browserMajor: 159, driverMajor: 160, matched: false });
  });

  it('不是该驱动的目标浏览器时不提示', () => {
    expect(evaluateDriverMatch(driver, { browserName: 'Firefox', browserVersion: '140.0' })).toBeNull();
    expect(evaluateDriverMatch(driver, { browserName: 'Safari', browserVersion: '18.0' })).toBeNull();
  });

  it('非驱动类软件与无法解析的版本都返回 null', () => {
    expect(evaluateDriverMatch({ id: 'vscode', name: 'VS Code', version: '1.150.0' }, {
      browserName: 'Chrome/Chromium',
      browserVersion: '159.0.0.0',
    })).toBeNull();
    expect(evaluateDriverMatch({ ...driver, version: 'latest' }, {
      browserName: 'Chrome/Chromium',
      browserVersion: '159.0.0.0',
    })).toBeNull();
  });
});
