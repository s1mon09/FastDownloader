import { useEffect, useMemo, useState } from 'react';
import type { Platform, SoftwareEntry } from '../types';
import { PLATFORM_LABELS } from '../types';
import { MIRROR_SOURCES, getMirrorUrl } from '../mirrors';
import { getSupportedPlatforms } from '../platform';
import {
  architectureLabel,
  getArchitectureOptions,
  recommendPackageArchitecture,
} from '../architecture';
import type { DeviceArchitecture } from '../architecture';
import { formatFileSize } from '../utils';
import { getDownloadedVersions, recordDownload } from '../downloads';
import CopyButton from './CopyButton';

/**
 * 批量下载队列
 *
 * 首页多选软件后，按顺序逐个发起下载。浏览器会拦截「一次点击触发多个文件下载」，
 * 因此这里不自动连续跳转，而是把队列显式展示出来：
 * 只有当前一项是可点击的真实 <a>，用户点一次发起一个，再推进到下一项。
 * 既避免被下载拦截器拦掉，也让用户清楚看到进度。
 */
export interface BatchDownloadQueueProps {
  /** 待下载的软件（按用户选择时的顺序） */
  items: SoftwareEntry[];
  open: boolean;
  onClose: () => void;
  /** 当前设备平台；条目不支持时自动回退到其支持的首个平台 */
  platform: Platform;
  /** 已确认的设备架构；未知时不猜测 x64/ARM64 */
  architecture?: DeviceArchitecture | null;
}

/** 单个条目在当前平台可用时的下载平台 */
function resolveRowPlatform(software: SoftwareEntry, platform: Platform): Platform {
  const supported = getSupportedPlatforms(software);
  return supported.includes(platform) ? platform : supported[0] ?? platform;
}

