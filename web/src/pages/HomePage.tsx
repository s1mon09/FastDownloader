import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import type { SoftwareEntry, Platform } from '../types';
import { getCatalog, ApiError, getGlobalStats, getTopRanked } from '../api';
import type { RankedItem } from '../api';
import { resolveInitialPlatform, getSupportedPlatforms, PLATFORM_LABELS_FULL } from '../platform';
import {
  clientSearch,
  getSuggestions,
  highlight,
  getSearchHistory,
  addSearchHistory,
  clearSearchHistory,
} from '../search';
import SoftwareCard from '../components/SoftwareCard';
import Explainer from '../components/Explainer';
import { APP_VERSION } from '../components/Layout';
import { readCachedCatalog, writeCachedCatalog } from '../catalogCache';
import { getRecentViews, clearRecentViews, formatRelativeTime } from '../recent';
import type { RecentItem } from '../recent';
import { getFavorites, clearFavorites } from '../favorites';
import type { FavoriteItem } from '../favorites';
import { getDownloadHistory, clearDownloadHistory } from '../downloads';
import type { DownloadRecord } from '../downloads';
import { CATEGORY_META } from '../../../shared/constants';

/** 排序方式 */
type SortKey = 'default' | 'name' | 'size-asc' | 'size-desc';

/** 可选的排序方式 */
const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'default', label: '默认排序' },
  { key: 'name', label: '名称 A-Z' },
  { key: 'size-asc', label: '体积 小→大' },
  { key: 'size-desc', label: '体积 大→小' },
];

const SORT_STORAGE_KEY = 'ms_sort_pref';

/** 读取持久化的排序偏好 */
function readSortPref(): SortKey {
  try {
    const v = localStorage.getItem(SORT_STORAGE_KEY);
    if (v && SORT_OPTIONS.some((o) => o.key === v)) return v as SortKey;
  } catch {
    /* ignore */
  }
  return 'default';
}

/** 写入排序偏好 */
function writeSortPref(key: SortKey): void {
  try {
    localStorage.setItem(SORT_STORAGE_KEY, key);
  } catch {
    /* ignore */
  }
}

/** 「只看支持本机」筛选偏好存储键 */
const PLATFORM_FILTER_KEY = 'ms_platform_filter';

/** 读取「只看支持本机」偏好 */
function readPlatformFilterPref(): boolean {
  try {
    return localStorage.getItem(PLATFORM_FILTER_KEY) === '1';
  } catch {
    return false;
  }
}

/** 写入「只看支持本机」偏好 */
function writePlatformFilterPref(on: boolean): void {
  try {
    localStorage.setItem(PLATFORM_FILTER_KEY, on ? '1' : '0');
  } catch {
    /* ignore */
  }
}

/** 全局统计类型 */
type GlobalStatsData = {
  totalDownloads: number;
  uniqueSoftware: number;
  lastUpdated: string | null;
};

