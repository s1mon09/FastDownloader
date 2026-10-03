import { useMemo } from 'react';
import { detectPlatform, readPlatformPref, PLATFORM_LABELS_FULL } from '../platform';

/**
 * 平台预设提示条
 *
 * 放在平台切换控件下方，说明下方内容默认按哪个系统预设：
 * - 用户手动选择过平台（已记住偏好）→ 提示「按你上次选择」；
 * - 否则说明来自「自动识别用户系统」；
 * - 两者都没有（极少数环境）时不渲染任何内容，避免给出不准确的说明。
 */
export default function PlatformAutoHint() {
  const hint = useMemo(() => {
    const pref = readPlatformPref();
    if (pref) return { fromPref: true, platform: pref };
    const detection = detectPlatform();
    return detection.detected ? { fromPref: false, platform: detection.platform } : null;
  }, []);

  if (!hint) return null;
  return (
    <div className="platform-hint">
      {hint.fromPref ? (
        <>
          已按你上次选择的系统 <b>{PLATFORM_LABELS_FULL[hint.platform]}</b>
          预设下方内容；如需其他系统可手动切换。
        </>
      ) : (
        <>
          已自动识别你的系统为 <b>{PLATFORM_LABELS_FULL[hint.platform]}</b>
          ，已按此预设下方内容；如需其他系统可手动切换。
        </>
      )}
    </div>
  );
}