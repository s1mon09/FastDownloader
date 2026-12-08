import { useState, useEffect, useRef, memo, lazy, Suspense } from 'react';
import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import type { SoftwareEntry, Platform } from '../types';
import { CATEGORY_LABELS, PLATFORM_LABELS } from '../types';
import { categoryTheme, formatFileSize, formatReleaseDate } from '../utils';
import { highlight } from '../search';
import { isFavorite, toggleFavorite } from '../favorites';
import { getDownloadedVersion, hasNewerVersion } from '../downloads';
import { getSupportedPlatforms, PLATFORM_LABELS_FULL } from '../platform';
import { architectureLabel, recommendPackageArchitecture, supportsDeviceArchitecture } from '../architecture';
import type { DeviceArchitecture } from '../architecture';
import { softwareSlug } from '../../../shared/constants';
import { prefetchSoftwareById } from '../api';
import { softwareIconUrl } from '../softwareIcons';
import { CategoryIcon, PlatformIcon } from './icons';

let detailPagePromise: Promise<typeof import('../pages/SoftwareDetailPage')> | null = null;

function preloadDetailPage() {
  detailPagePromise ??= import('../pages/SoftwareDetailPage');
}

/**
 * 下载弹窗改为按需加载：它包含平台/架构选择、版本历史、测速与校验等大量逻辑，
 * 首页一次渲染上百张卡片，若静态引入会让主包与首屏解析成本明显变大。
 * 只在用户点开（或悬停预取）时才加载独立 chunk。
 */
const DownloadDialog = lazy(() => import('./DownloadDialog'));

/** 平台缩写元数据：用可读短名替代单字母，避免 W/M/L 难以辨识 */
const PF_SHORT: Record<string, string> = {
  windows: 'Win',
  macos: 'Mac',
  linux: 'Linux',
};

/**
 * 软件卡片组件
 *
 * 以"终端窗口"形式展示单个软件条目：标题栏（文件名）、
 * 名称、版本、描述、类别标签、平台支持、文件大小、厂商与镜像下载按钮。
 * 点击"镜像下载"打开下载源选择弹窗。
 * 支持搜索关键词高亮（highlightQuery）。
 *
 * 使用 React.memo 优化：仅当 props 发生浅层变化时才重渲染。
 */
