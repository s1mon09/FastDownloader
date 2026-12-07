import { Link } from 'react-router-dom';

type HomeQuickActionsProps = {
  platformLabel: string;
  onlyMyPlatform: boolean;
  platformKnown: boolean;
  onlyVerified: boolean;
  selectMode: boolean;
  canDiscover: boolean;
  onTogglePlatform: () => void;
  onToggleVerified: () => void;
  onToggleBatch: () => void;
  onDiscover: () => void;
};

/** 首页高频动作：筛选/批量操作与常用页面直达，不必先滚到侧栏。 */
export default function HomeQuickActions({
  platformLabel,
  onlyMyPlatform,
  platformKnown,
  onlyVerified,
  selectMode,
  canDiscover,
  onTogglePlatform,
  onToggleVerified,
  onToggleBatch,
  onDiscover,
}: HomeQuickActionsProps) {
  return (
    <section className="home-quick-actions" aria-label="首页快捷操作">
      <div className="home-quick-actions-label">快捷操作</div>
      <div className="home-quick-actions-list">
        <button
          type="button"
          className={`home-action-chip${onlyMyPlatform && platformKnown ? ' active' : ''}`}
          aria-pressed={onlyMyPlatform && platformKnown}
          title={platformKnown ? `仅显示适用于 ${platformLabel} 的软件` : '打开设备设置，先选择桌面系统'}
          onClick={onTogglePlatform}
        >
          <span aria-hidden="true">⌘</span> {platformKnown ? '本机适配' : '设置本机系统'}
        </button>
        <button
          type="button"
          className={`home-action-chip${onlyVerified ? ' active' : ''}`}
          aria-pressed={onlyVerified}
          onClick={onToggleVerified}
          title="仅显示提供官方 SHA-256 校验和的软件"
        >
          <span aria-hidden="true">✓</span> SHA-256 校验
        </button>
        <button
          type="button"
          className={`home-action-chip${selectMode ? ' active' : ''}`}
          aria-pressed={selectMode}
          onClick={onToggleBatch}
          title="勾选多个软件，按顺序逐个发起下载"
        >
          <span aria-hidden="true">⇩</span> {selectMode ? '退出批量选择' : '批量下载'}
        </button>
        <Link className="home-action-chip home-action-link" to="/updates">
          <span aria-hidden="true">↻</span> 最近更新
        </Link>
        <Link className="home-action-chip home-action-link" to="/downloads">
          <span aria-hidden="true">↓</span> 下载历史
        </Link>
        <Link className="home-action-chip home-action-link" to="/github">
          <span aria-hidden="true">⌘</span> GitHub 加速
        </Link>
        <Link className="home-action-chip home-action-link" to="/status">
          <span aria-hidden="true">◉</span> 镜像状态
        </Link>
        <Link className="home-action-chip home-action-link" to="/tools">
          <span aria-hidden="true">⚙</span> 在线工具
        </Link>
        <button
          type="button"
          className="home-action-chip"
          disabled={!canDiscover}
          onClick={onDiscover}
          title="从可用软件中随机挑选一款"
        >
          <span aria-hidden="true">✳</span> 随机发现
        </button>
      </div>
      <div className="home-quick-actions-foot">
        <kbd>/</kbd> 聚焦搜索
        <span aria-hidden="true">·</span>
        <kbd>⌘K</kbd> 命令面板
      </div>
    </section>
  );
}
