import { useEffect, useCallback, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent } from 'react';
import type { SoftwareEntry, Platform, Architecture } from '../types';
import { CATEGORY_LABELS, PLATFORM_LABELS } from '../types';
import { MIRROR_SOURCES, getMirrorUrl, supportsVersionedDownload, resolveDownloadUrl } from '../mirrors';
import type { MirrorSource } from '../mirrors';
import { ApiError, getSoftwareVersions, reportFailure, testMirrorLatency, getSourceHealth, getSoftwareById, getCachedSoftwareById } from '../api';
import type { VersionInfo, SourceHealthResponse } from '../api';
import { formatFileSize, formatReleaseDate, fileNameFromUrl, buildVerifyCommand } from '../utils';
import { recordDownload, getDownloadedVersion } from '../downloads';
import Select from './Select';
import type { SelectOption } from './Select';
import { updateFavoriteVersion } from '../favorites';
import { clearMirrorPref, readMirrorPref, rememberMirrorPref } from '../mirrorPref';
import {
  describeLatency,
  readFastOrigin,
  readLatencyCache,
  rememberFastOrigin,
  urlOrigin,
  writeLatencyCache,
} from '../mirrorLatency';
import type { FastOrigin } from '../mirrorLatency';
import {
  detectPlatform,
  readPlatformPref,
  rememberPlatform,
  resolveInitialPlatform,
  getSupportedPlatforms,
} from '../platform';
import {
  architectureLabel,
  getArchitectureOptions,
  readArchitecturePref,
  recommendPackageArchitecture,
} from '../architecture';
import type { DeviceArchitecture } from '../architecture';
import { detectBrowserDeviceProfile } from '../deviceDetection';
import { evaluateDriverMatch } from '../browserDriver';
import CopyButton from './CopyButton';
import DownloadReadinessCard from './DownloadReadinessCard';
import DownloadInstallGuide from './DownloadInstallGuide';
import { PlatformIcon } from './icons';
import { softwareIconUrl } from '../softwareIcons';

/**
 * 下载源选择弹窗
 *
 * 简单直白的设计：
 * - 头部展示软件名称、版本、大小
 * - 源列表：每项一个徽章 + 名称 + 域名 + 下载按钮
 * - 推荐源高亮置顶
 * - 源项使用原生 <a target="_blank">，不会被弹窗拦截器阻止
 * - ESC 键或点击遮罩关闭
 * - 焦点陷阱：打开时焦点移入，Tab/Shift+Tab 限制在弹窗内，关闭后焦点返回触发元素
 */

export interface DownloadDialogProps {
  /** 要下载的软件 */
  software: SoftwareEntry;
  /** 是否显示 */
  open: boolean;
  /** 关闭回调 */
  onClose: () => void;
  /** 打开时要预选的历史版本号（来自详情页 ?version= 深链） */
  initialVersion?: string;
  /** 打开时要预选的平台（来自历史记录或分享链接） */
  initialPlatform?: Platform;
}

/** 获取元素的所有可聚焦后代 */
function getFocusable(container: HTMLElement): HTMLElement[] {
  const selector = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => el.offsetParent !== null || el.getClientRects().length > 0,
  );
}

/** ARIA 单选组使用方向键切换，并跳过已禁用的选项。 */
function handleRadioGroupKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>): void {
  const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown'
    ? 1
    : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
      ? -1
      : 0;
  if (!direction) return;

  const group = event.currentTarget.closest('[role="radiogroup"]');
  if (!group) return;
  const radios = Array.from(group.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)'));
  const currentIndex = radios.indexOf(event.currentTarget);
  if (currentIndex < 0 || radios.length < 2) return;

  event.preventDefault();
  const nextIndex = (currentIndex + direction + radios.length) % radios.length;
  radios[nextIndex].focus();
  radios[nextIndex].click();
}