/** 热门下载排行榜 — 展示下载量 Top 5（仅统计有下载记录的软件） */
function TopRanking({ items }: { items: RankedItem[] }) {
  const ranked = items.filter((r) => r.downloads > 0).slice(0, 5);
  if (ranked.length === 0) return null;

  return (
    <section className="recent-section rank-section reveal" aria-label="热门下载排行">
      <div className="recent-head">
        <span className="recent-title rank-title">{'\u2666'} 热门下载</span>
        <span className="rank-hint">按下载量实时排序</span>
      </div>
      <div className="recent-chips">
        {ranked.map((r, i) => (
          <Link
            key={r.id}
            to={`/software/${encodeURIComponent(r.id)}`}
            className="recent-chip rank-chip"
            title={`${r.name} · ${r.downloads} 次下载`}
          >
            <span className={`rank-badge${i < 3 ? ` rank-${i + 1}` : ''}`} aria-hidden="true">
              {String(i + 1).padStart(2, '0')}
            </span>
            <span className="recent-chip-name">{r.name}</span>
            <span className="recent-chip-time">{r.downloads} 次</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

/** 加载骨架屏 — 品牌感占位 */
function LoadingState() {
  return (
    <div className="skeleton-grid">
      {[0, 1, 2, 3].map((i) => (
        <div className="skeleton-card" key={i} style={{ animationDelay: `${i * 80}ms` }}>
          <div className="skeleton-card-head">
            <span className="sk-dot" />
            <span className="sk-dot" />
            <span className="sk-dot" />
          </div>
          <div className="skeleton-card-body">
            <div className="skeleton-line w-50" />
            <div className="skeleton-line w-30" />
            <div className="skeleton-line w-90" />
            <div className="skeleton-line w-60" />
          </div>
          <div className="skeleton-card-foot" />
        </div>
      ))}
    </div>
  );
}

/** 空结果状态 */
function EmptyState({
  query,
  hint,
  onReset,
}: {
  query: string;
  hint?: string;
  /** 存在筛选条件时提供一键清除入口 */
  onReset?: () => void;
}) {
  return (
    <div className="state">
      <div className="empty-mark">{'\u00d7'}</div>
      <h3>未找到匹配的软件</h3>
      <p>
        {hint
          ? hint
          : query
            ? `没有与 "${query}" 匹配的结果，请尝试其他关键词或清除筛选条件。`
            : '当前筛选条件下暂无软件，请切换类别查看。'}
      </p>
      {onReset && (
        <button className="btn btn-cyan" style={{ marginTop: 18 }} type="button" onClick={onReset}>
          清除全部筛选
        </button>
      )}
    </div>
  );
}

/** 错误状态 */
function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="state error">
      <div className="empty-mark">[!]</div>
      <h3>加载失败</h3>
      <p>{message}</p>
      <button className="btn btn-cyan" style={{ marginTop: 18 }} onClick={onRetry}>
        重新加载
      </button>
    </div>
  );
}

/**
 * 首页：专栏式布局
 *
 * 顶部搜索框（含实时建议、搜索历史、键盘导航）+ Hero 标题区，
 * 主体为左右两栏：左侧专栏导航（按类别分组，可展开软件列表），
 * 右侧软件卡片网格，底部全局统计栏。
 *
 * 性能优化：
 * - allItems 使用 useRef 避免 setState 引发无限请求循环
 * - sessionStorage 缓存全量目录数据（5 分钟 TTL）
 * - 初次加载优先使用缓存，后台静默刷新
 * - SoftwareCard 使用 React.memo 避免不必要重渲染
 */
export default function HomePage() {
  const [items, setItems] = useState<SoftwareEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [category, setCategory] = useState('');
  const [globalStats, setGlobalStats] = useState<GlobalStatsData | null>(null);
  const [topRanked, setTopRanked] = useState<RankedItem[]>([]);

  // allItems 使用 ref 避免将其作为依赖项导致无限循环
  const allItemsRef = useRef<SoftwareEntry[]>([]);
  // 防止初次加载重复请求
  const initialFetchRef = useRef(false);

  // 搜索建议状态
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const suggestionsRef = useRef<HTMLDivElement>(null);

  // 最近浏览记录（监听 recent-views-change 事件实时更新）
  const [recentViews, setRecentViews] = useState<RecentItem[]>([]);
  useEffect(() => {
    const refresh = () => setRecentViews(getRecentViews());
    refresh();
    window.addEventListener('recent-views-change', refresh);
    // 页面重新聚焦时也刷新（用户可能从详情页返回）
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('recent-views-change', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  // 收藏夹（监听 favorites-change 事件实时更新）
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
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

  // 下载历史（监听 downloads-change 事件实时更新）
  const [downloads, setDownloads] = useState<DownloadRecord[]>([]);
  useEffect(() => {
    const refresh = () => setDownloads(getDownloadHistory());
    refresh();
    window.addEventListener('downloads-change', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('downloads-change', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  // 排序方式（持久化到 localStorage）
  const [sortBy, setSortBy] = useState<SortKey>(readSortPref);
  useEffect(() => {
    writeSortPref(sortBy);
  }, [sortBy]);

  // 当前用户系统（优先记住的手动选择，其次自动识别），用于「只看支持本机」筛选与卡片标记
  const [currentPlatform] = useState<Platform>(() => resolveInitialPlatform());
  // 只看支持当前系统的软件（持久化，避免每次进站都要重新开启）
  const [onlyMyPlatform, setOnlyMyPlatform] = useState<boolean>(readPlatformFilterPref);
  useEffect(() => {
    writePlatformFilterPref(onlyMyPlatform);
  }, [onlyMyPlatform]);

  // 搜索输入防抖
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 300);
    return () => clearTimeout(t);
  }, [query]);

  // 获取全局统计与下载排行（页面加载时请求一次）
  useEffect(() => {
    let cancelled = false;
    getGlobalStats()
      .then((data) => {
        if (!cancelled) setGlobalStats(data);
      })
      .catch(() => {});
    getTopRanked()
      .then((data) => {
        if (!cancelled) setTopRanked(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // 搜索建议列表（依赖 query 和 allItemsRef.current，但 ref 不触发重渲染）
  const [suggestionsVersion, setSuggestionsVersion] = useState(0);
  const suggestions = useMemo(() => {
    if (!query.trim() || !allItemsRef.current.length) return [];
    return getSuggestions(allItemsRef.current, query, 6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, suggestionsVersion]);

  /**
   * 获取目录数据（随类别与关键词变化）
   * 关键修复：allItems 不在依赖数组中，避免无限循环
   */
  const fetchCatalog = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const currentAllItems = allItemsRef.current;

    getCatalog({
      category: category || undefined,
      q: debouncedQuery || undefined,
    })
      .then((data) => {
        if (cancelled) return;
        // 缓存全量数据到 ref（仅在不搜索时不筛选时缓存全量）
        if (!debouncedQuery && !category) {
          allItemsRef.current = data;
          writeCachedCatalog(data);
          setSuggestionsVersion((v) => v + 1);
        }
        // 对 API 返回结果再进行客户端 fuzzy 搜索补充
        if (debouncedQuery && currentAllItems.length > data.length) {
          const apiIds = new Set(data.map((d) => d.id));
          const clientResults = clientSearch(currentAllItems, debouncedQuery);
          const extra = clientResults.filter((d) => !apiIds.has(d.id));
          setItems([...data, ...extra]);
        } else {
          setItems(data);
        }
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        // 网络错误时尝试从全量缓存中做客户端搜索
        if (currentAllItems.length > 0 && debouncedQuery) {
          setItems(clientSearch(currentAllItems, debouncedQuery));
          setError(null);
        } else if (currentAllItems.length > 0 && category) {
          setItems(currentAllItems.filter((sw) => sw.category === category));
          setError(null);
        } else if (currentAllItems.length > 0) {
          setItems(currentAllItems);
          setError(null);
        } else if (e instanceof ApiError) {
          setError(e.message);
        } else if (e instanceof Error) {
          setError(e.message);
        } else {
          setError('发生未知错误');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [category, debouncedQuery]);

  // 初次加载：优先从 sessionStorage 缓存恢复，然后后台请求
  useEffect(() => {
    if (initialFetchRef.current) return;
    initialFetchRef.current = true;

    const cached = readCachedCatalog();
    if (cached && cached.length > 0) {
      allItemsRef.current = cached;
      setItems(cached);
      setLoading(false);
      setSuggestionsVersion((v) => v + 1);
      // 后台静默刷新（不显示 loading）
      getCatalog({})
        .then((data) => {
          allItemsRef.current = data;
          writeCachedCatalog(data);
          setItems(data);
          setSuggestionsVersion((v) => v + 1);
        })
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    const cleanup = fetchCatalog();
    return cleanup;
  }, [fetchCatalog]);

  // 全局快捷键：在输入框外按下 "/" 时聚焦搜索框（类似 GitHub / YouTube）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = document.activeElement as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || el?.isContentEditable) return;
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // 搜索框聚焦时加载搜索历史
  const handleSearchFocus = () => {
    setSearchHistory(getSearchHistory());
    setShowSuggestions(true);
  };

  // 搜索框失焦时关闭建议（延迟以允许点击建议项）
  const handleSearchBlur = () => {
    setTimeout(() => {
      setShowSuggestions(false);
      setActiveSuggestion(-1);
    }, 180);
  };

  // 键盘导航：↑↓ 选择建议，Enter 确认，Esc 关闭
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showSuggestions) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const maxIdx = query.trim() ? suggestions.length - 1 : searchHistory.length - 1;
      setActiveSuggestion((prev) => (prev < maxIdx ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const maxIdx = query.trim() ? suggestions.length - 1 : searchHistory.length - 1;
      setActiveSuggestion((prev) => (prev > 0 ? prev - 1 : maxIdx));
    } else if (e.key === 'Enter') {
      if (activeSuggestion >= 0) {
        e.preventDefault();
        if (query.trim() && suggestions[activeSuggestion]) {
          const selected = suggestions[activeSuggestion];
          setQuery(selected.name);
          // 立即触发搜索，跳过 300ms 防抖延迟
          setDebouncedQuery(selected.name);
          addSearchHistory(selected.name);
          setSearchHistory(getSearchHistory());
          setShowSuggestions(false);
          setActiveSuggestion(-1);
        } else if (!query.trim() && searchHistory[activeSuggestion]) {
          const hist = searchHistory[activeSuggestion];
          setQuery(hist);
          setDebouncedQuery(hist);
          addSearchHistory(hist);
          setSearchHistory(getSearchHistory());
          setShowSuggestions(false);
          setActiveSuggestion(-1);
        }
      } else if (query.trim()) {
        // 直接回车搜索：立即同步防抖值，跳过 300ms 延迟
        e.preventDefault();
        setDebouncedQuery(query);
        addSearchHistory(query);
        setSearchHistory(getSearchHistory());
        setShowSuggestions(false);
        setActiveSuggestion(-1);
      }
    } else if (e.key === 'Escape') {
      setShowSuggestions(false);
      setActiveSuggestion(-1);
    }
  };

  // 点击建议项
  const handleSuggestionClick = (name: string) => {
    setQuery(name);
    // 立即触发搜索，跳过 300ms 防抖延迟
    setDebouncedQuery(name);
    addSearchHistory(name);
    setSearchHistory(getSearchHistory());
    setShowSuggestions(false);
    setActiveSuggestion(-1);
    searchInputRef.current?.focus();
  };

  // 清空搜索时清除历史
  const handleClearHistory = () => {
    clearSearchHistory();
    setSearchHistory([]);
  };

  // 显示建议：有输入时显示匹配建议，无输入时显示搜索历史
  const showHistory = showSuggestions && !query.trim() && searchHistory.length > 0;
  const showSuggestionList = showSuggestions && query.trim() && suggestions.length > 0;

  // 左侧栏：按类别组织的软件入口（含一句话说明与计数），文案来自 CATEGORY_META 单一真相源
  const sidebarGroups = useMemo(() => {
    return CATEGORY_META.map((g) => {
      const base = g.key
        ? allItemsRef.current.filter((s) => s.category === g.key)
        : allItemsRef.current;
      // 开启「只看支持本机」时，类别计数同步按平台过滤，避免计数与结果数不一致
      const list = onlyMyPlatform
        ? base.filter((s) => getSupportedPlatforms(s).includes(currentPlatform))
        : base;
      return { ...g, count: list.length };
    }).filter((g) => g.key === '' || g.count > 0);
  }, [suggestionsVersion, onlyMyPlatform, currentPlatform]);

  // 根据排序偏好对结果排序（不修改原数组）
  const sortedItems = useMemo(() => {
    const arr = [...items];
    switch (sortBy) {
      case 'name':
        arr.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
        break;
      case 'size-asc':
        arr.sort((a, b) => (a.size || 0) - (b.size || 0));
        break;
      case 'size-desc':
        arr.sort((a, b) => (b.size || 0) - (a.size || 0));
        break;
      default:
        break;
    }
    // 失效镜像（accumulated 达阈值）稳定置底，避免失效项占据首屏
    return [...arr.filter((s) => !s.unavailable), ...arr.filter((s) => s.unavailable)];
  }, [items, sortBy]);

  // 应用「只看支持本机」筛选（在排序之后，保持排序结果稳定）
  const visibleItems = useMemo(() => {
    if (!onlyMyPlatform) return sortedItems;
    return sortedItems.filter((s) => getSupportedPlatforms(s).includes(currentPlatform));
  }, [sortedItems, onlyMyPlatform, currentPlatform]);

  const activeCategory = CATEGORY_META.find((c) => c.key === category);

  // 搜索建议是否展开（combobox aria-expanded）
  const suggestionsExpanded = showSuggestionList || showHistory;
  // 当前激活选项的 id（用于 aria-activedescendant）
  const activeOptionId =
    activeSuggestion >= 0
      ? showSuggestionList
        ? `sg-opt-${activeSuggestion}`
        : showHistory
          ? `sg-hist-${activeSuggestion}`
          : undefined
      : undefined;

  return (
    <>
      {/* Hero 标题区 + 搜索栏：搜索栏在视觉上位于 Hero 内且居中放大（CSS order 调整视觉顺序） */}
      <div className="hero-block">
      {/* 搜索栏 — 居中醒目，第一眼看到 */}
      <div className="search-wrap search-hero">
          <svg
            className="search-icon"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            ref={searchInputRef}
            className="search-input"
            type="text"
            name="softwareSearch"
            role="combobox"
            aria-label="搜索软件"
            aria-expanded={suggestionsExpanded}
            aria-autocomplete="list"
            aria-controls="sg-listbox"
            aria-activedescendant={activeOptionId}
            placeholder="搜索软件名称、描述或厂商，例如 python / vscode / git ..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveSuggestion(-1);
            }}
            onFocus={handleSearchFocus}
            onBlur={handleSearchBlur}
            onKeyDown={handleSearchKeyDown}
            autoComplete="off"
          />
          {query && (
            <button
              className="search-clear"
              type="button"
              onClick={() => {
                setQuery('');
                searchInputRef.current?.focus();
              }}
              aria-label="清除搜索"
              title="清除"
            >
              {'\u00d7'}
            </button>
          )}

          {!query && (
            <kbd className="search-kbd" aria-hidden="true">
              /
            </kbd>
          )}

          {/* 搜索建议下拉 */}
          {showSuggestionList && (
            <div className="search-suggestions" ref={suggestionsRef} id="sg-listbox" role="listbox" aria-label="搜索建议">
              <div className="suggestions-header">
                <span>匹配结果</span>
                <span className="suggestions-count">{suggestions.length}</span>
              </div>
              {suggestions.map((item, i) => (
                <button
                  key={item.id}
                  id={`sg-opt-${i}`}
                  role="option"
                  aria-selected={activeSuggestion === i}
                  className={`suggestion-item ${activeSuggestion === i ? 'active' : ''}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSuggestionClick(item.name);
                  }}
                  onMouseEnter={() => setActiveSuggestion(i)}
                >
                  <span className="sug-icon" aria-hidden="true">{'\u2192'}</span>
                  <span
                    className="sug-name"
                    dangerouslySetInnerHTML={{ __html: highlight(item.name, query) }}
                  />
                  <span className="sug-cat">{item.category}</span>
                </button>
              ))}
            </div>
          )}

          {/* 搜索历史 */}
          {showHistory && (
            <div className="search-suggestions" id="sg-listbox" role="listbox" aria-label="搜索历史">
              <div className="suggestions-header">
                <span>搜索历史</span>
                <button
                  className="clear-history-btn"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleClearHistory();
                  }}
                >
                  清除
                </button>
              </div>
              {searchHistory.map((h, i) => (
                <button
                  key={i}
                  id={`sg-hist-${i}`}
                  role="option"
                  aria-selected={activeSuggestion === i}
                  className={`suggestion-item ${activeSuggestion === i ? 'active' : ''}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSuggestionClick(h);
                  }}
                  onMouseEnter={() => setActiveSuggestion(i)}
                >
                  <span className="sug-icon" aria-hidden="true">{'\u29c9'}</span>
                  <span className="sug-name">{h}</span>
                </button>
              ))}
            </div>
          )}
      </div>

      {/* 搜索结果计数（屏幕阅读器实时播报） */}
      <div className="sr-only" aria-live="polite" role="status">
        {!loading && !error && items.length > 0
          ? `扫描到 ${items.length} 个结果`
          : !loading && !error && items.length === 0
            ? '未找到匹配结果'
            : ''}
      </div>

      {/* Hero 标题区 */}
      <section className="hero">
        <div className="hero-eyebrow reveal" style={{ animationDelay: '0ms' }}>
          MIRROR_STATION {APP_VERSION}
        </div>
        <h1 className="hero-title reveal" style={{ animationDelay: '90ms' }}>
          镜像下载<span className="accent">加速站</span>
        </h1>
        <p className="hero-sub reveal" style={{ animationDelay: '180ms' }}>
          汇集主流编程语言、浏览器、编辑器与开发工具的国内加速镜像，一键下载，告别龟速。
        </p>
        <div className="reveal" style={{ animationDelay: '220ms', marginBottom: 16 }}>
          <Explainer variant="info" noMargin>
            <b>怎么用？</b>① 搜索或点选软件 → ② 点「立即下载」即可，镜像源会自动挑最快的。
            {' '}<Link to="/guides" className="link-cyan">换源命令</Link> · <Link to="/tools" className="link-cyan">开发者工具箱</Link>
          </Explainer>
        </div>
        <div className="hero-stats reveal" style={{ animationDelay: '270ms' }}>
          <div className="hero-stat">
            <span className="hero-stat-v">
              {globalStats ? globalStats.uniqueSoftware.toLocaleString() : '--'}
            </span>
            <span className="hero-stat-k">软件数量</span>
          </div>
          <span className="hero-stat-sep" />
          <div className="hero-stat">
            <span className="hero-stat-v">
              {globalStats ? globalStats.totalDownloads.toLocaleString() : '--'}
            </span>
            <span className="hero-stat-k">总下载</span>
          </div>
          <span className="hero-stat-sep" />
          <div className="hero-stat">
            <span className="hero-stat-v">5</span>
            <span className="hero-stat-k">镜像源</span>
          </div>
        </div>
      </section>
      </div>

      {/* 热门下载排行（基于服务端统计，无搜索/筛选时展示） */}
      {!query && !category && <TopRanking items={topRanked} />}

      {/* 收藏夹（基于 localStorage，仅本机，用户主动收藏） */}
      {favorites.length > 0 && !query && !category && (
        <section className="recent-section fav-section reveal" aria-label="收藏夹">
          <div className="recent-head">
            <span className="recent-title fav-title">{'\u2605'} 收藏夹</span>
            <button
              type="button"
              className="recent-clear-btn"
              onClick={() => {
                clearFavorites();
                setFavorites([]);
              }}
            >
              清空
            </button>
          </div>
          <div className="recent-chips">
            {favorites.slice(0, 12).map((fv) => (
              <Link
                key={fv.id}
                to={`/software/${encodeURIComponent(fv.id)}`}
                className="recent-chip fav-chip"
                title={`${fv.name} · ${formatRelativeTime(fv.favoritedAt)}`}
              >
                <span className="recent-chip-name">{fv.name}</span>
                <span className="recent-chip-time">{formatRelativeTime(fv.favoritedAt)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 最近浏览记录（基于 localStorage，仅本机） */}
      {recentViews.length > 0 && !query && !category && (
        <section className="recent-section reveal" aria-label="最近浏览">
          <div className="recent-head">
            <span className="recent-title">{'\u23f1'} 最近浏览</span>
            <button
              type="button"
              className="recent-clear-btn"
              onClick={() => {
                clearRecentViews();
                setRecentViews([]);
              }}
            >
              清空
            </button>
          </div>
          <div className="recent-chips">
            {recentViews.slice(0, 8).map((rv) => (
              <Link
                key={rv.id}
                to={`/software/${encodeURIComponent(rv.id)}`}
                className="recent-chip"
                title={`${rv.name} · ${formatRelativeTime(rv.visitedAt)}`}
              >
                <span className="recent-chip-name">{rv.name}</span>
                <span className="recent-chip-time">{formatRelativeTime(rv.visitedAt)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 我的下载（基于 localStorage，仅本机） */}
      {downloads.length > 0 && !query && !category && (
        <section className="recent-section dl-hist-section reveal" aria-label="我的下载">
          <div className="recent-head">
            <span className="recent-title dl-hist-title">{'\u2913'} 我的下载</span>
            <button
              type="button"
              className="recent-clear-btn"
              onClick={() => {
                clearDownloadHistory();
                setDownloads([]);
              }}
            >
              清空
            </button>
          </div>
          <div className="recent-chips">
            {downloads.slice(0, 8).map((d) => (
              <Link
                key={`${d.id}-${d.platform}`}
                to={`/software/${encodeURIComponent(d.id)}`}
                className="recent-chip dl-hist-chip"
                title={`${d.name} v${d.version} · ${d.platform} · ${d.source}`}
              >
                <span className="recent-chip-name">{d.name}</span>
                <span className="recent-chip-time">
                  {d.platform} · {formatRelativeTime(d.downloadedAt)}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 两栏布局：左侧分类侧栏 + 右侧结果区 */}
      <div className="home-layout reveal">
        <aside className="home-sidebar" aria-label="软件类别">
          <nav className="cat-nav">
            {sidebarGroups.map((g) => {
              const active = category === g.key;
              return (
                <button
                  key={g.key || 'all'}
                  type="button"
                  className={`cat-nav-item${active ? ' active' : ''}`}
                  onClick={() => setCategory(g.key)}
                  aria-pressed={active}
                  title={g.desc || g.label}
                >
                  <span className="cat-nav-head">
                    <span className="cat-nav-label">{g.label}</span>
                    <span className="cat-nav-count">{g.count}</span>
                  </span>
                  {g.desc && <span className="cat-nav-desc">{g.desc}</span>}
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="home-main">
          {/* 结果条：计数 + 本机平台筛选 + 排序 */}
          {!loading && !error && (
            <div className="results-bar">
              <div className="results-count">
                <span>
                  扫描到 <b style={{ color: 'var(--neon-cyan)' }}>{visibleItems.length}</b> 个结果
                </span>
                {onlyMyPlatform && items.length !== visibleItems.length && (
                  <span className="filtered-note">
                    已隐藏 {items.length - visibleItems.length} 个不支持 {PLATFORM_LABELS_FULL[currentPlatform]} 的软件
                  </span>
                )}
                {activeCategory && activeCategory.key && (
                  <span className="results-tag">{activeCategory.label}</span>
                )}
                {debouncedQuery && (
                  <span className="results-tag">关键词: {debouncedQuery}</span>
                )}
              </div>
              <div className="results-controls">
                <button
                  type="button"
                  className={`platform-filter-toggle${onlyMyPlatform ? ' active' : ''}`}
                  aria-pressed={onlyMyPlatform}
                  onClick={() => setOnlyMyPlatform((v) => !v)}
                  title={`只显示支持 ${PLATFORM_LABELS_FULL[currentPlatform]} 的软件`}
                >
                  <span className="pft-dot" aria-hidden="true" />
                  只看支持本机（{PLATFORM_LABELS_FULL[currentPlatform]}）
                </button>
                {items.length > 1 && (
                  <label className="sort-control">
                    <span className="sort-label">排序</span>
                    <select
                      className="sort-select"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortKey)}
                      aria-label="结果排序方式"
                    >
                      {SORT_OPTIONS.map((o) => (
                        <option key={o.key} value={o.key}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </div>
          )}

      {/* 内容区 — 软件卡片网格 */}
          {loading ? (
            <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchCatalog} />
      ) : visibleItems.length === 0 ? (
        <EmptyState
          query={debouncedQuery}
          hint={
            onlyMyPlatform && items.length > 0
              ? `已过滤掉不支持 ${PLATFORM_LABELS_FULL[currentPlatform]} 的软件，可关闭「只看支持本机」查看全部。`
              : undefined
          }
          onReset={
            query || category || onlyMyPlatform
              ? () => {
                  setQuery('');
                  setDebouncedQuery('');
                  setCategory('');
                  setOnlyMyPlatform(false);
                }
              : undefined
          }
        />
      ) : (
        <div className="grid">
          {visibleItems.map((sw, i) => (
            <div
              key={sw.id}
              className="reveal"
              style={{ animationDelay: `${Math.min(i * 40, 600)}ms` }}
            >
              <SoftwareCard
                software={sw}
                highlightQuery={debouncedQuery}
                currentPlatform={currentPlatform}
              />
            </div>
          ))}
        </div>
          )}
        </div>
      </div>

      {/* 全局统计栏 */}
      {globalStats && (
        <section className="stats-bar reveal" style={{ animationDelay: '120ms' }}>
          <div className="stats-item">
            <span className="stats-k">总下载次数</span>
            <span className="stats-v">
              {globalStats.totalDownloads.toLocaleString()}
            </span>
          </div>
          <div className="stats-sep" />
          <div className="stats-item">
            <span className="stats-k">软件数量</span>
            <span className="stats-v">{globalStats.uniqueSoftware}</span>
          </div>
          <div className="stats-sep" />
          <div className="stats-item">
            <span className="stats-k">最后更新</span>
            <span className="stats-v stats-v-sm">
              {globalStats.lastUpdated
                ? new Date(globalStats.lastUpdated).toLocaleString('zh-CN')
                : '--'}
            </span>
          </div>
        </section>
      )}
    </>
  );
}
