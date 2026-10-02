import { useMemo } from 'react';
import { detectPlatform, PLATFORM_LABELS_FULL } from '../platform';

/**
 * 平台自动识别提示条
 *
 * 放在平台切换控件下方，说明默认选项来自「自动识别用户系统」，让用户不必再手动选。
 * 未识别成功（极少数环境）时不渲染任何内容，避免给出不准确的说明。
 */
export default function PlatformAutoHint() {
  const detection = useMemo(() => detectPlatform(), []);
  if (!detection.detected) return null;
  return (
    <div className="platform-hint">
      已自动识别你的系统为 <b>{PLATFORM_LABELS_FULL[detection.platform]}</b>
      ，已按此预设下方内容；如需其他系统可手动切换。
    </div>
  );
}
