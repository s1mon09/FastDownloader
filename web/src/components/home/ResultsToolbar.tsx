import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Platform } from '../../types';
import type { DeviceArchitecture } from '../../architecture';
import type { PlatformDetectionSource } from '../../platform';
import { PLATFORM_LABELS_FULL } from '../../platform';
import { deviceShortLabel } from '../../deviceLabel';
import { CategoryIcon, PlatformIcon } from '../icons';
import Select from '../Select';
import { SORT_OPTIONS } from '../../pages/home/preferences';
import type { SortKey } from '../../pages/home/preferences';

export interface ToolbarDevice {
  platform: Platform;
  architecture: DeviceArchitecture | null;
  known: boolean;
  architectureKnown: boolean;
  source: PlatformDetectionSource;
  panelOpen: boolean;
}

export interface ToolbarFilters {
  onlyMyPlatform: boolean;
  onlyVerified: boolean;
  selectMode: boolean;
  sortBy: SortKey;
}

interface Props {
  total: number;
  visible: number;
  device: ToolbarDevice;
  filters: ToolbarFilters;
  /** 已生效的分类/关键词标签，交由调用方决定内容 */
  tags?: ReactNode;
  /** 有筛选时才传：结果条上出现「清除筛选」 */
  onReset?: () => void;
  onTogglePlatform: () => void;
  onToggleDevicePanel: () => void;
  onToggleVerified: () => void;
  onToggleSelectMode: () => void;
  onSortChange: (key: SortKey) => void;
}

/**
 * 目录结果条：左边是「现在看到的是什么」，右边只有两个入口——
 * 按本机筛选、以及一个收纳低频项的筛选面板。
 *
 * 之前这里并排放了「批量下载 / 只看本机 / 只看已校验 / 排序」四个控件，
 * 手机上要占两行，把第一张卡片挤出首屏；而其中三个是低频操作。
 * 收纳后首屏只剩软件本身，功能一个没少。
 */
