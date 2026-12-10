/**
 * 镜像看板的「生态 → 镜像站」聚合
 *
 * 后端按包管理器给出镜像清单（pip / npm / yarn / pnpm / bun…），直接铺开会得到
 * 二十多张卡片，而其中大量卡片指向同一批站点：npmmirror 同时提供 npm、yarn、
 * pnpm、bun；清华 TUNA 同时提供 pip、conda、uv、poetry、apt、cargo…
 * 用户实际要找的是「我这条工具链该连哪个站」，不是「第 17 张卡片是哪一段」。
 *
 * 所以这里把清单收成两层：先按生态（Node / Python / Rust…）归类，同一生态内再按
 * 站点（origin）去重。站点的延迟本来也是按 origin 探测的（同一主机不同路径的往返
 * 延迟几乎相同），聚合后列表与测速模型一致，行数还能少一半以上。
 */
import type { MirrorTarget } from './api';

export interface EcosystemDef {
  id: string;
  name: string;
  /** 一句话说明这个生态包含什么，帮助不确定自己属于哪类的人快速判断 */
  hint: string;
  /** 归入该生态的包管理器 id，与后端 manager 字段一致 */
  managers: string[];
}

/** 生态顺序按「站内软件对应的人群规模」排，最常用的工具链在前 */
export const ECOSYSTEMS: EcosystemDef[] = [
  { id: 'node', name: 'Node.js', hint: 'npm / yarn / pnpm / bun', managers: ['npm', 'yarn', 'pnpm', 'bun'] },
  { id: 'python', name: 'Python', hint: 'pip / conda / uv / poetry', managers: ['pip', 'conda', 'uv', 'poetry'] },
  { id: 'system', name: 'Linux 系统', hint: 'apt / dnf / apk / pacman', managers: ['apt', 'dnf', 'apk', 'pacman'] },
  { id: 'jvm', name: 'Java / JVM', hint: 'maven / gradle', managers: ['maven', 'gradle'] },
  { id: 'rust', name: 'Rust', hint: 'cargo / rustup', managers: ['cargo', 'rustup'] },
  { id: 'infra', name: '容器与模型', hint: 'docker / huggingface', managers: ['docker', 'huggingface'] },
  { id: 'other', name: '其他语言', hint: 'Go / PHP / Ruby / .NET / Flutter', managers: ['go', 'composer', 'gem', 'nuget', 'flutter'] },
  { id: 'macos', name: 'macOS', hint: 'brew', managers: ['brew'] },
];

/** 一个站点在某生态内提供的一条配置入口 */
export interface StationEntry {
  manager: string;
  /** 后端给的展示名，例如「pip (Python)」 */
  managerName: string;
  url: string;
}

/** 一个镜像站（按 origin 聚合）在某生态下的条目 */
export interface Station {
  origin: string;
  /** 展示名：同一站点在多个包管理器下名字可能略有差异，取出现最多的那个 */
  name: string;
  provider?: string;
  entries: StationEntry[];
}

export interface EcosystemGroup {
  id: string;
  name: string;
  hint: string;
  stations: Station[];
  /** 该生态覆盖的包管理器数量 */
  managerCount: number;
}

function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}

/** 同一站点在多个包管理器下的名字取众数：出现次数最多、同票取先出现的 */
function dominantName(entries: { name: string }[]): string {
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(entry.name, (counts.get(entry.name) ?? 0) + 1);
  let best = entries[0]?.name ?? '';
  let bestCount = 0;
  for (const [name, count] of counts) {
    if (count > bestCount) {
      best = name;
      bestCount = count;
    }
  }
  return best;
}

/**
 * 把后端清单聚合成生态分组。
 * 未在 ECOSYSTEMS 里登记的新 manager 会落进末尾的「其他镜像」，不会因为后端新增
 * 一个包管理器就从页面上消失。
 */
export function buildEcosystems(targets: MirrorTarget[]): EcosystemGroup[] {
  const known = new Map<string, EcosystemDef>();
  for (const eco of ECOSYSTEMS) for (const manager of eco.managers) known.set(manager, eco);

  const buckets = new Map<string, { def: EcosystemDef; targets: MirrorTarget[] }>();
  for (const eco of ECOSYSTEMS) buckets.set(eco.id, { def: eco, targets: [] });

  for (const target of targets) {
    const eco = known.get(target.manager);
    const bucket = eco ? buckets.get(eco.id) : undefined;
    if (bucket) {
      bucket.targets.push(target);
      continue;
    }
    const misc = buckets.get('misc') ?? {
      def: { id: 'misc', name: '其他镜像', hint: '未归类的包管理器', managers: [] },
      targets: [],
    };
    buckets.set('misc', misc);
    misc.targets.push(target);
  }

  const groups: EcosystemGroup[] = [];
  for (const { def, targets: list } of buckets.values()) {
    if (list.length === 0) continue;
    const byOrigin = new Map<string, { entries: StationEntry[]; names: { name: string }[]; provider?: string }>();
    for (const target of list) {
      for (const mirror of target.mirrors) {
        const origin = originOf(mirror.url);
        let station = byOrigin.get(origin);
        if (!station) {
          station = { entries: [], names: [] };
          byOrigin.set(origin, station);
        }
        station.entries.push({ manager: target.manager, managerName: target.displayName, url: mirror.url });
        station.names.push({ name: mirror.name });
        if (!station.provider && mirror.provider) station.provider = mirror.provider;
      }
    }
    const stations: Station[] = [...byOrigin].map(([origin, station]) => ({
      origin,
      name: dominantName(station.names),
      provider: station.provider,
      entries: station.entries,
    }));
    groups.push({
      id: def.id,
      name: def.name,
      hint: def.hint,
      stations,
      managerCount: new Set(list.map((target) => target.manager)).size,
    });
  }
  return groups;
}

/** 同一站点内，一条地址可能同时被多个包管理器使用（npmmirror 的 npm/yarn/pnpm/bun 同址） */
export interface UrlGroup {
  url: string;
  managers: string[];
}

/**
 * 把站点内的配置按 URL 合并。
 * npmmirror 的 npm / yarn / pnpm / bun 指向同一个 registry 地址，逐条列出来只是
 * 把同一行复制四遍；合并后「一条地址管哪几个包管理器」反而更清楚。
 */
export function groupEntriesByUrl(entries: StationEntry[]): UrlGroup[] {
  const map = new Map<string, string[]>();
  for (const entry of entries) {
    const managers = map.get(entry.url);
    if (managers) {
      if (!managers.includes(entry.manager)) managers.push(entry.manager);
    } else {
      map.set(entry.url, [entry.manager]);
    }
  }
  return [...map].map(([url, managers]) => ({ url, managers }));
}

/**
 * 按测速结果排序站点：可用的按延迟升序，未测的原序靠后，超时垫底。
 * 只在用户主动测过速之后调用——否则整页会从「后端顺序」跳到「字母序」，
 * 反而不像同一份清单。
 */
export function sortStationsByLatency(
  stations: Station[],
  latencyOf: (station: Station) => 'idle' | 'testing' | number,
): Station[] {
  const rank = (station: Station): number => {
    const state = latencyOf(station);
    if (typeof state === 'number') return state > 0 ? state : 2_000_000;
    return 1_000_000;
  };
  return [...stations]
    .map((station, index) => ({ station, index, rank: rank(station) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((item) => item.station);
}
