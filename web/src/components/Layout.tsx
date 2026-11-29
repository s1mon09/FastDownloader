import { useState, useEffect, useCallback } from 'react';
import type { SyntheticEvent } from 'react';
import { NavLink, Outlet, Link, useNavigate, useLocation } from 'react-router-dom';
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

/**
 * 页面布局组件
 *
 * 包含顶部导航栏（品牌标识 + 导航链接 + 连接状态）、
 * 页面内容出口（Outlet）与页脚。
 * 整体采用暗色赛博朋克终端风格。
 *
 * 功能增强：
 * - Ctrl+K 快捷键跳转首页搜索框
 * - 返回顶部浮动按钮
 * - 键盘快捷键帮助面板
 */
export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [showTop, setShowTop] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // 移动端导航抽屉开关
  const [menuOpen, setMenuOpen] = useState(false);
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

  // 路由切换时滚动到顶部（React Router v6 不自动滚动），并收起移动端菜单
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    setMenuOpen(false);
  }, [location.pathname]);

  // 滚动监听：控制返回顶部按钮显隐
  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 400);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // 后端连接状态：真实探测 /api/health，定时轮询 + 恢复可见/网络时立即重测
  useEffect(() => {
    // 隐私自查页不需要后端状态徽标，避免本页触发额外 API 请求。
    if (location.pathname === '/privacy-check') {
      setConn('checking');
      setApiVersion(null);
      return;
    }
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
  }, [location.pathname]);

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

  const scrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <div className="app-shell">
      {/* 无障碍：跳到主内容（键盘用户） */}
      <a href="#main-content" className="skip-link">跳到主内容</a>

      {/* 顶部导航栏 */}
      <header className="topbar">
        <div className="container topbar-inner">
          <Link to="/" className="brand" aria-label="返回首页">
            <span className="brand-mark">{'>'}_</span>
            <span className="brand-name">
              <b>MIRROR</b>
              <span className="dim">_STATION</span>
            </span>
          </Link>

          <button
            className="nav-toggle"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={menuOpen ? '关闭导航菜单' : '打开导航菜单'}
            aria-expanded={menuOpen}
            aria-controls="main-nav"
          >
            <span className="nav-toggle-icon" aria-hidden="true">{menuOpen ? '\u2715' : '\u2630'}</span>
          </button>

          <nav
            id="main-nav"
            className={`nav-links${menuOpen ? ' open' : ''}`}
            aria-label="主导航"
            onClick={() => setMenuOpen(false)}
          >
            <NavLink to="/" end className="nav-link">
              软件目录
            </NavLink>
            <NavLink to="/updates" className="nav-link">
              最近更新
            </NavLink>
            <NavLink to="/downloads" className="nav-link">
              历史下载
            </NavLink>
            <NavLink to="/github" className="nav-link">
              GitHub 加速
            </NavLink>
            <NavLink to="/status" className="nav-link">
              镜像状态
            </NavLink>
            <NavLink to="/privacy-check" className="nav-link">
              隐私自查
            </NavLink>
          </nav>

          <div className="topbar-status">
            <button
              className="cmd-trigger"
              onClick={() => setPaletteOpen(true)}
              title="搜索软件 / 快速跳转 (Ctrl+K)"
              aria-label="打开命令面板"
            >
              <span className="cmd-trigger-icon" aria-hidden="true">{'\u2315'}</span>
              <span className="cmd-trigger-label">搜索</span>
              <kbd>Ctrl</kbd>
              <kbd>K</kbd>
            </button>
            <button
              className="kbd-hint-btn"
              onClick={() => setShowHelp(true)}
              title="键盘快捷键 (?)"
              aria-label="键盘快捷键"
            >
              <kbd>?</kbd>
            </button>
            <InstallPrompt />
            <button
              className="theme-toggle"
              onClick={cycleTheme}
              title={THEME_LABEL[themePref]}
              aria-label={THEME_LABEL[themePref]}
            >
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
              {conn === 'online' ? 'ONLINE' : conn === 'offline' ? 'OFFLINE' : 'CHECKING'}
            </span>
            <span className="sys">{APP_VERSION}</span>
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
          <div className="kbd-help" onClick={(e) => e.stopPropagation()}>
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
          <div className="left">
            <span className="brand-mark" style={{ width: 18, height: 18, fontSize: 10 }}>
              {'>'}_
            </span>
            <span>MIRROR_STATION // 镜像下载加速平台</span>
          </div>
          <span className="sys">
            backend: <b>{getBackendHost()}</b> · 提供国内加速镜像下载
          </span>
        </div>
        <nav className="container footer-cats" aria-label="软件分类">
          {CATEGORY_META.filter((item) => item.key).map((item) => (
            <Link key={item.key} to={`/category/${item.key}`}>
              {item.label}
            </Link>
          ))}
          <a href="/feed.xml" type="application/atom+xml">
            更新订阅
          </a>
          <a
            href={`${GITHUB_REPO}#版本自动同步配置versionsync`}
            target="_blank"
            rel="noreferrer"
          >
            适配指南
          </a>
        </nav>
        <div className="container footer-sign">
          <FooterSign />
        </div>
      </footer>
    </div>
  );
}
