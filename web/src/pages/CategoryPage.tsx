import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CATEGORY_META } from '../../../shared/constants';
import { getCatalog } from '../api';
import SoftwareCard from '../components/SoftwareCard';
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

  // 切换分类时重新拉取；组件卸载或快速切换时丢弃过期响应
  useEffect(() => {
    if (!meta) return;
    let cancelled = false;
    setState('loading');
    setItems([]);
    getCatalog({ category: meta.key })
      .then((list) => {
        if (cancelled) return;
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
  }, [meta]);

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
        <div className="page-eyebrow">CATEGORY // {meta.key.toUpperCase()}</div>
        <h1 className="page-title">
          {meta.label}
          <span className="accent">{meta.key === 'web' ? '.online' : '.download'}</span>
        </h1>
        <p className="page-sub">
          {meta.desc}
          {state === 'ready' ? ` · 共 ${items.length} 款` : ''}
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

      {state === 'loading' && (
        <div className="state">
          <div className="empty-mark">[LOADING]</div>
          <h3>正在加载 {meta.label} 软件…</h3>
        </div>
      )}

      {state === 'error' && (
        <div className="state">
          <div className="empty-mark">[ERROR]</div>
          <h3>分类加载失败</h3>
          <p>后端暂时不可用，稍后重试或返回首页搜索。</p>
          <button className="btn btn-cyan" style={{ marginTop: 18 }} onClick={() => window.location.reload()}>
            重新加载
          </button>
        </div>
      )}

      {state === 'ready' && (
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
    </div>
  );
}
