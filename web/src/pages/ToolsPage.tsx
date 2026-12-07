import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentType, KeyboardEvent, LazyExoticComponent } from 'react';
import { ToolIcon } from '../components/icons';

const TOOLS = [
  { id: 'text', group: '文本与数据', label: '文本加密', desc: 'AES-256-GCM 加解密' },
  { id: 'encoding', group: '文本与数据', label: '编码转换', desc: 'Base64 / URL / Hex' },
  { id: 'json', group: '文本与数据', label: 'JSON 工具', desc: '格式化、压缩、校验' },
  { id: 'diff', group: '文本与数据', label: '文本对比', desc: '按行比较增删内容' },
  { id: 'textinsight', group: '文本与数据', label: '文本处理', desc: '统计 / 大小写 / 命名风格' },
  { id: 'timestamp', group: '文本与数据', label: '时间戳', desc: '时间互转与日期计算' },
  { id: 'hash', group: '开发工具', label: '哈希校验', desc: '文本与文件 SHA 摘要' },
  { id: 'checksum', group: '开发工具', label: '文件校验', desc: '与软件官方 SHA-256 自动比对' },
  { id: 'password', group: '开发工具', label: '密码生成', desc: '高强度随机密码' },
  { id: 'jwt', group: '开发工具', label: 'JWT 解码', desc: '查看 header / payload' },
  { id: 'regex', group: '开发工具', label: '正则测试', desc: '匹配、高亮与分组' },
  { id: 'uuid', group: '开发工具', label: 'UUID / ULID', desc: '批量生成唯一 ID' },
  { id: 'convert', group: '开发工具', label: '颜色与进制', desc: 'HEX/RGB/HSL、2-36 进制' },
  { id: 'network', group: '开发工具', label: 'URL 与 IP', desc: 'URL 解析、CIDR 子网' },
  { id: 'file', group: '文件与媒体', label: '文件加密', desc: '本地文件 AES 加解密' },
  { id: 'image', group: '文件与媒体', label: '图片压缩', desc: '压缩与格式转换' },
  { id: 'qr', group: '文件与媒体', label: '二维码', desc: '生成与图片识别' },
  { id: 'music', group: '文件与媒体', label: '音乐解锁', desc: 'NCM / QMC 本地解密' },
  { id: 'unit', group: '计算与趣味', label: '单位换算', desc: '长度 / 重量 / 数据 / 温度' },
  { id: 'random', group: '计算与趣味', label: '随机决定', desc: '抽签 / 骰子 / 硬币' },
  { id: 'pomodoro', group: '计算与趣味', label: '番茄钟', desc: '专注与休息计时' },
] as const;

type ToolId = (typeof TOOLS)[number]['id'];

/**
 * 面板加载器：懒加载与悬停预取共用同一份模块路径。
 * 打开工具箱只下载当前面板，避免把 21 个面板一次性打进首屏。
 */
const PANEL_LOADERS = {
  text: () => import('../components/tools/TextCryptoPanel'),
  encoding: () => import('../components/tools/EncodingPanel'),
  hash: () => import('../components/tools/HashPanel'),
  checksum: () => import('../components/ChecksumVerifier'),
  json: () => import('../components/tools/JsonPanel'),
  diff: () => import('../components/tools/DiffPanel'),
  textinsight: () => import('../components/tools/TextInsightPanel'),
  timestamp: () => import('../components/tools/TimestampPanel'),
  password: () => import('../components/tools/PasswordPanel'),
  jwt: () => import('../components/tools/JwtPanel'),
  regex: () => import('../components/tools/RegexPanel'),
  uuid: () => import('../components/tools/UuidPanel'),
  convert: () => import('../components/tools/ConvertPanel'),
  network: () => import('../components/tools/NetworkPanel'),
  unit: () => import('../components/tools/UnitPanel'),
  qr: () => import('../components/tools/QrPanel'),
  image: () => import('../components/tools/ImageCompressPanel'),
  file: () => import('../components/tools/FileCryptoPanel'),
  music: () => import('../components/tools/MusicUnlockPanel'),
  random: () => import('../components/tools/RandomPanel'),
  pomodoro: () => import('../components/tools/PomodoroPanel'),
} satisfies Record<ToolId, () => Promise<{ default: ComponentType }>>;

