import { useState, useEffect, memo } from 'react';
import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import type { SoftwareEntry, Platform } from '../types';
import { CATEGORY_LABELS, PLATFORM_LABELS } from '../types';
import { categoryTheme, formatFileSize } from '../utils';
import { highlight } from '../search';
import { isFavorite, toggleFavorite } from '../favorites';
import { getDownloadedVersion, hasNewerVersion } from '../downloads';
import { getSupportedPlatforms, PLATFORM_LABELS_FULL } from '../platform';
import DownloadDialog from './DownloadDialog';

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
}: {
  software: SoftwareEntry;
  highlightQuery?: string;
  /** 当前用户系统：传入时用于标记「本机不支持」并高亮对应平台标签 */
  currentPlatform?: Platform;
}) {
  const theme = categoryTheme(software.category);
  const catStyle = {
    '--cat-color': theme.color,
    '--cat-glow': theme.glow,
  } as CSSProperties;

  // 该软件是否支持用户当前系统（未传入 currentPlatform 时不判定，避免误标）
  const supportsCurrent =
    !currentPlatform || getSupportedPlatforms(software).includes(currentPlatform);

  // 家族父条目（多版本合一）：无自身下载地址，需进入详情页选择具体版本
  const isFamily = Boolean(software.family && software.members?.length);

  // 下载源选择弹窗
  const [dlDialogOpen, setDlDialogOpen] = useState(false);
  // 收藏状态（监听全局事件，与其他位置同步）
  const [favorited, setFavorited] = useState(() => isFavorite(software.id));
  // 用户最近一次下载的版本号（初始为 null，避免在预渲染/SSR 阶段访问 localStorage）
  const [downloadedVersion, setDownloadedVersion] = useState<string | null>(null);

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
    setDlDialogOpen(true);
  };

  // 切换收藏
  const handleToggleFav = () => {
    const next = toggleFavorite({
      id: software.id,
      name: software.name,
      category: software.category,
    });
    setFavorited(next);
  };

  // 软件名高亮 HTML（无高亮时为 null，使用纯文本渲染避免不必要 XSS 面）
  const nameHtml = highlightQuery
    ? highlight(software.name, highlightQuery)
    : null;

  return (
    <article className={`card${supportsCurrent ? '' : ' card-unsupported'}${software.unavailable ? ' card-unavailable' : ''}`} style={catStyle}>
      {/* 终端式标题栏 */}
      <div className="card-head">
        <span className="tl" />
        <span className="tl" />
        <span className="tl" />
        <span className="fname" title={software.id}>
          {software.id}
        </span>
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
        <div className="card-tag-row">
          <span className="tag" style={{ background: 'var(--bg-raised)' }}>
            <span
              aria-hidden="true"
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: theme.color,
                marginRight: 6,
                flexShrink: 0,
              }}
            />
            {CATEGORY_LABELS[software.category] ?? software.category}
          </span>
          <span className="card-platforms" title={`支持平台：${software.platforms.map((p) => PLATFORM_LABELS[p]).join(' / ')}`}>
            {software.platforms.map((p) => (
              <span
                key={p}
                className={`pf-tag pf-${p === 'windows' ? 'win' : p === 'macos' ? 'mac' : 'linux'}${p === currentPlatform ? ' pf-cur' : ''}`}
              >
                {PF_SHORT[p] ?? p}
              </span>
            ))}
          </span>
          {isFamily && (
            <span
              className="card-family-badge"
              title={`含 ${software.members?.length} 个可下载版本，点击可进入详情页选择`}
            >
              多版本 · {software.members?.length} 个版本
            </span>
          )}
          {hasUpdate && downloadedVersion && (
            <span
              className="swap-tag tag-yellow"
              title={`你上次下载的是 v${downloadedVersion}，当前最新为 v${software.version}`}
            >
              有新版本
            </span>
          )}
          {!supportsCurrent && currentPlatform && (
            <span
              className="card-unsupported-badge"
              title={`该软件不支持 ${PLATFORM_LABELS_FULL[currentPlatform]}，可在其他系统上下载使用`}
            >
              本机不支持
            </span>
          )}
          {software.unavailable && (
            <span
              className="card-unavailable-badge"
              title={`已收到 ${software.reportCount ?? 0} 次下载失效反馈，镜像可能已失效，请谨慎下载`}
            >
              暂不可用
            </span>
          )}
        </div>

        <div className="card-title-row">
          <h3 className="card-name">
            {nameHtml ? (
              <Link
                to={`/software/${encodeURIComponent(software.id)}`}
                dangerouslySetInnerHTML={{ __html: nameHtml }}
              />
            ) : (
              <Link to={`/software/${encodeURIComponent(software.id)}`}>
                {software.name}
              </Link>
            )}
          </h3>
          <span className="card-version">{software.version}</span>
        </div>

        <p className="card-desc" title={software.description}>{software.description}</p>

        <div className="card-meta">
          <span>
            <span className="k">size:</span>
            <span className="v">{formatFileSize(software.size)}</span>
          </span>
          <span>
            <span className="k">vendor:</span>
            <span className="v">{software.vendor}</span>
          </span>
        </div>
      </div>

      <div className="card-foot">
        {isFamily ? (
          <Link
            className="btn btn-primary grow"
            to={`/software/${encodeURIComponent(software.id)}`}
            title={`进入详情页选择 ${software.members?.length} 个版本下载`}
          >
            <span className="arrow">{'\u2193'}</span> 选择版本下载
          </Link>
        ) : (
          <button
            className="btn btn-primary grow"
            type="button"
            onClick={handleDownloadClick}
            title={`选择下载源 · ${software.name} ${software.version}`}
          >
            <span className="arrow">{'\u2193'}</span> 镜像下载
          </button>
        )}
        <Link
          className="btn btn-ghost"
          to={`/software/${encodeURIComponent(software.id)}`}
          title="查看详情"
        >
          详情
        </Link>
      </div>

      {/* 下载源选择弹窗（家族父条目无自身下载地址，不渲染） */}
      {!isFamily && (
        <DownloadDialog
          software={software}
          open={dlDialogOpen}
          onClose={() => setDlDialogOpen(false)}
        />
      )}
    </article>
  );
}

const SoftwareCard = memo(SoftwareCardInner);
export default SoftwareCard;
