import { useState, useEffect, useLayoutEffect, useCallback, useMemo, lazy, Suspense } from 'react';
import type { CSSProperties } from 'react';
import { useParams, Link, useNavigate, useLocation } from 'react-router-dom';
import type { SoftwareEntry } from '../types';
import { CATEGORY_LABELS, PLATFORM_LABELS } from '../types';
import { getSoftwareById, getCachedSoftwareById, getCatalog, ApiError, reportFailure, getDownloadUrl } from '../api';
import { getPrerenderEntry } from '../prerender';
import { softwareSlug } from '../../../shared/constants';
import { categoryTheme, formatFileSize, formatReleaseDate, fileNameFromUrl, buildVerifyCommand } from '../utils';
import { addRecentView } from '../recent';
import { isFavorite, toggleFavorite } from '../favorites';
import { getDownloadedVersion, hasNewerVersion } from '../downloads';
import { readCachedCatalog } from '../catalogCache';
import { pickRelated } from '../related';
import { KITS } from '../kits';
import { MIRROR_SOURCES, getMirrorUrl, resolveDownloadUrl } from '../mirrors';
import { resolveInitialPlatform, getSupportedPlatforms, PLATFORM_LABELS_FULL, detectPlatform, readPlatformPref, rememberPlatform } from '../platform';
import { DEVICE_PROFILE_CHANGE_EVENT, readArchitecturePref, architectureLabel } from '../architecture';
import CopyButton from '../components/CopyButton';
import LoadingQuips from '../components/LoadingQuips';
import Explainer from '../components/Explainer';
import FamilyVariantPicker from '../components/FamilyVariantPicker';
import VersionHistory from '../components/VersionHistory';
import OneLineInstall from '../components/OneLineInstall';
import DeveloperPanel from '../components/DeveloperPanel';
import { CategoryIcon, PlatformIcon } from '../components/icons';

const DownloadDialog = lazy(() => import('../components/DownloadDialog'));

/** 站点规范域名（与 robots.txt / sitemap / 预渲染页保持一致） */
const SITE_ORIGIN = 'https://kodao.site';

/** 版本证据的可信度文案 */
const EVIDENCE_CONFIDENCE_LABEL = { high: '已确认', medium: '基本确认', low: '待确认' } as const;
/** 版本证据的新鲜度文案 */
const FRESHNESS_LABEL = {
  fresh: '近期核对过',
  aging: '有一段时间未核对',
  stale: '建议到官网确认最新版',
  unknown: '暂无核对时间',
} as const;

/**
 * 「为什么用国内镜像下载」文案（需与 scripts/prerender-seo.mjs 的 mirrorIntro 保持一致，
 * 保证预渲染静态正文与 React 渲染版本内容一致，避免首屏内容跳变）
 */
function mirrorIntro(name: string): string {
  return `本站把 ${name} 的官方安装包接入国内镜像，缓解直连官方源缓慢或超时的问题。下载后建议先校验文件完整性，再完成安装；大文件可优先尝试官方直链。`;
}

/** 在线工具说明文案（与 scripts/prerender-seo.mjs 的 webToolIntro 保持一致） */
function webToolIntro(name: string): string {
  return `${name} 是浏览器内直接使用的在线工具，无需下载安装。打开官方网站即可使用；上传文件前请确认该站点的隐私政策，敏感资料建议改用本地软件处理。`;
}

// 预渲染注入的详情页数据由入口 main.tsx 在 React 首次渲染前读取并缓存
// （render 会清空 #root 内静态正文），这里取缓存用于首屏直出；客户端路由跳转时为空。

