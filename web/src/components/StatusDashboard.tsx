import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getStatusSummary } from '../api';
import type { StatusLevel, StatusSummaryResponse } from '../api';

type LoadState = 'loading' | 'ready' | 'error';

function formatTime(value: string | number | null | undefined): string {
  if (!value) return '暂无数据';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '暂无数据';
  return date.toLocaleString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

function levelLabel(level: StatusLevel): string {
  return level === 'operational' ? '正常' : level === 'degraded' ? '降级' : level === 'outage' ? '故障' : '未知';
}

function summaryLabel(summary: StatusSummaryResponse | null): string {
  if (!summary) return '未知';
  if (summary.overall !== 'degraded') return levelLabel(summary.overall);
  const areas = summary.impactAreas;
  if (areas.mirrors === 'degraded' && areas.sync === 'operational' && areas.reports === 'operational') return '镜像部分降级';
  if (areas.sync === 'degraded' && areas.mirrors === 'operational' && areas.reports === 'operational') return '同步部分降级';
  if (areas.reports === 'degraded' && areas.mirrors === 'operational' && areas.sync === 'operational') return '反馈复核中';
  return '部分降级';
}

function mirrorLevel(availability: number | null, consecutiveFailures: number, sampleCount: number): StatusLevel {
  if (availability === null || sampleCount < 3) return 'unknown';
  if (availability < 50 || consecutiveFailures >= 3) return 'outage';
  if (availability < 95 || consecutiveFailures > 0) return 'degraded';
  return 'operational';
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
  const [summary, setSummary] = useState<StatusSummaryResponse | null>(null);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [refreshing, setRefreshing] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState<number | null>(null);
  const online = useOfflineReady();

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      setSummary(await getStatusSummary());
      setLoadState('ready');
      setRefreshedAt(Date.now());
    } catch {
      setLoadState('error');
      setRefreshedAt(Date.now());
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const status = summary?.overall ?? 'unknown';
  const hasProblem = status === 'degraded' || status === 'outage';
  const trend = useMemo(() => summary?.trend7d ?? [], [summary]);

  return (
    <section className={`status-dashboard status-level-${status} ${hasProblem ? 'has-warning' : ''}`} aria-label="运行状态中心">
      <div className="status-dashboard-head">
        <div>
          <span className="status-dashboard-eyebrow">SERVICE STATUS</span>
          <h2 className="status-dashboard-title">运行状态中心</h2>
          <p className="status-dashboard-sub">{summary?.impact ?? '正在汇总服务、镜像和数据状态…'}</p>
        </div>
        <div className="status-dashboard-head-actions">
          <span className={`status-level-badge status-level-${status}`}>
            <span className="status-level-dot" aria-hidden="true" />{summaryLabel(summary)}
          </span>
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
      </div>

      <div className="status-dashboard-grid">
        <div className={`status-dashboard-card status-card-${summary ? summary.health.ok ? 'operational' : 'outage' : 'unknown'}`}>
          <span className="status-dashboard-card-label">API 服务</span>
          <strong>{summary ? summary.health.ok ? '在线' : '不可达' : '检查中…'}</strong>
          <small>{summary?.health.version ? `v${summary.health.version}` : '统一状态摘要'}</small>
        </div>
        <div className={`status-dashboard-card status-card-${summary ? summary.sync.stale ? 'degraded' : 'operational' : 'unknown'}`}>
          <span className="status-dashboard-card-label">目录同步</span>
          <strong>{summary ? `${summary.sync.synced}/${summary.sync.total}` : '检查中…'}</strong>
          <small>{summary
            ? summary.sync.retries.length > 0
              ? `${summary.sync.retries.length} 个条目将在后台自动重试`
              : summary.sync.stale
                ? '定时同步可能停滞'
                : summary.sync.health
                  ? '条目已同步'
                  : '尚无同步记录'
            : '等待状态摘要'}</small>
        </div>
        <div className={`status-dashboard-card status-card-${summary ? summary.mirrors.data.length === 0 ? 'unknown' : summary.mirrors.outage > 0 ? 'outage' : summary.mirrors.degraded > 0 ? 'degraded' : 'operational' : 'unknown'}`}>
          <span className="status-dashboard-card-label">自动探测镜像</span>
          <strong>{summary ? summary.mirrors.data.length ? `${summary.mirrors.normal}/${summary.mirrors.data.length} 正常` : '暂无采样' : '检查中…'}</strong>
          <small>{summary ? summary.mirrors.data.length ? `${summary.mirrors.reliability} 可信 · ${summary.mirrors.sampleCount} 个样本` : '等待服务端首次采样' : '等待状态摘要'}</small>
        </div>
        <div className={`status-dashboard-card status-card-${typeof navigator === 'undefined' ? 'unknown' : online ? 'operational' : 'degraded'}`}>
          <span className="status-dashboard-card-label">本机网络</span>
          <strong>{online ? '在线可用' : '当前离线'}</strong>
          <small>{typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? 'PWA 离线缓存已启用' : '浏览器不支持离线缓存'}</small>
        </div>
      </div>

      {summary && (
        <>
          <div className="status-dashboard-foot">
            <span>目录 {summary.health.catalogCount} 条</span>
            <span>状态生成：{formatTime(summary.generatedAt)}</span>
            <span>镜像采样：{formatTime(summary.freshness.mirrors)}</span>
            <span>
              搜索推送：{summary.indexnow?.lastAt
                ? `${formatTime(summary.indexnow.lastAt)}${summary.indexnow.pendingCount > 0 ? ` · ${summary.indexnow.pendingCount} 个待重试` : ''}`
                : '等待首次提交'}
            </span>
          </div>

          <div className="status-dashboard-section">
            <div className="status-dashboard-section-head">
              <div>
                <span className="status-dashboard-card-label">自动探测状态</span>
                <strong>镜像逐项健康度</strong>
              </div>
              <Link to="/status" className="status-reliability-link">查看完整状态 →</Link>
            </div>
            <div className="status-mirror-list">
              {summary.mirrors.data.length === 0 ? (
                <div className="status-empty-state">服务端还没有镜像采样。首次 Cron 探测完成后，这里会显示逐项可用率和延迟。</div>
              ) : summary.mirrors.data.slice(0, 6).map((mirror) => {
                const level = mirrorLevel(mirror.availability, mirror.consecutiveFailures, mirror.sampleCount);
                return (
                  <div className="status-mirror-row" key={mirror.id}>
                    <span className={`status-level-dot status-dot-${level}`} aria-hidden="true" />
                    <span className="status-mirror-name">{mirror.name}</span>
                    <span className="status-mirror-state">{levelLabel(level)}</span>
                    <b>{mirror.availability === null ? '--' : `${mirror.availability.toFixed(1)}%`}</b>
                    <small>{mirror.sampleCount < 3 ? `${mirror.sampleCount} 个样本` : mirror.p95Latency ? `P95 ${mirror.p95Latency}ms` : '暂无延迟'}</small>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="status-dashboard-reliability" aria-label="下载可靠性公示">
            <div className="status-reliability-head">
              <div>
                <span className="status-dashboard-card-label">用户反馈状态</span>
                <strong>反馈与自动探测分开统计</strong>
              </div>
              <Link to="/status" className="status-reliability-link">查看完整明细 →</Link>
            </div>
            {summary.reports.active.length === 0 ? (
              <div className="status-empty-state">当前没有有效的用户失效反馈；这不代表所有软件都经过人工验证。</div>
            ) : (
              <div className="status-reliability-metrics">
                <span><b>{summary.reports.active.reduce((sum, item) => sum + item.count, 0)}</b> 个有效反馈</span>
                <span><b>{summary.reports.confirmed}</b> 个已确认不可用</span>
                <span><b>{summary.reports.observing}</b> 个观察中</span>
                <span><b>{summary.mirrors.reliability}</b> 自动探测可信度</span>
              </div>
            )}
            <p className="status-reliability-note">
              判定公式：有效期内不同来源反馈数 ≥ {summary.reports.threshold} 才标记为“暂不可用”；反馈过期或复核恢复后自动解除。最近反馈：{formatTime(summary.freshness.reports)}。
            </p>
          </div>

          <div className="status-dashboard-section status-trend-section">
            <div className="status-dashboard-section-head">
              <div>
                <span className="status-dashboard-card-label">趋势</span>
                <strong>过去 7 天镜像可用率</strong>
              </div>
              <span className="status-dashboard-muted">按天聚合 · 采样数据</span>
            </div>
            <div className="status-trend-list">
              {trend.length === 0 ? <div className="status-empty-state">暂无连续 7 天样本，趋势会在定时探测积累后出现。</div> : trend.slice(0, 6).map((item) => (
                <div className="status-trend-row" key={item.id}>
                  <span>{item.name}</span>
                  <div className="status-trend-bars" aria-label={`${item.name} 过去 7 天趋势`}>
                    {item.trend.map((day) => (
                      <span
                        key={day.date}
                        className={`status-trend-bar ${day.availability === null ? 'is-empty' : day.availability < 95 ? 'is-warn' : 'is-ok'}`}
                        style={{ height: `${Math.max(10, day.availability ?? 10)}%` }}
                        title={`${day.date} · ${day.availability === null ? '暂无样本' : `${day.availability}%`} · ${day.samples} 样本`}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="status-dashboard-section status-events-section">
              <div className="status-dashboard-section-head">
                <div>
                  <span className="status-dashboard-card-label">事件</span>
                  <strong>当前异常与处理线索</strong>
                </div>
              </div>
              <div className="status-event-list">
                {summary.events.length === 0 ? <div className="status-empty-state">当前没有需要处理的异常事件。</div> : summary.events.slice(0, 6).map((event) => (
                  <div className="status-event-row" key={`${event.type}-${event.at}-${event.title}`}>
                    <span className={`status-level-dot status-dot-${event.level}`} aria-hidden="true" />
                    <span className="status-event-main"><b>{event.title}</b><small>{event.detail}</small></span>
                    <time>{formatTime(event.at)}</time>
                  </div>
                ))}
              </div>
          </div>
        </>
      )}

      <div className="status-dashboard-foot">
        <span>最近检查：{formatTime(refreshedAt)}</span>
        <span>{loadState === 'error' ? '状态摘要暂时不可用' : '状态数据仅作服务可靠性参考'}</span>
      </div>
    </section>
  );
}
