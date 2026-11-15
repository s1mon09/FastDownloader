import { useEffect, useMemo, useState } from 'react';
import { getStatusSummary } from '../api';
import type { StatusSummaryResponse } from '../api';

type AlertTone = 'fail' | 'review' | 'stale';

interface AlertState {
  tone: AlertTone;
  title: string;
  detail: string;
}

/**
 * 首屏同步异常提示条。
 * 只在确有异常时出现：健康时返回 null，不占用首屏空间。
 * 明细仍然在页面底部的「运行状态中心」，这里只负责把异常提前暴露出来。
 */
export default function SyncAlertBar() {
  const [summary, setSummary] = useState<StatusSummaryResponse | null>(null);

  useEffect(() => {
    let alive = true;
    getStatusSummary({ compact: true })
      .then((value) => {
        if (alive) setSummary(value);
      })
      .catch(() => {
        // 状态摘要不可用时静默降级，顶部不打扰用户
      });
    return () => {
      alive = false;
    };
  }, []);

  const alert = useMemo<AlertState | null>(() => {
    if (!summary) return null;
    const failureIds = new Set(summary.sync.persistentFailures.map((item) => item.id));
    const retryIds = new Set(summary.sync.retries.map((item) => item.id));
    const warningIds = new Set(
      (summary.sync.health?.lastBatchWarnings ?? [])
        .filter((item) => !failureIds.has(item.id) && !retryIds.has(item.id))
        .map((item) => item.id),
    );
    const retryOnly = [...retryIds].filter((id) => !failureIds.has(id)).length;
    const hardIssueCount = new Set([...failureIds, ...retryIds]).size;

    if (hardIssueCount > 0) {
      const detail = [
        failureIds.size > 0 ? `持续失败 ${failureIds.size}` : '',
        retryOnly > 0 ? `等待重试 ${retryOnly}` : '',
        warningIds.size > 0 ? `链接待复核 ${warningIds.size}` : '',
      ].filter(Boolean).join(' · ');
      return { tone: 'fail', title: `${hardIssueCount} 个条目同步异常`, detail };
    }
    if (warningIds.size > 0) {
      return {
        tone: 'review',
        title: `${warningIds.size} 个下载链接待复核`,
        detail: '版本已更新但链接仍指向旧版，下载可用',
      };
    }
    if (summary.sync.stale) {
      return {
        tone: 'stale',
        title: '定时同步已停滞',
        detail: '最近一批同步超过 25 分钟未更新',
      };
    }
    return null;
  }, [summary]);

  if (!alert) return null;

  return (
    <a className={`sync-alert sync-alert-${alert.tone}`} href="#service-status">
      <span className="sync-alert-dot" aria-hidden="true" />
      <span className="sync-alert-copy">
        <b>{alert.title}</b>
        <span>{alert.detail}</span>
      </span>
      <span className="sync-alert-link">查看运行状态 ↓</span>
    </a>
  );
}
