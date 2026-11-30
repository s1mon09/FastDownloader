import { useState, useEffect } from 'react';
import type { Platform, SoftwareEntry } from '../types';
import { getSoftwareVersions, getDownloadUrl } from '../api';
import type { VersionInfo, VersionsResponse } from '../api';
import { supportsVersionedDownload } from '../mirrors';
import { getSupportedPlatforms, resolveInitialPlatform, PLATFORM_LABELS_FULL } from '../platform';
import {
  DEVICE_PROFILE_CHANGE_EVENT,
  getArchitectureOptions,
  readArchitecturePref,
  recommendPackageArchitecture,
} from '../architecture';
import type { DeviceArchitecture } from '../architecture';
import { detectBrowserDeviceProfile } from '../deviceDetection';
import { recordDownload } from '../downloads';
import { softwareSlug } from '../../../shared/constants';
import { formatReleaseDate } from '../utils';
import { formatRelativeTime } from '../recent';
import CopyButton from './CopyButton';
import Explainer from './Explainer';

/**
 * 历史版本展示组件
 *
 * 调用 /api/catalog/:id/versions 获取该软件的历史版本列表（最多 10 个），
 * 展示版本号、发布日期与主下载按钮（华为云镜像优先，回退官方），
 * 其他源（官方 / 南京大学）收入「其他源 ▾」折叠区。
 */
