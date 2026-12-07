import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import type { SoftwareEntry, Platform } from '../types';
import { CATEGORY_LABELS } from '../types';
import { getCatalog, ApiError, getGlobalStats, getTopRanked, aiSearch } from '../api';
import type { RankedItem, AiSearchResponse } from '../api';
import {
  clearPlatformPref,
  detectPlatform,
  getSupportedPlatforms,
  PLATFORM_LABELS_FULL,
  readPlatformPref,
  rememberPlatform,
  resolveInitialPlatform,
} from '../platform';
import type { PlatformDetectionSource } from '../platform';
import {
  architectureLabel,
  clearArchitecturePref,
  DEVICE_PROFILE_CHANGE_EVENT,
  readArchitecturePref,
  rememberArchitecture,
  supportsDeviceArchitecture,
} from '../architecture';
import type { DeviceArchitecture } from '../architecture';
import { detectBrowserDeviceProfile } from '../deviceDetection';
import { ErrorState, EmptyState, LoadingState, TopRanking } from '../components/home/HomeStates';
import HomeCategorySidebar from '../components/home/HomeCategorySidebar';
import HomeCategoryShortcuts from '../components/home/HomeCategoryShortcuts';
import { CategoryIcon, PlatformIcon } from '../components/icons';
import HomePersonalActivity from '../components/home/HomePersonalActivity';
import HomeQuickActions from '../components/home/HomeQuickActions';
import DeviceProfilePanel, { type ArchitectureDetectionSource } from '../components/home/DeviceProfilePanel';
import {
  clientSearch,
  getSuggestions,
  findSimilarSoftware,
  highlight,
  getSearchHistory,
  addSearchHistory,
  clearSearchHistory,
} from '../search';
import SoftwareCard from '../components/SoftwareCard';
const BatchDownloadQueue = lazy(() => import('../components/BatchDownloadQueue'));
// 运行状态在首屏之外：拆成独立 chunk，并在接近视口时才挂载与请求
const StatusDashboard = lazy(() => import('../components/StatusDashboard'));
import SyncAlertBar from '../components/SyncAlertBar';
import { APP_VERSION } from '../components/Layout';
import { readCachedCatalog, writeCachedCatalog } from '../catalogCache';
import { getRecentViews, clearRecentViews } from '../recent';
import type { RecentItem } from '../recent';
import { getFavorites, clearFavorites, updateFavoriteVersion } from '../favorites';
import type { FavoriteItem } from '../favorites';
import { getDownloadHistory, clearDownloadHistory } from '../downloads';
import type { DownloadRecord } from '../downloads';
import { CATEGORY_META, CATEGORY_SEARCH_LABELS } from '../../../shared/constants';
import {
  readPlatformFilterPref,
  readSortPref,
  readVerifiedFilterPref,
  SORT_OPTIONS,
  writePlatformFilterPref,
  writeVerifiedFilterPref,
  writeSortPref,
} from './home/preferences';
import type { SortKey } from './home/preferences';

/** 全局统计类型 */
type GlobalStatsData = {
  totalDownloads: number;
  uniqueSoftware: number;
  lastUpdated: string | null;
};

/**
 * 首页默认标题（与 index.html 预渲染的 <title> 保持一致）。
 * 搜索/分类清空后据此恢复，避免标题被上一次的动态值残留。
 */
const HOME_DEFAULT_TITLE = '镜像下载加速平台 | 国内镜像一键加速下载';

/** 首页卡片每批渲染数量：首屏只挂载这一批，避免一次性创建上百个卡片组件 */
const CARD_BATCH = 24;
/** 移动端单列布局可视卡片更少，减小首批与每次追加的数量以降低首屏 DOM 与渲染成本 */
const MOBILE_CARD_BATCH = 8;

function initialCardBatch(): number {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return CARD_BATCH;
  return window.matchMedia('(max-width: 680px)').matches ? MOBILE_CARD_BATCH : CARD_BATCH;
}

/**
 * 首页热门搜索：覆盖最常见的中英文软件名与用途词。
 * 搜索框为空时展示，让「不知道该搜什么」的用户一键进入结果页。
 */
const POPULAR_SEARCHES = [
  'python',
  'vscode',
  'chrome',
  '微信',
  '解压',
  '数据库',
  '虚拟机',
  '流程图',
  '办公',
  '下载器',
  '电子书',
  '播放器',
];

/**
 * 读取 URL 上的搜索参数：?q=（来自搜索引擎站内搜索框 / 分享链接）、
 * ?category=（来自详情页面包屑）。使直达链接一进站即进入对应筛选结果。
 */
function readHomeParams(): { q: string; category: string } {
  if (typeof window === 'undefined') return { q: '', category: '' };
  const params = new URLSearchParams(window.location.search);
  const q = params.get('q') ?? '';
  const rawCategory = params.get('category') ?? '';
  const category = CATEGORY_META.some((c) => c.key === rawCategory) ? rawCategory : '';
  return { q, category };
}