const PANEL_COMPONENTS = {
  text: lazy(PANEL_LOADERS.text),
  encoding: lazy(PANEL_LOADERS.encoding),
  hash: lazy(PANEL_LOADERS.hash),
  checksum: lazy(PANEL_LOADERS.checksum),
  json: lazy(PANEL_LOADERS.json),
  diff: lazy(PANEL_LOADERS.diff),
  textinsight: lazy(PANEL_LOADERS.textinsight),
  timestamp: lazy(PANEL_LOADERS.timestamp),
  password: lazy(PANEL_LOADERS.password),
  jwt: lazy(PANEL_LOADERS.jwt),
  regex: lazy(PANEL_LOADERS.regex),
  uuid: lazy(PANEL_LOADERS.uuid),
  convert: lazy(PANEL_LOADERS.convert),
  network: lazy(PANEL_LOADERS.network),
  unit: lazy(PANEL_LOADERS.unit),
  qr: lazy(PANEL_LOADERS.qr),
  image: lazy(PANEL_LOADERS.image),
  file: lazy(PANEL_LOADERS.file),
  music: lazy(PANEL_LOADERS.music),
  random: lazy(PANEL_LOADERS.random),
  pomodoro: lazy(PANEL_LOADERS.pomodoro),
} satisfies Record<ToolId, LazyExoticComponent<ComponentType>>;

/** 悬停 / 聚焦时预取面板 chunk，让点击切换接近即时 */
function preloadPanel(id: ToolId) {
  void PANEL_LOADERS[id]();
}

