import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import BatchDownloadQueue from './BatchDownloadQueue';
import type { SoftwareEntry } from '../types';

function makeSoftware(id: string, name: string, version: string): SoftwareEntry {
  return {
    id,
    name,
    version,
    description: '测试软件',
    category: 'cli',
    originalUrl: `https://example.test/${id}.tar.gz`,
    mirrorUrl: `/download/${id}`,
    size: 1024 * 1024,
    sha256: '',
    platforms: ['linux', 'windows'],
    vendor: 'Example',
    homepage: 'https://example.test',
  };
}

describe('BatchDownloadQueue', () => {
  it('按顺序逐个发起下载，只有当前项可点击', async () => {
    const user = userEvent.setup();
    const items = [
      makeSoftware('alpha', '软件 A', '1.0.0'),
      makeSoftware('beta', '软件 B', '2.0.0'),
    ];

    render(
      <BatchDownloadQueue items={items} open onClose={vi.fn()} platform="linux" />,
    );

    expect(screen.getByText('0/2 已发起')).toBeTruthy();
    // 队列中同时只暴露一个可点击的下载入口，避免浏览器拦截多文件下载
    expect(screen.getAllByRole('link', { name: '下载' })).toHaveLength(1);
    expect(screen.getByRole('link', { name: '下载' }).closest('li')?.textContent).toContain('软件 A');

    await user.click(screen.getByRole('link', { name: '下载' }));

    expect(screen.getByText('1/2 已发起')).toBeTruthy();
    expect(screen.getByRole('link', { name: '下载' }).closest('li')?.textContent).toContain('软件 B');
    expect(screen.getByText('已发起')).toBeTruthy();
  });

  it('关闭或没有条目时不渲染面板', () => {
    const { container, rerender } = render(
      <BatchDownloadQueue items={[]} open onClose={vi.fn()} platform="windows" />,
    );
    expect(container.innerHTML).toBe('');

    rerender(
      <BatchDownloadQueue
        items={[makeSoftware('alpha', '软件 A', '1.0.0')]}
        open={false}
        onClose={vi.fn()}
        platform="windows"
      />,
    );
    expect(container.innerHTML).toBe('');
  });
});
