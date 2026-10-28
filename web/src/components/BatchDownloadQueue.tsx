import { useEffect, useMemo, useState } from 'react';
import type { Platform, SoftwareEntry } from '../types';
import { PLATFORM_LABELS } from '../types';
import { MIRROR_SOURCES, getMirrorUrl } from '../mirrors';
import { getSupportedPlatforms } from '../platform';
import { formatFileSize } from '../utils';
import { recordDownload } from '../downloads';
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
}: BatchDownloadQueueProps) {
  // 已完成（已发起下载）的条数：之前的条目视为已发起，当前项等待点击
  const [startedCount, setStartedCount] = useState(0);

  // 队列内容变化时从头开始，避免沿用上一批的进度
  useEffect(() => {
    setStartedCount(0);
  }, [items]);

  const rows = useMemo(
    () => items.map((software) => {
      const rowPlatform = resolveRowPlatform(software, platform);
      const url = getMirrorUrl(MIRROR_SOURCES[0], software, rowPlatform)
        ?? software.originalUrl;
      return { software, rowPlatform, url };
    }),
    [items, platform],
  );

  if (!open || rows.length === 0) return null;

  const total = rows.length;
  const done = Math.min(startedCount, total);
  // 一次复制全部链接（换行分隔），便于外部下载器 / 脚本批量拉取
  const allLinks = rows.map((row) => row.url).join('\n');

  const handleStart = (index: number) => {
    const row = rows[index];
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
          <span className="batch-panel-progress">{done}/{total} 已发起</span>
        </div>
        <div className="batch-panel-actions">
          <CopyButton
            text={allLinks}
            label="复制全部链接"
            className="batch-panel-copy"
            showToast={false}
          />
          <button type="button" className="batch-panel-close" onClick={onClose} aria-label="关闭批量下载队列">
            {'\u2715'}
          </button>
        </div>
      </header>

      <ol className="batch-list">
        {rows.map((row, index) => {
          const status = index < startedCount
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
                <span className="batch-meta">
                  {formatFileSize(row.software.size)}
                  {' · '}
                  {PLATFORM_LABELS[row.rowPlatform]}
                  {' · '}
                  {status === 'started' ? '已交给浏览器' : status === 'active' ? '等待你点击下载' : '排队中'}
                </span>
              </div>
              {status === 'active' ? (
                <a
                  className="batch-start"
                  href={row.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleStart(index)}
                >
                  下载
                </a>
              ) : status === 'started' ? (
                <span className="batch-state batch-state-done">已发起</span>
              ) : (
                <span className="batch-state">等待</span>
              )}
            </li>
          );
        })}
      </ol>

      <p className="batch-panel-note">
        浏览器会拦截连续自动下载，因此请逐个点击「下载」；点完一个会自动轮到下一个。
      </p>
    </aside>
  );
}
