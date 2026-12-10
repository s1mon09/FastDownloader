import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getCatalog } from '../api';
import { readCachedCatalog, writeCachedCatalog } from '../catalogCache';
import { readArchitecturePref } from '../architecture';
import type { DeviceArchitecture } from '../architecture';
import { detectBrowserDeviceProfile } from '../deviceDetection';
import { formatFileSize } from '../utils';
import { softwareIconUrl } from '../softwareIcons';
import { getFavorites } from '../favorites';
import { getDownloadedVersions } from '../downloads';
import { KITS, buildKitShareText, resolveKit } from '../kits';
import type { KitDefinition, ResolvedKit } from '../kits';
import type { Platform, SoftwareEntry } from '../types';
import { resolveInitialPlatform } from '../platform';
import BatchDownloadQueue from '../components/BatchDownloadQueue';
import CopyButton from '../components/CopyButton';

const PLATFORM_NAMES: Record<Platform, string> = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
};

const PLATFORM_SHORT: Record<Platform, string> = {
  windows: 'Win',
  macos: 'mac',
  linux: 'Linux',
};

const SITE_ORIGIN = 'https://kodao.site';

/** 从地址栏读平台：分享出去的 /kits/?p=macos 要让对方直接落到同一平台 */
function readPlatformParam(): Platform | null {
  const value = new URLSearchParams(window.location.search).get('p');
  return value === 'windows' || value === 'macos' || value === 'linux' ? value : null;
}

