import { Link } from 'react-router-dom';
import type { RankedItem } from '../../api';
import { CATEGORY_LABELS } from '../../types';
import { CATEGORY_META } from '../../../../shared/constants';
import { CategoryIcon } from '../icons';
import LoadingQuips from '../LoadingQuips';

/** 热门下载排行 — 展示下载量 Top 5（仅统计有下载记录的软件） */
export function TopRanking({
  items,
  stats,
}: {
  items: RankedItem[];
  /** 全站下载统计，与排行同源，合并显示避免页面上多出一块孤立数字 */
  stats?: { totalDownloads: number; uniqueSoftware: number; lastUpdated: string | null } | null;
}) {
  const ranked = items.filter((item) => item.downloads > 0).slice(0, 5);
  if (ranked.length === 0) return null;

  return (
    <section className="recent-section rank-section reveal" aria-label="热门下载排行">
      <div className="recent-head">
        <span className="recent-title rank-title">{'\u2666'} 热门下载</span>
        <span className="rank-hint">
          {stats
            ? `累计 ${stats.totalDownloads.toLocaleString()} 次 · ${stats.uniqueSoftware} 款软件`
            : '按下载量实时排序'}
        </span>
      </div>
      <div className="recent-chips">
        {ranked.map((item, index) => (
          <Link
            key={item.id}
            to={`/software/${encodeURIComponent(item.id)}`}
            className="recent-chip rank-chip"
            title={`${item.name} · ${item.downloads} 次下载`}
          >
            <span className={`rank-badge${index < 3 ? ` rank-${index + 1}` : ''}`} aria-hidden="true">
              {String(index + 1).padStart(2, '0')}
            </span>
            <span className="recent-chip-name">{item.name}</span>
            <span className="recent-chip-time">{item.downloads} 次</span>
          </Link>
        ))}
      </div>
    </section>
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