export default function BatchDownloadQueue({
  items,
  open,
  onClose,
  platform,
  architecture = null,
}: BatchDownloadQueueProps) {
  // 当前等待处理的条目索引；之前的条目可能已下载，也可能被用户跳过
  const [startedCount, setStartedCount] = useState(0);
  const [skippedIndexes, setSkippedIndexes] = useState<Set<number>>(new Set());

  // 队列内容变化时从头开始，避免沿用上一批的进度
  useEffect(() => {
    setStartedCount(0);
    setSkippedIndexes(new Set());
  }, [items]);

  const rows = useMemo(
    () => items.map((software) => {
      const rowPlatform = resolveRowPlatform(software, platform);
      const hasArchitectureAssets = getArchitectureOptions(software, rowPlatform).length > 0;
      const packageArchitecture = recommendPackageArchitecture(software, rowPlatform, architecture);
      const needsArchitectureChoice = packageArchitecture === null
        && (hasArchitectureAssets || architecture !== 'x64');
      const directUrl = needsArchitectureChoice
        ? null
        : getMirrorUrl(MIRROR_SOURCES[0], software, rowPlatform, undefined, packageArchitecture)
          ?? software.originalUrl;
      const detailUrl = `/software/${encodeURIComponent(software.id)}?platform=${rowPlatform}`;
      return { software, rowPlatform, packageArchitecture, needsArchitectureChoice, directUrl, detailUrl };
    }),
    [items, platform, architecture],
  );

  // 本机下载过的条目：给出提示并允许一键跳过，重复取整套清单时不用逐个点过
  const downloadedByPlatform = useMemo(() => {
    const map = new Map<Platform, Map<string, string>>();
    for (const row of rows) {
      if (!map.has(row.rowPlatform)) map.set(row.rowPlatform, getDownloadedVersions(row.rowPlatform));
    }
    return map;
  }, [rows]);

  if (!open || rows.length === 0) return null;

  const total = rows.length;
  const processedCount = Math.min(startedCount, total);
  const skippedProcessedCount = [...skippedIndexes].filter((index) => index < processedCount).length;
  const done = processedCount - skippedProcessedCount;
  const directLinks = rows.flatMap((row) => row.directUrl ? [row.directUrl] : []);
  const unavailableCount = total - directLinks.length;
  const allLinks = directLinks.join('\n');

  const skipRow = (index: number) => {
    setSkippedIndexes((prev) => new Set(prev).add(index));
    setStartedCount(index + 1);
  };

  const handleStart = (index: number) => {
    const row = rows[index];
    if (!row.directUrl) return;
    recordDownload({
      id: row.software.id,
      name: row.software.name,
      category: row.software.category,
      version: row.software.version,
      platform: row.rowPlatform,
      source: '推荐下载',
    });
    setStartedCount(index + 1);
  };

  return (
    <aside className="batch-panel" role="region" aria-label="批量下载队列">
      <header className="batch-panel-head">
        <div className="batch-panel-title">
          批量下载
          <span className="batch-panel-progress">
            {done}/{total} 已发起
            {skippedProcessedCount > 0 ? ` · 跳过 ${skippedProcessedCount}` : ''}
          </span>
        </div>
        <div className="batch-panel-actions">
          {directLinks.length > 0 ? (
            <CopyButton
              text={allLinks}
              label={unavailableCount > 0 ? `复制 ${directLinks.length} 个可用链接` : '复制全部链接'}
              className="batch-panel-copy"
              showToast={false}
            />
          ) : (
            <span className="batch-panel-unavailable">请先选择安装包架构</span>
          )}
          <button type="button" className="batch-panel-close" onClick={onClose} aria-label="关闭批量下载队列">
            {'\u2715'}
          </button>
        </div>
      </header>

      <ol className="batch-list">
        {rows.map((row, index) => {
          const downloadedVersion = downloadedByPlatform.get(row.rowPlatform)?.get(row.software.id) ?? null;
          const wasDownloaded = downloadedVersion !== null;
          const status = skippedIndexes.has(index)
            ? 'skipped'
            : index < startedCount
              ? 'started'
              : index === startedCount
                ? 'active'
                : 'waiting';
          return (
            <li key={row.software.id} className={`batch-item batch-${status}`}>
              <span className="batch-index" aria-hidden="true">{index + 1}</span>
              <div className="batch-info">
                <span className="batch-name">
                  {row.software.name}
                  <em>v{row.software.version}</em>
                </span>
                {/* 逐段成块：窄屏下让换行发生在段落之间，而不是把「31.5 MB」拆成两行 */}
                <span className="batch-meta">
                  {/* 放在第二行开头：软件名一行有省略号，窄屏上标记会被一起裁掉 */}
                  {downloadedVersion && (
                    <span className="batch-flag" title={`本机下载过 v${downloadedVersion}`}>
                      {downloadedVersion === row.software.version ? '下载过' : `下载过 v${downloadedVersion}`}
                    </span>
                  )}
                  <span>{formatFileSize(row.software.size)}</span>
                  <span>{PLATFORM_LABELS[row.rowPlatform]}</span>
                  {row.packageArchitecture && (
                    <span>{architectureLabel(row.packageArchitecture, row.rowPlatform)}</span>
                  )}
                  {row.needsArchitectureChoice && <span className="batch-meta-warn">需选择架构</span>}
                  {/* 状态由右侧的状态位统一表达（等待 / 已发起 / 已跳过），这里不再重复 */}
                </span>
              </div>
              {status === 'active' ? (
                row.needsArchitectureChoice || wasDownloaded ? (
                  <div className="batch-row-actions">
                    {row.needsArchitectureChoice ? (
                      <a className="batch-start batch-choose-arch" href={row.detailUrl} onClick={onClose}>
                        选择架构
                      </a>
                    ) : (
                      <a
                        className="batch-start"
                        href={row.directUrl ?? undefined}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => handleStart(index)}
                      >
                        下载
                      </a>
                    )}
                    <button type="button" className="batch-skip" onClick={() => skipRow(index)}>
                      跳过
                    </button>
                  </div>
                ) : (
                  <a
                    className="batch-start"
                    href={row.directUrl ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => handleStart(index)}
                  >
                    下载
                  </a>
                )
              ) : status === 'started' ? (
                <span className="batch-state batch-state-done">已发起</span>
              ) : status === 'skipped' ? (
                <span className="batch-state batch-state-skipped">已跳过</span>
              ) : (
                <span className="batch-state">等待</span>
              )}
            </li>
          );
        })}
      </ol>

      <p className="batch-panel-note">
        浏览器会拦截连续自动下载，因此请逐个点击「下载」；点完一个会自动轮到下一个。无法确认架构时可进入详情页选择或跳过。
      </p>
    </aside>
  );
}
