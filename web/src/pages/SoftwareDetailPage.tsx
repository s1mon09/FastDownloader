import { useState, useEffect, useCallback, useMemo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import type { SoftwareEntry } from '../types';
import { CATEGORY_LABELS, PLATFORM_LABELS } from '../types';
import { getSoftwareById, getCatalog, ApiError, reportFailure, getDownloadUrl } from '../api';
import { getPrerenderEntry } from '../prerender';
import { softwareSlug } from '../../../shared/constants';
import { categoryTheme, formatFileSize, formatReleaseDate, fileNameFromUrl, buildVerifyCommand } from '../utils';
import { addRecentView } from '../recent';
import { isFavorite, toggleFavorite } from '../favorites';
import { getDownloadedVersion, hasNewerVersion } from '../downloads';
import { getSoftwareTutorial } from '../softwareTutorials';
import type { SwapCommand, InstallStep, TutorialPlugin } from '../softwareTutorials';
import { MIRROR_SOURCES, getMirrorUrl, resolveDownloadUrl } from '../mirrors';
import { resolveInitialPlatform, getSupportedPlatforms, PLATFORM_LABELS_FULL } from '../platform';
import CopyButton from '../components/CopyButton';
import LoadingQuips from '../components/LoadingQuips';
import Explainer, { StepsStrip } from '../components/Explainer';
import DownloadDialog from '../components/DownloadDialog';
import FamilyVariantPicker from '../components/FamilyVariantPicker';
import VersionHistory from '../components/VersionHistory';
import OneLineInstall from '../components/OneLineInstall';

/** 站点规范域名（与 robots.txt / sitemap / 预渲染页保持一致） */
const SITE_ORIGIN = 'https://kodao.site';

/**
 * 「为什么用国内镜像下载」文案（需与 scripts/prerender-seo.mjs 的 mirrorIntro 保持一致，
 * 保证预渲染静态正文与 React 渲染版本内容一致，避免首屏内容跳变）
 */
function mirrorIntro(name: string): string {
  return `本站把 ${name} 的官方安装包接入国内镜像，缓解直连官方源缓慢或超时的问题。下载后建议先校验文件完整性，再按安装指引完成安装；如需加速包管理工具，可使用页面内的换源命令。`;
}

// 预渲染注入的详情页数据由入口 main.tsx 在 React 首次渲染前读取并缓存
// （render 会清空 #root 内静态正文），这里取缓存用于首屏直出；客户端路由跳转时为空。

/** 详情页加载状态 — 有预渲染数据时直出正文（无闪烁），否则展示骨架屏 */
function DetailLoading({ info }: { info?: SoftwareEntry | null }) {
  if (info) {
    const platforms = info.platforms.map((p) => PLATFORM_LABELS[p] ?? p).join(' / ');
    return (
      <main className="seo-prerender" style={{ maxWidth: 920, margin: '0 auto', padding: '24px 16px', lineHeight: 1.7 }}>
        <p style={{ fontSize: 13, color: 'var(--text-dim)' }}>
          <Link to="/">首页</Link> / {info.name}
        </p>
        <h1 style={{ fontSize: 26, margin: '12px 0 8px' }}>{info.name} {info.version} 下载</h1>
        <p>
          {info.name} {info.version} 官方原版 · 支持 {platforms} · {formatFileSize(info.size)} · 国内镜像加速，免费下载。
        </p>
        <p>
          <a className="btn btn-cyan" href={getDownloadUrl(info.id)}>立即下载 {info.name}</a>
        </p>
        <h2 style={{ fontSize: 18, margin: '20px 0 8px' }}>关于 {info.name}</h2>
        <p>{info.description}</p>
        <h2 style={{ fontSize: 18, margin: '20px 0 8px' }}>为什么用国内镜像下载</h2>
        <p>{mirrorIntro(info.name)}</p>
      </main>
    );
  }
  return (
    <div className="detail-skeleton">
      <LoadingQuips />
      <div className="skeleton-line w-40" style={{ height: 28, marginBottom: 14 }} />
      <div className="skeleton-line w-25" style={{ height: 12, marginBottom: 24 }} />
      <div className="detail-skel-grid">
        {Array.from({ length: 3 }).map((_, i) => (
          <div className="skeleton-card reveal" key={i} style={{ animationDelay: `${i * 90}ms` }}>
            <div className="skeleton-card-head">
              <span className="sk-dot" />
              <span className="sk-dot" />
              <span className="sk-dot" />
            </div>
            <div className="skeleton-card-body">
              <div className="skeleton-line w-50" />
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

/** 换源命令分组类型 */
type SwapKind = 'permanent' | 'temporary' | 'rollback' | 'other';

/** 按标题关键字推断换源命令分组 */
function classifySwap(title: string): SwapKind {
  const t = title.toLowerCase();
  if (t.includes('恢复') || t.includes('回滚') || t.includes('取消') || t.includes('unset')) return 'rollback';
  if (t.includes('临时') || t.includes('单次') || t.includes('当次')) return 'temporary';
  if (t.includes('永久') || t.includes('换源') || t.includes('代理') || t.includes('镜像')) return 'permanent';
  return 'other';
}

const SWAP_GROUP_META: Record<SwapKind, { label: string; tagClass: string; order: number; hint: string }> = {
  permanent: { label: '永久换源', tagClass: 'tag-green', order: 0, hint: '写入配置文件，所有后续安装默认走镜像' },
  temporary: { label: '临时换源', tagClass: 'tag-yellow', order: 1, hint: '仅当次安装使用镜像，不修改全局配置' },
  rollback: { label: '恢复官方源', tagClass: 'tag-cyan', order: 2, hint: '取消镜像配置，恢复默认上游源' },
  other: { label: '其他配置', tagClass: 'tag-dim', order: 3, hint: '辅助配置项' },
};

/** 平台标签元数据 */
const PLATFORM_META: Record<string, { label: string; tagClass: string }> = {
  windows: { label: 'Windows', tagClass: 'pf-win' },
  macos: { label: 'macOS', tagClass: 'pf-mac' },
  linux: { label: 'Linux', tagClass: 'pf-linux' },
};

/** 获取命令在某平台下的实际命令文本 */
function getPlatformCmd(c: SwapCommand, platform: 'windows' | 'macos' | 'linux'): string {
  if (platform === 'windows' && c.winCmd) return c.winCmd;
  if (platform === 'macos' && c.macCmd) return c.macCmd;
  if (platform === 'linux' && c.linuxCmd) return c.linuxCmd;
  return c.command;
}

/** 判断命令是否有平台变体 */
function hasPlatformVariant(c: SwapCommand): boolean {
  return !!(c.winCmd || c.macCmd || c.linuxCmd);
}

/** 单条换源命令卡 — 支持平台切换 */
function SwapCommandCard({ cmd }: { cmd: SwapCommand }) {
  const platforms = cmd.platforms ?? ['windows', 'macos', 'linux'];
  const hasVariant = hasPlatformVariant(cmd);
  // 默认选第一个适用平台
  const [activePf, setActivePf] = useState<'windows' | 'macos' | 'linux'>(
    platforms[0] as 'windows' | 'macos' | 'linux',
  );
  const currentCmd = getPlatformCmd(cmd, activePf);

  return (
    <div className="swap-flat-item">
      <div className="swap-flat-title-row">
        <span className="swap-flat-title">{cmd.title}</span>
        <span className="swap-flat-platforms">
          {platforms.map((p) => (
            <span key={p} className={`pf-tag ${PLATFORM_META[p]?.tagClass ?? ''}`}>
              {PLATFORM_META[p]?.label ?? p}
            </span>
          ))}
        </span>
      </div>
      {cmd.desc && <div className="swap-flat-desc">{cmd.desc}</div>}
      {hasVariant && platforms.length > 1 && (
        <div className="swap-pf-tabs" role="tablist">
          {platforms.map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={activePf === p}
              className={`swap-pf-tab ${activePf === p ? 'active' : ''}`}
              onClick={() => setActivePf(p as 'windows' | 'macos' | 'linux')}
            >
              {PLATFORM_META[p]?.label ?? p}
            </button>
          ))}
        </div>
      )}
      <div className="swap-flat-cmd">
        <code>{currentCmd}</code>
        <CopyButton text={currentCmd} label="复制" copiedLabel="已复制" />
      </div>
    </div>
  );
}

/** 换源命令分组平铺展示 — 永久/临时/恢复 分类标签 + 一键复制全部 */
function SwapFlatList({ commands }: { commands: SwapCommand[] }) {
  const groups = useMemo(() => {
    const map = new Map<SwapKind, SwapCommand[]>();
    for (const c of commands) {
      const k = classifySwap(c.title);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(c);
    }
    return Array.from(map.entries())
      .map(([k, items]) => ({ kind: k, items }))
      .sort((a, b) => SWAP_GROUP_META[a.kind].order - SWAP_GROUP_META[b.kind].order);
  }, [commands]);

  const allCmdText = useMemo(
    () => commands
      .map((c) => {
        const pfList = c.platforms ?? ['windows', 'macos', 'linux'];
        const parts: string[] = [`# ${c.title}`];
        for (const pf of pfList) {
          const txt = getPlatformCmd(c, pf as 'windows' | 'macos' | 'linux');
          if (txt) parts.push(`# [${PLATFORM_META[pf]?.label ?? pf}]\n${txt}`);
        }
        return parts.join('\n');
      })
      .join('\n\n'),
    [commands],
  );

  if (commands.length === 0) return null;

  return (
    <div className="swap-groups">
      <div className="swap-copy-all-bar">
        <span className="swap-copy-all-hint">
          共 {commands.length} 条命令，按类型分组展示，按需选用
        </span>
        <CopyButton text={allCmdText} label="复制全部" copiedLabel="已复制全部" />
      </div>
      {groups.map(({ kind, items }) => {
        const meta = SWAP_GROUP_META[kind];
        return (
          <div className="swap-group" key={kind}>
            <div className="swap-group-head">
              <span className={`swap-tag ${meta.tagClass}`}>{meta.label}</span>
              <span className="swap-group-count">{items.length} 条</span>
              <span className="swap-group-hint">{meta.hint}</span>
            </div>
            <div className="swap-flat-list">
              {items.map((c, i) => (
                <SwapCommandCard key={i} cmd={c} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** 安装步骤列表 — 垂直编号 + 可选命令，复用换源命令的复制交互 */
function InstallStepList({ steps }: { steps: InstallStep[] }) {
  if (steps.length === 0) return null;
  return (
    <ol className="tutorial-steps">
      {steps.map((s, i) => (
        <li className="tutorial-step" key={i}>
          <span className="tutorial-step-num" aria-hidden="true">{i + 1}</span>
          <div className="tutorial-step-body">
            <span className="tutorial-step-title">{s.title}</span>
            <span className="tutorial-step-desc">{s.desc}</span>
            {s.command && (
              <div className="tutorial-step-cmd">
                <code>{s.command}</code>
                <CopyButton text={s.command} label="复制" copiedLabel="已复制" />
              </div>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** 插件推荐列表 — 名称 + 用途 + 安装命令 */
function PluginList({ plugins }: { plugins: TutorialPlugin[] }) {
  if (plugins.length === 0) return null;
  return (
    <div className="tutorial-plugins">
      {plugins.map((p) => (
        <div className="tutorial-plugin" key={p.name}>
          <div className="tutorial-plugin-head">
            <span className="tutorial-plugin-name">{p.name}</span>
            <span className="tutorial-plugin-purpose">{p.purpose}</span>
          </div>
          <div className="tutorial-plugin-cmd">
            <code>{p.installCmd}</code>
            <CopyButton text={p.installCmd} label="复制" copiedLabel="已复制" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** 侧边栏板块定义 */
type DetailTab = 'install' | 'swap' | 'plugins' | 'related';

interface TabDef {
  id: DetailTab;
  label: string;
  icon: string;
  count: number;
  hint: string;
  available: boolean;
}

/**
 * 软件详情专题页 /software/:id
 *
 * 三段式布局：
 * 1. 顶部：返回 + 面包屑 + 软件信息卡 + 下载与镜像源（始终可见固定区）
 * 2. 左侧 sticky 侧边栏：板块切换（换源命令/相关软件）+ 软件元信息
 * 3. 右侧主内容区：根据侧边栏选项切换内容
 *
 * SEO 适配：动态 document.title + meta description + 语义化 HTML
 */
export default function SoftwareDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  // 预渲染首屏数据：仅在硬加载且 id 匹配时可用（客户端路由切换后自动失效）
  // 同时兼容版本无关 slug 别名页（/software/<slug> → 缓存条目 id 为版本化 id）
  const prerenderEntry = useMemo(() => {
    const cached = getPrerenderEntry();
    return cached && (cached.id === id || softwareSlug(cached.id) === id) ? cached : null;
  }, [id]);
  const [software, setSoftware] = useState<SoftwareEntry | null>(null);
  // 家族父条目（「多版本合一」条目）与其当前选中的成员 id；非家族时为 null
  const [family, setFamily] = useState<SoftwareEntry | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dlDialogOpen, setDlDialogOpen] = useState(false);
  const [favorited, setFavorited] = useState(false);
  // 用户最近一次下载的版本号（初始为 null，避免在预渲染/SSR 阶段访问 localStorage）
  const [downloadedVersion, setDownloadedVersion] = useState<string | null>(null);
  const [related, setRelated] = useState<SoftwareEntry[]>([]);
  // 当前选中板块（默认 swap；若无 swap 数据则 related）
  const [activeTab, setActiveTab] = useState<DetailTab>('swap');
  // 当前用户系统：用于高亮对应平台标签并提示「本机不支持」，与卡片行为保持一致
  const [currentPlatform] = useState(() => resolveInitialPlatform());
  // 失效反馈状态：idle 未反馈 / sending 提交中 / done 已反馈 / error 提交失败
  const [reportState, setReportState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  // 本次反馈是否使该软件达到「暂不可用」阈值
  const [reportHidden, setReportHidden] = useState(false);
  // 本次反馈是否为重复上报（同一来源已反馈过，未重复计数）
  const [reportDuplicate, setReportDuplicate] = useState(false);

  const fetchDetail = useCallback(() => {
    if (!id) {
      setError('缺少软件 ID');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    getSoftwareById(id)
      .then((data) => {
        if (cancelled) return;
        // 家族父条目：按 ?variant 选择成员，未指定或无效时默认第一个（通常为最新版本）
        if (data.family && data.memberEntries?.length) {
          const wanted = new URLSearchParams(window.location.search).get('variant');
          const chosen = data.memberEntries.find((m) => m.id === wanted) ?? data.memberEntries[0];
          setFamily(data);
          setSelectedVariant(chosen.id);
          setSoftware(chosen);
          setFavorited(isFavorite(chosen.id));
          addRecentView({ id: chosen.id, name: chosen.name, category: chosen.category });
        } else {
          setFamily(null);
          setSelectedVariant(null);
          setSoftware(data);
          setFavorited(isFavorite(data.id));
          addRecentView({ id: data.id, name: data.name, category: data.category });
        }
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        if (e instanceof ApiError) setError(e.message);
        else if (e instanceof Error) setError(e.message);
        else setError('发生未知错误');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    const cleanup = fetchDetail();
    return cleanup;
  }, [fetchDetail]);

  // 切换家族成员：更新选中态并同步 URL ?variant，便于分享与前进/后退
  const handleSelectVariant = useCallback(
    (memberId: string) => {
      if (!family) return;
      const chosen = family.memberEntries?.find((m) => m.id === memberId);
      if (!chosen) return;
      setSelectedVariant(memberId);
      setSoftware(chosen);
      setFavorited(isFavorite(chosen.id));
      const url = new URL(window.location.href);
      url.searchParams.set('variant', memberId);
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    },
    [family],
  );

  // 获取专题教程（换源命令）
  const tutorial = useMemo(
    () => (software ? getSoftwareTutorial(software) : null),
    [software],
  );

  // 当前软件可用的镜像源数量（与下载对话框一致）
  const mirrorCount = useMemo(() => {
    if (!software) return 1;
    const n = MIRROR_SOURCES.filter((s) => getMirrorUrl(s, software) !== null).length;
    return n > 0 ? n : 1;
  }, [software]);

  // 获取同类别相关软件（排除当前，取前 6 个）
  useEffect(() => {
    if (!software) return;
    let cancelled = false;
    getCatalog({ category: software.category })
      .then((list) => {
        if (cancelled) return;
        setRelated(list.filter((s) => s.id !== software.id).slice(0, 6));
      })
      .catch(() => {
        if (cancelled) setRelated([]);
      });
    return () => { cancelled = true; };
  }, [software]);

  const swapCount = tutorial?.swapCommands?.length ?? 0;
  const installCount = tutorial?.installSteps?.length ?? 0;
  const pluginCount = tutorial?.plugins?.length ?? 0;

  // 板块定义
  const tabs: TabDef[] = useMemo(() => [
    {
      id: 'install',
      label: '安装指南',
      icon: '\u2193',
      count: installCount,
      hint: '从安装到首次使用',
      available: installCount > 0,
    },
    {
      id: 'swap',
      label: '换源命令',
      icon: '⇄',
      count: swapCount,
      hint: '切换到国内镜像源',
      available: swapCount > 0,
    },
    {
      id: 'plugins',
      label: '插件推荐',
      icon: '\u25c8',
      count: pluginCount,
      hint: '扩展功能提升效率',
      available: pluginCount > 0,
    },
    {
      id: 'related',
      label: '相关软件',
      icon: '◇',
      count: related.length,
      hint: '同类别其他软件',
      available: related.length > 0,
    },
  ], [installCount, swapCount, pluginCount, related.length]);

  // 初始选中可用板块（仅在软件首次加载时设置默认 tab，避免 related 异步到达后重置用户选择）
  const [tabInitialized, setTabInitialized] = useState(false);
  useEffect(() => {
    if (!software || tabInitialized) return;
    const first = tabs.find((t) => t.available);
    if (first) {
      setActiveTab(first.id);
      setTabInitialized(true);
    }
  }, [software, tabs, tabInitialized]);

  // SEO：动态设置 document.title、meta description、canonical 与结构化数据
  useEffect(() => {
    if (!software) return;
    const prevTitle = document.title;
    const descMeta = document.querySelector('meta[name="description"]');
    const prevDesc = descMeta?.getAttribute('content') ?? '';
    const ogTitleMeta = document.querySelector('meta[property="og:title"]');
    const prevOgTitle = ogTitleMeta?.getAttribute('content') ?? '';
    const ogDescMeta = document.querySelector('meta[property="og:description"]');
    const prevOgDesc = ogDescMeta?.getAttribute('content') ?? '';
    const canonicalLink = document.querySelector('link[rel="canonical"]');
    const prevCanonical = canonicalLink?.getAttribute('href') ?? '';
    // 家族页以父条目为 SEO 主体（canonical 指向父页），成员页用所选成员
    const seoEntry = family ?? software;
    const canonical = `${SITE_ORIGIN}/software/${seoEntry.id}/`;
    const newTitle = family
      ? `${family.name} 全部版本下载 · 国内镜像加速 · 换源命令 | MIRROR_STATION`
      : `${software.name} ${software.version} 下载 · 国内镜像加速 · 换源命令 | MIRROR_STATION`;
    const newDesc = family
      ? `${family.name}（${family.version}）国内加速镜像下载：${family.description} 附各版本换源命令与安装指南。`
      : `${software.name} ${software.version} 国内加速镜像下载，支持 ${software.platforms.map((p) => PLATFORM_LABELS[p] ?? p).join(' / ')} 平台，文件大小 ${formatFileSize(software.size)}，附换源命令与安装指南。`;
    document.title = newTitle;
    if (descMeta) descMeta.setAttribute('content', newDesc);
    if (ogTitleMeta) ogTitleMeta.setAttribute('content', newTitle);
    if (ogDescMeta) ogDescMeta.setAttribute('content', newDesc);
    if (canonicalLink) canonicalLink.setAttribute('href', canonical);
    // 注入 SoftwareApplication 结构化数据。
    // 预渲染的详情页已自带同一份数据（标记 data-prerendered-seo="software"），
    // 此时跳过注入，避免重复；客户端路由切换（无预渲染标记）时才补上。
    const prerendered = document.querySelector('script[data-prerendered-seo="software"]');
    let ld: HTMLScriptElement | null = null;
    if (!prerendered) {
      ld = document.createElement('script');
      ld.type = 'application/ld+json';
      ld.dataset.dynamicSeo = 'software';
      ld.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: seoEntry.name,
        softwareVersion: software.version,
        operatingSystem: 'Windows, macOS, Linux',
        applicationCategory: 'DeveloperApplication',
        description: seoEntry.description,
        url: canonical,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'CNY' },
      });
      document.head.appendChild(ld);
    }
    return () => {
      document.title = prevTitle;
      if (descMeta) descMeta.setAttribute('content', prevDesc);
      if (ogTitleMeta) ogTitleMeta.setAttribute('content', prevOgTitle);
      if (ogDescMeta) ogDescMeta.setAttribute('content', prevOgDesc);
      if (canonicalLink) canonicalLink.setAttribute('href', prevCanonical);
      ld?.remove();
    };
  }, [software, family]);

  // URL hash 同步：支持 #install / #swap / #plugins / #related 直接定位
  useEffect(() => {
    if (!software) return;
    const hash = window.location.hash.slice(1);
    if (hash === 'install' || hash === 'swap' || hash === 'plugins' || hash === 'related') {
      const tab = tabs.find((t) => t.id === hash && t.available);
      if (tab) setActiveTab(hash);
    }
  }, [software, tabs]);

  // 切换板块时同步 URL hash
  const handleTabChange = useCallback((tabId: DetailTab) => {
    setActiveTab(tabId);
    window.history.replaceState(null, '', `#${tabId}`);
  }, []);

  // 监听收藏变更（多标签页/卡片与详情页同步）
  useEffect(() => {
    if (!software) return;
    const refresh = () => setFavorited(isFavorite(software.id));
    window.addEventListener('favorites-change', refresh);
    return () => window.removeEventListener('favorites-change', refresh);
  }, [software]);

  // 监听下载历史变更：仅在浏览器环境（effect 内）读取 localStorage，同步「有新版本」提示
  useEffect(() => {
    if (!software) return;
    const refresh = () => setDownloadedVersion(getDownloadedVersion(software.id));
    refresh();
    window.addEventListener('downloads-change', refresh);
    return () => window.removeEventListener('downloads-change', refresh);
  }, [software]);

  // 切换收藏
  const handleToggleFav = useCallback(() => {
    if (!software) return;
    const next = toggleFavorite({
      id: software.id,
      name: software.name,
      category: software.category,
      version: software.version,
    });
    setFavorited(next);
  }, [software]);

  // 提交「下载失效」反馈：同一详情页生命周期内只提交一次
  const handleReportFailure = useCallback(async () => {
    if (!software || reportState === 'sending' || reportState === 'done') return;
    setReportState('sending');
    try {
      const r = await reportFailure(software.id);
      setReportState('done');
      setReportHidden(r.hidden);
      setReportDuplicate(r.duplicate);
    } catch {
      setReportState('error');
    }
  }, [software, reportState]);

  if (loading) return <DetailLoading info={prerenderEntry} />;

  if (error || !software) {
    return (
      <div className="state error">
        <div className="empty-mark">[404]</div>
        <h3>无法获取软件信息</h3>
        <p>{error ?? '未找到该软件条目'}</p>
        <Link className="btn btn-cyan" style={{ marginTop: 18 }} to="/">
          返回目录
        </Link>
      </div>
    );
  }

  const theme = categoryTheme(software.category);
  const catStyle = {
    '--cat-color': theme.color,
    '--cat-glow': theme.glow,
  } as CSSProperties;
  const releaseDateLabel = formatReleaseDate(software.releaseDate, true);
  /** 目录数据的上游同步时间（含时分，让用户知道版本信息的新鲜度） */
  const syncDateLabel = formatReleaseDate(software.lastSyncedAt, true);

  // 该软件是否支持用户当前系统
  const supportsCurrent = getSupportedPlatforms(software).includes(currentPlatform);

  // 已下载过且当前条目版本更高时，在下载区提示新版本
  const hasUpdate =
    downloadedVersion !== null &&
    Boolean(software.version) &&
    hasNewerVersion(downloadedVersion, software.version);

  /**
   * 上游未提供可直连安装包（目录静态标记，而非用户失效上报）。
   * 此类条目的下载代理会直接返回 410，因此把主按钮换成官网入口。
   */
  const officiallyUnavailable = Boolean(software.unavailable && !software.reportCount);

  const availableTabs = tabs.filter((t) => t.available);

  // 校验和列表：优先按平台展示 checksums，回退到旧字段 sha256（视为 windows）
  const checksumEntries = Object.entries(
    software.checksums && Object.keys(software.checksums).length > 0
      ? software.checksums
      : software.sha256
        ? { windows: software.sha256 }
        : {},
  )
    .filter(([, hash]) => Boolean(hash))
    .map(([platform, hash]) => {
      const p = platform as 'windows' | 'macos' | 'linux';
      // 用真实下载文件名生成校验命令，用户复制后可直接粘贴执行
      const fileName = fileNameFromUrl(resolveDownloadUrl(software, p));
      return { platform: p, hash: hash as string, cmd: buildVerifyCommand(p, fileName) };
    });

  const renderTabContent = (tabId: DetailTab): ReactNode => {
    switch (tabId) {
      case 'install':
        return (
          <article className="content-card">
            <header className="content-card-head">
              <h2 className="content-card-title">
                <span className="cc-icon">{'\u2193'}</span>
                安装指南
                <span className="content-card-count">{installCount} 步</span>
              </h2>
              <p className="content-card-sub">
                从下载到首次使用的完整流程。按 <b>1 → {installCount}</b> 顺序操作即可，含命令的步骤可直接点「复制」粘贴执行。
              </p>
            </header>
            <div className="content-card-body">
              <InstallStepList steps={tutorial?.installSteps ?? []} />

              {tutorial?.firstRun && tutorial.firstRun.length > 0 && (
                <div className="tutorial-sub">
                  <h3 className="tutorial-sub-title">首次启动设置</h3>
                  <InstallStepList steps={tutorial.firstRun} />
                </div>
              )}

              {tutorial?.tips && tutorial.tips.length > 0 && (
                <div className="tutorial-tips" role="note">
                  <span className="tutorial-tips-head">
                    <span className="info-banner-icon" aria-hidden="true">!</span>
                    安全与使用提示
                  </span>
                  <ul className="tutorial-tips-list">
                    {tutorial.tips.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </article>
        );
      case 'swap':
        return (
          <article className="content-card">
            <header className="content-card-head">
              <h2 className="content-card-title">
                <span className="cc-icon">⇄</span>
                换源命令
                <span className="content-card-count">{swapCount} 条</span>
              </h2>
              <p className="content-card-sub">
                装完软件后<b>切换到国内镜像源</b>，下载依赖速度可提升 10-50 倍。命令按<b>永久/临时/恢复</b>分组，永久写入配置、临时仅当次生效、恢复可还原官方源。
              </p>
            </header>
            <div className="content-card-body">
              <SwapFlatList commands={tutorial?.swapCommands ?? []} />
            </div>
          </article>
        );
      case 'plugins':
        return (
          <article className="content-card">
            <header className="content-card-head">
              <h2 className="content-card-title">
                <span className="cc-icon">{'\u25c8'}</span>
                插件推荐
                <span className="content-card-count">{pluginCount} 个</span>
              </h2>
              <p className="content-card-sub">
                精选常用插件与扩展，安装命令可直接复制执行，让软件更好用。
              </p>
            </header>
            <div className="content-card-body">
              <PluginList plugins={tutorial?.plugins ?? []} />
            </div>
          </article>
        );
      case 'related':
        return (
          <article className="content-card">
            <header className="content-card-head">
              <h2 className="content-card-title">
                <span className="cc-icon">◇</span>
                相关软件
                <span className="content-card-count">{related.length} 个</span>
              </h2>
              <p className="content-card-sub">
                同类别（{CATEGORY_LABELS[software.category] ?? software.category}）的其他软件，点击可查看详情与换源命令。
              </p>
            </header>
            <div className="content-card-body">
              {related.length === 0 ? (
                <Explainer variant="warn" noMargin>暂无相关软件数据</Explainer>
              ) : (
                <div className="related-list">
                  {related.map((s) => (
                    <Link className="related-item" key={s.id} to={`/software/${s.id}`}>
                      <div className="related-info">
                        <div className="related-name-row">
                          <span className="related-name">{s.name}</span>
                          <span className="related-ver">v{s.version}</span>
                        </div>
                        <div className="related-desc">{s.description}</div>
                      </div>
                      <span className="related-arrow" aria-hidden="true">{'\u2192'}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </article>
        );
      default:
        return null;
    }
  };

  return (
    <>
      {/* 返回按钮 + 面包屑 */}
      <div className="detail-topbar reveal" style={{ animationDelay: '0ms' }}>
        <button
          className="btn-back"
          type="button"
          onClick={() => navigate(-1)}
          aria-label="返回"
        >
          <span className="back-arrow">{'\u2190'}</span> 返回
        </button>
        <nav className="breadcrumb" aria-label="路径">
          <Link to="/">首页</Link>
          <span className="sep">/</span>
          <Link to={`/?category=${software.category}`}>
            {CATEGORY_LABELS[software.category] ?? software.category}
          </Link>
          <span className="sep">/</span>
          <span className="current">{software.name} v{software.version}</span>
        </nav>
      </div>

      {/* 家族成员回链：直链进入某成员页时，提供返回家族页选择其他版本的入口 */}
      {software.familyId && !family && (
        <div className="detail-family-back reveal" style={{ animationDelay: '30ms' }}>
          <Link to={`/software/${encodeURIComponent(software.familyId)}`}>
            属于「{software.name.replace(/[\s-]*\d[\d.]*$/, '').trim() || software.name}」家族
            <span className="dfb-arrow" aria-hidden="true">· 查看全部版本 →</span>
          </Link>
        </div>
      )}

      {/* 步骤指引条 */}
      <StepsStrip
        steps={[
          { n: 1, label: '查看软件信息' },
          { n: 2, label: '点下载按钮选镜像' },
          { n: 3, label: '按安装指南装好' },
          { n: 4, label: '复制换源命令加速' },
        ]}
      />

      {/* 软件信息卡 */}
      <section className="panel reveal detail-header-panel" style={{ ...catStyle, animationDelay: '60ms' }}>
        <div className="panel-head">
          <span className="label">software_info</span>
        </div>
        <div className="panel-body detail-header">
          <h1 className="detail-title">
            {software.name}
            <span className="ver">v{software.version}</span>
            <button
              type="button"
              className={`fav-star fav-star-lg${favorited ? ' active' : ''}`}
              onClick={handleToggleFav}
              aria-pressed={favorited}
              aria-label={favorited ? '取消收藏' : '收藏软件'}
              title={favorited ? '取消收藏' : '收藏到收藏夹'}
            >
              {favorited ? '\u2605' : '\u2606'}
            </button>
          </h1>
          <div className="detail-tags">
            <span className="tag" style={catStyle}>
              {CATEGORY_LABELS[software.category] ?? software.category}
            </span>
            {software.platforms.map((p) => (
              <span
                key={p}
                className={`pf-tag ${PLATFORM_META[p]?.tagClass ?? ''}${p === currentPlatform ? ' pf-cur' : ''}`}
              >
                {PLATFORM_META[p]?.label ?? p}
              </span>
            ))}
            {!supportsCurrent && (
              <span
                className="card-unsupported-badge"
                title={`该软件不支持 ${PLATFORM_LABELS_FULL[currentPlatform]}，可在其他系统上下载使用`}
              >
                本机不支持
              </span>
            )}
          </div>
          <p className="detail-desc">{software.description}</p>
        </div>
      </section>

      {/* 家族版本选择器：选择后下方下载/校验和/教程/历史版本同步切换 */}
      {family && family.memberEntries && (
        <div className="reveal" style={{ animationDelay: '90ms' }}>
          <FamilyVariantPicker
            members={family.memberEntries}
            selectedId={selectedVariant}
            onSelect={handleSelectVariant}
            familyName={family.name}
          />
        </div>
      )}

      {/* 下载与镜像源 — 固定始终可见区域（不在选项里） */}
      <section className="panel reveal download-zone" style={{ ...catStyle, animationDelay: '120ms' }} aria-label="下载与镜像源">
        <div className="panel-head">
          <span className="label">download_and_mirrors</span>
          <span className="panel-head-hint">{mirrorCount} 个镜像源</span>
        </div>
        <div className="panel-body">
          {software.unavailable && (
            <div className="detail-unavailable-notice" role="note">
              <span className="detail-unavailable-icon" aria-hidden="true">!</span>
              <div className="detail-unavailable-body">
                <span className="detail-unavailable-title">该软件暂不可用</span>
                <span className="detail-unavailable-text">
                  {software.reportCount
                    ? `已收到 ${software.reportCount} 次下载失效反馈，镜像可能已失效或版本已迁移。`
                    : '上游已停止提供可直连的安装包（下载地址会跳转到官网门户页）。'}
                  可尝试其他镜像源，或前往
                  <a href={software.homepage} target="_blank" rel="noopener noreferrer">官方网站</a>
                  下载。
                </span>
              </div>
            </div>
          )}
          {/* 意图对齐标题：明确本页提供「<软件名> 下载」，既是可见正文（利于 SEO），
              也让搜索引擎来客一眼确认落地页与「xxx下载」查询相符 */}
          <div className="dl-intent">
            <h2 className="dl-intent-title">下载 {software.name}</h2>
            <p className="dl-intent-sub">
              {software.name} {software.version} 官方原版 · 支持{' '}
              {software.platforms.map((p) => PLATFORM_LABELS[p] ?? p).join(' / ')} ·{' '}
              {formatFileSize(software.size)} · 国内镜像加速，免费下载
            </p>
          </div>
          <Explainer variant="info" noMargin>
            点击「下载」会打开下载弹窗，主按钮由本平台镜像加速（服务端自动在官方源与国内镜像间挑选可用源）。
            需要换源时可展开「下载失败？换个下载源」，部分软件还提供华为云、南京大学等国内镜像直链。
          </Explainer>
          {/* 新版本提醒：上次下载版本低于当前目录版本时提示，并复用下方弹窗提供下载入口 */}
          {hasUpdate && downloadedVersion && (
            <Explainer variant="warn" noMargin>
              你上次下载的是 <b>v{downloadedVersion}</b>，当前最新为 <b>v{software.version}</b>。
              <button
                type="button"
                className="btn btn-cyan"
                style={{ marginLeft: 10 }}
                onClick={() => setDlDialogOpen(true)}
              >
                下载新版本
              </button>
            </Explainer>
          )}
          {officiallyUnavailable ? (
            <a
              className="dl-main-btn"
              href={software.homepage}
              target="_blank"
              rel="noopener noreferrer"
            >
              前往官方网站下载 <span className="arrow">{'\u2197'}</span>
            </a>
          ) : (
            <button
              className="dl-main-btn"
              type="button"
              onClick={() => setDlDialogOpen(true)}
            >
              下载 <span className="arrow">{'\u2193'}</span>
            </button>
          )}
          <div className="detail-meta-grid">
            <div className="detail-meta-item">
              <span className="k">文件大小</span>
              <span className="v">{formatFileSize(software.size)}</span>
            </div>
            {releaseDateLabel && software.releaseDate && (
              <div className="detail-meta-item">
                <span className="k">发行时间</span>
                <time className="v" dateTime={software.releaseDate} title={`上游原始时间：${software.releaseDate}`}>
                  {releaseDateLabel}
                </time>
              </div>
            )}
            {syncDateLabel && software.lastSyncedAt && (
              <div className="detail-meta-item">
                <span className="k">数据同步</span>
                <time
                  className="v"
                  dateTime={software.lastSyncedAt}
                  title={`目录版本数据的上游同步时间：${software.lastSyncedAt}`}
                >
                  {syncDateLabel}
                </time>
              </div>
            )}
            <div className="detail-meta-item">
              <span className="k">支持平台</span>
              <span className="v">
                {software.platforms.map((p) => PLATFORM_LABELS[p] ?? p).join(' / ')}
              </span>
            </div>
            <div className="detail-meta-item">
              <span className="k">厂商</span>
              <span className="v">{software.vendor}</span>
            </div>
            <div className="detail-meta-item">
              <span className="k">官方主页</span>
              <span className="v link">
                <a href={software.homepage} target="_blank" rel="noopener noreferrer">
                  {software.homepage}
                </a>
              </span>
            </div>
          </div>
          <div className="sha-block">
            <div className="sha-head">
              <span className="sha-label">SHA256 校验和</span>
              {checksumEntries.length === 1 && (
                <CopyButton text={checksumEntries[0].cmd} label="复制校验命令" copiedLabel="已复制命令" />
              )}
            </div>
            {checksumEntries.length > 0 ? (
              checksumEntries.length === 1 ? (
                <div className="sha-single">
                  <code className="sha-value">{checksumEntries[0].hash}</code>
                  <CopyButton text={checksumEntries[0].hash} label="复制" copiedLabel="已复制" />
                </div>
              ) : (
                <ul className="sha-list">
                  {checksumEntries.map(({ platform, hash, cmd }) => (
                    <li className="sha-row" key={platform}>
                      <span className="sha-platform">{PLATFORM_LABELS[platform] ?? platform}</span>
                      <code className="sha-value">{hash}</code>
                      <div className="sha-actions">
                        <CopyButton text={hash} label="复制" copiedLabel="已复制" />
                        <CopyButton text={cmd} label="命令" copiedLabel="已复制命令" />
                      </div>
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <>
                <code className="sha-value sha-empty">（官方暂未提供该校验和）</code>
                <div className="sha-hint">
                  可前往
                  <a href={software.homepage} target="_blank" rel="noopener noreferrer">官方网站</a>
                  查看官方校验和，或下载后按下方命令自行计算核对。
                </div>
              </>
            )}
            <div className="sha-hint">
              <b>Windows PowerShell：</b><code>Get-FileHash "文件名" -Algorithm SHA256</code>
              {' '}· <b>macOS/Linux：</b><code>shasum -a 256 "文件名"</code>
              {' '}· <b>CMD：</b><code>certutil -hashfile "文件名" SHA256</code>
            </div>
          </div>

          {/* 失效反馈：下载失败或文件不可用时告知站长，累计达阈值后自动置底标注 */}
          <div className="detail-report-row">
            <span className="detail-report-hint">
              下载失败或文件无法使用？反馈后我们将核实并下线失效镜像。
            </span>
            {reportState === 'done' ? (
              <span className="dl-report-done" role="status">
                {reportDuplicate
                  ? '你已反馈过该镜像，无需重复提交'
                  : reportHidden
                    ? '已反馈，该镜像将被标记为暂不可用'
                    : '已反馈，感谢你的反馈'}
              </span>
            ) : (
              <button
                type="button"
                className="dl-report-btn"
                onClick={handleReportFailure}
                disabled={reportState === 'sending'}
                title="下载失败或文件无法使用时，可反馈给站长下线该镜像"
              >
                {reportState === 'sending' ? '提交中…' : reportState === 'error' ? '提交失败，重试' : '反馈下载失效'}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 一条命令安装 — 已识别系统对应包管理器的一行安装命令 */}
      <section className="reveal" style={{ animationDelay: '135ms' }}>
        <OneLineInstall software={software} />
      </section>

      {/* 内容深度：镜像机制说明，既服务搜索引擎（可见正文），也帮助首次来访者理解下载方式 */}
      <section className="reveal" style={{ animationDelay: '150ms' }}>
        <article className="content-card">
          <header className="content-card-head">
            <h2 className="content-card-title">
              <span className="cc-icon">{'\u2139'}</span>
              为什么用国内镜像下载 {software.name}
            </h2>
          </header>
          <div className="content-card-body">
            <p className="mirror-intro-text">{mirrorIntro(software.name)}</p>
          </div>
        </article>
      </section>

      {/* 左侧 sticky 侧边栏 + 右侧主内容区 */}
      {availableTabs.length > 0 && (
        <div className="detail-split reveal" style={{ animationDelay: '180ms' }}>
          {/* 左侧侧边栏 */}
          <aside className="detail-sidebar" aria-label="内容导航">
            <div className="sidebar-section">
              <span className="sidebar-title">内容板块</span>
              <nav className="sidebar-nav">
                {availableTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`sidebar-item ${activeTab === t.id ? 'active' : ''}`}
                    onClick={() => handleTabChange(t.id)}
                    aria-current={activeTab === t.id ? 'page' : undefined}
                  >
                    <span className="sidebar-item-icon">{t.icon}</span>
                    <span className="sidebar-item-text">
                      <span className="sidebar-item-label">{t.label}</span>
                      <span className="sidebar-item-hint">{t.hint}</span>
                    </span>
                    <span className="sidebar-item-count">{t.count}</span>
                  </button>
                ))}
              </nav>
            </div>

            <div className="sidebar-section">
              <span className="sidebar-title">软件信息</span>
              <dl className="sidebar-meta">
                <div className="sidebar-meta-row">
                  <dt>类别</dt>
                  <dd>{CATEGORY_LABELS[software.category] ?? software.category}</dd>
                </div>
                <div className="sidebar-meta-row">
                  <dt>版本</dt>
                  <dd>{software.version}</dd>
                </div>
                <div className="sidebar-meta-row">
                  <dt>大小</dt>
                  <dd>{formatFileSize(software.size)}</dd>
                </div>
                <div className="sidebar-meta-row">
                  <dt>厂商</dt>
                  <dd>{software.vendor}</dd>
                </div>
                <div className="sidebar-meta-row">
                  <dt>平台</dt>
                  <dd>{software.platforms.map((p) => PLATFORM_LABELS[p] ?? p).join(' / ')}</dd>
                </div>
                <div className="sidebar-meta-row">
                  <dt>镜像源</dt>
                  <dd>{mirrorCount} 个</dd>
                </div>
              </dl>
            </div>

            <div className="sidebar-section sidebar-actions">
              <button
                className="btn btn-primary btn-block"
                type="button"
                onClick={() => setDlDialogOpen(true)}
              >
                <span className="arrow">{'\u2193'}</span> 立即下载
              </button>
              <Link className="btn btn-ghost btn-block" to="/">
                返回目录
              </Link>
            </div>
          </aside>

          {/* 右侧主内容区 */}
          <div className="detail-main">
            {/* 快速上手摘要卡：不点 tab 也能看到前 3 步安装指引 */}
            {activeTab !== 'install' && installCount > 0 && (
              <article className="content-card quickstart-card">
                <header className="content-card-head">
                  <h2 className="content-card-title">
                    <span className="cc-icon">{'\u26a1'}</span>
                    快速上手
                    <span className="content-card-count">共 {installCount} 步</span>
                  </h2>
                  <p className="content-card-sub">
                    {software.name} 安装的前 3 步，完整流程见「安装指南」板块。
                  </p>
                </header>
                <div className="content-card-body">
                  <InstallStepList steps={(tutorial?.installSteps ?? []).slice(0, 3)} />
                  <button
                    type="button"
                    className="quickstart-more"
                    onClick={() => handleTabChange('install')}
                  >
                    查看完整安装指南 <span className="arrow" aria-hidden="true">{'\u2192'}</span>
                  </button>
                </div>
              </article>
            )}
            {renderTabContent(activeTab)}
          </div>
        </div>
      )}

      {/* 历史版本 — 平铺展示，始终可见 */}
      <section className="reveal" style={{ animationDelay: '240ms' }}>
        <article className="content-card">
          <header className="content-card-head">
            <h2 className="content-card-title">
              <span className="cc-icon">{'\u22c5'}</span>
              历史版本
            </h2>
            <p className="content-card-sub">
              以下是该软件之前最多 10 个版本归档（均为 Windows 版）。每行主按钮优先使用<b>「本平台镜像」</b>
              （服务端并发竞争官方/华为云/南大/阿里云，最稳定），不支持按版本代理的软件回退为华为云或官方下载；
              点击「其他源 ▾」可查看更多镜像源，也可「复制链接」分享。下载最新版时可在下载弹窗内切换版本。
            </p>
          </header>
          <div className="content-card-body">
            <VersionHistory software={software} />
          </div>
        </article>
      </section>

      {/* 下载源选择弹窗 */}
      <DownloadDialog
        software={software}
        open={dlDialogOpen}
        onClose={() => setDlDialogOpen(false)}
      />
    </>
  );
}
