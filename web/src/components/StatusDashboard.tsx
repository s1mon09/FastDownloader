import { useCallback, useEffect, useMemo, useState } from 'react';
import { checkHealth, getMirrorHealth, getSyncStatus } from '../api';
import type { MirrorHealthResponse, SyncStatusResponse } from '../api';

type LoadState = 'loading' | 'ready' | 'error';

interface StatusDashboardState {
  health: Awaited<ReturnType<typeof checkHealth>> | null;
  sync: SyncStatusResponse | null;
  mirrors: MirrorHealthResponse | null;
  loadState: LoadState;
  refreshedAt: number | null;
}

function formatTime(value: string | number | null | undefined): string {
  if (!value) return '暂无数据';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '暂无数据';
  return date.toLocaleString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

function availabilityText(value: number | null | undefined): string {
  return typeof value === 'number' ? `${value.toFixed(1)}%` : '--';
}

function useOfflineReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const update = () => setReady(typeof navigator !== 'undefined' && navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return ready;
}

export default function StatusDashboard() {
  const [state, setState] = useState<StatusDashboardState>({
    health: null,
    sync: null,
    mirrors: null,
    loadState: 'loading',
    refreshedAt: null,
  });
  const [refreshing, setRefreshing] = useState(false);
  const online = useOfflineReady();

  const refresh = useCallback(async () => {
    setRefreshing(true);
    const [healthResult, syncResult, mirrorsResult] = await Promise.allSettled([
      checkHealth(),
      getSyncStatus(),
      getMirrorHealth(),
    ]);
    const health = healthResult.status === 'fulfilled' ? healthResult.value : null;
    const sync = syncResult.status === 'fulfilled' ? syncResult.value : null;
    const mirrors = mirrorsResult.status === 'fulfilled' ? mirrorsResult.value : null;
    setState({
      health,
      sync,
      mirrors,
      loadState: health || sync || mirrors ? 'ready' : 'error',
      refreshedAt: Date.now(),
    });
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const mirrorAvailability = useMemo(() => {
    const values = (state.mirrors?.data ?? [])
      .map((item) => item.availability)
      .filter((value): value is number => typeof value === 'number');
    if (values.length === 0) return null;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }, [state.mirrors]);

  const syncLabel = state.sync?.stale === true
    ? '同步可能停滞'
    : state.sync?.health
      ? `${state.sync.health.lastBatchSuccess} 项成功`
      : '等待同步数据';
  const apiOnline = state.health?.ok === true;
  const hasProblem = state.loadState === 'error' || state.sync?.stale === true;

  return (
    <section className={`status-dashboard ${hasProblem ? 'has-warning' : ''}`} aria-label="运行状态中心">
      <div className="status-dashboard-head">
        <div>
          <span className="status-dashboard-eyebrow">SYSTEM STATUS</span>
          <h2 className="status-dashboard-title">运行状态中心</h2>
          <p className="status-dashboard-sub">快速确认服务、数据和镜像是否正常</p>
        </div>
        <button
          type="button"
          className="status-dashboard-refresh"
          onClick={() => void refresh()}
          disabled={refreshing}
          aria-label="刷新运行状态"
        >
          <span aria-hidden="true">↻</span> {refreshing ? '刷新中…' : '刷新状态'}
        </button>
      </div>

      <div className="status-dashboard-grid">
        <div className={`status-dashboard-card ${apiOnline ? 'is-ok' : state.loadState === 'loading' ? 'is-loading' : 'is-fail'}`}>
          <span className="status-dashboard-card-label">API 服务</span>
          <strong>{state.loadState === 'loading' ? '检查中…' : apiOnline ? '在线' : '不可达'}</strong>
          <small>{state.health?.version ? `v${state.health.version}` : 'api.kodao.site'}</small>
        </div>
        <div className={`status-dashboard-card ${state.sync?.stale ? 'is-fail' : state.sync ? 'is-ok' : 'is-loading'}`}>
          <span className="status-dashboard-card-label">目录同步</span>
          <strong>{state.sync ? syncLabel : '检查中…'}</strong>
          <small>{state.sync?.total ? `${state.sync.synced}/${state.sync.total} 项已同步` : '持续同步软件版本'}</small>
        </div>
        <div className={`status-dashboard-card ${mirrorAvailability !== null && mirrorAvailability >= 95 ? 'is-ok' : mirrorAvailability !== null ? 'is-warn' : 'is-loading'}`}>
          <span className="status-dashboard-card-label">镜像历史可用率</span>
          <strong>{availabilityText(mirrorAvailability)}</strong>
          <small>{state.mirrors?.data.length ? `${state.mirrors.data.length} 个镜像 · 24 小时` : '等待历史采样'}</small>
        </div>
        <div className={`status-dashboard-card ${online ? 'is-ok' : 'is-warn'}`}>
          <span className="status-dashboard-card-label">本机网络</span>
          <strong>{online ? '在线可用' : '当前离线'}</strong>
          <small>{typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? 'PWA 离线缓存已启用' : '浏览器不支持离线缓存'}</small>
        </div>
      </div>

      <div className="status-dashboard-foot">
        <span>{state.health?.catalogCount ? `目录 ${state.health.catalogCount} 条` : '目录数据待确认'}</span>
        <span>最近检查：{formatTime(state.refreshedAt)}</span>
        <span>同步时间：{formatTime(state.sync?.health?.lastBatchAt)}</span>
      </div>
    </section>
  );
}