function formatBrowserSummary(profile: {
  browserName: string;
  browserVersion: string | null;
  detectionMode: 'client-hints' | 'legacy-ua';
  confidence: 'high' | 'medium' | 'low';
}): string {
  const confidence = profile.confidence === 'high' ? '高可信' : profile.confidence === 'medium' ? '标准识别' : '兼容模式';
  const version = profile.browserVersion ? ` v${profile.browserVersion.split('.').slice(0, 2).join('.')}` : '';
  const mode = profile.detectionMode === 'client-hints' ? '系统提示' : 'UA 兼容';
  return `${profile.browserName}${version} · ${confidence} · ${mode}`;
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
  const navigate = useNavigate();
  const [initialCatalog] = useState(readCachedCatalog);
  const [items, setItems] = useState<SoftwareEntry[]>(() => initialCatalog ?? []);
  const [loading, setLoading] = useState(() => !initialCatalog);
  const [error, setError] = useState<string | null>(null);
  // 首次进入时从 URL 读取搜索条件，跳转到详情页再返回也能原样恢复
  const [initialParams] = useState(readHomeParams);
  const [query, setQuery] = useState(initialParams.q);
  const [debouncedQuery, setDebouncedQuery] = useState(initialParams.q);
  const [category, setCategory] = useState(initialParams.category);
  const [globalStats, setGlobalStats] = useState<GlobalStatsData | null>(null);
  const [topRanked, setTopRanked] = useState<RankedItem[]>([]);

  // allItems 使用 ref 避免将其作为依赖项导致无限循环
  const allItemsRef = useRef<SoftwareEntry[]>(initialCatalog ?? []);
  // 缓存首屏的首次全量 API 刷新静默进行；由 fetchCatalog 统一管理取消和筛选竞态。
  const cachedInitialRefreshRef = useRef(Boolean(initialCatalog));

  // 搜索建议状态
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const suggestionsRef = useRef<HTMLDivElement>(null);
  const catalogHeadingRef = useRef<HTMLHeadingElement>(null);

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

  // 当前目录「软件 id → 最新版本号」映射，供收藏夹判断是否有新版本
  const catalogVersions = useMemo(() => {
    const map: Record<string, string> = {};
    for (const sw of items) {
      if (sw.version) map[sw.id] = sw.version;
    }
    return map;
  }, [items]);

  // 旧版收藏数据未记录版本号：目录加载后补记一次当前版本作为基线，
  // 使此后版本升级能被「有新版本」徽标识别（仅写 localStorage，不涉及后端 KV）。
  useEffect(() => {
    if (favorites.length === 0 || items.length === 0) return;
    for (const favorite of favorites) {
      const current = catalogVersions[favorite.id];
      if (current && !favorite.version) updateFavoriteVersion(favorite.id, current);
    }
  }, [favorites, catalogVersions, items.length]);

  // 排序方式（持久化到 localStorage）
  const [sortBy, setSortBy] = useState<SortKey>(readSortPref);
  useEffect(() => {
    writeSortPref(sortBy);
  }, [sortBy]);

  // 批量下载：选择模式、已勾选软件 id、提交后的队列快照
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchItems, setBatchItems] = useState<SoftwareEntry[]>([]);
  const [batchOpen, setBatchOpen] = useState(false);

  const handleToggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  // 退出批量选择时清空已选，避免下次进入残留旧勾选
  const handleToggleSelectMode = () => {
    if (selectMode) setSelectedIds([]);
    setSelectMode(!selectMode);
  };

  const handleDiscoverSoftware = useCallback(() => {
    const candidates = allItemsRef.current.filter((software) => !software.unavailable);
    if (candidates.length === 0) return;
    const software = candidates[Math.floor(Math.random() * candidates.length)];
    navigate(`/software/${encodeURIComponent(software.id)}`);
  }, [navigate]);

  // 当前设备档案。未知值仅作内部占位，不会被 UI 当作已确认的 Windows/x64。
  const [currentPlatform, setCurrentPlatform] = useState<Platform>(() => resolveInitialPlatform());
  const [currentArchitecture, setCurrentArchitecture] = useState<DeviceArchitecture>(
    () => readArchitecturePref() ?? 'x64',
  );
  const [platformSource, setPlatformSource] = useState<PlatformDetectionSource>(() => {
    if (readPlatformPref()) return 'manual';
    const detection = detectPlatform();
    return detection.unsupported ? 'unsupported' : detection.detected ? 'detected' : 'unknown';
  });
  const [architectureSource, setArchitectureSource] = useState<ArchitectureDetectionSource>(
    () => readArchitecturePref() ? 'manual' : 'unknown',
  );
  const [deviceDetectionRunning, setDeviceDetectionRunning] = useState(false);
  const [devicePanelOpen, setDevicePanelOpen] = useState(false);
  const [browserSummary, setBrowserSummary] = useState('兼容浏览器 · 等待识别');
  const deviceDetectionRunRef = useRef(0);
  const currentPlatformKnown = platformSource === 'detected' || platformSource === 'manual';
  const currentArchitectureKnown = architectureSource !== 'unknown';
  useEffect(() => {
    let cancelled = false;
    const runId = ++deviceDetectionRunRef.current;
    detectBrowserDeviceProfile().then((profile) => {
      if (cancelled || runId !== deviceDetectionRunRef.current) return;
      setBrowserSummary(formatBrowserSummary(profile));
      if (!readPlatformPref()) {
        const fallback = detectPlatform();
        setCurrentPlatform(profile.platform ?? fallback.platform);
        setPlatformSource(
          profile.platform
            ? 'detected'
            : profile.unsupportedMobile || fallback.unsupported
              ? 'unsupported'
              : fallback.detected ? 'detected' : 'unknown',
        );
      }
      if (!readArchitecturePref()) {
        if (profile.architecture) {
          setCurrentArchitecture(profile.architecture);
          setArchitectureSource('detected');
        } else {
          setArchitectureSource('unknown');
        }
      }
    }).catch(() => {
      // 自动识别失败时保留未知状态；用户仍可手动选择。
    });
    return () => {
      cancelled = true;
      if (deviceDetectionRunRef.current === runId) deviceDetectionRunRef.current += 1;
    };
  }, []);
  useEffect(() => {
    const syncDeviceProfile = () => {
      deviceDetectionRunRef.current += 1;
      setDeviceDetectionRunning(false);
      const platform = readPlatformPref();
      if (platform) {
        setCurrentPlatform(platform);
        setPlatformSource('manual');
      }
      const architecture = readArchitecturePref();
      if (architecture) {
        setCurrentArchitecture(architecture);
        setArchitectureSource('manual');
      }
    };
    window.addEventListener(DEVICE_PROFILE_CHANGE_EVENT, syncDeviceProfile);
    return () => window.removeEventListener(DEVICE_PROFILE_CHANGE_EVENT, syncDeviceProfile);
  }, []);
  const handlePlatformChange = (platform: Platform) => {
    deviceDetectionRunRef.current += 1;
    setDeviceDetectionRunning(false);
    setCurrentPlatform(platform);
    setPlatformSource('manual');
    rememberPlatform(platform);
  };
  const handleArchitectureChange = (architecture: DeviceArchitecture) => {
    deviceDetectionRunRef.current += 1;
    setDeviceDetectionRunning(false);
    setCurrentArchitecture(architecture);
    setArchitectureSource('manual');
    rememberArchitecture(architecture);
  };
  const handleRedetectDevice = async () => {
    clearPlatformPref();
    clearArchitecturePref();
    const runId = ++deviceDetectionRunRef.current;
    setDeviceDetectionRunning(true);
    setCurrentArchitecture('x64');
    setArchitectureSource('unknown');
    const immediate = detectPlatform();
    setCurrentPlatform(immediate.platform);
    setPlatformSource(immediate.unsupported ? 'unsupported' : immediate.detected ? 'detected' : 'unknown');
    try {
      const profile = await detectBrowserDeviceProfile();
      if (runId !== deviceDetectionRunRef.current) return;
      setBrowserSummary(formatBrowserSummary(profile));
      const fallback = detectPlatform();
      setCurrentPlatform(profile.platform ?? fallback.platform);
      setPlatformSource(
        profile.platform
          ? 'detected'
          : profile.unsupportedMobile || fallback.unsupported
            ? 'unsupported'
            : fallback.detected ? 'detected' : 'unknown',
      );
      if (profile.architecture) {
        setCurrentArchitecture(profile.architecture);
        setArchitectureSource('detected');
      } else {
        setArchitectureSource('unknown');
      }
    } catch {
      setArchitectureSource('unknown');
    } finally {
      if (runId === deviceDetectionRunRef.current) setDeviceDetectionRunning(false);
    }
  };

  // 只看支持当前系统与芯片的软件（本机偏好持久化）
  const [onlyMyPlatform, setOnlyMyPlatform] = useState<boolean>(readPlatformFilterPref);
  useEffect(() => {
    writePlatformFilterPref(onlyMyPlatform);
  }, [onlyMyPlatform]);

  // 可信下载筛选：只展示目录已提供官方 SHA-256 的软件
  const [onlyVerified, setOnlyVerified] = useState<boolean>(readVerifiedFilterPref);
  useEffect(() => {
    writeVerifiedFilterPref(onlyVerified);
  }, [onlyVerified]);

  // 搜索输入防抖
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 300);
    return () => clearTimeout(t);
  }, [query]);

  // 把生效的搜索词与分类同步回 URL，便于分享、刷新保留与前进/后退恢复。
  // 用 debouncedQuery 避免逐键刷写；replaceState 不新增历史记录，并保留 ?lang= 等其它参数。
  useEffect(() => {
    const url = new URL(window.location.href);
    const q = debouncedQuery.trim();
    if (q) url.searchParams.set('q', q);
    else url.searchParams.delete('q');
    if (category) url.searchParams.set('category', category);
    else url.searchParams.delete('category');
    const search = url.searchParams.toString();
    const next = `${url.pathname}${search ? `?${search}` : ''}${url.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== current) window.history.replaceState(null, '', next);
  }, [debouncedQuery, category]);

  // 搜索/分类生效时更新标签页标题，让从搜索或分享链接进入的用户一眼确认当前语境；
  // 清空后恢复默认标题（与 index.html 预渲染的 <title> 一致）。
  useEffect(() => {
    const q = debouncedQuery.trim();
    // 仅在有实际分类（key 非空）时替换标题，「全部软件」对应 key='' 需保留默认标题
    const activeCat = category ? CATEGORY_META.find((c) => c.key === category) : undefined;
    document.title = q
      ? `${q} · 搜索结果 | MIRROR_STATION`
      : activeCat
        ? `${activeCat.label} · 软件下载 | MIRROR_STATION`
        : HOME_DEFAULT_TITLE;
  }, [debouncedQuery, category]);

  // 统计与排行不是首屏关键内容，等浏览器空闲后再请求，避免与目录争夺带宽。
  useEffect(() => {
    let cancelled = false;
    let idleId: number | undefined;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const loadSecondary = () => {
      if (cancelled) return;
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
    };
    if ('requestIdleCallback' in window) {
      idleId = window.requestIdleCallback(loadSecondary, { timeout: 1200 });
    } else {
      timeoutId = setTimeout(loadSecondary, 0);
    }
    return () => {
      cancelled = true;
      if (idleId !== undefined) window.cancelIdleCallback(idleId);
      if (timeoutId !== undefined) clearTimeout(timeoutId);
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
   * 分类快捷入口：用户输入「办公」「浏览器」「数据库」这类类别词时，
   * 在建议浮层顶部给出对应分类页入口，像搜索引擎的「分类导航」一样直达。
   */
  const matchedCategories = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return CATEGORY_META.filter((item) => {
      if (!item.key) return false;
      const searchLabels = CATEGORY_SEARCH_LABELS[item.key] ?? '';
      return (
        item.label.toLowerCase().includes(q) ||
        item.key.includes(q) ||
        searchLabels.toLowerCase().includes(q)
      );
    }).slice(0, 3);
  }, [query]);

  /**
   * 获取目录数据（随类别与关键词变化）
   * 关键修复：allItems 不在依赖数组中，避免无限循环
   */
  const fetchCatalog = useCallback(() => {
    let cancelled = false;
    const quietCachedRefresh = cachedInitialRefreshRef.current && !category && !debouncedQuery;
    const hasFullCatalog = allItemsRef.current.length > 0;
    const filtered = Boolean(category || debouncedQuery);

    // 全量目录已在内存里时，分类与搜索全部本地完成：
    // - 避免每次输入（防抖后）都发起一次 /api/catalog 请求；
    // - 结果立即可见，不再出现「输入→转圈→出结果」的闪烁。
    // 服务端与客户端共用 shared/search 的打分规则，筛选结果与接口一致；
    // 最新目录仍会在首次进入或清空筛选时由全量请求刷新。
    if (filtered && hasFullCatalog) {
      cachedInitialRefreshRef.current = false;
      setLoading(false);
      setError(null);
      const pool = category
        ? allItemsRef.current.filter((item) => item.category === category)
        : allItemsRef.current;
      setItems(debouncedQuery ? clientSearch(pool, debouncedQuery) : pool);
      return () => {};
    }

    if (!quietCachedRefresh) {
      if (category || debouncedQuery) cachedInitialRefreshRef.current = false;
      setLoading(true);
    }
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
        // 搜索结果统一按 shared/search 的字段权重排序：
        // 本地已有全量目录时以客户端排序为准（与后端同一套权重，顺序一致），
        // 仅把本地目录里没有、而 API 额外返回的条目补在末尾。
        // 注意：客户端补搜要沿用当前分类过滤，避免混入分类外的条目。
        if (debouncedQuery && currentAllItems.length > 0) {
          const pool = category
            ? currentAllItems.filter((d) => d.category === category)
            : currentAllItems;
          const ranked = clientSearch(pool, debouncedQuery);
          const rankedIds = new Set(ranked.map((d) => d.id));
          const apiOnly = data.filter((d) => !rankedIds.has(d.id));
          setItems([...ranked, ...apiOnly]);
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
        if (!cancelled) {
          setLoading(false);
          if (quietCachedRefresh) cachedInitialRefreshRef.current = false;
        }
      });
    return () => {
      cancelled = true;
    };
  }, [category, debouncedQuery]);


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

  /**
   * 明确提交搜索后把结果区带入视口。
   * 搜索框在首屏顶部，结果列表在设备/快捷操作之后；不滚动的话按回车后画面几乎无变化，
   * 用户会以为搜索没生效。聚焦结果标题也让键盘与读屏用户直接落到结果语境。
   */
  const revealSearchResults = () => {
    const heading = catalogHeadingRef.current;
    if (!heading) return;
    const reduceMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  };

  // 键盘导航：↑↓ 选择建议，Enter 确认，Esc 关闭
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showSuggestions) {
      // Esc 关闭建议后仍可用回车提交当前关键词，避免输入框里有词却无响应
      if (e.key === 'Enter' && query.trim()) {
        e.preventDefault();
        setDebouncedQuery(query);
        addSearchHistory(query);
        setSearchHistory(getSearchHistory());
        revealSearchResults();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const length = query.trim() ? suggestions.length : searchHistory.length;
      if (length === 0) return;
      setActiveSuggestion((prev) => (prev < length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const length = query.trim() ? suggestions.length : searchHistory.length;
      if (length === 0) return;
      setActiveSuggestion((prev) => (prev > 0 ? prev - 1 : length - 1));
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
          revealSearchResults();
        } else if (!query.trim() && searchHistory[activeSuggestion]) {
          const hist = searchHistory[activeSuggestion];
          setQuery(hist);
          setDebouncedQuery(hist);
          addSearchHistory(hist);
          setSearchHistory(getSearchHistory());
          setShowSuggestions(false);
          setActiveSuggestion(-1);
          revealSearchResults();
        }
      } else if (query.trim()) {
        // 直接回车搜索：立即同步防抖值，跳过 300ms 延迟
        e.preventDefault();
        setDebouncedQuery(query);
        addSearchHistory(query);
        setSearchHistory(getSearchHistory());
        setShowSuggestions(false);
        setActiveSuggestion(-1);
        revealSearchResults();
      }
    } else if (e.key === 'Escape') {
      setShowSuggestions(false);
      setActiveSuggestion(-1);
    }
  };

  /** 点击分类快捷入口：直接进入分类落地页，关闭浮层并清空键盘选中态 */
  const handleCategorySuggestion = (key: string) => {
    setShowSuggestions(false);
    setActiveSuggestion(-1);
    navigate(`/category/${key}`);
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
    revealSearchResults();
  };

  // 热门搜索：直接填入关键词并立即检索，不打开建议浮层（结果列表本身就是反馈）
  const handlePopularSearch = (term: string) => {
    setQuery(term);
    setDebouncedQuery(term);
    addSearchHistory(term);
    setSearchHistory(getSearchHistory());
    setShowSuggestions(false);
    setActiveSuggestion(-1);
    revealSearchResults();
  };

  // 清空搜索时清除历史
  const handleClearHistory = () => {
    clearSearchHistory();
    setSearchHistory([]);
  };

  // 显示建议：有输入时显示匹配建议，无输入时显示搜索历史
  const showHistory = showSuggestions && !query.trim() && searchHistory.length > 0;
  const showSuggestionList =
    showSuggestions && Boolean(query.trim()) && (suggestions.length > 0 || matchedCategories.length > 0);
  // 有输入但没有任何建议时给出明确反馈，避免输入后下拉框直接消失、用户以为输入无效
  const showNoSuggestionHint =
    showSuggestions && Boolean(query.trim()) && suggestions.length === 0 && matchedCategories.length === 0;

  // 左侧栏：按类别组织的软件入口（含一句话说明与计数），文案来自 CATEGORY_META 单一真相源
  const sidebarGroups = useMemo(() => {
    return CATEGORY_META.map((g) => {
      const base = g.key
        ? allItemsRef.current.filter((s) => s.category === g.key)
        : allItemsRef.current;
      // 芯片尚未识别时只按系统过滤，不用 x64 默认显示成已确认的架构结果
      const list = onlyMyPlatform && currentPlatformKnown
        ? base.filter(
            (s) => getSupportedPlatforms(s).includes(currentPlatform)
              && supportsDeviceArchitecture(s, currentPlatform, currentArchitectureKnown ? currentArchitecture : null),
          )
        : base;
      return { ...g, count: list.length };
    }).filter((g) => g.key === '' || g.count > 0);
  }, [suggestionsVersion, onlyMyPlatform, currentPlatformKnown, currentPlatform, currentArchitecture, currentArchitectureKnown]);

  // 根据排序偏好对结果排序（不修改原数组）
  const sortedItems = useMemo(() => {
    const arr = [...items];
    switch (sortBy) {
      case 'name':
        arr.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
        break;
      case 'updated':
        arr.sort((a, b) => (Date.parse(b.lastSyncedAt ?? '') || 0) - (Date.parse(a.lastSyncedAt ?? '') || 0));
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
    return sortedItems.filter((s) => {
      if (onlyMyPlatform && currentPlatformKnown && (
        !getSupportedPlatforms(s).includes(currentPlatform)
        || !supportsDeviceArchitecture(s, currentPlatform, currentArchitectureKnown ? currentArchitecture : null)
      )) return false;
      if (onlyVerified && !Boolean(s.sha256 || Object.values(s.checksums ?? {}).some(Boolean))) return false;
      return true;
    });
  }, [sortedItems, onlyMyPlatform, onlyVerified, currentPlatformKnown, currentPlatform, currentArchitecture, currentArchitectureKnown]);

  const activeCategory = CATEGORY_META.find((c) => c.key === category);

  /**
   * 首页分批渲染：一次性挂载上百张 SoftwareCard（每张都注册收藏/下载监听）
   * 会带来明显的首屏脚本与布局开销。首屏只渲染首批（移动端更少），
   * 其余由「加载更多」按批追加；筛选或排序变化后回到首批。
   */
  const [cardBatch] = useState(initialCardBatch);
  const [renderLimit, setRenderLimit] = useState(cardBatch);
  const renderedItems = useMemo(
    () => visibleItems.slice(0, renderLimit),
    [visibleItems, renderLimit],
  );
  const hasMoreCards = renderedItems.length < visibleItems.length;

  // 滚动到列表底部自动加载下一批：哨兵进入视口时追加，
  // 离屏后重新上膛，避免一次把剩余卡片全部加载完。
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const autoLoadArmedRef = useRef(true);

  useEffect(() => {
    setRenderLimit(cardBatch);
    autoLoadArmedRef.current = true;
  }, [debouncedQuery, category, sortBy, onlyMyPlatform, onlyVerified, cardBatch]);

  useEffect(() => {
    if (!hasMoreCards) return;
    const el = loadMoreRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          if (autoLoadArmedRef.current) {
            autoLoadArmedRef.current = false;
            setRenderLimit((n) => n + cardBatch);
          }
        } else {
          autoLoadArmedRef.current = true;
        }
      }
    }, { rootMargin: '300px 0px' });

    io.observe(el);
    return () => io.disconnect();
  }, [hasMoreCards]);

  // 运行状态区在首屏之外：接近视口时才挂载组件，避免首屏额外请求与大量 DOM 渲染
  const [statusVisible, setStatusVisible] = useState(false);
  const statusSectionRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (statusVisible) return;
    const el = statusSectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setStatusVisible(true);
      return;
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setStatusVisible(true);
        io.disconnect();
      }
    }, { rootMargin: '400px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [statusVisible]);

  // 全选当前筛选结果：保留已勾选但不在此次结果中的项，避免切换筛选后丢失选择
  const handleSelectAllVisible = useCallback(() => {
    setSelectedIds((prev) => {
      const merged = [...prev];
      for (const sw of visibleItems) {
        // 在线工具没有安装包，不参与批量下载
        if (sw.webTool) continue;
        if (!merged.includes(sw.id)) merged.push(sw.id);
      }
      return merged;
    });
  }, [visibleItems]);

  // 开始批量下载：按用户勾选顺序取软件快照，打开队列面板
  const handleStartBatch = () => {
    const chosen = selectedIds
      .map((id) => allItemsRef.current.find((s) => s.id === id) ?? items.find((s) => s.id === id))
      .filter((s): s is SoftwareEntry => Boolean(s && !s.webTool));
    if (chosen.length === 0) return;
    setBatchItems(chosen);
    setBatchOpen(true);
    setSelectMode(false);
    setSelectedIds([]);
  };

  /** 一键清除搜索、分类与本机/校验筛选，回到完整目录 */
  const resetFilters = useCallback(() => {
    setQuery('');
    setDebouncedQuery('');
    setCategory('');
    setOnlyMyPlatform(false);
    setOnlyVerified(false);
  }, []);

  // 无搜索结果时推荐拼写相近的软件，避免用户搜错一个字母就直接离开
  const relatedItems = useMemo(() => {
    if (loading || error || visibleItems.length > 0 || !debouncedQuery.trim()) return [];
    return findSimilarSoftware(allItemsRef.current, debouncedQuery, 5);
  }, [loading, error, visibleItems.length, debouncedQuery, suggestionsVersion]);

  /**
   * AI 兜底：本地关键词一个都没命中时，把整句话交给 /api/ai/search，
   * 由服务端识别平台/类别/意图后给出最接近的结果。只在空结果时触发一次，
   * 请求随输入变化取消，避免额外流量与结果闪烁。
   */
  const [aiFallback, setAiFallback] = useState<AiSearchResponse | null>(null);
  useEffect(() => {
    const q = debouncedQuery.trim();
    if (loading || error || visibleItems.length > 0 || q.length < 2) {
      setAiFallback(null);
      return;
    }
    const controller = new AbortController();
    aiSearch(q, 6, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setAiFallback(res.results.length > 0 ? res : null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAiFallback(null);
      });
    return () => controller.abort();
  }, [loading, error, visibleItems.length, debouncedQuery]);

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
      {/* 首页首屏：标题、搜索、设备推荐与常用操作按实际使用顺序呈现 */}
      <div className="hero-block">
        <div className="hero-primary">
        <section className="hero">
          <div className="hero-eyebrow"><span className="live-dot" aria-hidden="true" /> MIRROR_STATION {APP_VERSION}</div>
          <h1 className="hero-title">
            镜像下载<span className="accent">加速站</span>
          </h1>
          <p className="hero-sub">
            搜索软件，自动匹配系统与芯片，并从多个下载源中选择可用线路。
          </p>
        </section>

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
            placeholder="搜索软件名或用途：python / 微信 / weixin / 解压 ..."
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
            <kbd className="search-kbd" aria-hidden="true">/</kbd>
          )}

          {showSuggestionList && (
            <div className="search-suggestions" ref={suggestionsRef} id="sg-listbox" role="listbox" aria-label="搜索建议">
              <div className="suggestions-header">
                <span>匹配结果</span>
                <span className="suggestions-count">{suggestions.length}</span>
              </div>
              {matchedCategories.length > 0 && (
                <div className="suggestion-cats" role="group" aria-label="相关分类">
                  {matchedCategories.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      className="suggestion-cat"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleCategorySuggestion(item.key)}
                      title={item.desc}
                    >
                      <span className="sug-icon" aria-hidden="true">
                        <CategoryIcon category={item.key} size={13} />
                      </span>
                      <span>{item.label}</span>
                      <span className="sug-cat">分类</span>
                    </button>
                  ))}
                </div>
              )}
              {suggestions.map((item, i) => (
                <button
                  key={item.id}
                  id={`sg-opt-${i}`}
                  role="option"
                  aria-selected={activeSuggestion === i}
                  className={`suggestion-item ${activeSuggestion === i ? 'active' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSuggestionClick(item.name)}
                  onMouseEnter={() => setActiveSuggestion(i)}
                >
                  <span className="sug-icon" aria-hidden="true">
                    <CategoryIcon category={item.category} size={13} />
                  </span>
                  <span className="sug-name" dangerouslySetInnerHTML={{ __html: highlight(item.name, query) }} />
                  <span className="sug-cat">{CATEGORY_LABELS[item.category] ?? item.category}</span>
                </button>
              ))}
              <div className="suggestions-footer">↑↓ 选择 · Enter 搜索全部结果 · Esc 关闭</div>
            </div>
          )}

          {showNoSuggestionHint && (
            <div className="search-suggestions search-suggestions-empty" aria-live="polite">
              <div className="suggestions-header">
                <span>暂无匹配建议</span>
              </div>
              <p className="suggestion-empty-hint">
                没有与「{query.trim()}」匹配的软件建议；按 Enter 搜索全部目录，或改用英文名 / 别名（例如 python、vscode、jdk）。
              </p>
              <div className="suggestions-footer">Enter 搜索全部结果 · Esc 关闭</div>
            </div>
          )}

          {showHistory && (
            <div className="search-suggestions" id="sg-listbox" role="listbox" aria-label="搜索历史">
              <div className="suggestions-header">
                <span>搜索历史</span>
                <button
                  className="clear-history-btn"
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleClearHistory}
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
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSuggestionClick(h)}
                  onMouseEnter={() => setActiveSuggestion(i)}
                >
                  <span className="sug-icon" aria-hidden="true">{'\u29c9'}</span>
                  <span className="sug-name">{h}</span>
                </button>
              ))}
              <div className="suggestions-footer">↑↓ 选择 · Enter 搜索 · Esc 关闭</div>
            </div>
          )}
        </div>

        {!query && !category && (
          <div className="popular-searches" aria-label="热门搜索">
            <span className="popular-searches-label">大家都在搜</span>
            {POPULAR_SEARCHES.map((term) => (
              <button
                key={term}
                type="button"
                className="popular-search-chip"
                onClick={() => handlePopularSearch(term)}
              >
                {term}
              </button>
            ))}
          </div>
        )}

        {!query && (
          <HomeCategoryShortcuts groups={sidebarGroups} category={category} onSelect={setCategory} />
        )}
        </div>

        <div className="hero-secondary">
        <section className="home-device-disclosure" aria-label="设备适配设置">
          <button
            type="button"
            className="home-device-summary"
            aria-expanded={devicePanelOpen}
            aria-controls="home-device-panel"
            onClick={() => setDevicePanelOpen((open) => !open)}
          >
            <span className="home-device-mark" aria-hidden="true">⌘</span>
            <span className="home-device-summary-copy">
              <strong>设备适配</strong>
              <span>
                {currentPlatformKnown ? PLATFORM_LABELS_FULL[currentPlatform] : '请选择系统'}
                {' · '}
                {currentArchitectureKnown ? architectureLabel(currentArchitecture, currentPlatform) : '芯片待确认'}
              </span>
            </span>
            <span className="home-device-summary-action">{devicePanelOpen ? '收起设置' : '修改设备'} <span aria-hidden="true">⌄</span></span>
          </button>
          <div id="home-device-panel" className="home-device-panel" hidden={!devicePanelOpen}>
            <DeviceProfilePanel
              platform={currentPlatform}
              architecture={currentArchitecture}
              platformSource={platformSource}
              source={architectureSource}
              detecting={deviceDetectionRunning}
              browserSummary={browserSummary}
              onPlatformChange={handlePlatformChange}
              onArchitectureChange={handleArchitectureChange}
              onRedetect={handleRedetectDevice}
            />
          </div>
        </section>

        <HomeQuickActions
          platformLabel={PLATFORM_LABELS_FULL[currentPlatform]}
          platformKnown={currentPlatformKnown}
          onlyMyPlatform={onlyMyPlatform}
          onlyVerified={onlyVerified}
          selectMode={selectMode}
          canDiscover={items.length > 0}
          onTogglePlatform={() => {
            if (currentPlatformKnown) setOnlyMyPlatform((value) => !value);
            else setDevicePanelOpen(true);
          }}
          onToggleVerified={() => setOnlyVerified((value) => !value)}
          onToggleBatch={handleToggleSelectMode}
          onDiscover={handleDiscoverSoftware}
        />
        </div>
      </div>

      {/* 搜索结果计数（屏幕阅读器实时播报） */}
      <div className="sr-only" aria-live="polite" role="status">
        {loading
          ? '正在加载软件目录…'
          : !error && visibleItems.length > 0
          ? `扫描到 ${visibleItems.length} 个结果`
          : !error && visibleItems.length === 0
            ? '未找到匹配结果'
            : ''}
      </div>

      {/* 同步异常属于目录健康度信息，放在目录区之前提示，不抢占首屏标题与搜索的注意力 */}
      <SyncAlertBar />

      <div className="home-catalog-heading">
        <div className="home-catalog-heading-main">
          <span className="home-catalog-heading-icon" aria-hidden="true">
            <CategoryIcon category="" size={18} />
          </span>
          <div>
            <h2 ref={catalogHeadingRef} tabIndex={-1}>软件目录</h2>
            <p>按类别筛选，或直接搜索；可批量下载、查看校验信息和可用来源。</p>
          </div>
        </div>
        <div className="home-catalog-side">
          <span className="home-catalog-count">
            {items.length > 0
              ? visibleItems.length !== items.length
                ? `筛选后 ${visibleItems.length} / 共 ${items.length} 款`
                : `${items.length} 款软件`
              : '正在加载目录…'}
          </span>
          <a
            className="request-software-link"
            href="https://github.com/s1mon09/FastDownloader/issues/new?template=software-request.yml"
            target="_blank"
            rel="noreferrer"
          >
            没找到想要的软件？申请收录 →
          </a>
        </div>
      </div>

      {/* 两栏布局：左侧分类侧栏 + 右侧结果区 */}
      <div className="home-layout reveal">
        <HomeCategorySidebar groups={sidebarGroups} category={category} onSelect={setCategory} />

        <div className="home-main" aria-busy={loading}>
          {/* 结果条：计数 + 本机平台筛选 + 排序 */}
          {!loading && !error && (
            <div className="results-bar">
              <div className="results-count">
                <span>
                  扫描到 <b style={{ color: 'var(--neon-cyan)' }}>{visibleItems.length}</b> 个结果
                </span>
                {onlyMyPlatform && currentPlatformKnown && items.length !== visibleItems.length && (
                  <span className="filtered-note">
                    已隐藏 {items.length - visibleItems.length} 个不支持 {PLATFORM_LABELS_FULL[currentPlatform]}{currentArchitectureKnown ? ` · ${architectureLabel(currentArchitecture, currentPlatform)}` : ''} 的软件
                  </span>
                )}
                {onlyVerified && (
                  <span className="results-tag results-tag-verified">仅显示已提供 SHA256</span>
                )}
                {activeCategory && activeCategory.key && (
                  <span className="results-tag">{activeCategory.label}</span>
                )}
                {debouncedQuery && (
                  <span className="results-tag">关键词: {debouncedQuery}</span>
                )}
                {(debouncedQuery || category || onlyMyPlatform || onlyVerified) && (
                  <button type="button" className="results-clear" onClick={resetFilters} title="清除搜索与全部筛选条件">
                    清除筛选
                    <span aria-hidden="true"> ×</span>
                  </button>
                )}
              </div>
              <div className="results-controls">
                {visibleItems.length > 0 && (
                  <button
                    type="button"
                    className={`batch-toggle${selectMode ? ' active' : ''}`}
                    aria-pressed={selectMode}
                    onClick={handleToggleSelectMode}
                    title="勾选多个软件，按顺序逐个发起下载"
                  >
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 3v12" />
                      <path d="m7 10 5 5 5-5" />
                      <path d="M4 19h16" />
                    </svg>
                    {selectMode ? '退出批量选择' : '批量下载'}
                  </button>
                )}
                <button
                  type="button"
                  className={`platform-filter-toggle${onlyMyPlatform && currentPlatformKnown ? ' active' : ''}`}
                  aria-pressed={onlyMyPlatform && currentPlatformKnown}
                  onClick={() => {
                    // 系统未知时不再静默禁用：直接展开设备设置，给用户一条明确的处理路径
                    if (!currentPlatformKnown) {
                      setDevicePanelOpen(true);
                      return;
                    }
                    setOnlyMyPlatform((v) => !v);
                  }}
                  title={!currentPlatformKnown
                    ? '系统尚未识别，点击展开设备适配设置并选择操作系统'
                    : currentArchitectureKnown
                      ? '按系统筛选全部目录；芯片仅对已维护官方架构的条目生效'
                      : '当前芯片未识别，此筛选仅按操作系统过滤'}
                >
                  {currentPlatformKnown
                    ? <PlatformIcon platform={currentPlatform} size={13} />
                    : <CategoryIcon category="system" size={13} />}
                  {!currentPlatformKnown
                    ? platformSource === 'unsupported' ? '检测到移动设备（请选择桌面系统）' : '请先确认操作系统'
                    : currentArchitectureKnown
                      ? `只看适配项（${PLATFORM_LABELS_FULL[currentPlatform]} · ${currentArchitecture}）`
                    : `只看 ${PLATFORM_LABELS_FULL[currentPlatform]} 可用项（芯片未识别）`}
                </button>
                <button
                  type="button"
                  className={`verification-filter-toggle${onlyVerified ? ' active' : ''}`}
                  aria-pressed={onlyVerified}
                  onClick={() => setOnlyVerified((v) => !v)}
                  title="只显示目录中有官方 SHA-256 校验和的软件"
                >
                  <CategoryIcon category="security" size={13} />
                  {onlyVerified ? '已校验优先' : '只看已校验'}
                </button>
                {items.length > 1 && (
                  <label className="sort-control">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M8 4v16M8 20l-3-3M8 20l3-3M16 20V4M16 4l-3 3M16 4l3 3" />
                    </svg>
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
          related={relatedItems}
          aiCategory={aiFallback?.interpreted.category ?? null}
          aiResults={aiFallback?.results.map((item) => ({
            id: item.id,
            slug: item.slug,
            name: item.name,
            reason: item.match.reason,
          }))}
          hint={
            onlyMyPlatform && currentPlatformKnown && items.length > 0
              ? `已过滤掉不支持 ${PLATFORM_LABELS_FULL[currentPlatform]}${currentArchitectureKnown ? ` · ${currentArchitecture}` : ''} 的软件，可关闭筛选查看全部。`
              : undefined
          }
          onReset={
            query || category || onlyMyPlatform || onlyVerified
              ? resetFilters
              : undefined
          }
        />
      ) : (
        <>
          <div className="grid">
            {renderedItems.map((sw, i) => (
              <div
                key={sw.id}
                className="reveal"
                style={{ animationDelay: `${Math.min((i % cardBatch) * 40, 480)}ms` }}
              >
                <SoftwareCard
                  software={sw}
                  highlightQuery={debouncedQuery}
                  currentPlatform={currentPlatformKnown ? currentPlatform : undefined}
                  currentArchitecture={currentArchitectureKnown ? currentArchitecture : undefined}
                  selectable={selectMode}
                  selected={selectedIds.includes(sw.id)}
                  onToggleSelect={handleToggleSelect}
                />
              </div>
            ))}
          </div>
          {hasMoreCards && (
            <div className="grid-more" ref={loadMoreRef}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setRenderLimit((n) => n + cardBatch)}
              >
                加载更多（还有 {visibleItems.length - renderedItems.length} 款）
              </button>
            </div>
          )}
        </>
          )}
        </div>
      </div>

      {/* 次级信息区放在目录之后，避免状态明细与个人记录挤占首屏下载空间 */}
      {!query && !category && <TopRanking items={topRanked} />}

      <div className="home-status-wrap reveal" ref={statusSectionRef} style={{ animationDelay: '300ms' }}>
        {statusVisible ? (
          <Suspense fallback={<div className="status-dashboard-placeholder" aria-hidden="true" />}>
            <StatusDashboard />
          </Suspense>
        ) : (
          <div className="status-dashboard-placeholder" aria-hidden="true" />
        )}
      </div>

      <HomePersonalActivity
        visible={!query && !category}
        favorites={favorites}
        recentViews={recentViews}
        downloads={downloads}
        catalogVersions={catalogVersions}
        onClearFavorites={() => {
          clearFavorites();
          setFavorites([]);
        }}
        onClearRecentViews={() => {
          clearRecentViews();
          setRecentViews([]);
        }}
        onClearDownloads={() => {
          clearDownloadHistory();
          setDownloads([]);
        }}
        onImportComplete={() => {
          setFavorites(getFavorites());
          setDownloads(getDownloadHistory());
          setRecentViews(getRecentViews());
        }}
      />

      {/* 批量下载：已选提示条 + 逐个发起的下载队列 */}
      {selectMode && selectedIds.length > 0 && (
        <div className="batch-bar" role="region" aria-label="批量下载操作">
          <span className="batch-bar-count">
            已选 <b>{selectedIds.length}</b> 个
          </span>
          <button type="button" className="btn btn-ghost" onClick={handleSelectAllVisible}>
            全选当前结果
          </button>
          <button type="button" className="btn btn-primary batch-bar-start" onClick={handleStartBatch}>
            开始下载
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setSelectedIds([])}>
            清空
          </button>
        </div>
      )}
      {batchOpen && (
        <Suspense fallback={null}>
          <BatchDownloadQueue
            items={batchItems}
            open={batchOpen}
            onClose={() => setBatchOpen(false)}
            platform={currentPlatform}
            architecture={currentArchitectureKnown ? currentArchitecture : null}
          />
        </Suspense>
      )}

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
            <span className="stats-k">有下载记录的软件</span>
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
