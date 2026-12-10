import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BatchDownloadQueue from './BatchDownloadQueue';
import type { SoftwareEntry } from '../types';

// vitest 未开启 globals，Testing Library 不会自动注册清理，需显式卸载上一个用例的 DOM
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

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
      <BatchDownloadQueue items={items} open onClose={vi.fn()} platform="linux" architecture="x64" />,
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

  it('为已确认的 ARM64 设备传递对应架构，避免下载 x64 包', () => {
    const software: SoftwareEntry = {
      ...makeSoftware('alpha', '软件 A', '1.0.0'),
      platforms: ['windows'],
      platformUrls: { windows: 'https://example.test/alpha-1.0.0-x64.exe' },
      architectureUrls: {
        windows: {
          x64: 'https://example.test/alpha-1.0.0-x64.exe',
          arm64: 'https://example.test/alpha-1.0.0-arm64.exe',
        },
      },
    };

    render(
      <BatchDownloadQueue
        items={[software]}
        open
        onClose={vi.fn()}
        platform="windows"
        architecture="arm64"
      />,
    );

    const link = screen.getByRole('link', { name: '下载' });
    const url = new URL(link.getAttribute('href')!, 'https://fastdownloader.test');
    expect(url.searchParams.get('platform')).toBe('windows');
    expect(url.searchParams.get('arch')).toBe('arm64');
    expect(link.closest('li')?.textContent).toContain('ARM64');
  });

  it('架构未知且目录没有通用包时进入详情页选择，不猜 x64', () => {
    const software: SoftwareEntry = {
      ...makeSoftware('alpha', '软件 A', '1.0.0'),
      platforms: ['windows'],
      architectureUrls: {
        windows: {
          x64: 'https://example.test/alpha-1.0.0-x64.exe',
          arm64: 'https://example.test/alpha-1.0.0-arm64.exe',
        },
      },
    };

    render(
      <BatchDownloadQueue items={[software]} open onClose={vi.fn()} platform="windows" />,
    );

    expect(screen.queryByRole('link', { name: '下载' })).toBeNull();
    expect(screen.getByRole('link', { name: '选择架构' }).getAttribute('href'))
      .toBe('/software/alpha?platform=windows');
    expect(screen.getByText('0/1 已发起')).toBeTruthy();
    expect(localStorage.getItem('ms_download_history')).toBeNull();
  });

  it('ARM64 或未知架构没有目录架构数据时也不默认下载 x64', () => {
    const software = makeSoftware('alpha', '软件 A', '1.0.0');
    const { rerender } = render(
      <BatchDownloadQueue
        items={[software]}
        open
        onClose={vi.fn()}
        platform="windows"
        architecture="arm64"
      />,
    );

    expect(screen.queryByRole('link', { name: '下载' })).toBeNull();
    expect(screen.getByRole('link', { name: '选择架构' })).toBeTruthy();

    rerender(
      <BatchDownloadQueue
        items={[software]}
        open
        onClose={vi.fn()}
        platform="windows"
        architecture={null}
      />,
    );

    expect(screen.queryByRole('link', { name: '下载' })).toBeNull();
    expect(screen.getByRole('link', { name: '选择架构' })).toBeTruthy();
  });

  it('设备架构没有精确或通用安装包时要求用户选择', () => {
    const software: SoftwareEntry = {
      ...makeSoftware('alpha', '软件 A', '1.0.0'),
      platforms: ['windows'],
      architectureUrls: {
        windows: { arm64: 'https://example.test/alpha-1.0.0-arm64.exe' },
      },
    };

    render(
      <BatchDownloadQueue
        items={[software]}
        open
        onClose={vi.fn()}
        platform="windows"
        architecture="x64"
      />,
    );

    expect(screen.queryByRole('link', { name: '下载' })).toBeNull();
    expect(screen.getByRole('link', { name: '选择架构' })).toBeTruthy();
    expect(screen.getByText(/需选择架构/)).toBeTruthy();
  });

  it('可以跳过需要选择架构的条目，继续下载队列中的其他软件', async () => {
    const user = userEvent.setup();
    const needsChoice: SoftwareEntry = {
      ...makeSoftware('alpha', '软件 A', '1.0.0'),
      platforms: ['windows'],
      architectureUrls: {
        windows: { arm64: 'https://example.test/alpha-1.0.0-arm64.exe' },
      },
    };
    const direct = makeSoftware('beta', '软件 B', '2.0.0');

    render(
      <BatchDownloadQueue
        items={[needsChoice, direct]}
        open
        onClose={vi.fn()}
        platform="windows"
        architecture="x64"
      />,
    );

    await user.click(screen.getByRole('button', { name: '跳过' }));

    expect(screen.getByText(/0\/2 已发起/)).toBeTruthy();
    expect(screen.getByText(/跳过 1/)).toBeTruthy();
    expect(screen.getByText('已跳过')).toBeTruthy();
    expect(screen.getByRole('link', { name: '下载' }).closest('li')?.textContent).toContain('软件 B');
    expect(localStorage.getItem('ms_download_history')).toBeNull();

    await user.click(screen.getByRole('link', { name: '下载' }));

    expect(screen.getByText(/1\/2 已发起 · 跳过 1/)).toBeTruthy();
    const history = JSON.parse(localStorage.getItem('ms_download_history') ?? '[]');
    expect(history).toHaveLength(1);
    expect(history[0].id).toBe('beta');
  });

  it('本机下载过的条目标出版本，并可一键跳过', async () => {
    const user = userEvent.setup();
    localStorage.setItem(
      'ms_download_history',
      JSON.stringify([
        { id: 'alpha', name: '软件 A', category: 'cli', version: '0.9.0', platform: 'windows', source: '推荐下载', downloadedAt: Date.now() },
      ]),
    );
    // 直接写 localStorage 不会触发 storage 事件，手动让下载模块的缓存失效
    window.dispatchEvent(new Event('downloads-change'));

    const items = [
      makeSoftware('alpha', '软件 A', '1.0.0'),
      makeSoftware('beta', '软件 B', '2.0.0'),
    ];

    render(
      <BatchDownloadQueue items={items} open onClose={vi.fn()} platform="windows" architecture="x64" />,
    );

    // 当前版本与下载记录不同，标出的是手里那一版，避免误以为已经是最新
    expect(screen.getByText('下载过 v0.9.0')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: '跳过' }));

    expect(screen.getByText(/0\/2 已发起/)).toBeTruthy();
    expect(screen.getByRole('link', { name: '下载' }).closest('li')?.textContent).toContain('软件 B');
    // 跳过不等于下载，不应写入历史
    const history = JSON.parse(localStorage.getItem('ms_download_history') ?? '[]');
    expect(history).toHaveLength(1);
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
    render(<BatchDownloadQueue items={items} open onClose={vi.fn()} platform="linux" architecture="x64" />);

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
