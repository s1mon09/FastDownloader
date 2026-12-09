import { Link } from 'react-router-dom';
import type { RankedItem } from '../../api';
import { CATEGORY_LABELS } from '../../types';
import { CATEGORY_META } from '../../../../shared/constants';
import { CategoryIcon } from '../icons';
import LoadingQuips from '../LoadingQuips';

/** 万级数字压缩成「1.2 万」，排行里不必显示精确个位 */
function formatCount(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1).replace(/\.0$/, '')} 万`;
  return n.toLocaleString('zh-CN');
}

/**
 * 首屏热门榜
 *
 * 放在搜索右侧，和 FossHub / winget 的做法一致：首屏除了「搜索」还要有一条
 * 「不知道该搜什么」的路径。原先这块在页面最底部，几乎没人滚到，等于白做。
 */
export function TopRanking({
  items,
  stats,
}: {
  items: RankedItem[];
  /** 全站下载统计，与排行同源，标题右侧显示累计次数 */
  stats?: { totalDownloads: number; uniqueSoftware: number; lastUpdated: string | null } | null;
}) {
  const ranked = items.filter((item) => item.downloads > 0).slice(0, 5);
  if (ranked.length === 0) return null;

  return (
    <aside className="hero-rank" aria-label="热门下载排行">
      <div className="hero-rank-head">
        <span className="hero-rank-title">热门下载</span>
        {stats && <span className="hero-rank-total">累计 {formatCount(stats.totalDownloads)} 次</span>}
      </div>
      <ol className="hero-rank-list">
        {ranked.map((item, index) => (
          <li key={item.id}>
            <Link
              to={`/software/${encodeURIComponent(item.id)}`}
              title={`${item.name} · ${item.downloads} 次下载`}
            >
              <span className={`hero-rank-no${index < 3 ? ' is-top' : ''}`}>{index + 1}</span>
              <span className="hero-rank-name">{item.name}</span>
              <span className="hero-rank-count">{formatCount(item.downloads)}</span>
            </Link>
          </li>
        ))}
      </ol>
      <Link className="hero-rank-foot" to="/updates">
        全部更新动态<span aria-hidden="true">→</span>
      </Link>
    </aside>
  );
}

/** 加载骨架屏 — 品牌感占位 */
export function LoadingState() {
  return (
    <div className="loading-wrap">
      <LoadingQuips />
      <div className="skeleton-grid">
        {[0, 1, 2, 3].map((index) => (
          <div className="skeleton-card" key={index}>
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
    </div>
  );
}

/** 空结果状态 */
export function EmptyState({
  query,
  hint,
  related,
  aiCategory,
  aiResults,
  onReset,
}: {
  query: string;
  hint?: string;
  /** 无结果时按拼写相似度推荐的软件 */
  related?: Array<{ id: string; name: string }>;
  /** AI 从自然语言中识别出的类别 key（用于解释“为什么推荐这些”） */
  aiCategory?: string | null;
  /** AI 兜底搜索的结果；为空时不展示该区块 */
  aiResults?: Array<{ id: string; slug: string; name: string; reason: string }>;
  /** 存在筛选条件时提供一键清除入口 */
  onReset?: () => void;
}) {
  const aiList = aiResults ?? [];
  // 收录申请直达 GitHub Issue 表单：用户搜不到想要的软件时，可以交给维护者适配
  const requestUrl = `https://github.com/s1mon09/FastDownloader/issues/new?template=software-request.yml${
    query.trim() ? `&title=${encodeURIComponent(`[软件申请] ${query.trim()}`)}` : ''
  }`;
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
      {/* AI 兜底：本地关键词没命中时，用语义解析给出最接近的结果 */}
      {aiList.length > 0 && (
        <div className="empty-ai">
          <span className="empty-ai-title">
            AI 理解
            {aiCategory && CATEGORY_LABELS[aiCategory] ? `为「${CATEGORY_LABELS[aiCategory]}」方向` : ''}
            ，为你找到：
          </span>
          <div className="empty-ai-list">
            {aiList.map((item) => (
              <Link
                key={item.id}
                to={`/software/${encodeURIComponent(item.slug)}`}
                className="empty-ai-item"
              >
                <span className="empty-ai-name">{item.name}</span>
                <span className="empty-ai-reason">{item.reason}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
      {related && related.length > 0 && (
        <div className="empty-related">
          <span className="empty-related-title">你可能在找：</span>
          <div className="recent-chips">
            {related.map((sw) => (
              <Link
                key={sw.id}
                to={`/software/${encodeURIComponent(sw.id)}`}
                className="recent-chip"
              >
                <span className="recent-chip-name">{sw.name}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
      {/* 搜索失败时的兜底出口：按分类浏览，避免用户只盯着空结果 */}
      <div className="empty-categories">
        <span className="empty-related-title">或按分类浏览：</span>
        <div className="empty-category-list">
          {CATEGORY_META.filter((item) => item.key).map((item) => (
            <Link
              key={item.key}
              to={`/category/${item.key}`}
              className="empty-category-chip"
              title={item.desc}
            >
              <span className="empty-category-icon" aria-hidden="true">
                <CategoryIcon category={item.key} size={14} />
              </span>
              {item.label}
            </Link>
          ))}
        </div>
      </div>
      <div className="empty-actions">
        <a className="btn btn-ghost" href={requestUrl} target="_blank" rel="noreferrer">
          没找到？申请收录这款软件
        </a>
        {onReset && (
          <button className="btn btn-cyan" type="button" onClick={onReset}>
            清除全部筛选
          </button>
        )}
      </div>
      {/* 搜不到东西常常不是记错了名字，而是本来就不确定该装什么：
          给一条「按场景整包装」的出口，比让用户继续猜关键词有用 */}
      <Link className="empty-kits-link" to="/kits">
        不确定该装什么？看看按场景打包的装机清单 →
      </Link>
    </div>
  );
}

/** 错误状态 */
export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="state error" role="alert">
      <div className="empty-mark">[!]</div>
      <h3>加载失败</h3>
      <p>{message}</p>
      <button className="btn btn-cyan" style={{ marginTop: 18 }} onClick={onRetry}>
        重新加载
      </button>
    </div>
  );
}
