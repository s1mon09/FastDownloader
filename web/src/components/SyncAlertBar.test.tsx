import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getStatusSummary } from '../api';
import type { StatusSummaryResponse } from '../api';
import SyncAlertBar from './SyncAlertBar';

vi.mock('../api', () => ({ getStatusSummary: vi.fn() }));

afterEach(cleanup);

const getStatusSummaryMock = vi.mocked(getStatusSummary);

function summary(sync: Record<string, unknown>): StatusSummaryResponse {
  return { sync } as unknown as StatusSummaryResponse;
}

describe('首页同步异常提示', () => {
  it('仅有等待重试的条目时显示同步异常，而不是下载链接待复核', async () => {
    getStatusSummaryMock.mockResolvedValueOnce(summary({
      stale: false,
      persistentFailures: [],
      retries: [{ id: 'python', name: 'Python', attempt: 2, nextRetryAt: '2026-11-16T03:00:00.000Z', lastError: 'timeout' }],
      health: { lastBatchWarnings: [] },
    }));

    render(<SyncAlertBar />);

    expect(await screen.findByRole('link', { name: /1 个条目同步异常/ })).toBeTruthy();
    expect(screen.getByText('等待重试 1')).toBeTruthy();
    expect(screen.queryByText('1 个下载链接待复核')).toBeNull();
  });

  it('只有链接警告时保留“下载链接待复核”文案', async () => {
    getStatusSummaryMock.mockResolvedValueOnce(summary({
      stale: false,
      persistentFailures: [],
      retries: [],
      health: { lastBatchWarnings: [{ id: 'python', warning: 'version mismatch' }] },
    }));

    render(<SyncAlertBar />);

    expect(await screen.findByRole('link', { name: /1 个下载链接待复核/ })).toBeTruthy();
    expect(screen.getByText('版本已更新但链接仍指向旧版，下载可用')).toBeTruthy();
  });
});
