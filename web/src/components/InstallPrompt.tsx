import { useEffect, useState } from 'react';
import { canInstall, dismissInstallPrompt, promptInstall, subscribeInstall } from '../pwa-install';

/**
 * PWA 应用安装入口（顶栏图标按钮）。
 *
 * 仅在浏览器给出可安装事件（beforeinstallprompt 已被 pwa-install.ts 早期捕获）
 * 且用户未关闭引导时渲染；点击调用原生安装弹窗。
 * 安装成功由 appinstalled 事件自动隐藏，用户拒绝后本机不再打扰。
 * 不支持的浏览器（Safari / Firefox 等）不会触发事件，因此该按钮自然不出现。
 */
export default function InstallPrompt() {
  const [visible, setVisible] = useState(() => canInstall());

  useEffect(() => {
    // 兜底：订阅前事件可能已触发，订阅后再同步一次，避免漏掉状态
    setVisible(canInstall());
    return subscribeInstall(() => setVisible(canInstall()));
  }, []);

  if (!visible) return null;

  const onInstall = async () => {
    const outcome = await promptInstall();
    // 用户拒绝后本机不再提示；安装成功交由 appinstalled 事件处理
    if (outcome !== 'accepted') dismissInstallPrompt();
  };

  return (
    <button
      className="install-btn"
      onClick={onInstall}
      title="安装离线加速包：断网时继续查看已缓存目录"
      aria-label="安装离线加速包"
    >
      <svg
        viewBox="0 0 24 24"
        width="15"
        height="15"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 3v12" />
        <path d="M7 10l5 5 5-5" />
        <path d="M4 19h16" />
      </svg>
    </button>
  );
}
