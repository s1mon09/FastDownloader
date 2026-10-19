import { Link } from 'react-router-dom';
import type { DownloadRecord } from '../../downloads';
import { hasNewerVersion } from '../../downloads';
import type { FavoriteItem } from '../../favorites';
import { formatRelativeTime, type RecentItem } from '../../recent';

type HomePersonalActivityProps = {
  visible: boolean;
  favorites: FavoriteItem[];
  recentViews: RecentItem[];
  downloads: DownloadRecord[];
  /** 当前目录中「软件 id → 最新版本号」映射，用于判断收藏是否有新版本 */
  catalogVersions: Record<string, string>;
  onClearFavorites: () => void;
  onClearRecentViews: () => void;
  onClearDownloads: () => void;
};

/** 本机私有数据区：收藏、最近浏览和下载历史 */
export default function HomePersonalActivity({
  visible,
  favorites,
  recentViews,
  downloads,
  catalogVersions,
  onClearFavorites,
  onClearRecentViews,
  onClearDownloads,
}: HomePersonalActivityProps) {
  if (!visible) return null;

  // 收藏中「有新版本」的条目：收藏时记录的版本低于当前目录版本
  const updatedFavorites = favorites
    .filter((favorite) => {
      const current = catalogVersions[favorite.id];
      return Boolean(favorite.version && current && hasNewerVersion(favorite.version, current));
    })
    .map((favorite) => ({
      favorite,
      current: catalogVersions[favorite.id],
    }));

  return (
    <>
      {favorites.length > 0 && (
        <section className="recent-section fav-section reveal" aria-label="收藏夹">
          <div className="recent-head">
            <span className="recent-title fav-title">{'\u2605'} 收藏夹</span>
            <button type="button" className="recent-clear-btn" onClick={onClearFavorites}>
              清空
            </button>
          </div>
          {updatedFavorites.length > 0 && (
            <div className="fav-update-banner" role="status">
              <span className="fav-update-icon" aria-hidden="true">{'\u2191'}</span>
              <span>
                收藏中有 <b>{updatedFavorites.length}</b> 个软件发布了新版本，点击带「有新版本」标记的条目即可查看。
              </span>
            </div>
          )}
          <div className="recent-chips">
            {favorites.slice(0, 12).map((favorite) => {
              const current = catalogVersions[favorite.id];
              const hasUpdate = Boolean(
                favorite.version && current && hasNewerVersion(favorite.version, current),
              );
              return (
                <Link
                  key={favorite.id}
                  to={`/software/${encodeURIComponent(favorite.id)}`}
                  className={`recent-chip fav-chip${hasUpdate ? ' fav-chip-update' : ''}`}
                  title={
                    hasUpdate
                      ? `你收藏时是 v${favorite.version}，当前最新为 v${current}`
                      : `${favorite.name} · ${formatRelativeTime(favorite.favoritedAt)}`
                  }
                >
                  <span className="recent-chip-name">
                    {favorite.name}
                    {hasUpdate && <span className="fav-update-badge">有新版本</span>}
                  </span>
                  <span className="recent-chip-time">
                    {hasUpdate ? `v${favorite.version} → v${current}` : formatRelativeTime(favorite.favoritedAt)}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {recentViews.length > 0 && (
        <section className="recent-section reveal" aria-label="最近浏览">
          <div className="recent-head">
            <span className="recent-title">{'\u23f1'} 最近浏览</span>
            <button type="button" className="recent-clear-btn" onClick={onClearRecentViews}>
              清空
            </button>
          </div>
          <div className="recent-chips">
            {recentViews.slice(0, 8).map((item) => (
              <Link
                key={item.id}
                to={`/software/${encodeURIComponent(item.id)}`}
                className="recent-chip"
                title={`${item.name} · ${formatRelativeTime(item.visitedAt)}`}
              >
                <span className="recent-chip-name">{item.name}</span>
                <span className="recent-chip-time">{formatRelativeTime(item.visitedAt)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {downloads.length > 0 && (
        <section className="recent-section dl-hist-section reveal" aria-label="我的下载">
          <div className="recent-head">
            <span className="recent-title dl-hist-title">{'\u2913'} 我的下载</span>
            <button type="button" className="recent-clear-btn" onClick={onClearDownloads}>
              清空
            </button>
          </div>
          <div className="recent-chips">
            {downloads.slice(0, 8).map((item) => (
              <Link
                key={`${item.id}-${item.platform}`}
                to={`/software/${encodeURIComponent(item.id)}`}
                className="recent-chip dl-hist-chip"
                title={`${item.name} v${item.version} · ${item.platform} · ${item.source}`}
              >
                <span className="recent-chip-name">{item.name}</span>
                <span className="recent-chip-time">
                  {item.platform} · {formatRelativeTime(item.downloadedAt)}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
