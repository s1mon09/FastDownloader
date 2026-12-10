import { describe, expect, it } from 'vitest';
import { buildEcosystems, sortStationsByLatency } from './mirrorEcosystems';
import type { MirrorTarget } from './api';

const targets: MirrorTarget[] = [
  {
    manager: 'npm',
    displayName: 'npm (Node.js)',
    mirrors: [
      { name: 'npmmirror (淘宝)', url: 'https://registry.npmmirror.com', provider: '阿里巴巴' },
      { name: '腾讯云', url: 'https://mirrors.cloud.tencent.com/npm/', provider: '腾讯云计算' },
    ],
  },
  {
    manager: 'yarn',
    displayName: 'yarn (Node.js)',
    mirrors: [
      { name: 'npmmirror (淘宝)', url: 'https://registry.npmmirror.com' },
      { name: '腾讯云', url: 'https://mirrors.cloud.tencent.com/npm/' },
    ],
  },
  {
    manager: 'pip',
    displayName: 'pip (Python)',
    mirrors: [
      { name: '清华大学', url: 'https://pypi.tuna.tsinghua.edu.cn/simple' },
      { name: '阿里云', url: 'https://mirrors.aliyun.com/pypi/simple/' },
    ],
  },
  {
    manager: 'conda',
    displayName: 'conda (Anaconda)',
    mirrors: [{ name: '清华大学 (TUNA)', url: 'https://mirrors.tuna.tsinghua.edu.cn/anaconda' }],
  },
  {
    manager: 'future-pm',
    displayName: 'future-pm (新生态)',
    mirrors: [{ name: '清华大学', url: 'https://mirrors.tuna.tsinghua.edu.cn/future/' }],
  },
];

describe('buildEcosystems', () => {
  it('把同一站点的多个包管理器收成一行，条目仍保留各自地址', () => {
    const groups = buildEcosystems(targets);
    const node = groups.find((group) => group.id === 'node');
    expect(node?.stations).toHaveLength(2);
    const npmmirror = node?.stations.find((station) => station.origin === 'https://registry.npmmirror.com');
    expect(npmmirror?.entries.map((entry) => entry.manager)).toEqual(['npm', 'yarn']);
    expect(node?.managerCount).toBe(2);
  });

  it('同一主机的不同路径只算一个站点', () => {
    const groups = buildEcosystems(targets);
    const python = groups.find((group) => group.id === 'python');
    // pypi.tuna 与 mirrors.tuna 是两个不同主机，不能合并
    expect(new Set(python?.stations.map((station) => station.name))).toEqual(
      new Set(['清华大学', '清华大学 (TUNA)', '阿里云']),
    );
  });

  it('站点名沿用后端给的写法，不被合并改写', () => {
    const groups = buildEcosystems(targets);
    const python = groups.find((group) => group.id === 'python');
    const tuna = python?.stations.find((station) => station.origin === 'https://mirrors.tuna.tsinghua.edu.cn');
    expect(tuna?.name).toBe('清华大学 (TUNA)');
  });

  it('未登记的包管理器落进末尾的「其他镜像」而不是消失', () => {
    const groups = buildEcosystems(targets);
    const misc = groups.at(-1);
    expect(misc?.id).toBe('misc');
    expect(misc?.stations[0].entries[0].manager).toBe('future-pm');
  });

  it('空清单返回空数组，不留空生态', () => {
    expect(buildEcosystems([])).toEqual([]);
  });
});

describe('sortStationsByLatency', () => {
  const stations = buildEcosystems(targets).find((group) => group.id === 'node')?.stations ?? [];
  const latency = new Map<string, 'idle' | 'testing' | number>([
    ['https://registry.npmmirror.com', 210],
    ['https://mirrors.cloud.tencent.com', -1],
  ]);

  it('可用按延迟升序，未测居中，超时垫底', () => {
    const sorted = sortStationsByLatency(stations, (station) => latency.get(station.origin) ?? 'idle');
    expect(sorted.map((station) => station.origin)).toEqual([
      'https://registry.npmmirror.com',
      'https://mirrors.cloud.tencent.com',
    ]);
  });

  it('全部未测时保持后端顺序，避免整页跳序', () => {
    const sorted = sortStationsByLatency(stations, () => 'idle');
    expect(sorted.map((station) => station.origin)).toEqual(stations.map((station) => station.origin));
  });
});
