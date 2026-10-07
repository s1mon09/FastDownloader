import { Link } from 'react-router-dom';
import type { DownloadRecord } from '../../downloads';
import type { FavoriteItem } from '../../favorites';
import { formatRelativeTime, type RecentItem } from '../../recent';

type HomePersonalActivityProps = {
  visible: boolean;
  favorites: FavoriteItem[];
  recentViews: RecentItem[];
  downloads: DownloadRecord[];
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
  onClearFavorites,
  onClearRecentViews,
  onClearDownloads,
}: HomePersonalActivityProps) {
  if (!visible) return null;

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
          <div className="recent-chips">
            {favorites.slice(0, 12).map((favorite) => (
              <Link
                key={favorite.id}
                to={`/software/${encodeURIComponent(favorite.id)}`}
                className="recent-chip fav-chip"
                title={`${favorite.name} · ${formatRelativeTime(favorite.favoritedAt)}`}
              >
                <span className="recent-chip-name">{favorite.name}</span>
                <span className="recent-chip-time">{formatRelativeTime(favorite.favoritedAt)}</span>
              </Link>
            ))}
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
