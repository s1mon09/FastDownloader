import { describe, expect, it } from 'vitest';
import {
  addDays,
  csvToJson,
  dateDifference,
  jsonToCsv,
  parseCidr,
  parseCsv,
  parseUrlInfo,
} from './data';

describe('CSV 与 JSON', () => {
  it('解析带引号、逗号与转义引号的字段', () => {
    const rows = parseCsv('name,note\n"a,1","he said ""hi"""\n');
    expect(rows).toEqual([
      ['name', 'note'],
      ['a,1', 'he said "hi"'],
    ]);
  });

  it('CSV 转 JSON 对象数组', () => {
    const json = csvToJson('name,age\nAlice,18\nBob,20');
    expect(JSON.parse(json)).toEqual([
      { name: 'Alice', age: '18' },
      { name: 'Bob', age: '20' },
    ]);
  });

  it('JSON 转为 CSV 并正确转义', () => {
    const csv = jsonToCsv('[{"a":"x,y","b":"he said \\"hi\\""}]');
    expect(csv).toBe('a,b\n"x,y","he said ""hi"""');
  });

  it('非法 JSON 给出提示', () => {
    expect(() => jsonToCsv('{}')).toThrow('非空数组');
  });
});

describe('URL 解析', () => {
  it('拆分协议、主机与查询参数', () => {
    const info = parseUrlInfo('https://api.kodao.site/api/catalog?q=python&page=2#usage');
    expect(info.protocol).toBe('https');
    expect(info.host).toBe('api.kodao.site');
    expect(info.pathname).toBe('/api/catalog');
    expect(info.params).toEqual([
      { key: 'q', value: 'python' },
      { key: 'page', value: '2' },
    ]);
    expect(info.hash).toBe('#usage');
  });

  it('缺少协议时报错', () => {
    expect(() => parseUrlInfo('example.com')).toThrow('URL 格式不正确');
  });
});

describe('IPv4 / CIDR', () => {
  it('计算 /24 子网信息', () => {
    const info = parseCidr('192.168.1.10/24');
    expect(info.network).toBe('192.168.1.0');
    expect(info.broadcast).toBe('192.168.1.255');
    expect(info.netmask).toBe('255.255.255.0');
    expect(info.firstHost).toBe('192.168.1.1');
    expect(info.lastHost).toBe('192.168.1.254');
    expect(info.hostCount).toBe(254);
  });

  it('处理 /31、/32 与非法输入', () => {
    expect(parseCidr('10.0.0.0/31').hostCount).toBe(2);
    expect(parseCidr('10.0.0.1/32').hostCount).toBe(1);
    expect(() => parseCidr('10.0.0.1/33')).toThrow('0-32');
    expect(() => parseCidr('999.0.0.1/24')).toThrow('0-255');
  });
});

describe('日期计算', () => {
  it('计算两个时间之间相差的天数', () => {
    const diff = dateDifference('2026-01-01T00:00:00Z', '2026-01-03T12:30:00Z');
    expect(diff.days).toBe(2);
    expect(diff.hours).toBe(12);
    expect(diff.minutes).toBe(30);
    expect(diff.human).toContain('之后');
  });

  it('日期加减', () => {
    expect(addDays('2026-01-01T00:00:00Z', 10).iso).toBe('2026-01-11T00:00:00.000Z');
    expect(addDays('2026-01-10T00:00:00Z', -1).iso).toBe('2026-01-09T00:00:00.000Z');
  });
});
