import type { Platform } from '../../types';
import { PLATFORM_LABELS } from '../../types';
import type { DeviceArchitecture } from '../../architecture';
import { architectureLabel, getDeviceArchitectureOptions } from '../../architecture';
import type { PlatformDetectionSource } from '../../platform';

export type ArchitectureDetectionSource = 'detected' | 'manual' | 'unknown';

interface DeviceProfilePanelProps {
  platform: Platform;
  architecture: DeviceArchitecture;
  platformSource: PlatformDetectionSource;
  source: ArchitectureDetectionSource;
  detecting: boolean;
  browserSummary?: string;
  onPlatformChange: (platform: Platform) => void;
  onArchitectureChange: (architecture: DeviceArchitecture) => void;
  onRedetect: () => void;
}

const PLATFORM_SOURCE_COPY: Record<PlatformDetectionSource, string> = {
  detected: '系统已自动识别',
  manual: '系统设置已保存',
  unknown: '未匹配桌面系统',
  unsupported: '检测到移动设备',
};

const ARCHITECTURE_SOURCE_COPY: Record<ArchitectureDetectionSource, string> = {
  detected: '芯片已自动识别',
  manual: '芯片设置已保存',
  unknown: '芯片未识别',
};

export default function DeviceProfilePanel({
  platform,
  architecture,
  platformSource,
  source,
  detecting,
  browserSummary = '兼容浏览器 · 未获取浏览器提示',
  onPlatformChange,
  onArchitectureChange,
  onRedetect,
}: DeviceProfilePanelProps) {
  const options = getDeviceArchitectureOptions(platform);
  const platformSummary = platformSource === 'unsupported'
    ? '移动设备，暂不提供原生桌面安装包'
    : platformSource === 'unknown'
    ? '请选择目标系统'
      : PLATFORM_LABELS[platform];
  const architectureSummary = source === 'unknown'
    ? '芯片未识别'
    : architectureLabel(architecture, platform);

  return (
    <section className="device-profile" aria-label="下载设备设置">
      <div className="device-profile-lead">
        <span className="device-profile-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <rect x="6" y="6" width="12" height="12" rx="2" />
            <path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4" />
            <path d="M10 10h4v4h-4z" />
          </svg>
        </span>
        <span className="device-profile-copy">
          <strong>为你的设备推荐安装包</strong>
          <small>{platformSummary} · {architectureSummary}</small>
        </span>
      </div>

      <div className="device-profile-controls">
        <label className="device-profile-select">
          <span>系统</span>
          <select
            value={platformSource === 'unknown' || platformSource === 'unsupported' ? '' : platform}
            onChange={(event) => onPlatformChange(event.target.value as Platform)}
            aria-label="选择你的操作系统"
          >
            {(platformSource === 'unknown' || platformSource === 'unsupported') && (
              <option value="" disabled>
                {platformSource === 'unsupported' ? '请选择桌面系统' : '请选择目标系统'}
              </option>
            )}
            {(['windows', 'macos', 'linux'] as Platform[]).map((item) => (
              <option key={item} value={item}>{PLATFORM_LABELS[item]}</option>
            ))}
          </select>
        </label>
        <label className="device-profile-select">
          <span>芯片</span>
          <select
            value={source === 'unknown' ? '' : architecture}
            onChange={(event) => onArchitectureChange(event.target.value as DeviceArchitecture)}
            aria-label="选择你的 CPU 架构"
          >
            {source === 'unknown' && <option value="" disabled>请选择芯片</option>}
            {options.map((item) => (
              <option key={item} value={item}>
                {item === 'arm64'
                  ? platform === 'macos' ? 'Apple 芯片 · ARM64' : 'ARM64'
                  : platform === 'macos' ? 'Intel · x64' : 'x64 · 64 位'}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="device-profile-statuses" role="status" aria-live="polite">
        <span className={`device-profile-status status-${platformSource}`}>
          <span className="device-profile-status-dot" aria-hidden="true" />
          {PLATFORM_SOURCE_COPY[platformSource]}
        </span>
        <span className={`device-profile-status status-${source}`}>
          <span className="device-profile-status-dot" aria-hidden="true" />
          {ARCHITECTURE_SOURCE_COPY[source]}
        </span>
        <button
          type="button"
          className="device-profile-redetect"
          onClick={onRedetect}
          disabled={detecting}
          aria-label="重新识别本机操作系统和芯片"
        >
          {detecting ? '识别中…' : '重新识别'}
        </button>
      </div>
      <div className="device-profile-browser">
        <span className="device-profile-browser-label">检测来源</span>
        <span>{browserSummary}</span>
        <span className="device-profile-browser-note">
          {platformSource === 'manual' || source === 'manual'
            ? '已使用你的手动选择'
            : platformSource === 'unsupported'
              ? '移动设备请切换到桌面系统后下载'
              : '识别结果仅用于推荐安装包'}
        </span>
      </div>
      <p className="device-profile-help">
        识别仅在本机读取浏览器公开的系统/芯片提示，不读取序列号等硬件标识，也不会上传；不确定时可直接手动选择，手动设置只保存在本机。
      </p>
    </section>
  );
}
