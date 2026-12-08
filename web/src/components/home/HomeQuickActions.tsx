import { Link } from 'react-router-dom';

type HomeQuickActionsProps = {
  canDiscover: boolean;
  onDiscover: () => void;
};

/**
 * 首屏页面直达。
 *
 * 筛选类动作（本机适配 / 校验 / 批量）统一放在目录结果条里，
 * 这里只保留跨页面入口，避免首屏出现两套功能相同的按钮。
 */
export default function HomeQuickActions({ canDiscover, onDiscover }: HomeQuickActionsProps) {
  return (
    <nav className="home-quick-actions" aria-label="页面直达">
      <div className="home-quick-actions-list">
        <Link className="home-action-chip" to="/updates">最近更新</Link>
        <Link className="home-action-chip" to="/downloads">下载历史</Link>
        <Link className="home-action-chip" to="/status">镜像状态</Link>
        <Link className="home-action-chip" to="/tools">在线工具</Link>
        <button
          type="button"
          className="home-action-chip"
          disabled={!canDiscover}
          onClick={onDiscover}
          title="从可用软件中随机挑选一款"
        >
          随机发现
        </button>
      </div>
    </nav>
  );
}
