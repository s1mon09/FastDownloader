import { useState, useEffect, useCallback, useRef } from 'react';
import type { SyntheticEvent } from 'react';
import { NavLink, Outlet, Link, useNavigate, useLocation, useNavigationType } from 'react-router-dom';
import { API_BASE, checkHealth, getGlobalStats } from '../api';
import { getThemePref, setThemePref, applyTheme, watchSystemTheme, type ThemePref } from '../theme';
import CommandPalette from './CommandPalette';
import InstallPrompt from './InstallPrompt';
import { CATEGORY_META } from '../../../shared/constants';
import webPackage from '../../package.json';

/** 应用版本号（统一管理，避免多处硬编码不一致） */
export const APP_VERSION = `v${webPackage.version}`;

/** 站点上线日期（页脚「稳定运行 N 天」用；与首个提交保持一致，可按需调整） */
const LAUNCH_DATE = new Date('2026-07-24');
/** 项目仓库（页脚 Star 入口） */
const GITHUB_REPO = 'https://github.com/s1mon09/FastDownloader';

/**
 * 页脚作者签名 — 默认只显示一行小字；点击展开「作者的话」、运行天数与站点统计。
 * 统计仅在首次展开时拉取，避免每次进站都请求接口。
 */
function FooterSign() {
  const days = Math.max(1, Math.floor((Date.now() - LAUNCH_DATE.getTime()) / 86400000));
  const [stats, setStats] = useState<{ totalDownloads: number; uniqueSoftware: number } | null>(null);
  const [statsState, setStatsState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');

  const onToggle = (e: SyntheticEvent<HTMLDetailsElement>) => {
    if (e.currentTarget.open && statsState === 'idle') {
      setStatsState('loading');
      getGlobalStats()
        .then((data) => {
          setStats(data);
          setStatsState('ready');
        })
        .catch(() => setStatsState('error'));
    }
  };

  /** 展开后统计尚未返回时给出明确状态，避免用户把占位符误读为「没有数据」 */
  const statsText = (value: number | undefined, format: (v: number) => string) => {
    if (statsState === 'loading' || statsState === 'idle') return '加载中…';
    if (statsState === 'error' || value === undefined) return '暂不可用';
    return format(value);
  };

  return (
    <details className="author-sign" onToggle={onToggle}>
      <summary>
        <span className="sig-line">本站由 1 个人用爱发电维护 · 已稳定运行 {days} 天</span>
      </summary>
      <div className="author-panel">
        <p className="author-note">
          一个人，把官方源搬到离你更近的地方。没有广告、没有付费墙，只有一个想让大家下载快一点的人。
        </p>
        <ul className="author-meta">
          <li>
            <span>上线日期</span>
            <b>{LAUNCH_DATE.toISOString().slice(0, 10)}</b>
          </li>
          <li>
            <span>累计下载</span>
            <b>{statsText(stats?.totalDownloads, (v) => v.toLocaleString())}</b>
          </li>
          <li>
            <span>收录软件</span>
            <b>{statsText(stats?.uniqueSoftware, (v) => String(v))}</b>
          </li>
        </ul>
        <a className="author-link" href={GITHUB_REPO} target="_blank" rel="noreferrer">
          如果它帮到了你，去 GitHub 点个 Star ★
        </a>
      </div>
    </details>
  );
}

/** 从 API_BASE 中提取短主机名用于页脚显示 */
function getBackendHost(): string {
  try {
    const url = new URL(API_BASE);
    return url.host;
  } catch {
    return API_BASE;
  }
}

/** 主题按钮文案：描述当前状态与点击后的下一状态 */
const THEME_LABEL: Record<ThemePref, string> = {
  light: '主题：浅色，点击切换为深色',
  dark: '主题：深色，点击切换为跟随系统',
  system: '主题：跟随系统，点击切换为浅色',
};

/** 链接顺序：浅色 → 深色 → 跟随系统 → 浅色 */
const THEME_NEXT: Record<ThemePref, ThemePref> = {
  light: 'dark',
  dark: 'system',
  system: 'light',
};

/** 主题切换按钮图标：太阳 / 月亮 / 自动（跟随系统） */
function ThemeIcon({ pref }: { pref: ThemePref }) {
  if (pref === 'light') {
    return (
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    );
  }
  if (pref === 'dark') {
    return (
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </svg>
  );
}

function NavIcon({ name }: { name: 'catalog' | 'kits' | 'updates' | 'downloads' | 'github' | 'status' | 'tools' }) {
  const paths = {
    catalog: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
    kits: <><path d="M12 3 3.5 7.5v9L12 21l8.5-4.5v-9L12 3Z" /><path d="M3.5 7.5 12 12l8.5-4.5" /><path d="M12 12v9" /></>,
    updates: <><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></>,
    downloads: <><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M4 19h16" /></>,
    github: <><path d="M9 19c-4 1.5-4-2.5-6-3" /><path d="M15 22v-3.9a3.4 3.4 0 0 0-.9-2.6c3-.3 6.2-1.5 6.2-6.8A5.3 5.3 0 0 0 19.3 5 4.9 4.9 0 0 0 19.2 1S18 0.6 15 2.5a13.4 13.4 0 0 0-7 0C5 .6 3.8 1 3.8 1a4.9 4.9 0 0 0-.1 4A5.3 5.3 0 0 0 2.7 8.7c0 5.3 3.2 6.5 6.2 6.8A3.4 3.4 0 0 0 8 18.1V22" /></>,
    status: <><path d="M3 12h4l3-8 4 16 3-8h4" /></>,
    tools: <><path d="M14.7 6.3a4 4 0 0 0-5 5L3 18l3 3 6.7-6.7a4 4 0 0 0 5-5Z" /><path d="m15 5 4 4" /><path d="M19 3v6M16 6h6" /></>,
  };
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

const NAV_ITEMS = [
  { to: '/', label: '软件目录', icon: 'catalog' as const },
  { to: '/kits', label: '装机清单', icon: 'kits' as const },
  { to: '/updates', label: '最近更新', icon: 'updates' as const },
  { to: '/downloads', label: '历史下载', icon: 'downloads' as const },
  { to: '/github', label: 'GitHub 加速', icon: 'github' as const },
  { to: '/status', label: '镜像状态', icon: 'status' as const },
  { to: '/tools', label: '在线工具', icon: 'tools' as const },
];

/**
 * 页面布局组件
 *
 * 桌面端侧栏默认自动收起为图标栏，悬停、聚焦或固定时展开；移动端切换为抽屉。
 */
export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const navigationType = useNavigationType();
  const scrollPositions = useRef(new Map<string, number>());
  const activeKeyRef = useRef(location.key);
  const [showTop, setShowTop] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const helpPanelRef = useRef<HTMLDivElement>(null);
  const helpTriggerRef = useRef<HTMLButtonElement>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // 移动端导航抽屉开关
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarPinned, setSidebarPinned] = useState(() => {
    try {
      const saved = window.localStorage.getItem('ms_sidebar_pinned');
      if (saved !== null) return saved === 'true';
      // 首次访问：宽屏直接展开带文字的导航。普通用户很难从图标猜出
      // 「合集 / 工具 / 状态」分别是什么，鼠标悬停才展开文字太隐蔽。
      return typeof window !== 'undefined' && window.innerWidth >= 1180;
    } catch {
      return false;
    }
  });
  // 后端真实连接状态（顶栏 ONLINE / OFFLINE 指示）
  const [conn, setConn] = useState<'checking' | 'online' | 'offline'>('checking');
  const [apiVersion, setApiVersion] = useState<string | null>(null);
  // 主题偏好（浅色 / 深色 / 跟随系统），从 localStorage 初始化，与 theme-init.js 保持一致
  const [themePref, setThemePrefState] = useState<ThemePref>(() => getThemePref());

  // 主题：挂载时同步一次（兜底 theme-init.js 未覆盖的场景），并监听系统配色变化
  useEffect(() => {
    applyTheme();
    return watchSystemTheme();
  }, []);

  // 循环切换主题：浅色 → 深色 → 跟随系统 → 浅色
  const cycleTheme = useCallback(() => {
    const next = THEME_NEXT[themePref];
    setThemePref(next); // 写 localStorage 并立即应用
    setThemePrefState(next);
  }, [themePref]);

  // 记住每个历史条目的滚动位置：从详情页返回目录时回到原来的位置，而不是被甩回顶部
  useEffect(() => {
    activeKeyRef.current = location.key;
    const onScroll = () => {
      scrollPositions.current.set(activeKeyRef.current, window.scrollY);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [location.key]);

  // 路由切换：前进/新开页面回到顶部，后退/前进（POP）尽量恢复上次位置，并收起移动端菜单
  useEffect(() => {
    setMenuOpen(false);
    const saved = navigationType === 'POP' ? scrollPositions.current.get(location.key) : undefined;
    if (!saved) {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      return;
    }
    // 返回时目录可能还在异步加载，页面高度不足会滚不到位：逐帧重试几帧等内容撑开
    let attempts = 0;
    let raf = 0;
    const restore = () => {
      window.scrollTo({ top: saved, left: 0, behavior: 'auto' });
      if (Math.abs(window.scrollY - saved) > 2 && attempts < 12) {
        attempts++;
        raf = requestAnimationFrame(restore);
      }
    };
    raf = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(raf);
  }, [location.key, navigationType]);

  useEffect(() => {
    try {
      window.localStorage.setItem('ms_sidebar_pinned', String(sidebarPinned));
    } catch {
      // 存储被禁用时，仅保留当前会话的侧栏状态。
    }
  }, [sidebarPinned]);

  // 滚动监听：控制返回顶部按钮显隐
  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 400);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // 后端连接状态：真实探测 /api/health，定时轮询 + 恢复可见/网络时立即重测
  useEffect(() => {
    let cancelled = false;
    const probe = async () => {
      const res = await checkHealth();
      if (cancelled) return;
      setConn(res.ok ? 'online' : 'offline');
      setApiVersion(res.ok && res.version ? res.version : null);
    };
    probe();
    // 仅在页面可见时轮询：后台标签页的定时请求会被浏览器冻结/取消，
    // 在控制台留下一串无意义的 ERR_ABORTED / ERR_CONNECTION_CLOSED。
    // 回到前台时由下面的 visibilitychange 立即补测，状态不会滞后。
    // 120 秒一次足够及时发现断连；配合服务端 15 秒边缘缓存，
    // 重复探活基本不会穿透到 KV，也减少标签页长期挂着的请求量。
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') probe();
    }, 120000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') probe();
    };
    const onOffline = () => setConn('offline');
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', probe);
    window.addEventListener('offline', onOffline);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', probe);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // 全局键盘快捷键
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Ctrl+K / Cmd+K → 打开/关闭全局命令面板
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setShowHelp(false);
        setPaletteOpen((v) => !v);
      }
      // ? → 显示/隐藏快捷键帮助
      if (e.key === '?' && !e.ctrlKey && !e.metaKey) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
          setShowHelp((v) => !v);
        }
      }
      // Esc → 关闭帮助面板 / 移动端菜单
      if (e.key === 'Escape') {
        setShowHelp(false);
        setMenuOpen(false);
      }
      // g h → 首页
      if (e.key === 'g' && !e.ctrlKey && !e.metaKey) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          const handler = (ev: KeyboardEvent) => {
            if (ev.key === 'h') navigate('/');
            window.removeEventListener('keydown', handler);
          };
          window.addEventListener('keydown', handler);
          setTimeout(() => window.removeEventListener('keydown', handler), 1000);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  useEffect(() => {
    if (!showHelp) return;
    const panel = helpPanelRef.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusable = panel
      ? Array.from(panel.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      ))
      : [];
    focusable[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    panel?.addEventListener('keydown', onKeyDown);
    return () => {
      panel?.removeEventListener('keydown', onKeyDown);
      const returnFocus = previousFocus && previousFocus !== document.body ? previousFocus : helpTriggerRef.current;
      returnFocus?.focus();
    };
  }, [showHelp]);

  const scrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <div className={`app-shell${sidebarPinned ? ' sidebar-pinned' : ''}`}>
      {/* 无障碍：跳到主内容（键盘用户） */}
      <a href="#main-content" className="skip-link">跳到主内容</a>

      {menuOpen && (
        <button
          type="button"
          className="sidebar-scrim"
          aria-label="关闭导航菜单"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <aside id="app-sidebar" className={`app-sidebar${menuOpen ? ' open' : ''}`} aria-label="应用侧边栏">
        <div className="sidebar-brand-row">
          <Link to="/" className="brand" aria-label="返回首页">
            <span className="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3v12" />
                <path d="m7 10 5 5 5-5" />
                <path d="M5 21h14" />
              </svg>
            </span>
            <span className="brand-copy">
              <strong>镜像下载加速站</strong>
              <small>MIRROR_STATION</small>
            </span>
          </Link>
          <button
            type="button"
            className="sidebar-pin"
            onClick={() => setSidebarPinned((value) => !value)}
            aria-label={sidebarPinned ? '取消固定并自动隐藏侧边栏' : '固定展开侧边栏'}
            aria-pressed={sidebarPinned}
            title={sidebarPinned ? '取消固定，恢复自动隐藏' : '固定展开侧边栏'}
          >
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 4h6l-1 5 3 3v2H7v-2l3-3-1-5Z" />
              <path d="M12 14v7" />
            </svg>
          </button>
          <button type="button" className="sidebar-close" onClick={() => setMenuOpen(false)} aria-label="关闭导航菜单">×</button>
        </div>

        <div className="sidebar-section-label">工作台</div>
        <nav id="main-nav" className="nav-links" aria-label="主导航" onClick={() => setMenuOpen(false)}>
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === '/'} className="nav-link" aria-label={item.label} title={item.label}>
              <NavIcon name={item.icon} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-spacer" />

        <div className={`sidebar-service status-${conn}`} title={conn === 'online' ? `服务运行正常 · ${apiVersion ?? 'API 已连接'}` : conn === 'offline' ? `服务连接中断 · ${getBackendHost()}` : '正在检测服务'}>
          <span className="sidebar-service-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 7h16M4 12h16M4 17h16" />
              <circle cx="7" cy="7" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="17" cy="17" r="1" />
            </svg>
          </span>
          <div>
            <strong>{conn === 'online' ? '服务运行正常' : conn === 'offline' ? '服务连接中断' : '正在检测服务'}</strong>
            <span>{conn === 'online' ? apiVersion ?? 'API 已连接' : getBackendHost()}</span>
          </div>
          <span className="status-dot-mark" data-ok={conn === 'online' ? 'true' : 'false'} data-fail={conn === 'offline' ? 'true' : 'false'} />
        </div>

        <div className="sidebar-footer">
          <span>{APP_VERSION}</span>
          <a href={GITHUB_REPO} target="_blank" rel="noreferrer">开源项目 ↗</a>
        </div>
      </aside>

      <div className="app-frame">
        <header className="topbar">
          <div className="container topbar-inner">
            <button
              type="button"
              className="sidebar-toggle"
              onClick={() => setSidebarPinned((value) => !value)}
              aria-label={sidebarPinned ? '取消固定并自动隐藏侧边栏' : '固定展开侧边栏'}
              aria-expanded={sidebarPinned}
              aria-controls="app-sidebar"
              title={sidebarPinned ? '取消固定，恢复自动隐藏' : '固定展开侧边栏（悬停可临时展开）'}
            >
              <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <path d="M9 4v16" />
              </svg>
            </button>
            <button
              className="nav-toggle"
              onClick={() => setMenuOpen((value) => !value)}
              aria-label={menuOpen ? '关闭导航菜单' : '打开导航菜单'}
              aria-expanded={menuOpen}
              aria-controls="app-sidebar"
            >
              <span className="nav-toggle-icon" aria-hidden="true">{menuOpen ? '\u2715' : '\u2630'}</span>
            </button>

            <Link to="/" className="mobile-brand" aria-label="返回首页">
              <span className="brand-mark" aria-hidden="true">{'>'}_</span>
              <strong>MIRROR_STATION</strong>
            </Link>

            {/* 搜索是全站主操作，放在左侧随手可点，右侧只留给全局状态。
                首页已有大号搜索框，顶栏再出现一个同样的输入框等于两个入口争同一个动作，
                所以首页收成一枚图标按钮，点开仍是同一个命令面板 */}
            <button
              className={`cmd-trigger${location.pathname === '/' ? ' is-compact' : ''}`}
              onClick={() => setPaletteOpen(true)}
              title="搜索软件 / 快速跳转 (Ctrl+K)"
              aria-label="打开命令面板"
            >
              <span className="cmd-trigger-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" />
                </svg>
              </span>
              <span className="cmd-trigger-label">搜索软件或页面</span>
              <kbd>Ctrl</kbd><kbd>K</kbd>
            </button>

            <div className="topbar-status">
              <button
                ref={helpTriggerRef}
                className="kbd-hint-btn"
                onClick={() => setShowHelp(true)}
                title="键盘快捷键 (?)"
                aria-label="键盘快捷键"
                aria-expanded={showHelp}
                aria-controls="kbd-help-panel"
              >
                <kbd>?</kbd>
              </button>
              <InstallPrompt />
              <button className="theme-toggle" onClick={cycleTheme} title={THEME_LABEL[themePref]} aria-label={THEME_LABEL[themePref]}>
                <ThemeIcon pref={themePref} />
              </button>
              <span
                className={`status-dot status-${conn}`}
                title={
                  conn === 'online'
                    ? `后端服务正常${apiVersion ? ` · ${apiVersion}` : ''}`
                    : conn === 'offline'
                      ? `无法连接后端服务 (${getBackendHost()})`
                      : '正在检测后端连接…'
                }
              >
                <span className="dot" />
                <span className="status-dot-label">{conn === 'online' ? '在线' : conn === 'offline' ? '离线' : '检测中'}</span>
              </span>
            </div>
          </div>
        </header>

      {/* 页面内容 */}
      <main className="main" id="main-content" tabIndex={-1}>
        <div className="container">
          <Outlet />
        </div>
      </main>

      {/* 返回顶部按钮 */}
      {showTop && (
        <button
          className="back-to-top"
          onClick={scrollToTop}
          title="返回顶部"
          aria-label="返回顶部"
        >
          ↑
        </button>
      )}

      {/* 键盘快捷键帮助面板 */}
      {showHelp && (
        <div
          className="kbd-overlay"
          onClick={() => setShowHelp(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="kbd-help-title"
        >
          <div ref={helpPanelRef} id="kbd-help-panel" className="kbd-help" onClick={(e) => e.stopPropagation()}>
            <div className="kbd-help-header">
              <h3 id="kbd-help-title">键盘快捷键</h3>
              <button
                className="kbd-close"
                onClick={() => setShowHelp(false)}
                aria-label="关闭快捷键帮助面板"
              >
                <span aria-hidden="true">{'\u2715'}</span>
              </button>
            </div>
            <div className="kbd-help-list">
              <div className="kbd-help-row">
                <span className="kbd-help-desc">打开命令面板（搜软件 / 跳页面）</span>
                <span className="kbd-help-keys">
                  <kbd>Ctrl</kbd>+<kbd>K</kbd>
                </span>
              </div>
              <div className="kbd-help-row">
                <span className="kbd-help-desc">聚焦首页搜索框</span>
                <span className="kbd-help-keys">
                  <kbd>/</kbd>
                </span>
              </div>
              <div className="kbd-help-row">
                <span className="kbd-help-desc">返回首页</span>
                <span className="kbd-help-keys">
                  <kbd>g</kbd> <kbd>h</kbd>
                </span>
              </div>
              <div className="kbd-help-row">
                <span className="kbd-help-desc">显示/隐藏此面板</span>
                <span className="kbd-help-keys">
                  <kbd>?</kbd>
                </span>
              </div>
              <div className="kbd-help-row">
                <span className="kbd-help-desc">关闭面板</span>
                <span className="kbd-help-keys">
                  <kbd>Esc</kbd>
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 全局命令面板（Ctrl/Cmd+K） */}
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />

      {/* 页脚 */}
      <footer className="footer">
        <div className="container footer-inner">
          <div className="footer-brand">
            <span className="brand-mark" aria-hidden="true">{'>'}_</span>
            <div>
              <strong>MIRROR_STATION</strong>
              <span>镜像下载加速站 · 官方原版 · 免费加速</span>
            </div>
          </div>
          {/* 后端地址属于运维信息，只在本地开发时露出 */}
          {import.meta.env.DEV && (
            <span className="footer-backend">backend: <b>{getBackendHost()}</b></span>
          )}
        </div>
        <nav className="container footer-cats" aria-label="软件分类">
          {CATEGORY_META.filter((item) => item.key).map((item) => (
            <Link key={item.key} to={`/category/${item.key}`}>{item.label}</Link>
          ))}
          <a href="/feed.xml" type="application/atom+xml">更新订阅</a>
          <a href={`${GITHUB_REPO}#版本自动同步配置versionsync`} target="_blank" rel="noreferrer">适配指南</a>
        </nav>
        <div className="container footer-sign"><FooterSign /></div>
      </footer>
      </div>
    </div>
  );
}