/** 详情页加载状态 — 有预渲染数据时直出正文（无闪烁），否则展示骨架屏 */
function DetailLoading({ info }: { info?: SoftwareEntry | null }) {
  if (info) {
    const platforms = info.platforms.map((p) => PLATFORM_LABELS[p] ?? p).join(' / ');
    const isWeb = Boolean(info.webTool);
    return (
      <main className="seo-prerender" style={{ maxWidth: 920, margin: '0 auto', padding: '24px 16px', lineHeight: 1.7 }}>
        <p style={{ fontSize: 'var(--fs-base)', color: 'var(--text-dim)' }}>
          <Link to="/">首页</Link> / {info.name}
        </p>
        <h1 style={{ fontSize: 'var(--fs-xl)', margin: '12px 0 8px' }}>
          {isWeb ? `${info.name} · 在线使用` : `${info.name} ${info.version} 下载`}
        </h1>
        <p>
          {isWeb
            ? `${info.name} 在线工具 · 浏览器打开即用 · 免安装、免费。`
            : `${info.name} ${info.version} 官方原版 · 支持 ${platforms} · ${formatFileSize(info.size)} · 国内镜像加速，免费下载。`}
        </p>
        <p>
          {isWeb ? (
            <a className="btn btn-cyan" href={info.homepage} target="_blank" rel="noopener noreferrer">
              打开 {info.name}
            </a>
          ) : (
            <a className="btn btn-cyan" href={getDownloadUrl(info.id)}>立即下载 {info.name}</a>
          )}
        </p>
        <h2 style={{ fontSize: 'var(--fs-lg)', margin: '20px 0 8px' }}>关于 {info.name}</h2>
        <p>{info.description}</p>
        <h2 style={{ fontSize: 'var(--fs-lg)', margin: '20px 0 8px' }}>
          {isWeb ? '使用提示' : '为什么用国内镜像下载'}
        </h2>
        <p>{isWeb ? webToolIntro(info.name) : mirrorIntro(info.name)}</p>
      </main>
    );
  }
  return (
    <div className="detail-skeleton">
      <LoadingQuips />
      <div className="skeleton-line w-40" style={{ height: 28, marginBottom: 14 }} />
      <div className="skeleton-line w-25" style={{ height: 12, marginBottom: 24 }} />
      <div className="detail-skel-grid">
        {Array.from({ length: 3 }).map((_, i) => (
          <div className="skeleton-card" key={i}>
            <div className="skeleton-card-head">
              <span className="sk-dot" />
              <span className="sk-dot" />
              <span className="sk-dot" />
            </div>
            <div className="skeleton-card-body">
              <div className="skeleton-line w-50" />
              <div className="skeleton-line w-90" />
              <div className="skeleton-line w-60" />
            </div>
            <div className="skeleton-card-foot" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** 平台标签元数据 */
const PLATFORM_META: Record<string, { label: string; tagClass: string }> = {
  windows: { label: 'Windows', tagClass: 'pf-win' },
  macos: { label: 'macOS', tagClass: 'pf-mac' },
  linux: { label: 'Linux', tagClass: 'pf-linux' },
};

/**
 * 软件详情专题页 /software/:id
 *
 * 布局：
 * 1. 顶部：返回 + 面包屑 + 软件信息卡 + 下载与镜像源（始终可见固定区）
 * 2. 历史版本、开发者接口、镜像说明与相关软件
 *
 * SEO 适配：动态 document.title + meta description + 语义化 HTML
 */
export default function SoftwareDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  // 深链 ?version=：打开页面即预选该历史版本并直接弹出下载框，便于分享某个版本
  const initialVersion = useMemo(
    () => new URLSearchParams(location.search).get('version')?.trim() ?? '',
    [location.search],
  );
  const initialPlatform = useMemo(() => {
    const value = new URLSearchParams(location.search).get('platform');
    return value === 'windows' || value === 'macos' || value === 'linux' ? value : null;
  }, [location.search]);
  // 预渲染首屏数据：仅在硬加载且 id 匹配时可用（客户端路由切换后自动失效）
  // 同时兼容版本无关 slug 别名页（/software/<slug> → 缓存条目 id 为版本化 id）
  const prerenderEntry = useMemo(() => {
    const cached = getPrerenderEntry();
    return cached && (cached.id === id || softwareSlug(cached.id) === id) ? cached : null;
  }, [id]);
  const cachedDetail = useMemo(() => id ? getCachedSoftwareById(id) : null, [id]);
  const initialEntry = cachedDetail ?? prerenderEntry;
  const [software, setSoftware] = useState<SoftwareEntry | null>(() => initialEntry);
  const [loadedId, setLoadedId] = useState<string | null>(() => initialEntry && id ? id : null);
  // 家族父条目（「多版本合一」条目）与其当前选中的成员 id；非家族时为 null
  const [family, setFamily] = useState<SoftwareEntry | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => !initialEntry);
  const [error, setError] = useState<string | null>(null);
  const [detailRetry, setDetailRetry] = useState(0);
  const [dlDialogOpen, setDlDialogOpen] = useState(false);
  // 主按钮旁的系统切换器：系统识别错了（或识别成不支持的系统）时不进弹窗也能直接改
  const [platformSwitcherOpen, setPlatformSwitcherOpen] = useState(false);
  const [favorited, setFavorited] = useState(() => initialEntry ? isFavorite(initialEntry.id) : false);
  // 用户最近一次下载的版本号（初始为 null，避免在预渲染/SSR 阶段访问 localStorage）
  const [downloadedVersion, setDownloadedVersion] = useState<string | null>(null);
  const [related, setRelated] = useState<SoftwareEntry[]>([]);
  // 当前用户系统：用于高亮对应平台标签并提示「本机不支持」，与卡片行为保持一致
  const [currentPlatform, setCurrentPlatform] = useState(() => resolveInitialPlatform());
  // 系统是「识别出来的/用户选过的」还是兜底默认值：决定下载按钮写「下载 Windows 版」还是「选择系统后下载」
  const [platformConfirmed, setPlatformConfirmed] = useState(
    () => Boolean(readPlatformPref()) || detectPlatform().detected,
  );
  // 明确检测到手机/平板等非桌面设备：提示要选的是「电脑系统」，而非「未识别到系统」
  const [mobileDevice, setMobileDevice] = useState(
    () => !readPlatformPref() && Boolean(detectPlatform().unsupported),
  );
  useEffect(() => {
    const syncPlatform = () => {
      const pref = readPlatformPref();
      const detection = detectPlatform();
      setCurrentPlatform(resolveInitialPlatform());
      setPlatformConfirmed(Boolean(pref) || detection.detected);
      setMobileDevice(!pref && Boolean(detection.unsupported));
    };
    window.addEventListener(DEVICE_PROFILE_CHANGE_EVENT, syncPlatform);
    return () => window.removeEventListener(DEVICE_PROFILE_CHANGE_EVENT, syncPlatform);
  }, []);
  // 失效反馈状态：idle 未反馈 / sending 提交中 / done 已反馈 / error 提交失败
  const [reportState, setReportState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  // 本次反馈是否使该软件达到「暂不可用」阈值
  const [reportHidden, setReportHidden] = useState(false);
  // 本次反馈是否为重复上报（同一来源已反馈过，未重复计数）
  const [reportDuplicate, setReportDuplicate] = useState(false);

  useLayoutEffect(() => {
    setSoftware(initialEntry ?? null);
    setLoadedId(initialEntry && id ? id : null);
    setFamily(null);
    setSelectedVariant(null);
    setLoading(!initialEntry);
    setError(null);
    setDlDialogOpen(false);
    setFavorited(initialEntry ? isFavorite(initialEntry.id) : false);
    setDownloadedVersion(null);
    setRelated([]);
    setReportState('idle');
    setReportHidden(false);
    setReportDuplicate(false);
  }, [id, initialEntry]);

  const fetchDetail = useCallback(() => {
    if (!id) {
      setSoftware(null);
      setLoadedId(null);
      setError('缺少软件 ID');
      setLoading(false);
      return;
    }
    let cancelled = false;
    if (!initialEntry) setLoading(true);
    setError(null);
    getSoftwareById(id)
      .then((data) => {
        if (cancelled) return;
        setLoadedId(id);
        // 家族父条目：按 ?variant 选择成员，未指定或无效时默认第一个（通常为最新版本）
        if (data.family && data.memberEntries?.length) {
          const wanted = new URLSearchParams(location.search).get('variant');
          const chosen = data.memberEntries.find((m) => m.id === wanted) ?? data.memberEntries[0];
          setFamily(data);
          setSelectedVariant(chosen.id);
          setSoftware(chosen);
          setFavorited(isFavorite(chosen.id));
          addRecentView({ id: chosen.id, name: chosen.name, category: chosen.category });
        } else {
          setFamily(null);
          setSelectedVariant(null);
          setSoftware(data);
          setFavorited(isFavorite(data.id));
          addRecentView({ id: data.id, name: data.name, category: data.category });
        }
        // 带 ?version= 的深链：数据就绪后自动打开下载弹窗，由弹窗预选该版本
        // （在线工具没有版本与安装包，忽略该参数）
        if (new URLSearchParams(location.search).get('version') && !data.webTool) {
          setDlDialogOpen(true);
        }
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        if (e instanceof ApiError) setError(e.message);
        else if (e instanceof Error) setError(e.message);
        else setError('发生未知错误');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, initialEntry, location.search, detailRetry]);

  useEffect(() => {
    const cleanup = fetchDetail();
    return cleanup;
  }, [fetchDetail]);

  // 切换家族成员：更新选中态并同步 URL ?variant，便于分享与前进/后退
  const handleSelectVariant = useCallback(
    (memberId: string) => {
      if (!family) return;
      const chosen = family.memberEntries?.find((m) => m.id === memberId);
      if (!chosen) return;
      setSelectedVariant(memberId);
      setSoftware(chosen);
      setFavorited(isFavorite(chosen.id));
      const url = new URL(window.location.href);
      url.searchParams.set('variant', memberId);
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    },
    [family],
  );

  // 在线工具：无安装包，页面主操作改为「打开网站」
  const isWebTool = Boolean(software?.webTool);

  // 手机端底部常驻下载条：详情页内容很长，主下载按钮滚出视口后仍需一键可达。
  // 只在主按钮滚到视口上方后出现，尚未看到过下载区时不该提前跳出来。
  const [mainCtaEl, setMainCtaEl] = useState<HTMLElement | null>(null);
  const [showMobileCta, setShowMobileCta] = useState(false);
  useEffect(() => {
    if (!software || isWebTool || !mainCtaEl) {
      setShowMobileCta(false);
      return;
    }
    if (typeof IntersectionObserver === 'undefined' || typeof window.matchMedia !== 'function') return;
    // 底部下载条只在窄屏出现，桌面端不挂观察器，避免滚动时白白触发重渲染
    const media = window.matchMedia('(max-width: 860px)');
    let observer: IntersectionObserver | null = null;
    const sync = () => {
      observer?.disconnect();
      observer = null;
      if (!media.matches) {
        setShowMobileCta(false);
        return;
      }
      observer = new IntersectionObserver(
        ([entry]) => {
          setShowMobileCta(!entry.isIntersecting && entry.boundingClientRect.top < 0);
        },
        { threshold: 0 },
      );
      observer.observe(mainCtaEl);
    };
    sync();
    media.addEventListener?.('change', sync);
    return () => {
      observer?.disconnect();
      media.removeEventListener?.('change', sync);
    };
  }, [software, isWebTool, mainCtaEl]);
  // 底栏会盖住页面最底部，给返回顶部按钮和页脚让出空间；离页时清掉标记
  useEffect(() => {
    if (!showMobileCta) return;
    document.body.classList.add('has-mobile-cta');
    return () => document.body.classList.remove('has-mobile-cta');
  }, [showMobileCta]);
  const preloadDownloadDialog = useCallback(() => {
    void import('../components/DownloadDialog');
  }, []);

  // 当前软件可用的镜像源数量（与下载对话框一致）
  const mirrorCount = useMemo(() => {
    if (!software) return 1;
    const n = MIRROR_SOURCES.filter((s) => getMirrorUrl(s, software) !== null).length;
    return n > 0 ? n : 1;
  }, [software]);

  /**
   * 下载按钮直接写清「下载哪个系统的版本」。
   *
   * 之前按钮只有「下载」两个字：弹窗里其实早已按 UA 选好了平台与架构，
   * 但用户在点开之前完全看不出来，会误以为要自己挑安装包。
   * 这里把识别结果前置到按钮上，并区分三种情况：
   *   1. 识别/记忆到系统且该软件支持 → 「下载 Windows 版」
   *   2. 系统没识别出来 → 「选择系统后下载」
   *   3. 识别到了但该软件不提供 → 「查看其他系统版本」
   */
  const ctaPlatform = useMemo(() => {
    if (!software) return null;
    const supported = getSupportedPlatforms(software);
    return supported.includes(currentPlatform) ? currentPlatform : null;
  }, [software, currentPlatform]);
  // 只有多平台/多架构时弹窗里才有可改的选项，单平台条目不能承诺「可在弹窗里改」
  const ctaHasChoice = useMemo(
    () => (software ? getSupportedPlatforms(software).length > 1 : false),
    [software],
  );
  const ctaLabel = !software
    ? '下载'
    : !platformConfirmed || !ctaPlatform
      ? mobileDevice ? '选择电脑系统后下载' : '选择系统后下载'
      : `下载 ${PLATFORM_LABELS_FULL[ctaPlatform]} 版`;
  // 目录里的 size 只对应主平台（通常是 Windows）安装包，切换到其他平台或尚未选定系统时不能照搬
  const primaryPlatform = software
    ? (software.platforms.includes('windows') ? 'windows' : software.platforms[0])
    : null;
  const detailSizeLabel = software && platformConfirmed && ctaPlatform && ctaPlatform === primaryPlatform
    ? formatFileSize(software.size)
    : '以所选安装包为准';
  const ctaNote = !software
    ? ''
    : !platformConfirmed
      ? mobileDevice
        ? '检测到你在手机上访问：安装包用于电脑，请先选择电脑系统'
        : '未识别到系统，打开后可手动选择 Windows / macOS / Linux'
      : !ctaPlatform
        ? `该软件不提供 ${PLATFORM_LABELS_FULL[currentPlatform]} 版，可在弹窗里查看其他系统`
        : `${readArchitecturePref() ? `${architectureLabel(readArchitecturePref()!, ctaPlatform)} · ` : ''}${
          readPlatformPref()
            ? ctaHasChoice ? '已按你上次选择的系统预设，可在弹窗里改' : '已按你上次选择的系统预设'
            : ctaHasChoice ? '已按本机系统预选，可在弹窗里改' : '已按本机系统预选'
        }`;

  // 相关软件：内容相似度排序（同类优先、共享关键词、同厂商/同清单加成），
  // 不再按目录数组顺序切前 6 个——那会把 GPU-Z、Rufus 推给 7-Zip 的用户。
  useEffect(() => {
    if (!software) return;
    let cancelled = false;
    // 家族条目的其他版本不重复推荐
    const excludeIds = family?.memberEntries?.map((member) => member.id) ?? [];
    const kitItems = KITS.map((kit) => kit.items);
    const cachedAll = readCachedCatalog() ?? [];

    if (cachedAll.length > 0) {
      setRelated(pickRelated(software, cachedAll, { limit: 6, excludeIds, kits: kitItems }));
      return () => { cancelled = true; };
    }

    // 深链进入且没有全量缓存时，至少拉回同类列表：相似度在同类内仍然成立，
    // 省下为 6 张卡片下载整份目录的流量。
    getCatalog({ category: software.category })
      .then((list) => {
        if (cancelled) return;
        // 分类接口正常会带当前条目；若被过滤掉（如在线工具无分类归属），补回去
        const pool = list.some((item) => item.id === software.id) ? list : [software, ...list];
        setRelated(pickRelated(software, pool, { limit: 6, excludeIds, kits: kitItems }));
      })
      .catch(() => {
        if (cancelled) setRelated([]);
      });
    return () => { cancelled = true; };
  }, [software, family]);

  // SEO：动态设置 document.title、meta description、canonical 与结构化数据
  useEffect(() => {
    if (!software) return;
    const prevTitle = document.title;
    const descMeta = document.querySelector('meta[name="description"]');
    const prevDesc = descMeta?.getAttribute('content') ?? '';
    const ogTitleMeta = document.querySelector('meta[property="og:title"]');
    const prevOgTitle = ogTitleMeta?.getAttribute('content') ?? '';
    const ogDescMeta = document.querySelector('meta[property="og:description"]');
    const prevOgDesc = ogDescMeta?.getAttribute('content') ?? '';
    const canonicalLink = document.querySelector('link[rel="canonical"]');
    const prevCanonical = canonicalLink?.getAttribute('href') ?? '';
    // 家族页以父条目为 SEO 主体（canonical 指向父页），成员页用所选成员
    const seoEntry = family ?? software;
    const canonical = `${SITE_ORIGIN}/software/${seoEntry.id}/`;
    const newTitle = family
      ? `${family.name} 全部版本下载 · 国内镜像加速 | MIRROR_STATION`
      : isWebTool
        ? `${software.name} · 免安装网页工具 | MIRROR_STATION`
        : `${software.name} ${software.version} 下载 · 国内镜像加速 | MIRROR_STATION`;
    const newDesc = family
      ? `${family.name}（${family.version}）国内加速镜像下载：${family.description} 支持多平台与历史版本。`
      : isWebTool
        ? `${software.name}：浏览器打开即用的在线工具，无需下载安装。${software.description}`
        : `${software.name} ${software.version} 国内加速镜像下载，支持 ${software.platforms.map((p) => PLATFORM_LABELS[p] ?? p).join(' / ')} 平台，文件大小 ${formatFileSize(software.size)}${software.sha256 ? '，附 SHA-256 校验。' : '；下载后请按官网信息核对文件。'}`;
    document.title = newTitle;
    if (descMeta) descMeta.setAttribute('content', newDesc);
    if (ogTitleMeta) ogTitleMeta.setAttribute('content', newTitle);
    if (ogDescMeta) ogDescMeta.setAttribute('content', newDesc);
    if (canonicalLink) canonicalLink.setAttribute('href', canonical);
    // 注入 SoftwareApplication 结构化数据。
    // 预渲染的详情页已自带同一份数据（标记 data-prerendered-seo="software"），
    // 此时跳过注入，避免重复；客户端路由切换（无预渲染标记）时才补上。
    const prerendered = document.querySelector('script[data-prerendered-seo="software"]');
    let ld: HTMLScriptElement | null = null;
    if (!prerendered) {
      ld = document.createElement('script');
      ld.type = 'application/ld+json';
      ld.dataset.dynamicSeo = 'software';
      ld.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        // 在线工具按 WebApplication 描述，避免被当成需要下载安装的软件
        '@type': isWebTool ? 'WebApplication' : 'SoftwareApplication',
        name: seoEntry.name,
        ...(isWebTool ? {} : { softwareVersion: software.version }),
        operatingSystem: 'Windows, macOS, Linux',
        applicationCategory: isWebTool ? 'UtilitiesApplication' : 'DeveloperApplication',
        description: seoEntry.description,
        url: canonical,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'CNY' },
      });
      document.head.appendChild(ld);
    }
    return () => {
      document.title = prevTitle;
      if (descMeta) descMeta.setAttribute('content', prevDesc);
      if (ogTitleMeta) ogTitleMeta.setAttribute('content', prevOgTitle);
      if (ogDescMeta) ogDescMeta.setAttribute('content', prevOgDesc);
      if (canonicalLink) canonicalLink.setAttribute('href', prevCanonical);
      ld?.remove();
    };
  }, [software, family]);

  // 监听收藏变更（多标签页/卡片与详情页同步）
  useEffect(() => {
    if (!software) return;
    const refresh = () => setFavorited(isFavorite(software.id));
    window.addEventListener('favorites-change', refresh);
    return () => window.removeEventListener('favorites-change', refresh);
  }, [software]);

  // 监听下载历史变更：仅在浏览器环境（effect 内）读取 localStorage，同步「有新版本」提示
  useEffect(() => {
    if (!software) return;
    const refresh = () => setDownloadedVersion(getDownloadedVersion(software.id));
    refresh();
    window.addEventListener('downloads-change', refresh);
    return () => window.removeEventListener('downloads-change', refresh);
  }, [software]);

  // 切换收藏
  const handleToggleFav = useCallback(() => {
    if (!software) return;
    const next = toggleFavorite({
      id: software.id,
      name: software.name,
      category: software.category,
      version: software.version,
    });
    setFavorited(next);
  }, [software]);

  // 提交「下载失效」反馈：同一详情页生命周期内只提交一次
  const handleReportFailure = useCallback(async () => {
    if (!software || reportState === 'sending' || reportState === 'done') return;
    setReportState('sending');
    try {
      const r = await reportFailure(software.id);
      setReportState('done');
      setReportHidden(r.hidden);
      setReportDuplicate(r.duplicate);
    } catch {
      setReportState('error');
    }
  }, [software, reportState]);

  if (loading) return <DetailLoading info={initialEntry} />;

  if (!software || loadedId !== id) {
    return (
      <div className="state error" role="alert">
        <div className="empty-mark">[404]</div>
        <h3>无法获取软件信息</h3>
        <p>{error ?? '未找到该软件条目'}</p>
        <div className="state-actions">
          {id && (
            <button
              className="btn btn-cyan"
              type="button"
              style={{ marginTop: 18 }}
              onClick={() => setDetailRetry((value) => value + 1)}
            >
              重新加载
            </button>
          )}
          <Link className="btn btn-ghost" style={{ marginTop: 18 }} to="/">
            返回目录
          </Link>
        </div>
      </div>
    );
  }

  const usingFallback = Boolean(
    error && initialEntry && (software.id === initialEntry.id || softwareSlug(software.id) === id),
  );
  const theme = categoryTheme(software.category);
  const catStyle = {
    '--cat-color': theme.color,
    '--cat-glow': theme.glow,
  } as CSSProperties;
  const releaseDateLabel = formatReleaseDate(software.releaseDate, true);
  /** 本站同步时间并入「官方更新」的悬停说明：它是运维信息，不值得独占一个字段 */
  const syncDateLabel = formatReleaseDate(software.lastSyncedAt, true);

  // 该软件是否支持用户当前系统
  const supportedPlatforms = getSupportedPlatforms(software);
  const supportsCurrent = supportedPlatforms.includes(currentPlatform);
  const historyPlatform = supportedPlatforms.includes(currentPlatform)
    ? currentPlatform
    : supportedPlatforms[0] ?? currentPlatform;

  // 已下载过且当前条目版本更高时，在下载区提示新版本
  const hasUpdate =
    downloadedVersion !== null &&
    Boolean(software.version) &&
    hasNewerVersion(downloadedVersion, software.version);

  /**
   * 上游未提供可直连安装包（目录静态标记，而非用户失效上报）。
   * 此类条目的下载代理会直接返回 410，因此把主按钮换成官网入口。
   */
  const officiallyUnavailable = Boolean(software.unavailable && !software.reportCount);

  // 校验和列表：优先按平台展示 checksums，回退到旧字段 sha256（视为 windows）
  const checksumEntries = Object.entries(
    software.checksums && Object.keys(software.checksums).length > 0
      ? software.checksums
      : software.sha256
        ? { windows: software.sha256 }
        : {},
  )
    .filter(([, hash]) => Boolean(hash))
    .map(([platform, hash]) => {
      const p = platform as 'windows' | 'macos' | 'linux';
      // 用真实下载文件名生成校验命令，用户复制后可直接粘贴执行
      const fileName = fileNameFromUrl(resolveDownloadUrl(software, p));
      return { platform: p, hash: hash as string, cmd: buildVerifyCommand(p, fileName) };
    });

  return (
    <>
      {/* 返回按钮 + 面包屑 */}
      <div className="detail-topbar reveal">
        <button
          className="btn-back"
          type="button"
          onClick={() => navigate(-1)}
          aria-label="返回上一页"
          title="返回上一页"
        >
          <span className="back-arrow" aria-hidden="true">{'\u2190'}</span>
        </button>
        <nav className="breadcrumb" aria-label="路径">
          <Link to="/">首页</Link>
          <span className="sep">/</span>
          <Link className="breadcrumb-category" to={`/?category=${software.category}`}>
            <CategoryIcon category={software.category} size={13} />
            {CATEGORY_LABELS[software.category] ?? software.category}
          </Link>
          <span className="sep">/</span>
          <span className="current">{isWebTool ? software.name : `${software.name} v${software.version}`}</span>
        </nav>
      </div>

      {/* 家族成员回链：直链进入某成员页时，提供返回家族页选择其他版本的入口 */}
      {software.familyId && !family && (
        <div className="detail-family-back reveal">
          <Link to={`/software/${encodeURIComponent(software.familyId)}`}>
            属于「{software.name.replace(/[\s-]*\d[\d.]*$/, '').trim() || software.name}」家族
            <span className="dfb-arrow" aria-hidden="true">· 查看全部版本 →</span>
          </Link>
        </div>
      )}



      {usingFallback && (
        <div className="detail-unavailable-notice" role="status">
          <span className="detail-unavailable-icon" aria-hidden="true">!</span>
          <div className="detail-unavailable-body">
            <span className="detail-unavailable-title">{prerenderEntry ? '当前显示预渲染内容' : '当前显示缓存内容'}</span>
            <span className="detail-unavailable-text">
              暂时无法连接目录服务，已保留本页缓存的软件信息。你仍可查看下载入口与校验和；恢复网络后可重新加载获取最新版本。
            </span>
            <button
              type="button"
              className="btn btn-ghost detail-unavailable-retry"
              onClick={() => setDetailRetry((value) => value + 1)}
            >
              重新加载
            </button>
          </div>
        </div>
      )}

      {/* 软件信息卡 */}
      <section className="panel reveal detail-header-panel" style={catStyle}>
        <div className="panel-body detail-header">
          <h1 className="detail-title">
            {software.name}
            {!isWebTool && <span className="ver">v{software.version}</span>}
            <button
              type="button"
              className={`fav-star fav-star-lg${favorited ? ' active' : ''}`}
              onClick={handleToggleFav}
              aria-pressed={favorited}
              aria-label={favorited ? '取消收藏' : '收藏软件'}
              title={favorited ? '取消收藏' : '收藏到收藏夹'}
            >
              {favorited ? '\u2605' : '\u2606'}
            </button>
          </h1>
          <div className="detail-tags">
            {isWebTool ? (
              <span className="pf-tag" title="无需安装，浏览器打开即用">
                <CategoryIcon category="web" size={11} /> 网页
              </span>
            ) : (
              software.platforms.map((p) => (
                <span
                  key={p}
                  className={`pf-tag ${PLATFORM_META[p]?.tagClass ?? ''}${p === currentPlatform ? ' pf-cur' : ''}`}
                >
                  <PlatformIcon platform={p} size={11} />
                  {PLATFORM_META[p]?.label ?? p}
                </span>
              ))
            )}
            {/* 与卡片一致：只标正向状态。93% 的条目没有官方校验值，逐个标「未验证」
                只会让普通用户以为软件不可信；缺失信息放进「文件校验」里解释 */}
            {!isWebTool && checksumEntries.length > 0 && (
              <span
                className="detail-verification-badge verified"
                title="官方提供了 SHA-256 校验值，下载后可在「文件校验」里核对"
              >
                含官方校验值
              </span>
            )}
            {!supportsCurrent && (
              <span
                className="card-unsupported-badge"
                title={`该软件不支持 ${PLATFORM_LABELS_FULL[currentPlatform]}，可在其他系统上下载使用`}
              >
                本机不支持
              </span>
            )}
          </div>
          <p className="detail-desc">{software.description}</p>
        </div>
      </section>

      {/* 家族版本选择器：选择后下方下载/校验和/历史版本同步切换 */}
      {family && family.memberEntries && (
        <div className="reveal">
          <FamilyVariantPicker
            members={family.memberEntries}
            selectedId={selectedVariant}
            onSelect={handleSelectVariant}
            familyName={family.name}
          />
        </div>
      )}

      {/* 下载与镜像源 — 固定始终可见区域（不在选项里） */}
      <section
        className="panel reveal download-zone"
        style={catStyle}
        aria-label={isWebTool ? '在线使用入口' : '下载与镜像源'}
      >
        <div className="panel-body">
          {!isWebTool && software.unavailable && (
            <div className="detail-unavailable-notice" role="note">
              <span className="detail-unavailable-icon" aria-hidden="true">!</span>
              <div className="detail-unavailable-body">
                <span className="detail-unavailable-title">该软件暂不可用</span>
                <span className="detail-unavailable-text">
                  {software.reportCount
                    ? `已收到 ${software.reportCount} 次下载失效反馈，镜像可能已失效或版本已迁移。`
                    : '上游已停止提供可直连的安装包（下载地址会跳转到官网门户页）。'}
                  可尝试其他镜像源，或前往
                  <a href={software.homepage} target="_blank" rel="noopener noreferrer">官方网站</a>
                  下载。
                </span>
              </div>
            </div>
          )}
          {/* 意图对齐标题：明确本页提供「<软件名> 下载」，既是可见正文（利于 SEO），
              也让搜索引擎来客一眼确认落地页与「xxx下载」查询相符 */}
          {/* 标题只留一份：区块头原先还有一条「下载与镜像源」，和这里的 H2 说的是同一件事。
              镜像源数量是本页最有用的信息，放到标题右侧一行读完。 */}
          <div className="dl-intent">
            <div className="dl-intent-row">
              <h2 className="dl-intent-title">{isWebTool ? `使用 ${software.name}` : `下载 ${software.name}`}</h2>
              <span className="dl-intent-hint">
                {isWebTool ? '免安装 · 浏览器打开' : `${mirrorCount} 个镜像源`}
              </span>
            </div>
            <p className="dl-intent-sub">
              {isWebTool
                ? '无需下载安装，浏览器打开即用，免费'
                : '官方原版安装包 · 自动从可用镜像里挑一条能用的线路'}
            </p>
          </div>
          {isWebTool ? (
            <Explainer variant="info" noMargin>
              在线工具，点击下方按钮会在新标签页打开官方网站；上传与处理由该站点负责，敏感文件建议改用本地软件。
            </Explainer>
          ) : null}
          {/* 新版本提醒：上次下载版本低于当前目录版本时提示，并复用下方弹窗提供下载入口 */}
          {!isWebTool && hasUpdate && downloadedVersion && (
            <Explainer variant="warn" noMargin>
              你上次下载的是 <b>v{downloadedVersion}</b>，当前最新为 <b>v{software.version}</b>。
              <button
                type="button"
                className="btn btn-cyan"
                style={{ marginLeft: 10 }}
                onClick={() => setDlDialogOpen(true)}
                onMouseEnter={preloadDownloadDialog}
                onTouchStart={preloadDownloadDialog}
              >
                下载新版本
              </button>
            </Explainer>
          )}
          {isWebTool ? (
            <a
              className="dl-main-btn"
              href={software.homepage}
              target="_blank"
              rel="noopener noreferrer"
            >
              打开官方网站 <span className="arrow">{'\u2197'}</span>
            </a>
          ) : officiallyUnavailable ? (
            <a
              ref={setMainCtaEl}
              className="dl-main-btn"
              href={software.homepage}
              target="_blank"
              rel="noopener noreferrer"
            >
              前往官方网站下载 <span className="arrow">{'\u2197'}</span>
            </a>
          ) : (
            <button
              ref={setMainCtaEl}
              className="dl-main-btn"
              type="button"
              onClick={() => setDlDialogOpen(true)}
              onMouseEnter={preloadDownloadDialog}
              onFocus={preloadDownloadDialog}
              onTouchStart={preloadDownloadDialog}
            >
              {ctaLabel} <span className="arrow">{'\u2193'}</span>
            </button>
          )}
          {!isWebTool && !officiallyUnavailable && ctaNote && (
            <div className="dl-main-note-wrap">
              <p className="dl-main-note">
                <span className="dl-main-note-dot" aria-hidden="true" />
                <span>{ctaNote}</span>
                {ctaHasChoice && (
                  <button
                    type="button"
                    className="dl-main-note-switch"
                    aria-expanded={platformSwitcherOpen}
                    onClick={() => setPlatformSwitcherOpen((open) => !open)}
                  >
                    {platformSwitcherOpen ? '收起' : mobileDevice ? '选择电脑系统' : '系统不对？切换'}
                  </button>
                )}
              </p>
              {ctaHasChoice && platformSwitcherOpen && (
                <div className="dl-main-platform-switch" role="group" aria-label="切换目标系统">
                  {getSupportedPlatforms(software).map((p) => (
                    <button
                      key={p}
                      type="button"
                      className={`dl-platform-chip${currentPlatform === p ? ' active' : ''}`}
                      aria-pressed={currentPlatform === p}
                      onClick={() => {
                        // 复用弹窗的手动平台记忆：跨页面生效，同时触发 detail 页的平台状态刷新
                        rememberPlatform(p);
                        setPlatformSwitcherOpen(false);
                      }}
                    >
                      <PlatformIcon platform={p} size={14} />
                      {PLATFORM_LABELS_FULL[p]}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <div className="detail-meta-grid">
            {isWebTool ? (
              <>
                <div className="detail-meta-item">
                  <span className="k">使用方式</span>
                  <span className="v">浏览器打开，无需安装</span>
                </div>
                <div className="detail-meta-item">
                  <span className="k">支持平台</span>
                  <span className="v">Windows / macOS / Linux（浏览器）</span>
                </div>
              </>
            ) : (
              <>
                <div className="detail-meta-item">
                  <span className="k">文件大小</span>
                  <span className="v">{detailSizeLabel}</span>
                </div>
                {releaseDateLabel && software.releaseDate && (
                  <div className="detail-meta-item">
                    <span className="k">官方更新</span>
                    <time
                      className="v"
                      dateTime={software.releaseDate}
                      title={`官方发布时间：${software.releaseDate}${syncDateLabel ? ` · 本站同步：${syncDateLabel}` : ''}`}
                    >
                      {releaseDateLabel}
                    </time>
                  </div>
                )}
              </>
            )}
            <div className="detail-meta-item">
              <span className="k">厂商</span>
              <span className="v" title={software.vendor}>{software.vendor}</span>
            </div>
            <div className="detail-meta-item">
              <span className="k">官方主页</span>
              <span className="v link">
                <a href={software.homepage} target="_blank" rel="noopener noreferrer" title={software.homepage}>
                  {software.homepage.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                </a>
              </span>
            </div>
          </div>
          {!isWebTool && (
          <details className="sha-block">
            <summary className="sha-head">
              <span className="sha-label">文件校验</span>
              <span className="sha-state">
                {checksumEntries.length > 0 ? `含官方校验值 · ${checksumEntries.length} 个平台` : '官方未提供'}
              </span>
            </summary>
            <div className="sha-body">
            {checksumEntries.length > 0 ? (
              checksumEntries.length === 1 ? (
                <div className="sha-single">
                  <code className="sha-value">{checksumEntries[0].hash}</code>
                  <CopyButton text={checksumEntries[0].hash} label="复制" copiedLabel="已复制" />
                </div>
              ) : (
                <ul className="sha-list">
                  {checksumEntries.map(({ platform, hash, cmd }) => (
                    <li className="sha-row" key={platform}>
                      <span className="sha-platform">{PLATFORM_LABELS[platform] ?? platform}</span>
                      <code className="sha-value">{hash}</code>
                      <div className="sha-actions">
                        <CopyButton text={hash} label="复制" copiedLabel="已复制" />
                        <CopyButton text={cmd} label="命令" copiedLabel="已复制命令" />
                      </div>
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <>
                <code className="sha-value sha-empty">（官方暂未提供该校验和）</code>
                <div className="sha-hint">
                  可前往
                  <a href={software.homepage} target="_blank" rel="noopener noreferrer">官方网站</a>
                  查看官方校验和，或下载后按下方命令自行计算核对。
                </div>
              </>
            )}
            <div className="sha-hint">
              <b>Windows PowerShell：</b><code>Get-FileHash "文件名" -Algorithm SHA256</code>
              {' '}· <b>macOS/Linux：</b><code>shasum -a 256 "文件名"</code>
              {' '}· <b>CMD：</b><code>certutil -hashfile "文件名" SHA256</code>
            </div>
            </div>
          </details>
          )}

          {/* 版本依据：用可核实的事实说明「当前版本是否可视为最新」 */}
          {!isWebTool && software.versionEvidence && (
            <details className="version-evidence">
              <summary>
                <span className="ve-title">版本信息核对</span>
                <span className={`ve-badge ve-${software.versionEvidence.confidence}`}>
                  {EVIDENCE_CONFIDENCE_LABEL[software.versionEvidence.confidence]}
                </span>
                <span className="ve-freshness">
                  {FRESHNESS_LABEL[software.versionEvidence.freshness]}
                </span>
              </summary>
              <div className="ve-body">
                <p className="ve-summary">{software.versionEvidence.summary}</p>
                <ul className="ve-signals">
                  {software.versionEvidence.signals.map((signal) => (
                    <li key={signal.key} className={signal.ok ? 've-ok' : 've-warn'}>
                      <span className="ve-mark" aria-hidden="true">{signal.ok ? '\u2713' : '\u0021'}</span>
                      <span className="ve-label">{signal.label}</span>
                      <span className="ve-detail">{signal.detail}</span>
                    </li>
                  ))}
                </ul>
                {software.versionEvidence.source.url && (
                  <p className="ve-source">
                    可打开上游来源自行核对：
                    <a
                      href={software.versionEvidence.source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {software.versionEvidence.source.description}
                    </a>
                  </p>
                )}
                {software.versionEvidence.syncFailure && (
                  <p className="ve-failure">
                    最近一次同步失败（连续 {software.versionEvidence.syncFailure.count} 次）：
                    {software.versionEvidence.syncFailure.error}
                  </p>
                )}
              </div>
            </details>
          )}

          {/* 失效反馈：下载失败或文件不可用时告知站长，累计达阈值后自动置底标注 */}
          {!isWebTool && (
          <div className="detail-report-row">
            <span className="detail-report-hint">
              下载失败或文件无法使用？
            </span>
            {reportState === 'done' ? (
              <span className="dl-report-done" role="status">
                {reportDuplicate
                  ? '你已反馈过该镜像，无需重复提交'
                  : reportHidden
                    ? '已反馈，该镜像将被标记为暂不可用'
                    : '已反馈，感谢你的反馈'}
              </span>
            ) : (
              <button
                type="button"
                className="dl-report-btn"
                onClick={handleReportFailure}
                disabled={reportState === 'sending'}
                title="下载失败或文件无法使用时，可反馈给站长下线该镜像"
              >
                {reportState === 'sending' ? '提交中…' : reportState === 'error' ? '重试' : '反馈下载问题'}
              </button>
            )}
          </div>
          )}
        </div>
      </section>

      {/* 一条命令安装 — 在线工具无安装包，不展示 */}
      {!isWebTool && (
        <section className="reveal">
          <OneLineInstall software={software} />
        </section>
      )}

      {/* 历史版本 — 平铺展示，始终可见；在线工具没有版本归档 */}
      {!isWebTool && (
      <section className="reveal">
        <article className="content-card">
          <header className="content-card-head">
            <h2 className="content-card-title">
              <span className="cc-icon">{'\u22c5'}</span>
              历史版本
            </h2>
            <p className="content-card-sub">
              需要旧版本或兼容老软件时在这里选（最多 10 个，均为 {PLATFORM_LABELS_FULL[historyPlatform]} 版）。
              平时直接下载上方最新版即可；每个版本都可以换源或复制链接。
            </p>
          </header>
          <div className="content-card-body">
            <VersionHistory software={software} platform={historyPlatform} />
          </div>
        </article>
      </section>
      )}

      {/* 开发者接口 — 元数据 API 与更新订阅，服务脚本 / CI 自动化 */}
      <section className="reveal">
        <DeveloperPanel software={software} />
      </section>

      {/* 内容深度：镜像机制说明，既服务搜索引擎（可见正文），也帮助首次来访者理解下载方式 */}
      <section className="reveal">
        <article className="content-card">
          <header className="content-card-head">
            <h2 className="content-card-title">
              <span className="cc-icon">{'\u2139'}</span>
              {isWebTool ? `关于在线工具 ${software.name}` : `为什么用国内镜像下载 ${software.name}`}
            </h2>
          </header>
          <div className="content-card-body">
            <p className="mirror-intro-text">
              {isWebTool ? webToolIntro(software.name) : mirrorIntro(software.name)}
            </p>
          </div>
        </article>
      </section>

      {/* 相关软件 */}
      {related.length > 0 && (
        <section className="reveal">
          <article className="content-card">
            <header className="content-card-head">
              <h2 className="content-card-title">
                <span className="cc-icon">{'\u25c7'}</span>
                相关软件
                <span className="content-card-count">{related.length} 个</span>
              </h2>
              <p className="content-card-sub">
                按用途与关键词相似度排序；相近条目不足时用同类工具补齐。点击可查看详情。
              </p>
            </header>
            <div className="content-card-body">
              <div className="related-list">
                {related.map((s) => (
                  <Link className="related-item" key={s.id} to={`/software/${s.id}`}>
                    <div className="related-info">
                      <div className="related-name-row">
                        <span className="related-name">{s.name}</span>
                        <span className="related-ver">{s.webTool ? '在线' : `v${s.version}`}</span>
                      </div>
                      <div className="related-desc">{s.description}</div>
                    </div>
                    <span className="related-arrow" aria-hidden="true">{'\u2192'}</span>
                  </Link>
                ))}
              </div>
            </div>
          </article>
        </section>
      )}


      {/* 手机端底部常驻下载条：主按钮滚出视口后出现，桌面端 CSS 隐藏 */}
      {!isWebTool && showMobileCta && (
        <div className="mobile-cta-bar" role="region" aria-label="快速下载">
          <div className="mobile-cta-info">
            <span className="mobile-cta-name">{software.name}</span>
            <span className="mobile-cta-meta">
              {officiallyUnavailable
                ? '前往官方网站下载'
                : `${ctaPlatform ? `${PLATFORM_LABELS_FULL[ctaPlatform]} 版 · ` : ''}${formatFileSize(software.size)}`}
            </span>
          </div>
          {officiallyUnavailable ? (
            <a
              className="btn btn-primary mobile-cta-btn"
              href={software.homepage}
              target="_blank"
              rel="noopener noreferrer"
            >
              前往官网 <span className="arrow">{'\u2197'}</span>
            </a>
          ) : (
            <button
              className="btn btn-primary mobile-cta-btn"
              type="button"
              onClick={() => setDlDialogOpen(true)}
              onMouseEnter={preloadDownloadDialog}
              onTouchStart={preloadDownloadDialog}
            >
              {ctaLabel} <span className="arrow">{'\u2193'}</span>
            </button>
          )}
        </div>
      )}

      {/* 下载源选择弹窗（在线工具不需要） */}
      {!isWebTool && dlDialogOpen && (
        <Suspense fallback={null}>
          <DownloadDialog
            software={software}
            open={dlDialogOpen}
            onClose={() => setDlDialogOpen(false)}
            initialVersion={initialVersion}
            initialPlatform={initialPlatform ?? undefined}
          />
        </Suspense>
      )}
    </>
  );
}