function readInitialTool(): ToolId {
  const hash = window.location.hash.replace(/^#/, '');
  return TOOLS.some((tool) => tool.id === hash) ? (hash as ToolId) : 'text';
}

function renderPanel(active: ToolId) {
  const Panel = PANEL_COMPONENTS[active];
  return <Panel />;
}

export default function ToolsPage() {
  const [active, setActive] = useState<ToolId>(readInitialTool);
  const [filter, setFilter] = useState('');
  const normalizedFilter = filter.trim().toLowerCase();
  const matchingTools = useMemo(
    () => (normalizedFilter
      ? TOOLS.filter((tool) =>
          `${tool.label} ${tool.desc} ${tool.group} ${tool.id}`.toLowerCase().includes(normalizedFilter),
        )
      : TOOLS),
    [normalizedFilter],
  );
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const hasMatches = matchingTools.length > 0;
  // 筛选命中的首项在 effect 同步 active 之前就作为展示项，避免一帧内 tabpanel 指向不可见标签
  const effectiveActive: ToolId =
    hasMatches && !matchingTools.some((tool) => tool.id === active)
      ? matchingTools[0].id
      : active;
  const activeTool = TOOLS.find((tool) => tool.id === effectiveActive) ?? TOOLS[0];

  const selectTool = (id: ToolId) => {
    setActive(id);
    // 用 hash 记录当前工具，刷新或分享链接后仍能直达
    window.history.replaceState(null, '', `#${id}`);
  };

  /**
   * WAI-ARIA tabs 键盘操作：方向键在可见标签间循环，Home/End 跳到首尾。
   * 桌面竖排与移动端横排布局不同，上下左右都支持，避免用户按「错误方向」没反应。
   */
  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const lastIndex = matchingTools.length - 1;
    if (lastIndex < 0) return;
    let nextIndex: number | null = null;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        nextIndex = index === lastIndex ? 0 : index + 1;
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        nextIndex = index === 0 ? lastIndex : index - 1;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = lastIndex;
        break;
      default:
        return;
    }
    event.preventDefault();
    const next = matchingTools[nextIndex];
    selectTool(next.id);
    tabRefs.current[next.id]?.focus();
  };

  // 筛选后当前工具不可见时自动切到首个匹配项，保证 tabpanel 始终对应可见标签
  useEffect(() => {
    if (!normalizedFilter || !hasMatches) return;
    if (!matchingTools.some((tool) => tool.id === active)) {
      selectTool(matchingTools[0].id);
    }
  }, [active, hasMatches, matchingTools, normalizedFilter]);

  // 移动端工具条是横向滚动的：切换工具后把当前项滚入可视区，避免激活项藏在滚动区外
  useEffect(() => {
    if (typeof window.matchMedia !== 'function' || !window.matchMedia('(max-width: 900px)').matches) return;
    tabRefs.current[effectiveActive]?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [effectiveActive, normalizedFilter]);

  return (
    <>
      <div className="page-head">
        <div className="page-eyebrow">OFFLINE TOOLKIT</div>
        <h1 className="page-title">
          在线工具<span className="accent">箱</span>
        </h1>
        <p className="page-sub">
          加解密、编码、哈希、开发者工具、二维码、图片压缩与音乐解锁，全部在浏览器本地运行：
          不上传文件、不需要登录，断网也能打开已缓存的工具页。
        </p>
      </div>

      <div className="tools-layout">
        <div className="tools-nav">
          <div className="tools-nav-search">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              className="tools-nav-search-input"
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="搜索工具"
              aria-label="搜索工具"
            />
            {filter && (
              <button
                type="button"
                className="tools-nav-search-clear"
                onClick={() => setFilter('')}
                aria-label="清除工具搜索"
                title="清除"
              >
                {'\u00d7'}
              </button>
            )}
          </div>

          <div className="tools-nav-list" role="tablist" aria-label="工具列表">
            {matchingTools.map((tool, index) => (
              <Fragment key={tool.id}>
                {index === 0 || matchingTools[index - 1].group !== tool.group ? (
                  <div className="tools-nav-group" aria-hidden="true">{tool.group}</div>
                ) : null}
                <button
                  type="button"
                  role="tab"
                  id={`tool-tab-${tool.id}`}
                  aria-selected={effectiveActive === tool.id}
                  aria-controls={`tool-panel-${tool.id}`}
                  tabIndex={effectiveActive === tool.id ? 0 : -1}
                  className={`tools-nav-item${effectiveActive === tool.id ? ' active' : ''}`}
                  ref={(node) => { tabRefs.current[tool.id] = node; }}
                  onClick={() => selectTool(tool.id)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                  onMouseEnter={() => preloadPanel(tool.id)}
                  onFocus={() => preloadPanel(tool.id)}
                >
                  <span className="tools-nav-icon" aria-hidden="true">
                    <ToolIcon tool={tool.id} size={17} />
                  </span>
                  <span className="tools-nav-copy">
                    <strong>{tool.label}</strong>
                    <span>{tool.desc}</span>
                  </span>
                </button>
              </Fragment>
            ))}
            {matchingTools.length === 0 && (
              <p className="tools-nav-empty">没有找到与「{filter.trim()}」匹配的工具</p>
            )}
          </div>
        </div>

        <section
          className={`tools-content${hasMatches ? '' : ' tools-content-empty'}`}
          role={hasMatches ? 'tabpanel' : undefined}
          id={hasMatches ? `tool-panel-${effectiveActive}` : undefined}
          aria-labelledby={hasMatches ? `tool-tab-${effectiveActive}` : undefined}
          tabIndex={-1}
        >
          {hasMatches ? (
            <>
              <header className="tools-content-head">
                <span className="tools-content-icon" aria-hidden="true">
                  <ToolIcon tool={activeTool.id} size={20} />
                </span>
                <div className="tools-content-copy">
                  <h2>{activeTool.label}</h2>
                  <p>{activeTool.desc}</p>
                </div>
                <span className="tools-content-group">{activeTool.group}</span>
              </header>
              <Suspense fallback={<div className="tools-panel-loading" role="status">正在加载工具…</div>}>
                {renderPanel(effectiveActive)}
              </Suspense>
            </>
          ) : (
            <div className="tools-search-empty" role="status">
              <span className="tools-search-empty-mark" aria-hidden="true">⌕</span>
              <strong>没有找到匹配的工具</strong>
              <p>试试「二维码」「哈希」或「图片」等关键词。</p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
