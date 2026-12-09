import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import type { SoftwareEntry } from '../types';
import { CATEGORY_LABELS } from '../types';
import { getCatalog } from '../api';
import { readCachedCatalog, writeCachedCatalog } from '../catalogCache';
import { clientSearch } from '../search';
import { getRecentViews } from '../recent';
import { getFavorites } from '../favorites';
import { CategoryIcon } from './icons';
import { softwareIconUrl } from '../softwareIcons';

/**
 * 全局命令面板（Ctrl/Cmd+K）
 *
 * 在任意页面按下 Ctrl/Cmd+K 呼出，一个输入框即可：
 * - 搜索软件并直达详情页
 * - 快速跳转到各功能页（GitHub 加速 / 镜像状态 / 最近更新）
 * - 直接回到最近浏览或收藏的软件
 *
 * 键盘操作：↑↓ 选择、Enter 执行、Esc 关闭；输入框为空时展示导航与历史。
 */

/** 页面导航命令 */
const NAV_COMMANDS = [
  { id: 'nav-home', label: '软件目录', hint: '浏览全部软件', path: '/', icon: '\u25a4', keywords: 'home catalog 首页 软件 目录 全部' },
  { id: 'nav-kits', label: '装机清单', hint: '按场景一次装齐常用软件', path: '/kits', icon: '\u25a3', keywords: 'kits 装机 清单 场景 打包 前端 python 必备 一次装齐' },
  { id: 'nav-github', label: 'GitHub 加速', hint: '代理下载 / 加速链接', path: '/github', icon: '\u26a1', keywords: 'github 加速 proxy release raw 代理' },
  { id: 'nav-status', label: '镜像状态', hint: '镜像可用性与延迟看板', path: '/status', icon: '\u25c9', keywords: 'status mirror 镜像 状态 测速 延迟 可用' },
  { id: 'nav-updates', label: '最近更新', hint: '全站软件版本动态', path: '/updates', icon: '\u21bb', keywords: 'updates 更新 版本 最新 动态' },
  { id: 'nav-tools', label: '在线工具', hint: '加解密 / 编码 / 二维码 / 音乐解锁', path: '/tools', icon: '\u2699', keywords: 'tools 工具 加密 解密 编码 哈希 二维码 密码 ncm qmc 音乐' },
];

/** 面板内统一的可执行条目 */
interface PaletteItem {
  /** 唯一 key */
  key: string;
  /** 主标题 */
  label: string;
  /** 副标题（说明 / 类别） */
  hint: string;
  /** 左侧图标字符（未提供分类图标时使用） */
  icon: string;
  /** 软件分类 key：存在时渲染对应的分类图标 */
  category?: string;
  /** 软件 id：有品牌图标时优先显示，扫读比读字快 */
  swId?: string;
  /** 跳转目标 */
  path: string;
}

interface PaletteSection {
  title: string;
  items: PaletteItem[];
}

