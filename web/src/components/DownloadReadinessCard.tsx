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

type CheckState = 'ready' | 'attention' | 'pending' | 'neutral';

interface CheckItem {
  label: string;
  value: string;
  status: string;
  state: CheckState;
}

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
    ? '待选择'
    : architecture
      ? architectureLabel(architecture, platform)
      : architectureNeedsReview
        ? '需要核对'
        : '厂商默认包';
  const architectureState: CheckState = architecturePending
    ? 'pending'
    : architectureNeedsReview
      ? 'attention'
      : architecture
        ? 'ready'
        : 'neutral';

  const checks: CheckItem[] = [
    {
      label: '目标系统',
      value: platformChoiceRequired ? '待选择' : PLATFORM_LABELS[platform],
      status: platformChoiceRequired ? '请选择系统' : '已确认',
      state: platformChoiceRequired ? 'pending' : 'ready',
    },
    {
      label: '安装架构',
      value: architectureValue,
      status: architecturePending
        ? '待选择'
        : architectureNeedsReview
          ? '需核对'
          : architecture
            ? '已选择'
            : '目录未标注',
      state: architectureState,
    },
    {
      label: '文件完整性',
      value: checksumAvailable ? 'SHA-256 可用' : '暂无官方 SHA-256',
      status: checksumAvailable ? '下载后核对' : '无法自动比对',
      state: checksumAvailable ? 'ready' : 'attention',
    },
  ];

  return (
    <div className="dl-readiness" role="group" aria-label="下载安心检查">
      <div className="dl-readiness-head">
        <strong><span aria-hidden="true">✓</span> 下载安心检查</strong>
        <span>先看清目标，再开始下载</span>
      </div>
      <div className="dl-readiness-grid">
        {checks.map((check) => (
          <div className={`dl-readiness-item ${check.state}`} key={check.label}>
            <span className="dl-readiness-label">{check.label}</span>
            <strong className="dl-readiness-value">{check.value}</strong>
            <span className={`dl-readiness-status ${check.state}`}>{check.status}</span>
          </div>
        ))}
      </div>
      <p className="dl-readiness-note">这里只核对目录信息，不代表文件已下载完成或通过校验。</p>
    </div>
  );
}