export default function ResultsToolbar({
  total,
  visible,
  device,
  filters,
  tags,
  onReset,
  onTogglePlatform,
  onToggleDevicePanel,
  onToggleVerified,
  onToggleSelectMode,
  onSortChange,
}: Props) {
  const [panelOpen, setPanelOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const { platform, architecture, known, architectureKnown, source, panelOpen: deviceOpen } = device;
  const { onlyMyPlatform, onlyVerified, selectMode, sortBy } = filters;
  const platformFilterOn = onlyMyPlatform && known;

  // 点面板外的任何地方、或按 Esc 收起。用 pointerdown 而不是 click，
  // 这样按下即关闭，不会与面板内的按钮点击顺序打架。
  useEffect(() => {
    if (!panelOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      // Select 的选项浮层挂在 body 上（避免被 overflow 裁切），不在 panelRef 里：
      // 不排除它的话，点一次排序就会把整个面板关掉。
      if (
        panelRef.current?.contains(target)
        || triggerRef.current?.contains(target)
        || target.closest?.('.ui-select-popup')
      ) return;
      setPanelOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPanelOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [panelOpen]);

  // 设备面板与筛选面板都是下拉，同时展开会互相遮挡
  const openDevicePanel = () => {
    setPanelOpen(false);
    onToggleDevicePanel();
  };

  // 未识别时按钮只说「选择系统」：上一版这里写了「检测到移动设备（请选择桌面系统）」，
  // 十几个字把结果条挤成两行，反而比不提示更难用。
  const platformLabel = !known
    ? '选择系统'
    : platformFilterOn
      ? `只看本机 · ${deviceShortLabel(platform, architectureKnown ? architecture : null)}`
      : '只看本机';

  return (
    <>
      <div className="results-bar">
        <div className="results-count">
          <span>
            <b>{visible}</b> 款软件
          </span>
          {platformFilterOn && total !== visible && (
            <span className="filtered-note">
              已隐藏 {total - visible} 个不支持 {PLATFORM_LABELS_FULL[platform]}
              {architectureKnown && architecture ? ` · ${architecture}` : ''} 的软件
            </span>
          )}
          {onlyVerified && <span className="results-tag results-tag-verified">仅显示已提供 SHA256</span>}
          {tags}
          {onReset && (
            <button type="button" className="results-clear" onClick={onReset} title="清除搜索与全部筛选条件">
              清除筛选
              <span aria-hidden="true"> ×</span>
            </button>
          )}
        </div>

        <div className="results-controls">
          {/* 批量模式是从面板里进的，必须在这里留一个显式出口，否则用户不知道如何退出 */}
          {selectMode && (
            <button type="button" className="batch-exit" onClick={onToggleSelectMode}>
              退出批量选择
            </button>
          )}
          <button
            type="button"
            className={`device-toggle${platformFilterOn ? ' active' : ''}`}
            aria-pressed={platformFilterOn}
            onClick={() => {
              setPanelOpen(false);
              // 系统未知时不再静默禁用：直接展开设备设置，给用户一条明确的处理路径
              if (!known) {
                onToggleDevicePanel();
                return;
              }
              onTogglePlatform();
            }}
            title={
              !known
                ? source === 'unsupported'
                  ? '当前设备无法运行桌面软件：点此选择要下载的目标系统'
                  : '系统尚未识别，点击选择操作系统'
                : architectureKnown
                  ? '按系统筛选全部目录；芯片仅对已维护官方架构的条目生效'
                  : '当前芯片未识别，此筛选仅按操作系统过滤'
            }
          >
            {known ? <PlatformIcon platform={platform} size={13} /> : <CategoryIcon category="system" size={13} />}
            {platformLabel}
          </button>
          <button
            type="button"
            className={`device-toggle-more${deviceOpen ? ' open' : ''}`}
            aria-expanded={deviceOpen}
            aria-controls="home-device-panel"
            onClick={openDevicePanel}
            title="修改系统与芯片：影响本机筛选与安装包推荐"
          >
            <span aria-hidden="true">⌄</span>
            <span className="sr-only">修改设备适配</span>
          </button>

          <button
            ref={triggerRef}
            type="button"
            className={`filter-toggle${panelOpen ? ' open' : ''}${onlyVerified ? ' active' : ''}`}
            aria-expanded={panelOpen}
            aria-controls="home-filter-panel"
            onClick={() => {
              if (deviceOpen) onToggleDevicePanel();
              setPanelOpen((open) => !open);
            }}
          >
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 6h18M7 12h10M10 18h4" />
            </svg>
            筛选
            {onlyVerified && <span className="filter-dot" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {panelOpen && (
        <div className="filter-pop" id="home-filter-panel" ref={panelRef}>
          <div className="filter-pop-row">
            <span className="filter-pop-label">排序</span>
            <Select
              className="filter-sort"
              ariaLabel="结果排序方式"
              value={sortBy}
              options={SORT_OPTIONS.map((option) => ({ value: option.key, label: option.label }))}
              onChange={(value) => onSortChange(value as SortKey)}
              minPopupWidth={200}
            />
          </div>

          <button
            type="button"
            className={`filter-pop-option${onlyVerified ? ' on' : ''}`}
            aria-pressed={onlyVerified}
            onClick={onToggleVerified}
          >
            <CategoryIcon category="security" size={14} />
            <span className="filter-pop-copy">
              <b>只看提供 SHA-256 的软件</b>
              <em>下载后可核对文件是否被篡改</em>
            </span>
            <span className="filter-pop-state" aria-hidden="true">{onlyVerified ? '已开' : '关'}</span>
          </button>

          <button
            type="button"
            className={`filter-pop-option${selectMode ? ' on' : ''}`}
            aria-pressed={selectMode}
            onClick={() => {
              onToggleSelectMode();
              setPanelOpen(false);
            }}
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v12" />
              <path d="m7 10 5 5 5-5" />
              <path d="M4 19h16" />
            </svg>
            <span className="filter-pop-copy">
              <b>批量选择下载</b>
              <em>勾选多个软件，按顺序逐个下载</em>
            </span>
            <span className="filter-pop-state" aria-hidden="true">{selectMode ? '已开' : '关'}</span>
          </button>
        </div>
      )}
    </>
  );
}