export default function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [catalog, setCatalog] = useState<SoftwareEntry[]>(() => readCachedCatalog() ?? []);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // 记录是否已请求过目录，避免每次打开都重复请求
  const fetchedRef = useRef(false);

  // 打开时：重置状态、聚焦输入框、按需拉取目录
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    const raf = requestAnimationFrame(() => inputRef.current?.focus());

    if (!fetchedRef.current) {
      fetchedRef.current = true;
      if (catalog.length === 0) {
        // 优先复用首页写入的会话缓存，避免每次打开面板都打一次 /api/catalog
        const cached = readCachedCatalog();
        if (cached && cached.length > 0) {
          setCatalog(cached);
          return;
        }
        getCatalog({})
          .then((data) => {
            setCatalog(data);
            writeCachedCatalog(data);
          })
          .catch(() => {
            /* 拉取失败时仍可用导航命令 */
          });
      }
    }
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // 打开时锁定背景滚动
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  // 组装分组结果：导航 + 软件（有输入）/ 最近浏览 + 收藏（无输入）
  const sections = useMemo<PaletteSection[]>(() => {
    const q = query.trim();
    if (q) {
      const lower = q.toLowerCase();
      const nav = NAV_COMMANDS.filter(
        (c) => c.label.toLowerCase().includes(lower) || c.keywords.includes(lower),
      ).map<PaletteItem>((c) => ({
        key: c.id,
        label: c.label,
        hint: c.hint,
        icon: c.icon,
        path: c.path,
      }));

      const software = clientSearch(catalog, q)
        .slice(0, 8)
        .map<PaletteItem>((s) => ({
          key: `sw-${s.id}`,
          label: s.name,
          hint: `${CATEGORY_LABELS[s.category] ?? s.category} · v${s.version}`,
          icon: '\u25b8',
          category: s.category,
          swId: s.id,
          path: `/software/${encodeURIComponent(s.id)}`,
        }));

      const result: PaletteSection[] = [];
      if (software.length) result.push({ title: '软件', items: software });
      if (nav.length) result.push({ title: '页面', items: nav });
      return result;
    }

    const recent = getRecentViews().slice(0, 5).map<PaletteItem>((r) => ({
      key: `recent-${r.id}`,
      label: r.name,
      hint: '最近浏览',
      icon: '\u21ba',
      category: r.category,
      swId: r.id,
      path: `/software/${encodeURIComponent(r.id)}`,
    }));
    const favs = getFavorites().slice(0, 5).map<PaletteItem>((f) => ({
      key: `fav-${f.id}`,
      label: f.name,
      hint: '收藏',
      icon: '\u2605',
      category: f.category,
      swId: f.id,
      path: `/software/${encodeURIComponent(f.id)}`,
    }));
    const nav = NAV_COMMANDS.map<PaletteItem>((c) => ({
      key: c.id,
      label: c.label,
      hint: c.hint,
      icon: c.icon,
      path: c.path,
    }));

    const result: PaletteSection[] = [{ title: '页面', items: nav }];
    if (recent.length) result.push({ title: '最近浏览', items: recent });
    if (favs.length) result.push({ title: '收藏', items: favs });
    return result;
  }, [query, catalog]);

  // 扁平化条目，供键盘上下选择
  const flatItems = useMemo(
    () => sections.flatMap((s) => s.items),
    [sections],
  );

  // 结果变化时把选中项重置到第一项
  useEffect(() => {
    setActive(0);
  }, [query]);

  // 选中项滚动到可视区域
  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const execute = useCallback(
    (item: PaletteItem) => {
      onClose();
      navigate(item.path);
    },
    [navigate, onClose],
  );

  // 键盘导航
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((prev) => (flatItems.length ? (prev + 1) % flatItems.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((prev) =>
        flatItems.length ? (prev - 1 + flatItems.length) % flatItems.length : 0,
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = flatItems[active];
      if (item) execute(item);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  if (!open) return null;

  let flatIdx = -1;

  return createPortal(
    <div className="cmd-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cmd-panel" role="dialog" aria-modal="true" aria-label="命令面板">
        {/* 搜索输入 */}
        <div className="cmd-input-row">
          <span className="cmd-input-icon" aria-hidden="true">{'\u2315'}</span>
          <input
            ref={inputRef}
            className="cmd-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="搜索软件，或输入页面名称（如 换源 / github）..."
            aria-label="命令面板搜索"
            autoComplete="off"
            spellCheck={false}
          />
          <kbd className="cmd-esc" aria-hidden="true">Esc</kbd>
        </div>

        {/* 结果列表 */}
        <div className="cmd-list" ref={listRef} role="listbox" aria-label="命令结果">
          {flatItems.length === 0 ? (
            <div className="cmd-empty">
              {query.trim() ? `没有匹配「${query.trim()}」的结果` : '暂无内容'}
            </div>
          ) : (
            sections.map((section) => (
              <div className="cmd-group" key={section.title}>
                <div className="cmd-group-title">{section.title}</div>
                {section.items.map((item) => {
                  const idx = ++flatIdx;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="option"
                      aria-selected={active === idx}
                      data-idx={idx}
                      className={`cmd-item${active === idx ? ' active' : ''}`}
                      onMouseMove={() => setActive(idx)}
                      onClick={() => execute(item)}
                    >
                      <span className="cmd-item-icon" aria-hidden="true">
                        {(() => {
                          const src = item.swId ? softwareIconUrl(item.swId) : null;
                          if (src) {
                            return (
                              <img
                                src={src}
                                alt=""
                                width={15}
                                height={15}
                                loading="lazy"
                                decoding="async"
                                onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
                              />
                            );
                          }
                          return item.category ? <CategoryIcon category={item.category} size={13} /> : item.icon;
                        })()}
                      </span>
                      <span className="cmd-item-label">{item.label}</span>
                      <span className="cmd-item-hint">{item.hint}</span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* 底部按键提示 */}
        <div className="cmd-footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
          <span><kbd>Enter</kbd> 打开</span>
          <span><kbd>Esc</kbd> 关闭</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