function SoftwareCardInner({
  software,
  highlightQuery,
  currentPlatform,
  currentArchitecture,
  selectable,
  selected,
  onToggleSelect,
}: {
  software: SoftwareEntry;
  highlightQuery?: string;
  /** 当前用户系统：传入时用于标记「本机不支持」并高亮对应平台标签 */
  currentPlatform?: Platform;
  /** 当前设备芯片：仅对明确声明架构支持的软件进行提示与筛选 */
  currentArchitecture?: DeviceArchitecture;
  /** 批量选择模式：标题栏显示勾选框 */
  selectable?: boolean;
  /** 当前卡片是否已勾选 */
  selected?: boolean;
  /** 切换勾选状态 */
  onToggleSelect?: (id: string) => void;
}) {
  const theme = categoryTheme(software.category);
  const catStyle = {
    '--cat-color': theme.color,
    '--cat-glow': theme.glow,
  } as CSSProperties;

  // 该软件是否支持用户当前系统（未传入 currentPlatform 时不判定，避免误标）
  const supportsCurrent = !currentPlatform
    || (getSupportedPlatforms(software).includes(currentPlatform)
      && (!currentArchitecture || supportsDeviceArchitecture(software, currentPlatform, currentArchitecture)));
  const recommendedArchitecture = currentPlatform && currentArchitecture
    ? recommendPackageArchitecture(software, currentPlatform, currentArchitecture)
    : null;
  const cardSizeLabel = currentPlatform === 'windows'
    && (recommendedArchitecture === 'x64'
      || (!recommendedArchitecture && (!currentArchitecture || currentArchitecture === 'x64')))
    ? formatFileSize(software.size)
    : '以所选安装包为准';
  const hasChecksum = Boolean(software.sha256 || Object.values(software.checksums ?? {}).some(Boolean));
  // 发行时间是上游版本更新日期，最后同步时间是目录自动抓取时间，两者含义不同需分别展示
  const releaseLabel = formatReleaseDate(software.releaseDate);
  const syncLabel = formatReleaseDate(software.lastSyncedAt);

  // 家族父条目（多版本合一）：无自身下载地址，需进入详情页选择具体版本
  const isFamily = Boolean(software.family && software.members?.length);
  // 在线工具：无安装包，主操作改为「打开网站」
  const isWebTool = Boolean(software.webTool);

  // 下载源选择弹窗
  const [dlDialogOpen, setDlDialogOpen] = useState(false);
  // 是否已挂载过弹窗：首次打开后才渲染（避免每张卡片都实例化一个隐藏弹窗）
  const [dlDialogMounted, setDlDialogMounted] = useState(false);
  // 品牌图标加载失败时回退为首字母图标
  const [iconFailed, setIconFailed] = useState(false);
  const iconUrl = softwareIconUrl(software.id);
  // 收藏状态（监听全局事件，与其他位置同步）
  const [favorited, setFavorited] = useState(() => isFavorite(software.id));
  // 用户最近一次下载的版本号（初始为 null，避免在预渲染/SSR 阶段访问 localStorage）
  const [downloadedVersion, setDownloadedVersion] = useState<string | null>(null);
  // 详情预取的延时句柄：鼠标快速划过卡片时不该触发预取
  const detailPrefetchTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (detailPrefetchTimer.current !== null) window.clearTimeout(detailPrefetchTimer.current);
  }, []);

  useEffect(() => {
    const refresh = () => setFavorited(isFavorite(software.id));
    window.addEventListener('favorites-change', refresh);
    return () => window.removeEventListener('favorites-change', refresh);
  }, [software.id]);

  // 订阅下载历史变更：仅在浏览器环境（effect 内）读取 localStorage，并同步「有新版本」状态
  useEffect(() => {
    const refresh = () => setDownloadedVersion(getDownloadedVersion(software.id));
    refresh();
    window.addEventListener('downloads-change', refresh);
    return () => window.removeEventListener('downloads-change', refresh);
  }, [software.id]);

  // 已下载过且当前目录版本更高时提示「有新版本」
  const hasUpdate =
    downloadedVersion !== null &&
    Boolean(software.version) &&
    hasNewerVersion(downloadedVersion, software.version);

  // 点击下载按钮 → 打开下载源选择弹窗
  const handleDownloadClick = () => {
    setDlDialogMounted(true);
    setDlDialogOpen(true);
  };

  /**
   * 悬停 / 聚焦时预取弹窗 chunk。
   * 用户从「看到按钮」到「点下去」通常有几百毫秒，预取能让点击后立即打开，
   * 不必等 chunk 下载完成。
   */
  const preloadDownloadDialog = () => {
    void import('./DownloadDialog');
  };

  const preloadDetail = () => {
    preloadDetailPage();
    // 鼠标快速划过列表时不必为每张卡都拉一次详情（约 2 KB）：
    // 停留 120ms 以上才认为用户对这张卡有兴趣，一次滑动浏览因此能省掉十几次请求。
    if (detailPrefetchTimer.current !== null) return;
    detailPrefetchTimer.current = window.setTimeout(() => {
      detailPrefetchTimer.current = null;
      void prefetchSoftwareById(software.id);
    }, 120);
  };

  const cancelPreloadDetail = () => {
    if (detailPrefetchTimer.current !== null) {
      window.clearTimeout(detailPrefetchTimer.current);
      detailPrefetchTimer.current = null;
    }
  };

  // 切换收藏
  const handleToggleFav = () => {
    const next = toggleFavorite({
      id: software.id,
      name: software.name,
      category: software.category,
      version: software.version,
    });
    setFavorited(next);
  };

  // 软件名高亮 HTML（无高亮时为 null，使用纯文本渲染避免不必要 XSS 面）
  const nameHtml = highlightQuery
    ? highlight(software.name, highlightQuery)
    : null;

  return (
    <article className={`card${supportsCurrent ? '' : ' card-unsupported'}${software.unavailable ? ' card-unavailable' : ''}`} style={catStyle}>
      <div className="card-head">
        {iconUrl && !iconFailed ? (
          <span className="card-icon" aria-hidden="true">
            <img
              src={iconUrl}
              alt=""
              width={22}
              height={22}
              loading="lazy"
              decoding="async"
              onError={() => setIconFailed(true)}
            />
          </span>
        ) : (
          <span className="card-monogram" aria-hidden="true">{software.name.trim().slice(0, 1).toUpperCase()}</span>
        )}
        <span className="card-head-copy">
          <span className="card-category">
            <CategoryIcon category={software.category} size={13} />
            {CATEGORY_LABELS[software.category] ?? software.category}
          </span>
          <span className="fname" title={isWebTool ? `${software.id} · 在线工具` : `${software.id} · 当前版本 ${software.version}`}>{softwareSlug(software.id)}</span>
        </span>
        {selectable && !isWebTool && (
          <input
            type="checkbox"
            className="card-select-input"
            checked={Boolean(selected)}
            onChange={() => onToggleSelect?.(software.id)}
            aria-label={`选择 ${software.name}`}
            title={selected ? '取消选择' : '加入批量下载'}
          />
        )}
        <button
          type="button"
          className={`fav-star${favorited ? ' active' : ''}`}
          onClick={handleToggleFav}
          aria-pressed={favorited}
          aria-label={favorited ? '取消收藏' : '收藏软件'}
          title={favorited ? '取消收藏' : '收藏到收藏夹'}
        >
          {favorited ? '\u2605' : '\u2606'}
        </button>
      </div>

      <div className="card-body">
        <div className="card-title-row">
          <h3 className="card-name">
            {nameHtml ? (
              <Link
                to={`/software/${encodeURIComponent(software.id)}`}
                onMouseEnter={preloadDetail}
                onFocus={preloadDetail}
                onMouseLeave={cancelPreloadDetail}
                dangerouslySetInnerHTML={{ __html: nameHtml }}
              />
            ) : (
              <Link
                to={`/software/${encodeURIComponent(software.id)}`}
                onMouseEnter={preloadDetail}
                onFocus={preloadDetail}
                onMouseLeave={cancelPreloadDetail}
              >
                {software.name}
              </Link>
            )}
          </h3>
          <span className="card-version">{isWebTool ? '在线' : `v${software.version}`}</span>
        </div>

        <p className="card-desc" title={software.description}>{software.description}</p>

        <div className="card-tag-row">
          {isWebTool ? (
            <span className="card-platforms" title="无需安装，浏览器打开即用">
              <span className="pf-tag">
                <CategoryIcon category="web" size={12} /> 网页
              </span>
            </span>
          ) : (
            <span className="card-platforms" title={`支持平台：${software.platforms.map((p) => PLATFORM_LABELS[p]).join(' / ')}`}>
              {software.platforms.map((p) => (
                <span
                  key={p}
                  className={`pf-tag pf-${p === 'windows' ? 'win' : p === 'macos' ? 'mac' : 'linux'}${p === currentPlatform ? ' pf-cur' : ''}`}
                >
                  <PlatformIcon platform={p} size={12} />
                  {PF_SHORT[p] ?? p}
                </span>
              ))}
            </span>
          )}
          {isFamily && (
            <span className="card-family-badge" title={`含 ${software.members?.length} 个可下载版本，点击可进入详情页选择`}>
              多版本 · {software.members?.length}
            </span>
          )}
          {hasUpdate && downloadedVersion && (
            <span className="swap-tag tag-yellow" title={`你上次下载的是 v${downloadedVersion}，当前最新为 v${software.version}`}>
              有新版本
            </span>
          )}
          {!supportsCurrent && currentPlatform && (
            <span className="card-unsupported-badge" title={`目录暂未标注该软件支持 ${PLATFORM_LABELS_FULL[currentPlatform]}${currentArchitecture ? ` · ${currentArchitecture}` : ''}，请核对官方下载要求`}>
              暂无本机版本
            </span>
          )}
          {recommendedArchitecture && (
            <span className="card-architecture-badge" title="依据官方发布资产自动推荐，可在下载弹窗中更改">
              推荐 · {architectureLabel(recommendedArchitecture, currentPlatform)}
            </span>
          )}
          {software.unavailable && (
            <span className="card-unavailable-badge" title={software.reportCount ? `已收到 ${software.reportCount} 次下载失效反馈，镜像可能已失效，请谨慎下载` : '上游未提供可直连的安装包，请前往官方网站下载'}>
              暂不可用
            </span>
          )}
          {/* 已提供校验和是常态，不再占用一个标签位；只把「未验证」这一需要用户注意的状态显性化 */}
          {!isWebTool && !hasChecksum && (
            <span
              className="card-verification-badge unverified"
              title="官方暂未提供 SHA-256，下载后请到官网核对签名"
            >
              未验证
            </span>
          )}
        </div>

        <div className="card-meta">
          <span><span className="k">{isWebTool ? '使用方式' : '包体积'}</span><span className="v">{isWebTool ? '浏览器打开' : cardSizeLabel}</span></span>
          {!isWebTool && hasChecksum && (
            <span title="目录提供了至少一个平台的官方 SHA-256 校验和">
              <span className="k">校验</span><span className="v">SHA256 ✓</span>
            </span>
          )}
          <span><span className="k">厂商</span><span className="v">{software.vendor}</span></span>
          {releaseLabel && software.releaseDate && (
            <span title={`官方发布时间：${software.releaseDate}`}>
              <span className="k">官方更新</span><span className="v">{releaseLabel}</span>
            </span>
          )}
          {syncLabel && software.lastSyncedAt && (
            <span title={`本站目录自动同步时间：${software.lastSyncedAt}`}>
              <span className="k">本站同步</span><span className="v">{syncLabel}</span>
            </span>
          )}
        </div>
      </div>

      <div className="card-foot">
        {isWebTool ? (
          <a
            className="btn btn-primary grow"
            href={software.homepage}
            target="_blank"
            rel="noopener noreferrer"
            title={`在浏览器中打开 ${software.name}`}
          >
            <span className="arrow">{'\u2197'}</span> 打开网站
          </a>
        ) : isFamily ? (
          <Link
            className="btn btn-primary grow"
            to={`/software/${encodeURIComponent(software.id)}`}
            onMouseEnter={preloadDetail}
            onFocus={preloadDetail}
            onMouseLeave={cancelPreloadDetail}
            title={`进入详情页选择 ${software.members?.length} 个版本下载`}
          >
            <span className="arrow">{'\u2193'}</span> 选择版本下载
          </Link>
        ) : (
          <button
            className="btn btn-primary grow"
            type="button"
            onClick={handleDownloadClick}
            onMouseEnter={preloadDownloadDialog}
            onFocus={preloadDownloadDialog}
            title={recommendedArchitecture
              ? `获取 ${architectureLabel(recommendedArchitecture, currentPlatform)} 安装包`
              : `查看 ${software.name} 的可用下载版本`}
          >
            <span className="arrow">{'\u2193'}</span> 获取安装包
          </button>
        )}
        <Link
          className="btn btn-ghost"
          to={`/software/${encodeURIComponent(software.id)}`}
          onMouseEnter={preloadDetail}
          onFocus={preloadDetail}
          onMouseLeave={cancelPreloadDetail}
          title="查看详情"
        >
          详情
        </Link>
      </div>

      {/* 下载源选择弹窗（家族父条目无自身下载地址，不渲染）：
          首次打开后才挂载并加载独立 chunk，关闭后保留实例以便再次打开时秒开 */}
      {!isFamily && !isWebTool && dlDialogMounted && (
        <Suspense fallback={null}>
          <DownloadDialog
            software={software}
            open={dlDialogOpen}
            onClose={() => setDlDialogOpen(false)}
          />
        </Suspense>
      )}
    </article>
  );
}

const SoftwareCard = memo(SoftwareCardInner);
export default SoftwareCard;
