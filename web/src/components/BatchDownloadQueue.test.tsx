import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BatchDownloadQueue from './BatchDownloadQueue';
import type { SoftwareEntry } from '../types';

// vitest 未开启 globals，Testing Library 不会自动注册清理，需显式卸载上一个用例的 DOM
afterEach(cleanup);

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

  it('复制全部链接时按换行拼接各条下载地址', async () => {
    // userEvent.setup 会安装自己的 clipboard 桩，故在 setup 之后再替换成可断言的 mock。
    // CopyButton 只在安全上下文使用 Clipboard API，jsdom 默认不满足，这里显式置为 true。
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });

    const items = [
      makeSoftware('alpha', '软件 A', '1.0.0'),
      makeSoftware('beta', '软件 B', '2.0.0'),
    ];
    render(<BatchDownloadQueue items={items} open onClose={vi.fn()} platform="linux" />);

    await user.click(screen.getByRole('button', { name: '复制全部链接' }));

    expect(writeText).toHaveBeenCalledTimes(1);
    const copied = writeText.mock.calls[0][0] as string;
    const lines = copied.split('\n');
    expect(lines).toHaveLength(2);
    // 每行都是可访问的下载地址，且顺序与队列一致
    expect(lines[0]).toContain('alpha');
    expect(lines[1]).toContain('beta');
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