/** 切换平台时同步地址栏，方便用户直接复制当前视图的链接 */
function writePlatformParam(platform: Platform) {
  const url = new URL(window.location.href);
  if (url.searchParams.get('p') === platform) return;
  url.searchParams.set('p', platform);
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

/**
 * 条目图标。
 * 没有品牌图标时留一块等宽空位而不是补首字母：首字母会和软件名连在一起
 * （「WWindows Terminal」），反而更难读，留空至少保证名字左对齐。
 */
function KitIcon({ software }: { software: SoftwareEntry }) {
  const icon = softwareIconUrl(software.id);
  if (icon) {
    return <img className="kit-item-icon" src={icon} alt="" width={16} height={16} loading="lazy" decoding="async" />;
  }
  return <span className="kit-item-gap" aria-hidden="true" />;
}

/** 单张清单卡片：列出条目、合计体积与主操作 */
function KitCard({
  kit,
  platform,
  queued,
  downloaded,
  onAdd,
  onSwitchPlatform,
}: {
  kit: ResolvedKit;
  platform: Platform;
  queued: boolean;
  /** 本机在当前平台下载过的软件：id → 最近一次下载的版本 */
  downloaded: Map<string, string>;
  onAdd: () => void;
  onSwitchPlatform: (platform: Platform) => void;
}) {
  const { definition } = kit;
  const sharedText = buildKitShareText(kit, platform, SITE_ORIGIN);

  /* 当前平台一款都没有时（例如在 Linux 上看 Windows 新机清单），
     不再铺一屏「仅 Win」的灰条目：收成一行说明 + 切平台的入口。 */
  if (kit.available.length === 0) {
    const target = kit.unsupported[0]?.platforms[0] ?? 'windows';
    return (
      <article className="kit-card kit-card-off">
        <header className="kit-card-head">
          <div className="kit-card-title">
            <h2 className="kit-name">{definition.name}</h2>
            <p className="kit-tagline">{definition.tagline}</p>
          </div>
        </header>
        <p className="kit-off-hint">
          这套清单的 {kit.unsupported.length} 款软件只提供 {PLATFORM_NAMES[target]} 版本。
        </p>
        <footer className="kit-foot">
          <span className="kit-sum">当前查看 {PLATFORM_NAMES[platform]}</span>
          <button type="button" className="btn kit-add" onClick={() => onSwitchPlatform(target)}>
            切到 {PLATFORM_NAMES[target]}
          </button>
        </footer>
      </article>
    );
  }

  return (
    <article className="kit-card">
      <header className="kit-card-head">
        <div className="kit-card-title">
          <h2 className="kit-name">{definition.name}</h2>
          <p className="kit-tagline">{definition.tagline}</p>
        </div>
        {/* 清单是给别人看的：复制成纯文本可直接发到聊天窗口 */}
        <CopyButton className="kit-share" label="复制清单" copiedLabel="已复制" text={sharedText} />
      </header>

      <ul className="kit-items">
        {kit.available.map((software) => (
          <li className="kit-item" key={software.id}>
            <Link className="kit-item-link" to={`/software/${encodeURIComponent(software.id)}`}>
              <KitIcon software={software} />
              <span className="kit-item-name">{software.name}</span>
            </Link>
            {downloaded.has(software.id) && (
              <span className="kit-item-done" title={`你在这台设备下载过 v${downloaded.get(software.id)}`}>
                已下载 <b>v{downloaded.get(software.id)}</b>
              </span>
            )}
            <span className="kit-item-size">{formatFileSize(software.size)}</span>
          </li>
        ))}
        {/* 清单跨平台，当前系统没有安装包的条目不删掉：压暗并标出平台，
            用户能看出这套清单覆盖什么，也不会误以为可以下载 */}
        {kit.unsupported.map((software) => (
          <li
            className="kit-item kit-item-off"
            key={software.id}
            title={`${software.name} 暂无 ${PLATFORM_NAMES[platform]} 安装包`}
          >
            <KitIcon software={software} />
            <span className="kit-item-name">{software.name}</span>
            <span className="kit-item-size">仅 {PLATFORM_SHORT[software.platforms[0]] ?? software.platforms[0]}</span>
          </li>
        ))}
      </ul>

      {(kit.missing.length > 0 || kit.unavailable.length > 0) && (
        <p className="kit-note">
          {kit.missing.length > 0 && <>目录中暂缺：{kit.missing.join('、')}</>}
          {kit.missing.length > 0 && kit.unavailable.length > 0 && ' · '}
          {kit.unavailable.length > 0 && <>暂不可用：{kit.unavailable.map((s) => s.name).join('、')}</>}
        </p>
      )}

      <footer className="kit-foot">
        <span className="kit-sum">
          {kit.available.length} 款 · 约 <b>{formatFileSize(kit.totalSize)}</b>
        </span>
        <button
          type="button"
          className={`btn kit-add${queued ? ' is-queued' : ''}`}
          onClick={onAdd}
        >
          {queued ? '已加入队列' : '加入下载队列'}
        </button>
      </footer>
    </article>
  );
}

/**
 * 装机清单
 *
 * 解决的问题：用户常常先来站里，再想「我该装什么」。按场景打包后，
 * 一次选中即可把整套工具排进批量下载队列，比逐个搜索省掉十几次往返。
 * 清单只存软件名，运行时按目录解析，版本更新不需要改代码。
 */
export default function KitsPage() {
  const [catalog, setCatalog] = useState<SoftwareEntry[]>(() => readCachedCatalog() ?? []);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>(() =>
    (readCachedCatalog() ?? []).length > 0 ? 'ready' : 'loading',
  );
  const [retryToken, setRetryToken] = useState(0);
  const [platform, setPlatform] = useState<Platform>(() => readPlatformParam() ?? resolveInitialPlatform());
  // 架构未知时批量队列会把每一项都标成「需选择架构」：先取一次本机检测结果，实在拿不到才留空
  const [architecture, setArchitecture] = useState<DeviceArchitecture | null>(() => readArchitecturePref());
  // 链接里已经指定平台时以链接为准，不再让本机检测覆盖用户的分享意图
  const userPickedPlatform = useRef(readPlatformParam() !== null);
  const [downloaded, setDownloaded] = useState<Map<string, string>>(() => getDownloadedVersions(platform));
  const [queuedKit, setQueuedKit] = useState<string | null>(null);
  const [queueOpen, setQueueOpen] = useState(false);
  const [queueItems, setQueueItems] = useState<SoftwareEntry[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    getCatalog()
      .then((list) => {
        if (cancelled) return;
        writeCachedCatalog(list);
        setCatalog(list);
        setState('ready');
      })
      .catch(() => {
        if (cancelled) return;
        setState((prev) => (prev === 'ready' ? 'ready' : 'error'));
      });
    return () => {
      cancelled = true;
    };
  }, [retryToken]);

  useEffect(() => {
    if (readArchitecturePref()) return;
    let cancelled = false;
    detectBrowserDeviceProfile()
      .then((profile) => {
        if (cancelled) return;
        if (profile.architecture) setArchitecture(profile.architecture);
        if (profile.platform && !userPickedPlatform.current) setPlatform(profile.platform);
      })
      .catch(() => {
        // 检测失败时保持未知：用户可在队列里逐条选择架构
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const refresh = () => setDownloaded(getDownloadedVersions(platform));
    refresh();
    window.addEventListener('downloads-change', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('downloads-change', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [platform]);

  useEffect(() => {
    const prevTitle = document.title;
    const descEl = document.querySelector('meta[name="description"]');
    const prevDesc = descEl?.getAttribute('content') ?? '';
    const canonicalEl = document.querySelector('link[rel="canonical"]');
    const prevCanonical = canonicalEl?.getAttribute('href') ?? '';
    document.title = '装机清单 · 按场景一次装齐常用软件 | MIRROR_STATION';
    descEl?.setAttribute(
      'content',
      '前端开发、Python 与 AI、Windows 新机必备、设计与音视频、终端工具箱：按场景打包的软件清单，一键排进下载队列，官方原版与国内镜像加速。',
    );
    canonicalEl?.setAttribute('href', `${SITE_ORIGIN}/kits/`);
    return () => {
      document.title = prevTitle;
      descEl?.setAttribute('content', prevDesc);
      canonicalEl?.setAttribute('href', prevCanonical);
    };
  }, []);

  const resolvedKits = useMemo(
    () => KITS.map((kit) => resolveKit(kit, catalog, platform)),
    [catalog, platform],
  );

  // 收藏清单：换机重装时最实用的一条路径。少于 2 个收藏时不显示，避免空卡片占位。
  const favorites = useMemo(() => getFavorites(), [catalog]);
  const favoriteKit = useMemo<ResolvedKit | null>(() => {
    if (favorites.length < 2 || catalog.length === 0) return null;
    const byId = new Map(catalog.map((software) => [software.id, software]));
    const available: SoftwareEntry[] = [];
    const unsupported: SoftwareEntry[] = [];
    for (const favorite of favorites) {
      const software = byId.get(favorite.id);
      if (!software || software.unavailable) continue;
      if (software.platforms.includes(platform)) available.push(software);
      else unsupported.push(software);
    }
    if (available.length + unsupported.length === 0) return null;
    const definition: KitDefinition = {
      id: 'my-favorites',
      name: '我的收藏',
      tagline: '换机或重装系统时，把收藏过的软件一次取回',
      items: favorites.map((favorite) => favorite.name),
    };
    return {
      definition,
      available,
      unsupported,
      missing: [],
      unavailable: [],
      totalSize: available.reduce((sum, software) => sum + (software.size || 0), 0),
    };
  }, [catalog, favorites, platform]);

  const handleSwitchPlatform = (next: Platform) => {
    userPickedPlatform.current = true;
    setPlatform(next);
    writePlatformParam(next);
  };

  const handleQueue = (kit: ResolvedKit) => {
    setQueueItems(kit.available);
    setQueueOpen(true);
    setQueuedKit(kit.definition.id);
    // 队列渲染在清单下方，用户点完需要看到它：等一帧再滚动
    window.requestAnimationFrame(() => {
      panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const adaptCount = resolvedKits.reduce((sum, kit) => sum + kit.available.length, 0);

  return (
    <div className="kits-page">
      <div className="page-head">
        <h1 className="page-title">装机清单</h1>
        <p className="page-sub">
          按场景打包好的软件组合，选一套直接排进下载队列 —— 不用再逐个搜索、逐个比版本。
        </p>
      </div>

      <div className="kits-toolbar">
        <span className="kits-toolbar-label">装到</span>
        <div className="kits-platforms" role="group" aria-label="选择下载平台">
          {(Object.keys(PLATFORM_NAMES) as Platform[]).map((key) => (
            <button
              key={key}
              type="button"
              className={`kits-platform${platform === key ? ' active' : ''}`}
              aria-pressed={platform === key}
              onClick={() => handleSwitchPlatform(key)}
            >
              {PLATFORM_NAMES[key]}
            </button>
          ))}
        </div>
        <span className="kits-toolbar-hint">
          共 {resolvedKits.length} 套清单 · 本平台可用 {adaptCount} 款
        </span>
      </div>

      {state === 'loading' && catalog.length === 0 && (
        <div className="state state-fill">
          <div className="empty-mark">[LOADING]</div>
          <h3>正在读取软件目录…</h3>
        </div>
      )}

      {state === 'error' && catalog.length === 0 && (
        <div className="state">
          <div className="empty-mark">[ERROR]</div>
          <h3>清单加载失败</h3>
          <p>软件目录暂时不可用，稍后重试。</p>
          <button className="btn btn-primary" style={{ marginTop: 18 }} onClick={() => setRetryToken((value) => value + 1)}>
            重新加载
          </button>
        </div>
      )}

      {catalog.length > 0 && (
        <div className="kits-grid">
          {favoriteKit && (
            <KitCard
              kit={favoriteKit}
              platform={platform}
              queued={queuedKit === favoriteKit.definition.id}
              downloaded={downloaded}
              onAdd={() => handleQueue(favoriteKit)}
              onSwitchPlatform={handleSwitchPlatform}
            />
          )}
          {resolvedKits.map((kit) => (
            <KitCard
              key={kit.definition.id}
              kit={kit}
              platform={platform}
              queued={queuedKit === kit.definition.id}
              downloaded={downloaded}
              onAdd={() => handleQueue(kit)}
              onSwitchPlatform={handleSwitchPlatform}
            />
          ))}
        </div>
      )}

      <div ref={panelRef} className="batch-panel-wrap">
        {queueOpen && (
          <BatchDownloadQueue
            items={queueItems}
            open={queueOpen}
            onClose={() => {
              setQueueOpen(false);
              setQueuedKit(null);
            }}
            platform={platform}
            architecture={architecture}
          />
        )}
      </div>

      <p className="kits-footnote">
        清单里的软件都提供官方原版与国内镜像下载；装完想核验文件完整性，可在
        <Link to="/status">镜像状态</Link>
        页查看各源实时速度。
      </p>
    </div>
  );
}
