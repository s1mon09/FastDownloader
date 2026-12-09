import { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import type { SoftwareEntry } from '../types';
import { CATEGORY_META } from '../../../shared/constants';
import { getCatalog, ApiError } from '../api';
import { readCachedCatalog, writeCachedCatalog } from '../catalogCache';
import { categoryTheme, formatFileSize, formatReleaseDate } from '../utils';
import { formatRelativeTime } from '../recent';
import { getFavorites } from '../favorites';
import type { FavoriteItem } from '../favorites';
import { hasNewerVersion } from '../downloads';
import LoadingQuips from '../components/LoadingQuips';
import LiveUpdateStream from '../components/LiveUpdateStream';
import { ErrorState } from '../components/home/HomeStates';

const PAGE_TITLE = '最近更新 · 软件版本动态 | MIRROR_STATION';

/** 一条动态流的展示模型 */
interface UpdateFeedItem {
  software: SoftwareEntry;
  /** 排序/展示用的时间戳（发行时间优先，缺失时回退同步时间） */
  timestamp: number;
  /** 是否为上游提供的「发行时间」（否则为目录同步时间） */
  isRelease: boolean;
  /** 静态版本由项目目录人工维护，不参与自动同步 */
  isManual: boolean;
  /** 展示用日期文本 */
  dateLabel: string;
  /** 相对时间文本 */
  relativeLabel: string;
  /** 目录自动同步日期文本（人工维护条目为空） */
  syncLabel: string;
}

/** 动态流分页：248 条一次铺开会滚出上万像素，首屏先给一页，其余按需追加 */
const FEED_PAGE_SIZE = 40;

/** 时间档位：按「多久以前」分组比按日历日更贴合「最近更新」的阅读方式 */
const FEED_BUCKETS = ['今天', '昨天', '近 7 天', '近 30 天', '更早', '时间未知'] as const;
type FeedBucket = (typeof FEED_BUCKETS)[number];

function feedBucket(timestamp: number): FeedBucket {
  if (!timestamp) return '时间未知';
  const now = Date.now();
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  const startOfItemDay = new Date(timestamp).setHours(0, 0, 0, 0);
  const days = Math.round((startOfToday - startOfItemDay) / 86_400_000);
  if (days <= 0) return '今天';
  if (days === 1) return '昨天';
  if (days <= 7) return '近 7 天';
  if (days <= 30) return '近 30 天';
  return '更早';
}

/** 由目录条目构建动态流展示模型 */
export function buildFeed(list: SoftwareEntry[]): UpdateFeedItem[] {
  const items: UpdateFeedItem[] = [];
  for (const software of list) {
    if (software.hidden) continue;
    const releaseTs = software.releaseDate ? Date.parse(software.releaseDate) : NaN;
    const syncTs = software.lastSyncedAt ? Date.parse(software.lastSyncedAt) : NaN;
    const isRelease = Number.isFinite(releaseTs);
    const timestamp = isRelease ? releaseTs : Number.isFinite(syncTs) ? syncTs : 0;
    const dateLabel = isRelease
      ? formatReleaseDate(software.releaseDate) ?? ''
      : '';
    const syncLabel = software.lastSyncedAt
      ? formatReleaseDate(software.lastSyncedAt) ?? ''
      : '';
    items.push({
      software,
      timestamp,
      isRelease,
      isManual: software.syncType === 'static',
      dateLabel,
      relativeLabel: timestamp > 0 ? formatRelativeTime(timestamp) : '',
      syncLabel,
    });
  }
  // 发行时间优先：有发行时间的排在前面（按时间倒序）；其余按同步时间倒序，最后按名称稳定排序。
  return items.sort((a, b) => {
    if (a.isRelease !== b.isRelease) return a.isRelease ? -1 : 1;
    if (b.timestamp !== a.timestamp) return b.timestamp - a.timestamp;
    return a.software.name.localeCompare(b.software.name, 'zh-Hans-CN');
  });
}

/**
 * 最近更新 — 全站软件版本动态流
 *
 * 按「上游发行时间」倒序展示全站软件的版本更新：优先使用同步器从上游发布
 * 接口抓取的 releaseDate；未提供发布时间的软件回退到目录同步时间排序，
 * 并在条目上标注时间来源，避免把同步时间误当成发行时间。
 *
 * 数据完全来自前端目录（sessionStorage 缓存 + /api/catalog），不产生任何后端写入。
 */
export default function UpdatesPage() {
  const [items, setItems] = useState<SoftwareEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  /** 已展示条数：筛选变化时回到第一页 */
  const [visibleCount, setVisibleCount] = useState(FEED_PAGE_SIZE);
  /** 是否已有可展示数据（用于区分「首次加载失败」与「后台刷新失败」） */
  const hasDataRef = useRef(false);

  const fetchCatalog = () => {
    // 已有缓存数据时不显示整屏加载，后台静默刷新
    setLoading(!hasDataRef.current);
    setError(null);
    getCatalog()
      .then((data) => {
        hasDataRef.current = data.length > 0;
        setItems(data);
        writeCachedCatalog(data);
      })
      .catch((e: unknown) => {
        // 有可用缓存时忽略后台刷新失败，避免缓存命中却弹出错误
        if (hasDataRef.current) return;
        if (e instanceof ApiError) setError(e.message);
        else if (e instanceof Error) setError(e.message);
        else setError('发生未知错误');
      })
      .finally(() => setLoading(false));
  };

  // 首屏优先使用会话缓存，随后后台刷新
  useEffect(() => {
    const cached = readCachedCatalog();
    if (cached && cached.length > 0) {
      hasDataRef.current = true;
      setItems(cached);
      setLoading(false);
    }
    fetchCatalog();
  }, []);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = PAGE_TITLE;
    return () => {
      document.title = prevTitle;
    };
  }, []);

  const feed = useMemo(() => buildFeed(items), [items]);

  // 收藏数据只保存在本机；不上传账号信息，也不要求登录。
  useEffect(() => {
    const refresh = () => setFavorites(getFavorites());
    refresh();
    window.addEventListener('favorites-change', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('favorites-change', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  // 动态流中实际出现的类别（用于筛选条，避免列出空类别）
  const availableCategories = useMemo(() => {
    const present = new Set<string>(items.map((s) => s.category));
    return CATEGORY_META.filter((c) => c.key && present.has(c.key));
  }, [items]);

  const favoriteMap = useMemo(() => new Map(favorites.map((item) => [item.id, item])), [favorites]);
  const visibleFeed = useMemo(
    () => feed.filter((f) => {
      if (category && f.software.category !== category) return false;
      if (favoritesOnly && !favoriteMap.has(f.software.id)) return false;
      return true;
    }),
    [feed, category, favoritesOnly, favoriteMap],
  );
  const favoriteUpdateCount = useMemo(
    () => favorites.filter((favorite) => {
      const current = items.find((item) => item.id === favorite.id);
      return Boolean(current && favorite.version && hasNewerVersion(favorite.version, current.version));
    }).length,
    [favorites, items],
  );

  // 切换筛选后回到第一页，避免「筛选后仍停在第 200 条」的空列表
  useEffect(() => {
    setVisibleCount(FEED_PAGE_SIZE);
  }, [category, favoritesOnly]);

  /** 已加载的条目按时间档位聚合，组内保持原有排序 */
  const groupedFeed = useMemo(() => {
    const buckets = new Map<FeedBucket, UpdateFeedItem[]>();
    for (const entry of visibleFeed.slice(0, visibleCount)) {
      const bucket = feedBucket(entry.timestamp);
      const list = buckets.get(bucket);
      if (list) list.push(entry);
      else buckets.set(bucket, [entry]);
    }
    return FEED_BUCKETS
      .filter((bucket) => buckets.has(bucket))
      .map((bucket) => ({ bucket, items: buckets.get(bucket)! }));
  }, [visibleFeed, visibleCount]);

  const remaining = Math.max(0, visibleFeed.length - visibleCount);

  // 有明确发行时间的条目数（用于顶部说明）
  const datedCount = useMemo(() => feed.filter((f) => f.isRelease).length, [feed]);

  return (
    <>
      <div className="page-head reveal">
        <h1 className="page-title">
          最近更新
        </h1>
        <p className="page-sub">
          按官方发布时间倒序汇总软件版本；没有官方时间时回退到本站同步时间，人工维护条目会单独标注。
        </p>
      </div>

      <LiveUpdateStream />

      {!loading && !error && (
        <div className="updates-toolbar reveal">
            <div className="updates-count">
              共 <b>{visibleFeed.length}</b> 条动态
              {datedCount > 0 && <span className="updates-count-note">其中 {datedCount} 条含官方发行时间</span>}
              {favoritesOnly && favoriteUpdateCount > 0 && (
                <span className="updates-count-note updates-count-highlight">{favoriteUpdateCount} 个收藏有新版本</span>
              )}
            </div>
            <div className="updates-filters" role="tablist" aria-label="按类别筛选">
            <button
              type="button"
              role="tab"
              aria-selected={category === ''}
              className={`updates-filter${category === '' ? ' active' : ''}`}
              onClick={() => setCategory('')}
            >
              全部
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={favoritesOnly}
              className={`updates-filter updates-filter-favorites${favoritesOnly ? ' active' : ''}`}
              onClick={() => setFavoritesOnly((value) => !value)}
              title={favorites.length > 0 ? '只查看本机收藏的软件更新' : '还没有收藏软件'}
            >
              我的收藏{favorites.length > 0 ? ` · ${favorites.length}` : ''}
            </button>
            {availableCategories.map((c) => (
              <button
                key={c.key}
                type="button"
                role="tab"
                aria-selected={category === c.key}
                className={`updates-filter${category === c.key ? ' active' : ''}`}
                onClick={() => setCategory(c.key)}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="state state-fill">
          <LoadingQuips />
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={fetchCatalog} />
      ) : visibleFeed.length === 0 ? (
        <div className="state">
          <div className="empty-mark">[EMPTY]</div>
          <h3>暂无更新动态</h3>
          <p>当前筛选条件下没有可展示的软件。</p>
        </div>
      ) : (
        <>
          {groupedFeed.map(({ bucket, items: groupItems }) => (
            <section className="updates-group" key={bucket}>
              <h2 className="updates-group-head">
                <span className="updates-group-title">{bucket}</span>
                <span className="updates-group-count">{groupItems.length} 条</span>
              </h2>
              <ol className="updates-feed">
                {groupItems.map((entry) => {
                  const theme = categoryTheme(entry.software.category);
                  const favoriteVersion = favoriteMap.get(entry.software.id)?.version;
                  // 只有目录明显落后于官方发布（超过 2 天）时才提示，避免每条都写「本站同步」
                  const syncBehind = Boolean(
                    entry.isRelease
                    && entry.software.releaseDate
                    && entry.software.lastSyncedAt
                    && Date.parse(entry.software.lastSyncedAt) - Date.parse(entry.software.releaseDate) > 2 * 86_400_000,
                  );
                  const source = entry.isRelease ? '官方发布' : entry.isManual ? '人工维护' : '本站同步';
                  return (
                    <li
                      key={entry.software.id}
                      className="updates-item"
                      style={{
                        ['--cat-color' as string]: theme.color,
                        ['--cat-glow' as string]: theme.glow,
                      }}
                    >
                      <span className="updates-dot" aria-hidden="true" />
                      <Link
                        className="updates-item-body"
                        to={`/software/${encodeURIComponent(entry.software.id)}`}
                      >
                        <div className="updates-item-head">
                          <span className="updates-name">{entry.software.name}</span>
                          <span className="updates-version">v{entry.software.version}</span>
                          {favoriteVersion && hasNewerVersion(favoriteVersion, entry.software.version) && (
                            <span className="updates-new-badge">收藏有新版本</span>
                          )}
                          <span className="updates-source">{source}</span>
                          {entry.relativeLabel && (
                            <span className="updates-relative-head">{entry.relativeLabel}</span>
                          )}
                        </div>
                        <p className="updates-desc">{entry.software.description}</p>
                        <div className="updates-item-foot">
                          <span className="updates-date">
                            {entry.isRelease ? (
                              <time dateTime={entry.software.releaseDate}>{entry.dateLabel}</time>
                            ) : entry.isManual ? (
                              <span>版本由项目目录维护</span>
                            ) : entry.software.lastSyncedAt ? (
                              <time dateTime={entry.software.lastSyncedAt}>{entry.syncLabel}</time>
                            ) : (
                              <span>时间未知</span>
                            )}
                            {syncBehind && <span className="updates-sync">本站目录待同步</span>}
                          </span>
                          <span className="updates-size">{formatFileSize(entry.software.size)}</span>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
          {remaining > 0 && (
            <button
              type="button"
              className="updates-more"
              onClick={() => setVisibleCount((count) => count + FEED_PAGE_SIZE)}
            >
              加载更多<span className="updates-more-count">还有 {remaining} 条</span>
            </button>
          )}
        </>
      )}
    </>
  );
}
