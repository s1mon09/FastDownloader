import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CATEGORY_META } from '../../../shared/constants';
import { getCatalog } from '../api';
import { readCachedCatalog, writeCachedCatalog } from '../catalogCache';
import SoftwareCard from '../components/SoftwareCard';
import { CategoryIcon } from '../components/icons';
import type { SoftwareEntry } from '../types';

/** 站点规范域名（与详情页 / prerender 保持一致） */
const SITE_ORIGIN = 'https://kodao.site';

/**
 * 分类落地页
 *
 * 为「浏览器下载」「开发工具下载」这类按类别搜索的用户提供可索引的入口：
 * 每个分类一个稳定路径 /category/<key>/，静态预渲染出软件列表（不执行 JS 的
 * 爬虫也能读到），前端挂载后从 API 拉取实时版本并渲染可交互卡片。
 */
export default function CategoryPage() {
  const { key = '' } = useParams<{ key: string }>();
  const meta = CATEGORY_META.find((item) => item.key && item.key === key);
  const [items, setItems] = useState<SoftwareEntry[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retryToken, setRetryToken] = useState(0);

  // 切换分类时先用全量缓存立即渲染，再后台刷新；过期响应与卸载后的写入均丢弃。
  useEffect(() => {
    if (!meta) return;
    let cancelled = false;
    const cachedItems = (readCachedCatalog() ?? [])
      .filter((entry) => entry.category === meta.key);
    setItems(cachedItems);
    setState(cachedItems.length > 0 ? 'ready' : 'loading');
    getCatalog({ category: meta.key })
      .then((list) => {
        if (cancelled) return;
        const freshIds = new Set(list.map((entry) => entry.id));
        const merged = [
          ...(readCachedCatalog() ?? []).filter(
            (entry) => entry.category !== meta.key && !freshIds.has(entry.id),
          ),
          ...list,
        ];
        writeCachedCatalog(merged);
        setItems(list);
        setState('ready');
      })
      .catch(() => {
        if (cancelled) return;
        setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [meta, retryToken]);

  // SEO：分类页拥有独立标题、描述与 canonical，避免与首页内容重复
  useEffect(() => {
    if (!meta) return;
    const prevTitle = document.title;
    const descEl = document.querySelector('meta[name="description"]');
    const prevDesc = descEl?.getAttribute('content') ?? '';
    const canonicalEl = document.querySelector('link[rel="canonical"]');
    const prevCanonical = canonicalEl?.getAttribute('href') ?? '';
    const count = items.length > 0 ? `共收录 ${items.length} 款，` : '';
    const isWeb = meta.key === 'web';
    document.title = isWeb
      ? `${meta.label} · 免安装在线使用 | MIRROR_STATION`
      : `${meta.label}下载 · 国内镜像加速 | MIRROR_STATION`;
    descEl?.setAttribute(
      'content',
      isWeb
        ? `${meta.desc}。${count}免费、免登录，打开网站即可使用。`
        : `${meta.desc}。${count}提供官方原版安装包与国内镜像加速下载，免费、免登录，支持断点续传与历史版本。`,
    );
    canonicalEl?.setAttribute('href', `${SITE_ORIGIN}/category/${meta.key}/`);
    return () => {
      document.title = prevTitle;
      descEl?.setAttribute('content', prevDesc);
      canonicalEl?.setAttribute('href', prevCanonical);
    };
  }, [meta, items.length]);

  if (!meta) {
    return (
      <div className="state">
        <div className="empty-mark">[404]</div>
        <h3>分类不存在</h3>
        <p>该分类可能已调整，返回首页按关键词搜索想要的软件。</p>
        <Link to="/" className="btn btn-cyan" style={{ marginTop: 18 }}>
          <span className="arrow">{'>'}</span> 返回首页
        </Link>
      </div>
    );
  }

  const requestUrl = `https://github.com/s1mon09/FastDownloader/issues/new?template=software-request.yml&title=${encodeURIComponent(
    `[收录] 希望收录更多${meta.label}软件`,
  )}`;

  return (
    <div>
      <nav aria-label="面包屑" className="crumbs">
        <Link to="/">首页</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{meta.label}</span>
      </nav>

      <div className="page-head">
        <div className="page-eyebrow">
          <span className="page-eyebrow-icon" aria-hidden="true">
            <CategoryIcon category={meta.key} size={14} />
          </span>
          CATEGORY // {meta.key.toUpperCase()}
        </div>
        <h1 className="page-title">
          {meta.label}
          <span className="accent">{meta.key === 'web' ? '.online' : '.download'}</span>
        </h1>
        <p className="page-sub">
          {meta.desc}
          {items.length > 0 ? ` · 共 ${items.length} 款` : ''}
        </p>
        <div className="category-actions">
          <Link className="btn btn-ghost" to={`/?category=${meta.key}`}>
            在首页筛选与搜索
          </Link>
          <a className="btn btn-ghost" href={requestUrl} target="_blank" rel="noreferrer">
            申请收录
          </a>
        </div>
      </div>

      {/* 分类切换：让从搜索进入分类页的用户不必返回首页即可换类浏览 */}
      <nav className="hero-categories category-switcher" aria-label="切换软件分类">
        <span className="hero-categories-label">其他分类</span>
        {CATEGORY_META.filter((item) => item.key).map((item) => (
          <Link
            key={item.key}
            to={`/category/${item.key}/`}
            className={`hero-category-chip${item.key === meta.key ? ' active' : ''}`}
            aria-current={item.key === meta.key ? 'page' : undefined}
            title={item.desc}
          >
            <span className="hero-category-icon" aria-hidden="true">
              <CategoryIcon category={item.key} size={15} />
            </span>
            <span>{item.label}</span>
          </Link>
        ))}
      </nav>

      {state === 'loading' && (
        <div className="state">
          <div className="empty-mark">[LOADING]</div>
          <h3>正在加载 {meta.label} 软件…</h3>
        </div>
      )}

      {state === 'error' && items.length === 0 && (
        <div className="state">
          <div className="empty-mark">[ERROR]</div>
          <h3>分类加载失败</h3>
          <p>后端暂时不可用，稍后重试或返回首页搜索。</p>
          <button className="btn btn-cyan" style={{ marginTop: 18 }} onClick={() => setRetryToken((value) => value + 1)}>
            重新加载
          </button>
        </div>
      )}

      {state === 'error' && items.length > 0 && (
        <div className="info-banner warn" role="status">
          <div className="info-banner-icon" aria-hidden="true">!</div>
          <div className="info-banner-body">
            <span className="info-banner-title">正在显示缓存内容</span>
            <span className="info-banner-text">刷新失败，当前列表可能不是最新。</span>
          </div>
          <button className="btn btn-ghost" onClick={() => setRetryToken((value) => value + 1)}>
            重试
          </button>
        </div>
      )}

      {items.length > 0 && (
        <>
          <div className="grid">
            {items.map((software) => (
              <SoftwareCard key={software.id} software={software} />
            ))}
          </div>
          <div className="grid-more">
            <Link className="btn" to={`/?category=${meta.key}`}>
              在首页继续筛选 / 搜索
            </Link>
          </div>
        </>
      )}

      {state === 'ready' && items.length === 0 && (
        <div className="state">
          <div className="empty-mark">[EMPTY]</div>
          <h3>该分类暂无可下载软件</h3>
          <p>可以先返回首页浏览其他分类或提交收录申请。</p>
        </div>
      )}
    </div>
  );
}
