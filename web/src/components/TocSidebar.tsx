import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';

/** 目录条目 */
export interface TocItem {
  /** 目标元素 id（页面中 <section id="..."> 或 <h2 id="...">） */
  id: string;
  /** 侧边栏显示的主标题 */
  label: string;
  /** 可选的副标题（说明该节讲什么） */
  hint?: string;
  /** 标题层级，2=一级小节，3=子小节（用于缩进） */
  depth?: number;
}

/** 顶部导航栏高度 + 呼吸余量，锚点跳转与滚动高亮的统一偏移量 */
const HEADER_OFFSET = 84;

interface TocSidebarProps {
  items: TocItem[];
  /** 侧边栏标题，默认「本页概要」 */
  title?: string;
  /** 目录下方的附加内容（如返回顶部、相关链接） */
  children?: ReactNode;
}

/**
 * 博客式左侧目录侧边栏
 *
 * 功能：
 * - 展示页面概要目录，点击锚点平滑跳转（带顶部栏偏移，标题不被遮挡）
 * - 滚动时自动高亮当前所在小节（scroll-spy）
 * - 支持 URL hash 直接定位
 * - 移动端（<=900px）折叠为可展开的概要和目录
 */
export default function TocSidebar({ items, title = '本页概要', children }: TocSidebarProps) {
  const [activeId, setActiveId] = useState<string>(items[0]?.id ?? '');
  const [mobileOpen, setMobileOpen] = useState(false);
  const ticking = useRef(false);

  // 滚动监听：计算当前位于视口顶部的小节
  useEffect(() => {
    const update = () => {
      ticking.current = false;
      if (items.length === 0) return;

      // 触底时强制高亮最后一项（否则最后几节永远无法激活）
      const reachedBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 4;
      if (reachedBottom) {
        setActiveId(items[items.length - 1].id);
        return;
      }

      let current = items[0].id;
      for (const it of items) {
        const el = document.getElementById(it.id);
        if (!el) continue;
        if (el.getBoundingClientRect().top - HEADER_OFFSET <= 12) {
          current = it.id;
        }
      }
      setActiveId(current);
    };

    const onScroll = () => {
      if (ticking.current) return;
      ticking.current = true;
      window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [items]);

  // 首次挂载：若 URL 带 hash 且命中目录项，立即标记为激活
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (hash && items.some((i) => i.id === hash)) setActiveId(hash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goTo = useCallback((e: ReactMouseEvent, id: string) => {
    e.preventDefault();
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - HEADER_OFFSET;
    window.scrollTo({ top: Math.max(top, 0), behavior: 'smooth' });
    setActiveId(id);
    window.history.replaceState(null, '', `#${id}`);
    setMobileOpen(false);
  }, []);

  if (items.length === 0) return null;

  return (
    <aside className="toc-sidebar" aria-label="本页概要">
      {/* 移动端折叠开关 */}
      <button
        type="button"
        className="toc-mobile-toggle"
        onClick={() => setMobileOpen((v) => !v)}
        aria-expanded={mobileOpen}
        aria-controls="toc-sidebar-nav"
      >
        <span className="toc-mobile-left">
          <span className="toc-mobile-icon" aria-hidden="true">{'\u2630'}</span>
          {title}
          <span className="toc-count">{items.length}</span>
        </span>
        <span className={`toc-mobile-arrow${mobileOpen ? ' open' : ''}`} aria-hidden="true">
          {'\u25BE'}
        </span>
      </button>

      <nav id="toc-sidebar-nav" className={`toc-nav${mobileOpen ? ' open' : ''}`}>
        <div className="toc-head">
          <span className="toc-title">{title}</span>
          <span className="toc-count">{items.length}</span>
        </div>
        <ul className="toc-list">
          {items.map((it, idx) => {
            const active = activeId === it.id;
            return (
              <li key={it.id} className={`toc-li depth-${it.depth ?? 2}`}>
                <a
                  href={`#${it.id}`}
                  className={`toc-link${active ? ' active' : ''}`}
                  onClick={(e) => goTo(e, it.id)}
                  aria-current={active ? 'true' : undefined}
                >
                  <span className="toc-marker" aria-hidden="true">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="toc-link-text">
                    <span className="toc-link-label">{it.label}</span>
                    {it.hint && <span className="toc-link-hint">{it.hint}</span>}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
        {children && <div className="toc-extra">{children}</div>}
      </nav>
    </aside>
  );
}