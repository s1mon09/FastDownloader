import type { Architecture, Platform } from '../types';
import { PLATFORM_LABELS } from '../types';
import { architectureLabel } from '../architecture';

interface DownloadReadinessCardProps {
  platform: Platform;
  platformChoiceRequired: boolean;
  architecture: Architecture | null;
  architectureChoiceRequired: boolean;
  architectureNeedsReview: boolean;
  checksumAvailable: boolean;
}

/**
 * 下载信息核对条
 *
 * 原来是一张 3 格卡片（目标系统 / 安装架构 / 文件完整性），在手机上要占近 200px，
 * 但前两格与上方「系统」「芯片」选项完全重复，把主下载按钮挤到了折叠线以下。
 * 现在压成一行：左边一句话说清「下的是哪个包」，右边只留真正新增的信息（校验和）。
 * 只有出现未决状态（系统/架构待选、芯片需核对）时才补一行提示。
 */
export default function DownloadReadinessCard({
  platform,
  platformChoiceRequired,
  architecture,
  architectureChoiceRequired,
  architectureNeedsReview,
  checksumAvailable,
}: DownloadReadinessCardProps) {
  const architecturePending = platformChoiceRequired || architectureChoiceRequired;
  const architectureValue = architecturePending
    ? ''
    : architecture
      ? architectureLabel(architecture, platform)
      : '';

  const target = platformChoiceRequired
    ? '系统待选择'
    : `${PLATFORM_LABELS[platform]}${architectureValue ? ` · ${architectureValue}` : ''}`;

  const hint = platformChoiceRequired
    ? '先在上方选择系统与芯片，再开始下载。'
    : architectureChoiceRequired
      ? '请在上方选择一个可用架构。'
      : architectureNeedsReview
        ? '芯片版本未确认，安装失败时请到官网核对。'
        : '';

  return (
    <div className="dl-readiness" role="group" aria-label="下载安心检查">
      <div className="dl-readiness-line">
        <span
          className={`dl-readiness-mark ${platformChoiceRequired || architecturePending ? 'warn' : 'ok'}`}
          aria-hidden="true"
        >
          {platformChoiceRequired || architecturePending ? '!' : '✓'}
        </span>
        <span className="dl-readiness-target">{target}</span>
        <span className={`dl-readiness-file ${checksumAvailable ? 'ok' : 'warn'}`}>
          {checksumAvailable ? 'SHA-256 可用 · 下载后核对' : '暂无官方 SHA-256'}
        </span>
      </div>
      {hint && <p className="dl-readiness-note">{hint}</p>}
    </div>
  );
}
