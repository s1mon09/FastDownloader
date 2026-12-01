import { Fragment, lazy, Suspense, useState } from 'react';
import type { ComponentType, LazyExoticComponent } from 'react';
import { ToolIcon } from '../components/icons';

const TOOLS = [
  { id: 'text', group: '文本与数据', label: '文本加密', desc: 'AES-256-GCM 加解密' },
  { id: 'encoding', group: '文本与数据', label: '编码转换', desc: 'Base64 / URL / Hex' },
  { id: 'json', group: '文本与数据', label: 'JSON 工具', desc: '格式化、压缩、校验' },
  { id: 'diff', group: '文本与数据', label: '文本对比', desc: '按行比较增删内容' },
  { id: 'textinsight', group: '文本与数据', label: '文本处理', desc: '统计 / 大小写 / 命名风格' },
  { id: 'timestamp', group: '文本与数据', label: '时间戳', desc: '时间互转与日期计算' },
  { id: 'hash', group: '开发工具', label: '哈希校验', desc: '文本与文件 SHA 摘要' },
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
 * 打开工具箱只下载当前面板，避免把 20 个面板一次性打进首屏。
 */
const PANEL_LOADERS = {
  text: () => import('../components/tools/TextCryptoPanel'),
  encoding: () => import('../components/tools/EncodingPanel'),
  hash: () => import('../components/tools/HashPanel'),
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

  const selectTool = (id: ToolId) => {
    setActive(id);
    // 用 hash 记录当前工具，刷新或分享链接后仍能直达
    window.history.replaceState(null, '', `#${id}`);
  };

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
        <nav className="tools-nav" role="tablist" aria-label="工具列表">
          {TOOLS.map((tool, index) => (
            <Fragment key={tool.id}>
              {index === 0 || TOOLS[index - 1].group !== tool.group ? (
                <div className="tools-nav-group">{tool.group}</div>
              ) : null}
              <button
                type="button"
                role="tab"
                id={`tool-tab-${tool.id}`}
                aria-selected={active === tool.id}
                aria-controls={`tool-panel-${tool.id}`}
                className={`tools-nav-item${active === tool.id ? ' active' : ''}`}
                onClick={() => selectTool(tool.id)}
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
        </nav>

        <section
          className="tools-content"
          role="tabpanel"
          id={`tool-panel-${active}`}
          aria-labelledby={`tool-tab-${active}`}
          tabIndex={-1}
        >
          <Suspense fallback={<div className="tools-panel-loading" role="status">正在加载工具…</div>}>
            {renderPanel(active)}
          </Suspense>
        </section>
      </div>
    </>
  );
}