export default function DownloadDialog({ software: softwareProp, open, onClose, initialVersion, initialPlatform }: DownloadDialogProps) {
  /**
   * 列表接口只下发卡片字段，`platformUrls` / `architectureUrls` 等下载模板
   * 由 `GET /api/catalog/:id` 按需提供。这里先取详情缓存（卡片 hover 时已预取，
   * 通常同步命中），未命中再补一次请求；补全前下载源会退化为原站直链。
   */
  const [detail, setDetail] = useState<SoftwareEntry | null>(null);
  useEffect(() => {
    if (!open) return;
    // 详情页或测试直接传入完整条目时无需再请求
    if (softwareProp.platformUrls || softwareProp.architectureUrls) {
      setDetail(softwareProp);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const cached = getCachedSoftwareById(softwareProp.id);
        if (cached) {
          if (!cancelled) setDetail(cached);
          return;
        }
        const full = await getSoftwareById(softwareProp.id);
        if (!cancelled) setDetail(full);
      } catch {
        /* 补全失败时继续使用列表字段，下载源退化为原站直链 */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, softwareProp]);

  // 下载模板齐全的条目：详情 > 列表字段
  const software = detail ?? softwareProp;
  const dialogRef = useRef<HTMLDivElement>(null);
  // 弹窗内容滚动容器：重新打开时回到顶部，避免上次滚到底部后看不到主操作
  const bodyRef = useRef<HTMLDivElement>(null);
  // 保存打开弹窗前的焦点元素，关闭后恢复
  const prevFocusRef = useRef<HTMLElement | null>(null);
  // 当前选中的平台（深链指定优先，其次记住的用户选择或识别结果）
  const requestedPlatform = initialPlatform && software.platforms.includes(initialPlatform)
    ? initialPlatform
    : null;
  const [selectedPlatform, setSelectedPlatform] = useState<Platform>(
    () => requestedPlatform ?? resolveInitialPlatform(),
  );
  const [platformKnown, setPlatformKnown] = useState(
    () => Boolean(requestedPlatform) || Boolean(readPlatformPref()) || detectPlatform().detected,
  );
  const [unsupportedMobile, setUnsupportedMobile] = useState(
    () => !readPlatformPref() && Boolean(detectPlatform().unsupported),
  );
  // 当前设备芯片偏好与该软件具体选中的安装包架构
  const [deviceArchitecture, setDeviceArchitecture] = useState<DeviceArchitecture>(
    () => readArchitecturePref() ?? 'x64',
  );
  const [deviceArchitectureKnown, setDeviceArchitectureKnown] = useState(() => Boolean(readArchitecturePref()));
  const [selectedArchitecture, setSelectedArchitecture] = useState<Architecture | null>(null);
  const [architectureWasDetected, setArchitectureWasDetected] = useState(false);
  // 历史版本列表（仅部分软件提供）与当前选中的版本（空串表示最新版）
  const [versions, setVersions] = useState<VersionInfo[]>([]);
  const [selectedVersion, setSelectedVersion] = useState('');
  // 记住的下载源偏好（用户上次手动选择的源 id），打开弹窗时优先使用
  const [preferredSourceId, setPreferredSourceId] = useState<string | null>(() => readMirrorPref());
  // 其他下载源是否展开（默认收起，让普通用户只需面对一个下载按钮）
  const [showAllSources, setShowAllSources] = useState(false);
  // 失效反馈状态：idle 未反馈 / sending 提交中 / done 已反馈 / error 提交失败
  const [reportState, setReportState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  // 本次反馈是否使该软件达到「暂不可用」阈值
  const [reportHidden, setReportHidden] = useState(false);
  // 本次反馈是否为重复上报（同一来源已反馈过，未重复计数）
  const [reportDuplicate, setReportDuplicate] = useState(false);
  // 反馈失败的具体原因（区分限流 / 校验失败 / 网络异常），供按钮旁提示
  const [reportError, setReportError] = useState('');
  const [reportVerified, setReportVerified] = useState<'reachable' | 'unreachable' | 'unknown'>('unknown');
  // 下载由浏览器接管；保留弹窗，让用户可查看备用源、复制链接或校验摘要。
  const [downloadNotice, setDownloadNotice] = useState('');
  // 本次打开后已尝试过的源 id：用于「换下一个源」按测速顺序自动推进
  const [triedSourceIds, setTriedSourceIds] = useState<string[]>([]);
  // 上次在本机测出的最快镜像主机，用于测速完成前预排序
  const [fastOrigin, setFastOrigin] = useState<FastOrigin | null>(() => readFastOrigin());
  // 各源测速结果：url → 延迟毫秒（-1 表示探测未返回结果，如超时或被 CDN 拦截）；缺失表示仍在测速
  const [latencies, setLatencies] = useState<Record<string, number>>({});
  // 服务端探测结果（含 HTTP 状态码），仅在展开备用源时按需加载
  const [sourceHealth, setSourceHealth] = useState<SourceHealthResponse | null>(null);
  // 品牌图标加载失败时回退为首字母，避免弹窗头部出现破图
  const [iconFailed, setIconFailed] = useState(false);
  // 本机浏览器名称与版本：浏览器驱动（ChromeDriver 等）必须与浏览器主版本一致，
  // 用户通常不知道自己的浏览器版本，这里读 UA 直接比对。
  const [browserProfile, setBrowserProfile] = useState<{ browserName: string; browserVersion: string | null } | null>(null);
  const iconUrl = softwareIconUrl(software.id);

  // 打开或切换软件时把内容区滚回顶部，保证用户先看到主下载按钮
  useEffect(() => {
    if (!open) return;
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [open, software.id]);

  // 弹窗打开时拉取历史版本；失败或未提供则静默隐藏版本选择器
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setVersions([]);
    setSelectedVersion('');
    getSoftwareVersions(software.id)
      .then((data) => {
        if (cancelled) return;
        const list = data.versions ?? [];
        const wanted = initialVersion?.trim();
        const missingRequestedVersion = wanted
          && wanted !== software.version
          && software.historicalVersions !== false
          && !list.some((version) => version.version === wanted);
        setVersions(missingRequestedVersion ? [{ version: wanted, url: '' }, ...list] : list);
        // 深链版本可能早于最近 10 条归档；仍按 URL 模板重建，避免静默下载最新版。
        if (wanted && wanted !== software.version && software.historicalVersions !== false) {
          setSelectedVersion(wanted);
        }
      })
      .catch(() => {
        if (!cancelled) setVersions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, software.id, software.version, initialVersion]);

  // 直达详情页时也尝试识别系统与芯片；系统未知/移动设备时不生成默认桌面下载链接。
  useEffect(() => {
    if (!open) return;
    const savedPlatform = readPlatformPref();
    const savedArchitecture = readArchitecturePref();
    if (requestedPlatform) {
      setSelectedPlatform(requestedPlatform);
      setPlatformKnown(true);
      setUnsupportedMobile(false);
    } else if (savedPlatform) {
      setPlatformKnown(true);
      setUnsupportedMobile(false);
    } else {
      const immediate = detectPlatform();
      setPlatformKnown(immediate.detected);
      setUnsupportedMobile(Boolean(immediate.unsupported));
    }
    if (savedArchitecture) {
      setDeviceArchitecture(savedArchitecture);
      setDeviceArchitectureKnown(true);
      setArchitectureWasDetected(false);
    } else {
      setDeviceArchitectureKnown(false);
      setArchitectureWasDetected(false);
    }
    // 平台与芯片都有记忆值时不需要写回，但浏览器版本仍要读一次（驱动匹配用）。
    let cancelled = false;
    detectBrowserDeviceProfile().then((profile) => {
      if (cancelled) return;
      setBrowserProfile({ browserName: profile.browserName, browserVersion: profile.browserVersion });
      if (savedPlatform && savedArchitecture) return;
      if (!requestedPlatform && !readPlatformPref()) {
        const fallback = detectPlatform();
        if (profile.platform) {
          const supported = getSupportedPlatforms(software);
          setSelectedPlatform(
            supported.includes(profile.platform) ? profile.platform : supported[0] ?? profile.platform,
          );
          setPlatformKnown(true);
          setUnsupportedMobile(false);
        } else {
          setPlatformKnown(fallback.detected);
          setUnsupportedMobile(profile.unsupportedMobile || Boolean(fallback.unsupported));
        }
      }
      if (!readArchitecturePref()) {
        if (profile.architecture) {
          setDeviceArchitecture(profile.architecture);
          setDeviceArchitectureKnown(true);
          setArchitectureWasDetected(true);
        } else {
          setDeviceArchitectureKnown(false);
          setArchitectureWasDetected(false);
        }
      }
    });
    return () => { cancelled = true; };
  }, [open, software.id, requestedPlatform]);

  // ESC 键关闭 + Tab 焦点陷阱
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      // Tab 焦点陷阱：在弹窗内循环
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = getFocusable(dialogRef.current);
        if (focusable.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          // Shift+Tab：从第一个跳到最后一个
          if (active === first || !dialogRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          // Tab：从最后一个跳到第一个
          if (active === last || !dialogRef.current.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // 打开时：保存原焦点 → 移入焦点；关闭时：恢复焦点
  useEffect(() => {
    if (!open) return;
    // 保存触发元素
    prevFocusRef.current = document.activeElement as HTMLElement | null;
    // effect 在 DOM 提交后执行，直接聚焦即可；优先落到主下载按钮，键盘用户打开后
    // 可直接回车下载，不必从关闭按钮开始 Tab 穿过平台/版本等内容。
    const dialog = dialogRef.current;
    if (dialog) {
      const primary = dialog.querySelector<HTMLElement>('.dl-primary-btn');
      if (primary) {
        primary.focus();
      } else {
        const focusable = getFocusable(dialog);
        if (focusable.length > 0) focusable[0].focus();
        else dialog.focus();
      }
    }
    return () => {
      // 关闭后恢复焦点到触发元素
      if (prevFocusRef.current && typeof prevFocusRef.current.focus === 'function') {
        prevFocusRef.current.focus();
      }
      prevFocusRef.current = null;
    };
  }, [open]);

  // 阻止背景滚动
  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  // 点击遮罩关闭（仅当点击的是遮罩本身而非内部弹窗时）
  const handleOverlayClick = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      if (e.target === e.currentTarget) onClose();
    },
    [onClose],
  );

  const platformChoiceRequired = !platformKnown;

  // 浏览器驱动与本机浏览器的版本比对：只在「确实是这类驱动 + 确实读到浏览器版本」时给出提示
  const driverMatch = useMemo(
    () => (browserProfile ? evaluateDriverMatch(software, browserProfile) : null),
    [software, browserProfile],
  );
  const architectureOptions = useMemo(
    () => platformKnown ? getArchitectureOptions(software, selectedPlatform) : [],
    [software, selectedPlatform, platformKnown],
  );
  const activeArchitecture = architectureOptions.length > 0
    ? architectureOptions.includes(selectedArchitecture as Architecture)
      ? selectedArchitecture
      : recommendPackageArchitecture(
          software,
          selectedPlatform,
          deviceArchitectureKnown ? deviceArchitecture : null,
        )
    : null;
  const architectureChoiceRequired = platformKnown && architectureOptions.length > 0 && activeArchitecture === null;

  // 弹窗顶部的「已预选」说明：告诉用户不需要再配置，直接下载即可
  const presetHint = platformKnown && !architectureChoiceRequired
    ? `${readPlatformPref() ? '沿用上次选择' : '已按你的设备预选'}：${PLATFORM_LABELS[selectedPlatform]}${
      deviceArchitectureKnown ? ` · ${architectureLabel(deviceArchitecture, selectedPlatform)}` : ''
    }`
    : '';

  // 打开弹窗或系统/芯片档案变化时，默认切换到与本机匹配的官方资产。
  useEffect(() => {
    if (!open) return;
    if (!platformKnown) {
      setSelectedArchitecture(null);
      return;
    }
    setSelectedArchitecture(
      recommendPackageArchitecture(
        software,
        selectedPlatform,
        deviceArchitectureKnown ? deviceArchitecture : null,
      ),
    );
  }, [open, software, selectedPlatform, deviceArchitecture, deviceArchitectureKnown, platformKnown]);

  const selectedArchitectureAssets = software.architectureUrls?.[selectedPlatform];
  const profileArchitectureAvailable = !selectedArchitectureAssets
    || (deviceArchitectureKnown
      ? Boolean(selectedArchitectureAssets[deviceArchitecture] || selectedArchitectureAssets.universal)
      : Boolean(selectedArchitectureAssets.universal));
  const needsArchitectureFallback = platformKnown && deviceArchitectureKnown
    && Boolean(selectedArchitectureAssets)
    && !profileArchitectureAvailable;
  const needsUnverifiedArmNotice = platformKnown
    && !selectedArchitectureAssets
    && deviceArchitectureKnown
    && deviceArchitecture === 'arm64';
  const needsUnverifiedArchitectureNotice = platformKnown && !selectedArchitectureAssets && !deviceArchitectureKnown;

  // 版本选择：仅有历史版本、且当前平台与所选架构支持按版本重建 URL 时才提供
  // 官方只给了 Release 标签页（该版本没有可下载资产）的版本直接剔除，避免选中后 502
  const downloadableVersions = versions.filter((v) => !v.url || !/\/releases\/tag\//.test(v.url));
  const canSelectVersion =
    !platformChoiceRequired &&
    !architectureChoiceRequired &&
    downloadableVersions.length > 0 &&
    supportsVersionedDownload(
      software,
      selectedPlatform,
      downloadableVersions[0].version,
      activeArchitecture,
    );
  const activeVersion = canSelectVersion ? selectedVersion : '';
  const isHistorical = activeVersion !== '' && activeVersion !== software.version;
  // 当前实际下载的版本号（用于头部展示与源链接生成）
  const displayVersion = isHistorical ? activeVersion : software.version;
  const latestReleaseDateLabel = formatReleaseDate(software.releaseDate);
  const syncDateLabel = formatReleaseDate(software.lastSyncedAt);

  // 本机上次下载过哪个版本：直接标进下拉选项，用户不必自己比对数字大小
  const previousDownloadVersion = useMemo(
    () => getDownloadedVersion(software.id, software.name),
    // 每次打开弹窗重新读一次：这份记录只在本机，不随目录变化
    [software.id, software.name, open],
  );
  const versionOptions = useMemo<SelectOption[]>(() => {
    const items: SelectOption[] = [
      {
        value: '',
        label: `最新版 v${software.version}`,
        note: latestReleaseDateLabel ?? undefined,
        // 文字已经写了「最新版」，徽标改为「推荐」，避免同一行重复两个「最新」
        badge: '推荐',
        badgeTone: 'accent',
      },
    ];
    for (const version of downloadableVersions) {
      items.push({
        value: version.version,
        label: `v${version.version}`,
        note: formatReleaseDate(version.date) ?? undefined,
        badge: previousDownloadVersion === version.version ? '下载过' : undefined,
        badgeTone: 'success',
      });
    }
    return items;
  }, [downloadableVersions, latestReleaseDateLabel, previousDownloadVersion, software.version]);
  const packageSizeLabel = !isHistorical
    && !platformChoiceRequired
    && !architectureChoiceRequired
    && selectedPlatform === 'windows'
    && (activeArchitecture ?? deviceArchitecture) === 'x64'
    ? formatFileSize(software.size)
    : '大小因版本、系统与架构而异';

  // 在线引导安装器（非完整离线包）：需要在 UI 明确说明，避免用户误以为拿到了完整安装包
  const isBootstrapper = software.installerType === 'bootstrapper';

  // 当前平台/当前版本的官方 SHA256 校验码（历史版本校验和不同，故仅当前版本展示）。
  // 不能只分「有/没有」两态：系统或架构还没选定时，目录里虽有校验值，但尚未对应到
  // 具体安装包，此时写「官方未提供」会与详情页的「含官方校验值」自相矛盾。
  const checksumState = useMemo<{
    state: 'ready' | 'pending' | 'unavailable';
    hash: string;
    reason?: 'arch' | 'historical';
  }>(() => {
    if (platformChoiceRequired || architectureChoiceRequired) {
      // 目录里压根没有校验值时不吊胃口：选完系统也拿不到，直接说明未提供
      const hasAny = Boolean(software.sha256 || Object.values(software.checksums ?? {}).some(Boolean));
      return hasAny ? { state: 'pending', hash: '' } : { state: 'unavailable', hash: '' };
    }
    if (isHistorical) return { state: 'unavailable', hash: '', reason: 'historical' };
    // 目录只记录默认（x64）安装包的哈希，其他架构不能套用同一份校验值
    if (activeArchitecture && activeArchitecture !== 'x64' && activeArchitecture !== 'universal') {
      return { state: 'unavailable', hash: '', reason: 'arch' };
    }
    const byPlatform = software.checksums?.[selectedPlatform];
    const hash = byPlatform || (selectedPlatform === 'windows' ? (software.sha256 ?? '') : '');
    return hash ? { state: 'ready', hash } : { state: 'unavailable', hash: '' };
  }, [software, selectedPlatform, isHistorical, activeArchitecture, platformChoiceRequired, architectureChoiceRequired]);
  const checksum = checksumState.hash;

  // 校验命令：带当前平台的真实下载文件名，复制后可直接粘贴执行
  const shaCommand = useMemo(() => {
    if (!checksum) return '';
    const downloadUrl = resolveDownloadUrl(software, selectedPlatform, activeArchitecture, displayVersion)
      ?? resolveDownloadUrl(software, selectedPlatform)
      ?? software.originalUrl;
    const fileName = fileNameFromUrl(downloadUrl);
    return buildVerifyCommand(selectedPlatform, fileName);
  }, [checksum, software, selectedPlatform, activeArchitecture, displayVersion]);

  const checksumToolUrl = useMemo(() => {
    const params = new URLSearchParams({ software: software.id, platform: selectedPlatform });
    return `/tools?${params.toString()}#checksum`;
  }, [software.id, selectedPlatform]);

  // 过滤出有有效 URL 的源，推荐源已通过 MIRROR_SOURCES 顺序置顶
  // 平台/版本切换时重新计算；指定历史版本时无对应镜像规则的源会被过滤掉
  const availableSources = useMemo(
    () => {
      if (platformChoiceRequired || architectureChoiceRequired) return [];
      return MIRROR_SOURCES.map((source) => {
        // 历史版本在该平台不受支持时隐藏代理源（后端会返回 400）
        if (
          source.id === 'platform' &&
          !supportsVersionedDownload(software, selectedPlatform, activeVersion, activeArchitecture)
        ) {
          return null;
        }
        return { source, url: getMirrorUrl(source, software, selectedPlatform, activeVersion, activeArchitecture) };
      }).filter(
        (item): item is { source: (typeof MIRROR_SOURCES)[number]; url: string } =>
          item !== null && item.url !== null,
      );
    },
    [software, selectedPlatform, activeVersion, activeArchitecture, platformChoiceRequired, architectureChoiceRequired],
  );

  // 软件支持的平台列表（与首页「只看支持本机」判定共用同一实现，避免两处漂移）
  const supportedPlatforms = useMemo<Platform[]>(
    () => getSupportedPlatforms(software),
    [software],
  );

  // 主操作源（推荐）：优先使用用户上次手动选择的源，其余源收进折叠区
  const preferredSourceName = useMemo(
    () => (preferredSourceId
      ? MIRROR_SOURCES.find((s) => s.id === preferredSourceId)?.name ?? preferredSourceId
      : ''),
    [preferredSourceId],
  );
  const primarySource = useMemo(
    () => {
      if (platformChoiceRequired || architectureChoiceRequired) return null;
      const preferred = preferredSourceId
        ? availableSources.find((item) => item.source.id === preferredSourceId) ?? null
        : null;
      return preferred
        ?? availableSources.find((item) => item.source.kind === 'recommended')
        ?? availableSources[0]
        ?? null;
    },
    [availableSources, platformChoiceRequired, architectureChoiceRequired, preferredSourceId],
  );
  const otherSources = useMemo(
    () => availableSources.filter((item) => item !== primarySource),
    [availableSources, primarySource],
  );

  // 「复制此版本链接」：指向详情页并带上 ?version=，打开后会预选该版本
  const versionShareUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const url = new URL(
      `${window.location.origin}/software/${encodeURIComponent(software.id)}`,
    );
    url.searchParams.set('version', displayVersion);
    if (platformKnown) url.searchParams.set('platform', selectedPlatform);
    return url.toString();
  }, [software.id, displayVersion, platformKnown, selectedPlatform]);

  // 大文件（≥200MB）：官方直链通常比经代理中转吞吐更高，UI 中优先提示
  const isLargeFile = software.size >= 200 * 1024 * 1024;

  // 官方直链：不经过本站代理。适合大文件或代理速度慢时使用，
  // 下载速度只取决于用户网络到官方服务器的质量。
  const officialUrl = useMemo(
    () =>
      platformChoiceRequired || architectureChoiceRequired
        ? null
        : resolveDownloadUrl(software, selectedPlatform, activeArchitecture, displayVersion)
          ?? resolveDownloadUrl(software, selectedPlatform),
    [software, selectedPlatform, activeArchitecture, displayVersion, platformChoiceRequired, architectureChoiceRequired],
  );

  // 服务端探测结果按源 id 索引：用于把「未同步新版 / 限制抓取」的源沉底
  const healthById = useMemo(
    () => new Map(sourceHealth?.sources.map((item) => [item.id, item]) ?? []),
    [sourceHealth],
  );

  // 非主推荐源按「稳定性 + 延迟」重排：服务端探测失败的源沉底，其余按延迟升序。
  // 尚未测速时用上次本机最快镜像的 origin 预排序，避免每次都要用户手动比对。
  // platform（推荐）固定为主 CTA，不参与重排。
  const sortedOtherSources = useMemo(() => {
    const rememberedOrigin = fastOrigin?.origin ?? null;
    const score = (item: { source: MirrorSource; url: string }): number => {
      // 服务端已确认 404/超时：排到最后，避免用户优先点到坏源
      const health = healthById.get(item.source.id);
      if (health && !health.ok) return 1_000_000;
      const l = latencies[item.url];
      if (typeof l === 'number' && l >= 0) return l;
      if (rememberedOrigin && urlOrigin(item.url) === rememberedOrigin) return fastOrigin!.latency;
      return Number.POSITIVE_INFINITY;
    };
    return [...otherSources].sort((a, b) => score(a) - score(b));
  }, [otherSources, latencies, fastOrigin, healthById]);

  // 按「普通用户 / 开发者」分组展示备用源：普通镜像在前，
  // GitHub Release 加速等开发者向源单列，避免普通用户误选。
  const groupedOtherSources = useMemo(() => {
    const users = sortedOtherSources.filter((item) => item.source.group !== 'dev');
    const devs = sortedOtherSources.filter((item) => item.source.group === 'dev');
    return [
      { key: 'user', label: '普通用户', items: users },
      { key: 'dev', label: '开发者 / 官方源受限', items: devs },
    ].filter((group) => group.items.length > 0);
  }, [sortedOtherSources]);

  // 测速完成后标注最快的备用源，展开列表即可直接选它
  const fastestUrl = useMemo(() => {
    let best: string | null = null;
    let bestLatency = Number.POSITIVE_INFINITY;
    for (const { url } of otherSources) {
      const latency = latencies[url];
      if (latency !== undefined && latency >= 0 && latency < bestLatency) {
        bestLatency = latency;
        best = url;
      }
    }
    return best;
  }, [otherSources, latencies]);

  // 测速出结果后，把本机最快镜像主机写入 localStorage（旧记录更快则保留），
  // 下次打开弹窗即可优先展示同一镜像。
  useEffect(() => {
    if (!open) return;
    let best: { url: string; latency: number } | null = null;
    for (const { source, url } of otherSources) {
      if (source.kind !== 'mirror') continue;
      const latency = latencies[url];
      if (typeof latency === 'number' && latency >= 0 && (!best || latency < best.latency)) {
        best = { url, latency };
      }
    }
    if (!best) return;
    const prev = readFastOrigin();
    if (prev && prev.latency <= best.latency) return;
    rememberFastOrigin(best.url, best.latency);
    setFastOrigin(readFastOrigin());
  }, [open, otherSources, latencies]);

  // 展开备用源时才向服务端查询各源真实状态：能识别镜像尚未同步导致的 404，
  // 这是浏览器 no-cors 测速拿不到的。失败静默，不影响手动选源与下载。
  // 切换历史版本时按该版本重新探测，避免用当前版本的结论误导旧版本选源。
  useEffect(() => {
    if (!open || !showAllSources) return;
    let cancelled = false;
    setSourceHealth(null);
    getSourceHealth(software.id, selectedPlatform, activeArchitecture ?? null, activeVersion || null)
      .then((data) => {
        if (!cancelled) setSourceHealth(data);
      })
      .catch(() => {
        /* 健康检测不可用时保持隐藏 */
      });
    return () => {
      cancelled = true;
    };
  }, [open, showAllSources, software.id, selectedPlatform, activeArchitecture, activeVersion]);

  // 已尝试源之后的下一候选：主按钮优先，其后按测速/记忆排序，跳过官网等非下载链接
  const nextUntriedSource = useMemo(() => {
    if (triedSourceIds.length === 0) return null;
    const ordered = [
      ...(primarySource ? [primarySource] : []),
      ...sortedOtherSources,
    ].filter((item) => item.source.kind !== 'link');
    return ordered.find((item) => !triedSourceIds.includes(item.source.id)) ?? null;
  }, [triedSourceIds, primarySource, sortedOtherSources]);

  // 用户展开「换个下载源」后才开始对备用源并发测速。
  // 备用源默认收起，展开前测速结果无人可见；提前探测只会白白向各镜像发跨域请求并污染控制台。
  // - 命中缓存直接采用，未命中才发探测，同一 URL 只探测一次；
  // - 结果陆续到达即写入，不阻塞列表展示，到达后由 sortedOtherSources 自动重排；
  // - cancelled 标志确保折叠弹窗或切换后丢弃过期结果，避免 setState 竞争。
  useEffect(() => {
    if (!open || !showAllSources) return;
    const uniqueUrls = Array.from(
      new Set(
        availableSources
          .filter((item) => /^https?:/i.test(item.url) && item.source.kind !== 'link')
          .map((item) => item.url),
      ),
    );
    const initial: Record<string, number> = {};
    const toProbe: string[] = [];
    for (const url of uniqueUrls) {
      const cached = readLatencyCache(url);
      if (cached !== undefined) initial[url] = cached;
      else toProbe.push(url);
    }
    setLatencies(initial);
    if (toProbe.length === 0) return;
    let cancelled = false;
    let nextIndex = 0;
    const probeNext = async () => {
      while (!cancelled && nextIndex < toProbe.length) {
        const url = toProbe[nextIndex++];
        try {
          const latency = await testMirrorLatency(url, 4000);
          if (cancelled) return;
          writeLatencyCache(url, latency);
          setLatencies((prev) => ({ ...prev, [url]: latency }));
        } catch {
          /* testMirrorLatency 自身已收敛为 -1，这里仅兜底 */
        }
      }
    };
    void Promise.all(
      Array.from({ length: Math.min(3, toProbe.length) }, () => probeNext()),
    );
    return () => {
      cancelled = true;
    };
  }, [open, showAllSources, availableSources]);

  // 打开弹窗时：按用户偏好/系统自动选中平台；若该软件不支持则退回其支持的首个平台
  useEffect(() => {
    if (!open) return;
    setSelectedPlatform(requestedPlatform ?? resolveInitialPlatform(supportedPlatforms));
    setShowAllSources(false);
    setReportState('idle');
    setReportHidden(false);
    setReportDuplicate(false);
    setReportVerified('unknown');
    setDownloadNotice('');
    setTriedSourceIds([]);
    setFastOrigin(readFastOrigin());
    setPreferredSourceId(readMirrorPref());
    setSourceHealth(null);
  }, [open, software.id, supportedPlatforms, requestedPlatform]);

  // 下载参数改变后，清除与上一个平台/版本/架构有关的提示。
  useEffect(() => {
    setDownloadNotice('');
    setTriedSourceIds([]);
  }, [selectedPlatform, activeArchitecture, activeVersion]);

  // 处理源点击：记录发起记录，保留弹窗供用户重试；官网访问则正常关闭。
  // 下载统计由 Worker 在 GET /download/:softwareId 路由内通过 waitUntil 自动记录，
  // 此处无需再显式 POST，否则会造成同一下载被计数两次。
  const handleSourceClick = useCallback(
    (sourceId: string, sourceName: string, isHomepage: boolean) => {
      if (isHomepage) {
        onClose();
        return;
      }

      recordDownload({
        id: software.id,
        name: software.name,
        category: software.category,
        version: displayVersion,
        platform: selectedPlatform,
        source: sourceName,
      });
      // 记住本次手动选择的源，下次打开任意软件的下载弹窗都优先使用
      rememberMirrorPref(sourceId);
      setPreferredSourceId(sourceId);
      // 用户下载了「当前最新版本」时，同步刷新收藏夹记录的最新版本号，
      // 使收藏夹的「有新版本」徽标随之消失；下载历史版本时保持徽标不变。
      if (displayVersion === software.version) {
        updateFavoriteVersion(software.id, software.version);
      }
      // 记录已尝试的源：弹窗内继续显示「换下一个源」，按测速顺序推进，避免重复点同一个源
      setTriedSourceIds((prev) => (prev.includes(sourceId) ? prev : [...prev, sourceId]));
      setDownloadNotice(
        `已将「${software.name} v${displayVersion}」交给浏览器下载管理器（${sourceName}）。如未开始或速度过慢，可从下方备用源重试；弹窗会保留。`,
      );
      setShowAllSources(true);
    },
    [onClose, software, displayVersion, selectedPlatform],
  );

  // 清除下载源偏好，恢复「服务端自动推荐」
  const handleClearMirrorPref = useCallback(() => {
    clearMirrorPref();
    setPreferredSourceId(null);
  }, []);

  // 提交「下载失效」反馈：同一弹窗生命周期内只提交一次
  const handleReportFailure = useCallback(async () => {
    if (reportState === 'sending' || reportState === 'done') return;
    setReportState('sending');
    setReportError('');
    try {
      const r = await reportFailure(software.id, selectedPlatform);
      setReportState('done');
      // 达阈值：该镜像已被标记为「暂不可用」，引导用户改用其他源
      setReportHidden(r.hidden);
      setReportDuplicate(r.duplicate);
      setReportVerified(r.verified);
      // 服务端复核仍可访问：多为本地网络波动，直接展开备用源供用户切换
      if (r.verified === 'reachable') setShowAllSources(true);
    } catch (err) {
      setReportState('error');
      // 按失败原因给出可操作提示，而不是笼统的「提交失败」
      if (err instanceof ApiError) {
        if (err.status === 429) setReportError('提交过于频繁，请 1 分钟后重试');
        else if (err.code === 'pow_failed') setReportError('校验计算失败，请重试');
        else if (err.status === 403) setReportError('来源校验失败，请刷新页面后重试');
        else if (!err.status) setReportError('网络异常，请检查网络后重试');
        else setReportError('服务暂时不可用，请稍后重试');
      } else {
        setReportError('网络异常，请检查网络后重试');
      }
    }
  }, [reportState, software.id, selectedPlatform]);

  // 预连接候选下载源，提前完成 DNS 解析与 TLS 握手，
  // 用户点击下载时可直接复用连接，减少大文件开始前的等待。
  useEffect(() => {
    if (!open) return;
    const origins = new Set<string>();
    for (const { source, url } of [
      ...(primarySource ? [primarySource] : []),
      ...sortedOtherSources,
    ]) {
      if (source.kind === 'link' || source.id === 'platform') continue;
      const origin = urlOrigin(url);
      if (origin && !origins.has(origin)) origins.add(origin);
      if (origins.size >= 4) break;
    }
    const links: HTMLLinkElement[] = [];
    for (const origin of origins) {
      for (const rel of ['preconnect', 'dns-prefetch']) {
        const link = document.createElement('link');
        link.rel = rel;
        link.href = origin;
        document.head.appendChild(link);
        links.push(link);
      }
    }
    return () => {
      for (const link of links) link.remove();
    };
  }, [open, primarySource, sortedOtherSources]);

  if (!open) return null;

  const categoryLabel = CATEGORY_LABELS[software.category] ?? software.category;

  // 使用 Portal 渲染到 document.body，避免父级 transform/overflow 影响 fixed 定位
  // （卡片 .card:hover 的 transform 会创建包含块，导致 fixed 弹窗被限制在卡片内）
  return createPortal(
    <div className="dl-overlay" onClick={handleOverlayClick}>
      <div
        className="dl-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dl-title"
        ref={dialogRef}
        tabIndex={-1}
      >
        <div className="dl-dialog-body" ref={bodyRef}>
        {/* 头部：软件信息 */}
        <div className="dl-dialog-header">
          <div className="dl-header-info">
            <span className="dl-header-icon" aria-hidden="true">
              {iconUrl && !iconFailed ? (
                <img src={iconUrl} alt="" width={24} height={24} onError={() => setIconFailed(true)} />
              ) : (
                software.name.trim().slice(0, 1).toUpperCase() || '?'
              )}
            </span>
            <div className="dl-header-text">
              <h3 id="dl-title" className="dl-title">
                {software.name}
                <span className="dl-title-ver">v{displayVersion}</span>
                {isHistorical && <span className="dl-history-badge">历史版本</span>}
              </h3>
              <div className="dl-meta-row">
                <span className="dl-meta-tag">{categoryLabel}</span>
                {latestReleaseDateLabel && software.releaseDate && (
                  <span className="dl-time" title={`官方发布时间：${software.releaseDate}`}>
                    <span className="k">官方更新</span>
                    <time dateTime={software.releaseDate}>{latestReleaseDateLabel}</time>
                  </span>
                )}
                {syncDateLabel && software.lastSyncedAt && (
                  <span className="dl-time" title={`本站自动同步时间：${new Date(software.lastSyncedAt).toLocaleString('zh-CN')}`}>
                    <span className="k">本站同步</span>
                    <time dateTime={software.lastSyncedAt}>{syncDateLabel}</time>
                  </span>
                )}
                {isBootstrapper && (
                  <span className="dl-installer-badge" title="下载的是在线安装器，不是完整离线包">
                    在线安装器
                  </span>
                )}
              </div>
            </div>
          </div>
          <button className="dl-close" onClick={onClose} aria-label="关闭" type="button">
            <span aria-hidden="true">{'\u2715'}</span>
          </button>
        </div>

        {/* 下载选项：系统、芯片、版本合并为紧凑分组，说明文字不再铺满弹窗 */}
        {(supportedPlatforms.length > 1 || platformChoiceRequired || architectureOptions.length > 0 || canSelectVersion) && (
        <div className="dl-options">
          {presetHint && (
            <p className="dl-preset-hint">
              <span className="dl-preset-check" aria-hidden="true">✓</span>
              {presetHint}
            </p>
          )}
          {(supportedPlatforms.length > 1 || platformChoiceRequired) && (
            <div className="dl-option-row">
              <span className="dl-option-label">系统</span>
              <div className="dl-platform-bar" role="radiogroup" aria-label="选择下载平台">
                {(['windows', 'macos', 'linux'] as Platform[]).map((p) => {
                  const supported = supportedPlatforms.includes(p);
                  const active = platformKnown && selectedPlatform === p;
                  const isTabStop = active || ((!platformKnown || !supportedPlatforms.includes(selectedPlatform)) && supportedPlatforms[0] === p);
                  return (
                    <button
                      key={p}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      tabIndex={isTabStop ? 0 : -1}
                      disabled={!supported}
                      className={`dl-platform-btn${active ? ' active' : ''}${!supported ? ' disabled' : ''}`}
                      onKeyDown={handleRadioGroupKeyDown}
                      onClick={() => {
                        setSelectedPlatform(p);
                        setPlatformKnown(true);
                        setUnsupportedMobile(false);
                        setSelectedArchitecture(
                          recommendPackageArchitecture(
                            software,
                            p,
                            deviceArchitectureKnown ? deviceArchitecture : null,
                          ),
                        );
                        // 记住手动选择，下次打开任意软件都按此平台预设
                        rememberPlatform(p);
                      }}
                      title={supported ? `下载 ${PLATFORM_LABELS[p]} 版本` : `${PLATFORM_LABELS[p]} 暂不支持`}
                    >
                      <span className="dl-platform-icon" aria-hidden="true">
                        <PlatformIcon platform={p} size={14} />
                      </span>
                      <span className="dl-platform-label">{PLATFORM_LABELS[p]}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {architectureOptions.length > 0 && (
            <div className="dl-option-row">
              <span className="dl-option-label">芯片</span>
              <div className="dl-option-control">
                {architectureOptions.length > 1 || architectureChoiceRequired ? (
                  <div className="dl-arch-chips" role="radiogroup" aria-label="选择安装包架构">
                    {architectureOptions.map((architecture) => {
                      const active = activeArchitecture === architecture;
                      const hasActiveArchitecture = activeArchitecture !== null && architectureOptions.includes(activeArchitecture);
                      const isDeviceMatch = (deviceArchitectureKnown && architecture === deviceArchitecture)
                        || architecture === 'universal';
                      return (
                        <button
                          key={architecture}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          tabIndex={active || (!hasActiveArchitecture && architecture === architectureOptions[0]) ? 0 : -1}
                          className={`dl-arch-chip${active ? ' active' : ''}`}
                          onKeyDown={handleRadioGroupKeyDown}
                          onClick={() => setSelectedArchitecture(architecture)}
                        >
                          {architectureLabel(architecture, selectedPlatform)}
                          {isDeviceMatch && <span className="dl-arch-chip-tag">推荐</span>}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="dl-option-value">
                    <span>{architectureLabel(architectureOptions[0], selectedPlatform)}</span>
                    <small>
                      {architectureOptions[0] === 'universal'
                        ? '通用包，无需区分芯片'
                        : architectureWasDetected
                          ? '与当前设备匹配'
                          : '官方仅提供此架构'}
                    </small>
                  </div>
                )}
              </div>
            </div>
          )}

          {canSelectVersion && (
            <>
              <div className="dl-option-row dl-option-row-version">
                <span className="dl-option-label">版本</span>
                <Select
                  className="dl-version-picker"
                  ariaLabel="选择要下载的版本"
                  value={activeVersion}
                  options={versionOptions}
                  onChange={setSelectedVersion}
                  minPopupWidth={280}
                  layout="grid"
                />
              </div>
              {/* 说明与「复制此版本链接」并到一行：单独占一行的复制按钮在手机上会多出 44px 空行 */}
              <div className="dl-option-note dl-version-note">
                <span title="旧版本用于兼容老系统或特定插件；不确定用途时保持最新版即可。">
                  {isHistorical
                    ? '历史版本建议使用「本平台镜像」下载'
                    : '拿不准就用「最新版」'}
                </span>
                <CopyButton
                  text={versionShareUrl}
                  label="复制此版本链接"
                  copiedLabel="已复制链接"
                  className="dl-version-copy"
                />
              </div>
            </>
          )}
        </div>
        )}

        {platformChoiceRequired && (
          <div className="dl-architecture-notice" role="alert">
            <strong>{unsupportedMobile ? '检测到移动设备' : '尚未确认操作系统'}</strong>
            <span>
              {unsupportedMobile
                ? '当前目录提供的是 Windows、macOS 和 Linux 桌面安装包。请选择要下载的电脑系统；确认前不会生成下载链接。'
                : '当前系统尚未匹配到目录支持的桌面平台。请手动选择 Windows、macOS 或 Linux；Chromebook 用户仅在 Linux 开发环境可用时选择 Linux。确认前不会生成下载链接。'}
            </span>
          </div>
        )}
        {((needsArchitectureFallback && !architectureChoiceRequired)
          || needsUnverifiedArmNotice
          || needsUnverifiedArchitectureNotice) && (
          <div className="dl-architecture-notice" role="note">
            <strong>
              {needsArchitectureFallback
                ? '当前设备没有对应的独立安装包'
                : needsUnverifiedArmNotice
                  ? '该软件的 ARM64 安装包尚未核验'
                  : '尚未确认当前设备芯片'}
            </strong>
            <span>
              {needsArchitectureFallback
                ? `已手动选择官方 ${architectureLabel(activeArchitecture!, selectedPlatform)}；在你的设备上可能需要兼容层。`
                : needsUnverifiedArmNotice
                  ? '继续使用厂商当前提供的默认链接；如安装失败，请先在官网核对芯片版本。'
                  : '该软件没有已核实的架构清单，默认下载链接未按芯片确认；建议先在首页手动设置设备信息。'}
            </span>
          </div>
        )}

        {/* 在线安装器提示：明确告知下载的不是完整离线包 */}
        {isBootstrapper && (
          <div className="dl-installer-notice" role="note">
            <span className="dl-installer-notice-icon" aria-hidden="true">i</span>
            <div className="dl-installer-notice-body">
              <span className="dl-installer-notice-title">下载的是在线安装器，不是完整离线包</span>
              <span className="dl-installer-notice-text">
                {software.installerNote
                  ?? '该文件体积很小，运行后需联网下载完整程序，请保持网络畅通。'}
              </span>
            </div>
          </div>
        )}

        {driverMatch && (
          driverMatch.matched ? (
            <p className="dl-driver-note ok">
              <span className="dl-driver-mark" aria-hidden="true">✓</span>
              已识别本机 {driverMatch.browserLabel} {driverMatch.browserMajor}，与当前驱动主版本一致
            </p>
          ) : (
            <div className="dl-driver-note bad" role="note">
              <strong>
                本机 {driverMatch.browserLabel} 是 {driverMatch.browserMajor}，这里的驱动是 {driverMatch.driverMajor}
              </strong>
              <span>
                驱动只能控制同主版本的浏览器，版本不一致时 Selenium 会报 session not created。
                建议先升级 {driverMatch.browserLabel}，或到
                <a href={software.homepage} target="_blank" rel="noopener noreferrer">官方页面</a>
                下载 {driverMatch.browserMajor}.x 的驱动。
              </span>
            </div>
          )
        )}

        <DownloadReadinessCard
          platform={selectedPlatform}
          platformChoiceRequired={platformChoiceRequired}
          architecture={activeArchitecture}
          architectureChoiceRequired={architectureChoiceRequired}
          architectureNeedsReview={needsArchitectureFallback || needsUnverifiedArmNotice || needsUnverifiedArchitectureNotice}
          checksumAvailable={Boolean(checksum)}
        />

        {/* 主操作：普通用户只需点这一个按钮 */}
        {architectureChoiceRequired ? (
          <div className="dl-architecture-notice" role="alert">
            <strong>尚未选择可用架构</strong>
            <span>当前设备没有已核实的匹配包。请先在上方明确选择一个版本；不确定时请核对厂商说明。</span>
          </div>
        ) : primarySource && (
          <div className="dl-primary">
            <div className="dl-primary-target">
              <span className="dl-primary-target-platform">
                <PlatformIcon platform={selectedPlatform} size={14} />
                {PLATFORM_LABELS[selectedPlatform]}
              </span>
              {activeArchitecture && (
                <span>{architectureLabel(activeArchitecture, selectedPlatform)}</span>
              )}
              <span>{packageSizeLabel}</span>
            </div>
            <a
              className="dl-primary-btn"
              href={primarySource.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => handleSourceClick(primarySource.source.id, primarySource.source.name, false)}
            >
              <span className="dl-primary-icon" aria-hidden="true">{'\u2193'}</span>
              <span className="dl-primary-title">立即下载</span>
            </a>
            <p className="dl-primary-note">
              {isLargeFile
                ? '文件较大；如当前源较慢，可在下方切换镜像或官方直链'
                : '已自动选择当前系统可用的下载源'}
            </p>
            <div className="dl-primary-tools">
              <CopyButton
                text={primarySource.url}
                label="复制下载链接"
                copiedLabel="链接已复制"
                className="dl-copy-btn"
              />
            </div>
            <DownloadInstallGuide
              software={software}
              platform={selectedPlatform}
              downloadUrl={officialUrl ?? primarySource.url}
            />
            {preferredSourceId && preferredSourceId !== 'platform' && (
              <p className="dl-pref-note">
                已记住上次选择的下载源「{preferredSourceName}」。
                <button type="button" className="dl-pref-reset" onClick={handleClearMirrorPref}>
                  恢复自动推荐
                </button>
              </p>
            )}
          </div>
        )}

        {/* 其他下载源：默认收起，避免淹没主操作 */}
        {otherSources.length > 0 && (
          <div className="dl-advanced">
            <button
              type="button"
              className="dl-advanced-toggle"
              aria-expanded={showAllSources}
              onClick={() => setShowAllSources((v) => !v)}
              title={
                showAllSources
                  ? '收起备用源列表'
                  : '展开后会从你的网络为各备用源测速，只测量响应速度，不会开始下载'
              }
            >
              <span className={`dl-advanced-caret${showAllSources ? ' open' : ''}`} aria-hidden="true">
                {'\u25b8'}
              </span>
              下载失败？换个下载源
              <span className="dl-advanced-count">{otherSources.length}</span>
            </button>
            {showAllSources && sourceHealth && sourceHealth.sources.length > 0 && (
              <div className="dl-health" aria-label="服务端下载源状态检测">
                <div className="dl-health-head">
                  <span className="dl-health-title">服务端检测</span>
                  <span className="dl-health-note">
                    {new Date(sourceHealth.checkedAt).toLocaleTimeString('zh-CN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {sourceHealth.cached ? ' · 缓存' : ''} · 仅供参考
                  </span>
                </div>
                <div className="dl-health-items">
                  {sourceHealth.sources.map((item) => (
                    <span
                      key={item.id}
                      className={`dl-health-chip ${item.ok ? 'ok' : 'bad'}`}
                      title={
                        item.ok
                          ? `${item.url}\nHTTP ${item.status} · ${item.latency}ms`
                          : `${item.url}\n${item.status ? `HTTP ${item.status}` : '探测超时或被上游拒绝'}`
                      }
                    >
                      {item.name}
                      <b>
                        {item.ok
                          ? `${item.latency}ms`
                          : item.status === 0
                            ? '超时'
                            : item.status === 403 || item.status === 429
                              ? '受限'
                              : `HTTP ${item.status}`}
                      </b>
                    </span>
                  ))}
                </div>
              </div>
            )}
            {showAllSources && (
              <div className="dl-source-list dl-source-list-advanced">
                {groupedOtherSources.map((group) => (
                  <div key={group.key} className="dl-source-group">
                    {groupedOtherSources.length > 1 && (
                      <div className="dl-source-group-title">{group.label}</div>
                    )}
                    {group.items.map(({ source, url }) => {
                      const isHomepage = source.id === 'homepage';
                      // 官网链接源不是下载文件，不测速、不展示延迟徽章
                      const showLatency = source.kind !== 'link' && /^https?:/i.test(url);
                      const badge = describeLatency(latencies[url]);
                      const health = healthById.get(source.id);
                      return (
                        <a
                          key={source.id}
                          className={`dl-source-item kind-${source.kind}`}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleSourceClick(source.id, source.name, isHomepage)}
                        >
                          <span className="dl-source-badge">{source.badge}</span>
                          <div className="dl-source-info">
                            <span className="dl-source-name">
                              {source.name}
                              {showLatency && url === fastestUrl && (
                                <span className="dl-fastest">最快</span>
                              )}
                            </span>
                            <span className="dl-source-domain">
                              {source.desc}
                              {health && !health.ok && (
                                <span className="dl-source-health bad">
                                  {source.kind === 'official'
                                    ? '服务端未能访问，可能限制抓取'
                                    : `服务端返回 ${health.status === 0 ? '超时' : health.status}，可能尚未同步新版`}
                                </span>
                              )}
                              {health?.ok && (health.size !== null || health.acceptRanges) && (
                                <span className="dl-source-health ok">
                                  {health.size !== null ? `文件 ${formatFileSize(health.size)}` : ''}
                                  {health.size !== null && health.acceptRanges ? ' · ' : ''}
                                  {health.acceptRanges ? '支持断点续传' : ''}
                                </span>
                              )}
                            </span>
                          </div>
                          {showLatency && (
                            <span className={`swap-tag ${badge.cls}`} title={badge.hint}>
                              {badge.text}
                            </span>
                          )}
                          <span className="dl-source-action">
                            {isHomepage ? '访问' : '下载'}
                            <span className="dl-action-arrow" aria-hidden="true">{isHomepage ? '→' : '↓'}</span>
                          </span>
                        </a>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 校验信息收进可展开区域：需要核对文件时再展开，避免干扰主下载流程 */}
        <details className="dl-sha-details">
          <summary className="dl-sha-summary">
            <span className="dl-sha-summary-title">文件校验</span>
            <span
              className={`dl-sha-summary-state ${
                checksumState.state === 'ready' ? 'ok' : checksumState.state === 'pending' ? 'pending' : 'warn'
              }`}
            >
              {checksumState.state === 'ready'
                ? '官方校验值已提供'
                : checksumState.state === 'pending'
                  ? '选好系统后显示'
                  : '官方未提供'}
            </span>
          </summary>
          {checksum ? (
            <div className="dl-sha">
              <code className="dl-sha-value" title={checksum}>{checksum}</code>
              <div className="dl-sha-actions">
                <CopyButton text={checksum} label="复制" copiedLabel="已复制" className="dl-sha-copy" />
                <CopyButton text={shaCommand} label="校验命令" copiedLabel="已复制命令" className="dl-sha-copy" />
              </div>
            </div>
          ) : (
            <p className="dl-sha-unverified-text">
              {checksumState.state === 'pending'
                ? '先在上方选择系统和架构，这里会显示对应安装包的官方 SHA-256 校验值。'
                : checksumState.reason === 'arch'
                  ? '官方只提供了默认架构安装包的校验值，当前架构暂无法核对；文件可以正常下载，如需额外确认，可前往官网核对。'
                  : checksumState.reason === 'historical'
                    ? '历史版本未记录官方 SHA-256 校验值；文件可以正常下载，如需额外确认，可前往官网核对。'
                    : '官方暂未提供 SHA-256 校验值；文件可以正常下载，但本站无法确认它与官方发布包完全一致。如需额外确认，可前往官网核对。'}
            </p>
          )}
        </details>

        {checksum && (
          <Link
            className="dl-checksum-cta"
            to={checksumToolUrl}
            onClick={onClose}
            title="自动带入软件与平台，并从目录填入官方校验值"
          >
            <span className="dl-checksum-cta-copy">
              <strong>下载后校验文件</strong>
              <small>选择本地文件，与官方校验值比对；文件不会上传</small>
            </span>
            <span className="dl-checksum-cta-arrow" aria-hidden="true">→</span>
          </Link>
        )}

        {/* 底部只保留轻量失效反馈入口，详细说明放到按钮提示里 */}
        <div className="dl-footer">
          <div className={`dl-report-panel report-${reportState}`} aria-live="polite">
            {reportState === 'done' ? (
              <span className="dl-report-result">
                反馈已收到：
                {reportDuplicate
                  ? '同一设备已经反馈过，无需重复提交。'
                  : reportHidden
                    ? '已达到暂不可用阈值，建议改用其他源。'
                    : reportVerified === 'reachable'
                      ? '服务端仍可访问，可能是本地网络波动；已展开备用源。'
                      : reportVerified === 'unreachable'
                        ? '已确认当前源不可达，感谢你帮助维护目录。'
                        : '我们会继续复核这个下载源。'}
              </span>
            ) : (
              <>
                <span className="dl-report-question">下载源有问题？</span>
                {reportState === 'error' && reportError ? (
                  <span className="dl-report-error" role="alert">{reportError}</span>
                ) : null}
                <button
                  type="button"
                  className="dl-report-btn"
                  onClick={handleReportFailure}
                  disabled={reportState === 'sending'}
                  title="仅在无法下载、文件损坏或链接失效时反馈；提交前可先尝试备用源"
                >
                  {reportState === 'sending'
                    ? '正在检查并提交…'
                    : reportState === 'error'
                      ? '再次提交反馈'
                      : '反馈下载无效'}
                </button>
              </>
            )}
          </div>
        </div>
        </div>
        {/* 下载反馈固定在弹窗底部：点击下方备用源时用户常已滚动到列表深处，
            把确认与「换下一个源」放在固定条里，避免反馈落在视口之外 */}
        {(downloadNotice || nextUntriedSource) && (
          <div className="dl-sticky-feedback">
            {downloadNotice && (
              <div className="dl-download-status" role="status" aria-live="polite">
                <span className="dl-download-status-icon" aria-hidden="true">✓</span>
                <span>{downloadNotice}</span>
              </div>
            )}
            {/* 浏览器不会告知下载是否成功，这里提供一键推进到下一个未尝试的源 */}
            {nextUntriedSource && (
              <a
                className="dl-switch-btn"
                href={nextUntriedSource.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  handleSourceClick(nextUntriedSource.source.id, nextUntriedSource.source.name, false)
                }
              >
                <span className="dl-switch-text">
                  <span className="dl-switch-title">没有开始下载？换下一个源</span>
                  <span className="dl-switch-meta">
                    {nextUntriedSource.source.name}
                    {typeof latencies[nextUntriedSource.url] === 'number'
                      && latencies[nextUntriedSource.url] >= 0
                      ? ` · 本机测速 ${latencies[nextUntriedSource.url]}ms`
                      : ' · 按可用性顺序推荐'}
                  </span>
                </span>
                <span className="dl-switch-arrow" aria-hidden="true">{'\u2193'}</span>
              </a>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