export default function VersionHistory({
  software,
  platform,
}: {
  software: SoftwareEntry;
  platform?: Platform;
}) {
  const supportedPlatforms = getSupportedPlatforms(software);
  const requestedPlatform = platform ?? resolveInitialPlatform(software.platforms);
  const targetPlatform = supportedPlatforms.includes(requestedPlatform)
    ? requestedPlatform
    : supportedPlatforms[0] ?? requestedPlatform;
  const [versions, setVersions] = useState<VersionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fallback, setFallback] = useState(false);
  const [homepage, setHomepage] = useState(software.homepage);
  /** 目录数据的上游同步时间（优先取版本接口返回值，回退条目自带字段） */
  const [syncedAt, setSyncedAt] = useState<string | undefined>(software.lastSyncedAt);
  // 展开的版本行索引集合（同時展开多行）
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  // 历史直链同样要带上本机架构，避免 ARM64 设备静默拿到 x64 安装包
  const architectureOptions = getArchitectureOptions(software, targetPlatform);
  const [deviceArchitecture, setDeviceArchitecture] = useState<DeviceArchitecture>(
    () => readArchitecturePref() ?? 'x64',
  );
  const [architectureKnown, setArchitectureKnown] = useState(() => Boolean(readArchitecturePref()));

  useEffect(() => {
    const sync = () => {
      const pref = readArchitecturePref();
      if (!pref) return;
      setDeviceArchitecture(pref);
      setArchitectureKnown(true);
    };
    sync();
    window.addEventListener(DEVICE_PROFILE_CHANGE_EVENT, sync);
    return () => window.removeEventListener(DEVICE_PROFILE_CHANGE_EVENT, sync);
  }, []);

  useEffect(() => {
    if (architectureOptions.length === 0 || readArchitecturePref()) return;
    let cancelled = false;
    detectBrowserDeviceProfile().then((profile) => {
      if (cancelled || readArchitecturePref() || !profile.architecture) return;
      setDeviceArchitecture(profile.architecture);
      setArchitectureKnown(true);
    });
    return () => { cancelled = true; };
  }, [software.id, targetPlatform, architectureOptions.length]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setFallback(false);
    setExpanded(new Set());
    getSoftwareVersions(software.id)
      .then((data: VersionsResponse) => {
        if (cancelled) return;
        setVersions(data.versions ?? []);
        setFallback(!!data.fallback);
        if (data.homepage) setHomepage(data.homepage);
        if (data.syncedAt) setSyncedAt(data.syncedAt);
      })
      .catch(() => {
        if (cancelled) return;
        setError('暂无法获取历史版本，请稍后重试');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [software.id]);

  const toggleRow = (idx: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const recordVersionDownload = (version: VersionInfo, source: string) => {
    recordDownload({
      id: software.id,
      name: software.name,
      category: software.category,
      version: version.version,
      platform: targetPlatform,
      source,
    });
  };

  if (loading) {
    return <div className="version-empty">正在加载历史版本...</div>;
  }

  if (error || (fallback && versions.length === 0)) {
    return (
      <Explainer variant="warn" noMargin>
        暂无法获取历史版本，请稍后重试。可前往官方主页查找：
        <a href={homepage} target="_blank" rel="noopener noreferrer"> {homepage}</a>
      </Explainer>
    );
  }

  if (versions.length === 0) {
    return (
      <Explainer variant="info" noMargin>
        暂无历史版本数据，请前往官方主页查找：
        <a href={homepage} target="_blank" rel="noopener noreferrer"> {homepage}</a>
      </Explainer>
    );
  }

  // 同步时间展示文案：相对时间更直观，绝对时间放在 title 中
  const syncRaw = syncedAt ?? software.lastSyncedAt;
  const syncTs = syncRaw ? Date.parse(syncRaw) : NaN;
  const syncLabel = Number.isNaN(syncTs) ? null : formatRelativeTime(syncTs);
  const recommendedArchitecture = architectureOptions.length > 0
    ? recommendPackageArchitecture(software, targetPlatform, architectureKnown ? deviceArchitecture : null)
    : null;
  // 目录记录了架构但无法安全匹配本机时不生成直链，避免把 x64 包发给 ARM64 设备
  const architectureChoiceRequired = architectureOptions.length > 0 && recommendedArchitecture === null;

  return (
    <>
      <div className="version-history">
        <div className="version-history-head">
          <span className="vh-count">共 {versions.length} 个版本</span>
          {syncLabel && (
            <span className="vh-sync" title={syncRaw ? `上游同步时间：${syncRaw}` : undefined}>
              数据同步于 {syncLabel}
            </span>
          )}
          <span className="vh-hint">主按钮优先「本平台镜像」（服务端多源竞争，最稳）</span>
        </div>
        {versions.map((v, idx) => {
          const huawei = v.mirrorUrls?.huawei;
          const nju = v.mirrorUrls?.nju;
          const official = v.url;
          // 本平台镜像：走服务端多源竞争代理，最稳定（需该软件支持按版本重建 URL）
          // 官方只提供了 Release 标签页（该版本无可下载资产）时不用代理，避免点开即 502
          const officialIsPage = !official || /\/releases\/tag\//.test(official);
          const platformSupported = !architectureChoiceRequired
            && !officialIsPage
            && supportsVersionedDownload(
              software,
              targetPlatform,
              v.version,
              recommendedArchitecture,
            );
          const platformUrl = platformSupported
            ? `${getDownloadUrl(softwareSlug(software.id))}?platform=${targetPlatform}&version=${encodeURIComponent(v.version)}${recommendedArchitecture ? `&arch=${recommendedArchitecture}` : ''}`
            : null;
          // 版本接口返回的原始/镜像 URL 沿用 Windows 归档，不能当作 macOS/Linux 安装包；
          // 架构无法安全匹配时也不回退到归档链接，避免静默发错架构
          const rawSourcesAllowed = targetPlatform === 'windows' && !architectureChoiceRequired;
          // 主按钮：本平台镜像优先；仅 Windows 可回退到归档中的原始/镜像链接
          const primaryUrl = platformUrl ?? (rawSourcesAllowed ? huawei ?? official : null);
          const primarySource = platformUrl ? '本平台镜像' : huawei ? '华为云镜像' : '官方源';
          const dateLabel = v.date ? formatReleaseDate(v.date, false) : null;
          // 次级源：仅 Windows 使用归档中的官方/华为云/南京大学链接
          const others: { label: string; url: string }[] = [];
          if (rawSourcesAllowed && official && official !== primaryUrl) {
            others.push({ label: '官方下载', url: official });
          }
          if (rawSourcesAllowed && huawei && huawei !== primaryUrl && huawei !== official) {
            others.push({ label: '华为云镜像', url: huawei });
          }
          if (rawSourcesAllowed && nju && nju !== primaryUrl && nju !== official && nju !== huawei) {
            others.push({ label: '南京大学镜像', url: nju });
          }
          const hasOthers = others.length > 0;
          const isOpen = expanded.has(idx);

          return (
            <div className="version-row" key={`${v.version}-${v.date ?? ''}`}>
              <span className="ver-idx">{idx + 1}</span>
              <div className="ver-info">
                <span className="ver-num">v{v.version}</span>
                <span className="ver-meta">
                  {dateLabel && v.date ? (
                    <time className="ver-date" dateTime={v.date} title={`上游原始时间：${v.date}`}>
                      {dateLabel} 发布
                    </time>
                  ) : (
                    <span className="ver-date ver-date-unknown">上游未提供发布日期</span>
                  )}
                  {primaryUrl && (
                    <span className="ver-src" title={`该版本主按钮来源：${primarySource}`}>
                      {primarySource}
                    </span>
                  )}
                </span>
              </div>
              <div className="ver-actions">
                {primaryUrl ? (
                  <a
                    className="btn btn-primary ver-primary-btn"
                    href={primaryUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`下载 v${v.version}（${primarySource}）`}
                    onClick={() => recordVersionDownload(v, primarySource)}
                  >
                    <span className="arrow" aria-hidden="true">{'\u2193'}</span> 下载 v{v.version}
                  </a>
                ) : (
                  <span className="ver-no-download">
                    {architectureChoiceRequired
                      ? '请先在首页「下载设备设置」确认芯片架构'
                      : `暂无 ${PLATFORM_LABELS_FULL[targetPlatform]} 历史直链`}
                  </span>
                )}
                {platformUrl && (
                  <CopyButton text={platformUrl} label="复制链接" copiedLabel="已复制" />
                )}
                {hasOthers && (
                  <>
                    <button
                      type="button"
                      className={`ver-other-toggle ${isOpen ? 'open' : ''}`}
                      onClick={() => toggleRow(idx)}
                      aria-expanded={isOpen}
                    >
                      其他源 {isOpen ? '▴' : '▾'}
                    </button>
                    {isOpen && (
                      <div className="ver-other-sources">
                        {others.map((o) => (
                          <a
                            key={o.label}
                            className="ver-other-link"
                            href={o.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => recordVersionDownload(v, o.label)}
                          >
                            {o.label} <span className="ol-arrow" aria-hidden="true">{'\u2197'}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="version-footer-hint">
        如需更多镜像版本，可前往
        <a href="https://mirrors.huaweicloud.com/" target="_blank" rel="noopener noreferrer"> 华为云镜像站 </a>
        对应目录查找。
      </div>
    </>
  );
}
