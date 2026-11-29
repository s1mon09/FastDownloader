/**
 * 版本新鲜度证据
 *
 * 回答「这个版本是不是最新」时，单看版本号没有说服力。本模块把目录里
 * 已有的可核实事实整理成一份结构化证据：同步来源、上游可验证地址、
 * 最近核对时间、安装包链接是否带版本号、是否提供官方校验和、最近一次
 * 同步是否失败。AI / 脚本据此可以判断可信度，而不是凭猜测。
 *
 * 纯函数、不发起网络请求：证据全部来自已同步的 catalog 快照。
 */
import type { SoftwareEntry } from './types';
import type { SyncFailureRecord } from './syncState';
import { softwareSlug, resolvePlatformUrl } from '../../shared/constants';

/** 新鲜度：最近核对距今的时间窗口 */
export type FreshnessLevel = 'fresh' | 'aging' | 'stale' | 'unknown';

/** 证据可信度：由命中信号数量推导，用于给 AI 一个直接可用的结论 */
export type EvidenceConfidence = 'high' | 'medium' | 'low';

/** 单条证据信号 */
export interface VersionSignal {
  /** 机器可读的信号名 */
  key: string;
  /** 是否支持「当前版本已是最新」 */
  ok: boolean;
  /** 中文短标签 */
  label: string;
  /** 补充说明（含具体值） */
  detail: string;
}

export interface VersionEvidence {
  id: string;
  slug: string;
  version: string;
  releaseDate: string | null;
  /** 最近一次从上游核对版本的时间（目录同步时间） */
  lastCheckedAt: string | null;
  /** 距最近核对的小时数；缺失或非法为 null */
  ageHours: number | null;
  freshness: FreshnessLevel;
  confidence: EvidenceConfidence;
  source: {
    /** 同步源类型（github-releases / json-api / static …） */
    type: string;
    /** 人类可读的来源描述 */
    description: string;
    /** 可直接打开核对版本的上游地址 */
    url: string | null;
    repo: string | null;
  };
  checksum: {
    provided: boolean;
    platforms: string[];
    /** 校验和来源类型 */
    source: 'release-asset' | 'checksum-file' | 'inline-json' | 'none';
  };
  signals: VersionSignal[];
  /** 最近一次同步失败信息（若有），会显著降低可信度 */
  syncFailure: { count: number; error: string; lastFailAt: string } | null;
  /** 一句话结论，可直接展示或喂给 AI */
  summary: string;
}

/** 同步源类型的中文说明 */
const SOURCE_DESCRIPTIONS: Record<string, string> = {
  'github-releases': 'GitHub Releases（官方发布页）',
  'json-api': '官方 JSON 接口',
  text: '官方页面文本（正则提取版本号）',
  'html-assets': '官方下载页（提取版本号与安装包链接）',
  redirect: '官方最新版下载跳转',
  static: '静态维护（不同步）',
};

/** 新鲜度阈值：同步周期约 25 小时，留出一次失败的余量 */
const FRESH_HOURS = 30;
const AGING_HOURS = 7 * 24;

function parseTime(value: string | undefined | null): number | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : null;
}

function freshnessOf(ageHours: number | null): FreshnessLevel {
  if (ageHours === null) return 'unknown';
  if (ageHours <= FRESH_HOURS) return 'fresh';
  if (ageHours <= AGING_HOURS) return 'aging';
  return 'stale';
}

/** 链接中出现版本号（忽略 v 前缀与大小写），说明安装包确实指向该版本 */
function urlMentionsVersion(url: string | null, version: string): boolean {
  if (!url) return false;
  let decoded = url;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    // 非法转义按原串比较
  }
  const v = version.toLowerCase().replace(/^v/, '');
  if (!v) return false;
  return decoded.toLowerCase().includes(v);
}

/** 上游可核对地址：能直接看到「最新版本号」的页面/接口 */
function sourceUrlOf(entry: SoftwareEntry): string | null {
  const sync = entry.versionSync;
  if (!sync || sync.type === 'static') return entry.homepage || null;
  if (sync.type === 'github-releases' && sync.repo) {
    return `https://github.com/${sync.repo}/releases/latest`;
  }
  return sync.url ?? entry.homepage ?? null;
}

/** 校验和来源类型（依据同步配置推断，用于解释「这个摘要从哪来」） */
function checksumSourceOf(entry: SoftwareEntry): VersionEvidence['checksum']['source'] {
  const sync = entry.versionSync;
  const platforms = Object.entries(entry.checksums ?? {})
    .filter(([, value]) => Boolean(value))
    .map(([platform]) => platform);
  if (platforms.length === 0) return 'none';
  if (sync?.checksum || sync?.checksumMatch) return 'checksum-file';
  if (sync?.checksumJson) return 'inline-json';
  return 'release-asset';
}

/**
 * 构建单个条目的版本证据。
 *
 * @param entry 目录条目（已同步快照）
 * @param failure 该条目最近一次同步失败记录（可选）
 */
