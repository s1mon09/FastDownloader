import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearDownloadHistory, recordDownload } from '../downloads';
import DownloadHistoryPage from './DownloadHistoryPage';

function renderPage() {
  return render(
    <MemoryRouter>
      <DownloadHistoryPage />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  clearDownloadHistory();
  vi.useRealTimers();
});

describe('DownloadHistoryPage', () => {
  it('说明记录仅代表下载已发起，并保留再次尝试所需的版本与平台', () => {
    recordDownload({
      id: 'python-3.14.6',
      name: 'Python',
      category: 'language',
      version: '3.13.2',
      platform: 'macos',
      source: '本平台镜像',
    });

    renderPage();

    expect(screen.getByText(/本站无法确认下载是否成功/)).toBeTruthy();
    expect(screen.getByText('已发起 · 未确认完成')).toBeTruthy();
    const link = screen.getByRole('link', { name: /再次尝试下载 v3\.13\.2/ });
    expect(link.getAttribute('href')).toBe('/software/python-3.14.6?version=3.13.2&platform=macos');
  });

  it('按下载日期分组，并把记录放进对应日期', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 5, 10));
    recordDownload({
      id: 'old-1.0',
      name: '旧记录',
      category: 'tool',
      version: '1.0',
      platform: 'windows',
      source: '本平台镜像',
    });
    vi.setSystemTime(new Date(2026, 11, 6, 10));
    recordDownload({
      id: 'new-2.0',
      name: '新记录',
      category: 'editor',
      version: '2.0',
      platform: 'macos',
      source: '华为云镜像',
    });

    renderPage();

    const today = screen.getByRole('region', { name: '今天' });
    const yesterday = screen.getByRole('region', { name: '昨天' });
    expect(within(today).getByRole('heading', { level: 3, name: '新记录' })).toBeTruthy();
    expect(within(yesterday).getByRole('heading', { level: 3, name: '旧记录' })).toBeTruthy();
    expect(within(today).getByText('macOS')).toBeTruthy();
    expect(within(today).getByText('华为云镜像')).toBeTruthy();
  });

  it('可按中文类别、平台与来源筛选，并提示匹配数量', async () => {
    const user = userEvent.setup();
    recordDownload({
      id: 'python-3.14.6',
      name: 'Python',
      category: 'language',
      version: '3.14.6',
      platform: 'macos',
      source: '华为云镜像',
    });
    recordDownload({
      id: 'vscode-1.100.0',
      name: 'VS Code',
      category: 'editor',
      version: '1.100.0',
      platform: 'windows',
      source: '本平台镜像',
    });

    renderPage();

    const search = screen.getByRole('searchbox', { name: /搜索历史下载/ });
    await user.type(search, '编程语言');

    expect(screen.getByText('Python')).toBeTruthy();
    expect(screen.queryByText('VS Code')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('1');

    await user.clear(search);
    await user.type(search, 'macos');
    expect(screen.getByText('Python')).toBeTruthy();
    expect(screen.queryByText('VS Code')).toBeNull();
  });

  it('提供独立的详情入口而不触发重新下载', () => {
    recordDownload({
      id: 'python-3.14.6',
      name: 'Python',
      category: 'language',
      version: '3.14.6',
      platform: 'linux',
      source: '本平台镜像',
    });

    renderPage();

    expect(screen.getByRole('link', { name: '查看 Python 详情' }).getAttribute('href'))
      .toBe('/software/python-3.14.6');
  });
});
