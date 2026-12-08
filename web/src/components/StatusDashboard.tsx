import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getStatusSummary } from '../api';
import type { StatusLevel, StatusSummaryResponse } from '../api';

type LoadState = 'loading' | 'ready' | 'error';

/** 同步异常条目（持续失败 / 等待重试 / 链接可疑） */
type SyncIssueKind = 'fail' | 'retry' | 'warning';

interface SyncIssue {
  key: string;
  kind: SyncIssueKind;
  name: string;
  detail: string;
  meta: string;
}

function formatTime(value: string | number | null | undefined): string {
  if (!value) return '暂无数据';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '暂无数据';
  return date.toLocaleString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

/** 相对时间：同步是否新鲜一眼可读，避免用户去比对时间戳 */
function formatRelative(value: string | number | null | undefined): string {
  if (!value) return '暂无记录';
  const time = typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(time)) return '暂无记录';
  const diff = Date.now() - time;
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return `${Math.floor(diff / 86_400_000)} 天前`;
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

function reliabilityLabel(value: StatusSummaryResponse['mirrors']['reliability']): string {
  return value === 'high' ? '高可信' : value === 'medium' ? '中等可信' : value === 'low' ? '样本偏少' : '未知';
}

function issueTagLabel(kind: SyncIssueKind): string {
  return kind === 'fail' ? '持续失败' : kind === 'retry' ? '等待重试' : '链接可疑';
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

  // force=true 仅用于手动刷新：其余场景复用 api 层的 30 秒缓存与在途请求，
  // 避免与页面顶部的同步告警条各打一次同样的接口。
  const refresh = useCallback(async (force = false) => {
    setRefreshing(true);
    try {
      setSummary(await getStatusSummary({ compact: true, force }));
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
  const sync = summary?.sync;
  const health = sync?.health ?? null;

  /** 把三类同步异常合并成一张可读列表：持续失败优先，其次等待重试与链接可疑 */
  const issues = useMemo<SyncIssue[]>(() => {
    if (!summary) return [];
    const failureIds = new Set(summary.sync.persistentFailures.map((item) => item.id));
    const retryIds = new Set(summary.sync.retries.map((item) => item.id));
    return [
      ...summary.sync.persistentFailures.map((item) => ({
        key: `fail-${item.id}`,
        kind: 'fail' as const,
        name: item.id,
        detail: item.error,
        meta: `连续失败 ${item.count} 次 · ${formatRelative(item.lastFailAt)}`,
      })),
      ...summary.sync.retries
        .filter((item) => !failureIds.has(item.id))
        .map((item) => ({
          key: `retry-${item.id}`,
          kind: 'retry' as const,
          name: item.name || item.id,
          detail: item.lastError,
          meta: `第 ${item.attempt} 次重试 · ${formatRelative(item.nextRetryAt)}后再试`,
        })),
      ...(health?.lastBatchWarnings ?? [])
        .filter((item) => !failureIds.has(item.id) && !retryIds.has(item.id))
        .map((item) => ({
          key: `warning-${item.id}`,
          kind: 'warning' as const,
          name: item.id,
          detail: item.warning,
          meta: '已同步，但链接需要复核',
        })),
    ];
  }, [summary, health]);

  const syncStale = Boolean(sync?.stale);
  const syncLevel: StatusLevel = !summary
    ? 'unknown'
    : syncStale || issues.some((item) => item.kind === 'fail') || issues.length > 0
      ? 'degraded'
      : 'operational';
  const autoSyncable = sync?.autoSyncable ?? 0;
  const syncedAuto = sync ? Math.min(sync.synced, autoSyncable) : 0;
  const pendingCount = sync?.pending ?? 0;
  const retryCount = sync?.retries.length ?? 0;
  const staticCount = summary ? Math.max(0, summary.sync.total - autoSyncable) : 0;
  /** 只看可自动同步的条目：静态条目永远没有 lastSyncedAt，混在一起算会显得覆盖率偏低 */
  const autoCoverage = autoSyncable > 0 ? Math.round((syncedAuto / autoSyncable) * 100) : 0;
  const lastBatchRelative = formatRelative(health?.lastBatchAt);
  const failed = loadState === 'error';
  /** 持续失败/等待重试属于真异常，链接版本不一致只需人工复核 */
  const hasHardIssue = issues.some((item) => item.kind !== 'warning');
  const pendingLabel = failed ? '读取失败' : '检查中…';
  const syncTitle = !summary
    ? failed
      ? '状态摘要读取失败'
      : '正在读取同步状态'
    : hasHardIssue
      ? `${issues.length} 个条目同步异常`
      : issues.length > 0
        ? `${issues.length} 个条目链接待复核`
        : syncStale
          ? '定时同步已停滞'
          : '没有同步异常';
  const syncDesc = !summary
    ? failed
      ? '暂时无法连接状态服务，请稍后点击右上角刷新重试。'
      : '正在汇总目录同步、重试队列与链接校验结果…'
    : hasHardIssue
      ? '其余可自动同步条目均正常，下面列出需要关注的项目。'
      : issues.length > 0
        ? '这些条目的下载链接版本与目录不一致，已回退到可用的旧链接。'
        : syncStale
          ? '最近一批同步已超过 25 分钟未更新，定时任务可能暂停。'
          : `最近一批同步${lastBatchRelative === '刚刚' ? '刚刚完成' : ` ${lastBatchRelative}完成`} · ${syncedAuto}/${autoSyncable} 个自动同步条目已更新${pendingCount > 0 ? `，${pendingCount} 个待下一批次处理` : ''} · 无失败与重试记录`;
  const visibleIssues = issues.slice(0, 8);

  return (
    <section id="service-status" className={`status-dashboard status-level-${status} ${hasProblem ? 'has-warning' : ''}`} aria-label="运行状态中心">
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
            onClick={() => void refresh(true)}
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
          <strong>{summary ? summary.health.ok ? '在线' : '不可达' : pendingLabel}</strong>
          <small>{summary?.health.version ? `v${summary.health.version}` : '统一状态摘要'}</small>
        </div>
        <div className={`status-dashboard-card status-card-${syncLevel}`}>
          <span className="status-dashboard-card-label">目录同步</span>
          <strong>{summary ? `${summary.sync.synced}/${summary.sync.total}` : pendingLabel}</strong>
          <small>{summary ? `自动同步 ${autoSyncable} 条 · 静态 ${staticCount} 条` : '等待状态摘要'}</small>
        </div>
        <div className={`status-dashboard-card status-card-${summary ? summary.mirrors.total === 0 ? 'unknown' : summary.mirrors.outage > 0 ? 'outage' : summary.mirrors.degraded > 0 ? 'degraded' : 'operational' : 'unknown'}`}>
          <span className="status-dashboard-card-label">自动探测镜像</span>
          <strong>{summary ? summary.mirrors.total > 0 ? `${summary.mirrors.normal}/${summary.mirrors.total} 正常` : '暂无采样' : pendingLabel}</strong>
          <small>{summary ? summary.mirrors.total > 0 ? `${reliabilityLabel(summary.mirrors.reliability)} · ${summary.mirrors.sampleCount} 个样本` : '等待服务端首次采样' : '等待状态摘要'}</small>
        </div>
        <div className={`status-dashboard-card status-card-${summary ? summary.reports.confirmed > 0 ? 'degraded' : 'operational' : 'unknown'}`}>
          <span className="status-dashboard-card-label">用户失效反馈</span>
          <strong>{summary ? summary.reports.confirmed > 0 ? `${summary.reports.confirmed} 个待复核` : '暂无复核项' : pendingLabel}</strong>
          <small>{summary ? `观测中 ${summary.reports.observing} 条 · 本机${online ? '在线' : '离线'}` : '等待状态摘要'}</small>
        </div>
      </div>

      <details className="status-more status-dashboard-more">
        <summary>
          <span className="status-more-summary-main">
            <span className="status-more-title">同步与检查明细</span>
            <span className="status-more-sub">{syncTitle}</span>
          </span>
          <span className="status-more-toggle" aria-hidden="true" />
        </summary>
        <div className="status-more-body">
      <div className={`sync-board sync-board-${syncLevel}`}>
        <div className="sync-board-main">
          <span className="sync-board-eyebrow">VERSION SYNC</span>
          <div className="sync-board-status">
            <span className={`status-level-dot status-dot-${syncLevel}`} aria-hidden="true" />
            <h3>{syncTitle}</h3>
          </div>
          <p className="sync-board-desc">{syncDesc}</p>
        </div>
        <div className="sync-board-metrics">
          <div className="sync-metric">
            <b>{summary ? pendingCount : '--'}</b>
            <span>待同步</span>
          </div>
          <div className="sync-metric">
            <b>{summary ? lastBatchRelative : '--'}</b>
            <span>最近批次</span>
          </div>
          <div className="sync-metric">
            <b>{summary ? retryCount : '--'}</b>
            <span>重试队列</span>
          </div>
        </div>
        <div className="sync-progress">
          <div className="sync-progress-track" aria-hidden="true">
            <div className={`sync-progress-fill sync-progress-fill-${syncLevel}`} style={{ width: `${autoCoverage}%` }} />
          </div>
          <span className="sync-progress-note">
            自动同步 {summary ? `${syncedAuto}/${autoSyncable}` : '--'} · {summary ? `${autoCoverage}%` : '--'}
          </span>
        </div>
      </div>

      {summary && visibleIssues.length > 0 && (
        <div className="sync-issues" aria-label="同步异常明细">
          {visibleIssues.map((issue) => (
            <div className={`sync-issue sync-issue-${issue.kind}`} key={issue.key}>
              <span className="sync-issue-dot" aria-hidden="true" />
              <div className="sync-issue-main">
                <div className="sync-issue-head">
                  <b>{issue.name}</b>
                  <span className={`sync-issue-tag sync-issue-tag-${issue.kind}`}>{issueTagLabel(issue.kind)}</span>
                </div>
                <p>{issue.detail}</p>
              </div>
              <time>{issue.meta}</time>
            </div>
          ))}
          {issues.length > visibleIssues.length && (
            <Link to="/status" className="sync-issue-more">
              还有 {issues.length - visibleIssues.length} 项异常，查看完整明细 →
            </Link>
          )}
        </div>
      )}

        </div>
      </details>

      <div className="status-dashboard-foot">
        <span>目录 {summary ? summary.health.catalogCount : '--'} 条</span>
        <span>镜像采样：{formatTime(summary?.freshness.mirrors)}</span>
        <span>最近检查：{formatTime(refreshedAt)}</span>
        {loadState === 'error' && <span>状态摘要暂时不可用</span>}
        <Link to="/status" className="status-dashboard-link">镜像与反馈明细 →</Link>
      </div>
    </section>
  );
}