export function buildVersionEvidence(
  entry: SoftwareEntry,
  failure?: SyncFailureRecord,
): VersionEvidence {
  const now = Date.now();
  const checkedAt = parseTime(entry.lastSyncedAt);
  const ageHours = checkedAt === null ? null : Math.max(0, (now - checkedAt) / 3_600_000);
  const freshness = freshnessOf(ageHours);

  const syncType = entry.versionSync?.type ?? 'static';
  const checksumSource = checksumSourceOf(entry);
  const checksumPlatforms = Object.entries(entry.checksums ?? {})
    .filter(([, value]) => Boolean(value))
    .map(([platform]) => platform);

  // 至少有平台链接带上了当前版本号，说明安装包链接与版本一致
  const platformUrls = (['windows', 'macos', 'linux'] as const)
    .map((platform) => resolvePlatformUrl(entry, platform))
    .filter(Boolean);
  const versionInLink = platformUrls.some((url) => urlMentionsVersion(url, entry.version));

  const autoSync = syncType !== 'static';
  const freshEnough = ageHours !== null && ageHours <= 48;

  const signals: VersionSignal[] = [
    {
      key: 'auto-sync',
      ok: autoSync,
      label: '自动同步上游',
      detail: autoSync
        ? `同步源：${SOURCE_DESCRIPTIONS[syncType] ?? syncType}`
        : '该条目为人工维护的静态版本，站点不会自动发现上游新版本',
    },
    {
      key: 'checked-recently',
      ok: freshEnough,
      label: '最近已核对',
      detail: ageHours === null
        ? '缺少同步时间，无法判断新鲜度'
        : `最近一次核对在 ${ageHours.toFixed(1)} 小时前`,
    },
    {
      key: 'version-in-link',
      ok: versionInLink,
      label: '安装包链接含版本号',
      detail: versionInLink
        ? '官方安装包地址包含当前版本号，与条目版本一致'
        : '安装包地址不含版本号（可能是固定 latest 链接或未解析到平台链接）',
    },
    {
      key: 'checksum',
      ok: checksumPlatforms.length > 0,
      label: '提供官方校验和',
      detail: checksumPlatforms.length > 0
        ? `已覆盖平台：${checksumPlatforms.join(' / ')}`
        : '官方未提供 SHA-256，需通过官网签名或其他渠道核对',
    },
    {
      key: 'release-date',
      ok: Boolean(entry.releaseDate),
      label: '记录上游发布日期',
      detail: entry.releaseDate
        ? `上游发布日期：${entry.releaseDate}`
        : '上游未提供发布日期',
    },
  ];

  if (failure) {
    signals.push({
      key: 'sync-health',
      ok: false,
      label: '最近同步失败',
      detail: `连续失败 ${failure.count} 次（${failure.lastFailAt}）：${failure.error}`,
    });
  }

  const positive = signals.filter((s) => s.ok).length;
  let confidence: EvidenceConfidence;
  if (failure || !autoSync || freshness === 'stale') {
    confidence = 'low';
  } else if (freshEnough && positive >= 4) {
    confidence = 'high';
  } else {
    confidence = 'medium';
  }

  const sourceType = syncType;
  const parts: string[] = [];
  parts.push(`版本 ${entry.version}`);
  if (ageHours !== null) parts.push(`${ageHours.toFixed(1)} 小时前核对`);
  if (freshness === 'stale') parts.push('数据已过期，建议打开来源页确认');
  if (failure) parts.push('最近同步失败，版本可能滞后');
  parts.push(checksumPlatforms.length > 0 ? '有官方校验和' : '无官方校验和');

  return {
    id: entry.id,
    slug: softwareSlug(entry.id),
    version: entry.version,
    releaseDate: entry.releaseDate ?? null,
    lastCheckedAt: entry.lastSyncedAt ?? null,
    ageHours: ageHours === null ? null : Number(ageHours.toFixed(2)),
    freshness,
    confidence,
    source: {
      type: sourceType,
      description: SOURCE_DESCRIPTIONS[sourceType] ?? sourceType,
      url: sourceUrlOf(entry),
      repo: entry.versionSync?.repo ?? null,
    },
    checksum: {
      provided: checksumPlatforms.length > 0,
      platforms: checksumPlatforms,
      source: checksumSource,
    },
    signals,
    syncFailure: failure
      ? { count: failure.count, error: failure.error, lastFailAt: failure.lastFailAt }
      : null,
    summary: parts.join('；'),
  };
}

/** 供搜索结果使用的精简证据（避免在列表里塞入完整信号） */
export interface CompactVersionEvidence {
  lastCheckedAt: string | null;
  ageHours: number | null;
  freshness: FreshnessLevel;
  confidence: EvidenceConfidence;
  checksum: boolean;
  sourceUrl: string | null;
}

export function compactVersionEvidence(evidence: VersionEvidence): CompactVersionEvidence {
  return {
    lastCheckedAt: evidence.lastCheckedAt,
    ageHours: evidence.ageHours,
    freshness: evidence.freshness,
    confidence: evidence.confidence,
    checksum: evidence.checksum.provided,
    sourceUrl: evidence.source.url,
  };
}
