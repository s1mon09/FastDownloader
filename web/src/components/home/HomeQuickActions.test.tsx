import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HomeQuickActions from './HomeQuickActions';

afterEach(cleanup);

function renderActions(overrides: Partial<ComponentProps<typeof HomeQuickActions>> = {}) {
  const props: ComponentProps<typeof HomeQuickActions> = {
    platformLabel: 'Windows 10/11',
    platformKnown: true,
    onlyMyPlatform: false,
    onlyVerified: false,
    selectMode: false,
    canDiscover: true,
    onTogglePlatform: vi.fn(),
    onToggleVerified: vi.fn(),
    onToggleBatch: vi.fn(),
    onDiscover: vi.fn(),
    ...overrides,
  };
  render(
    <MemoryRouter>
      <HomeQuickActions {...props} />
    </MemoryRouter>,
  );
  return props;
}

describe('首页快捷操作', () => {
  it('公开本机筛选、校验筛选、批量下载、随机发现与常用页面入口', () => {
    const props = renderActions();

    fireEvent.click(screen.getByRole('button', { name: /本机适配/ }));
    fireEvent.click(screen.getByRole('button', { name: /SHA-256 校验/ }));
    fireEvent.click(screen.getByRole('button', { name: /批量下载/ }));
    fireEvent.click(screen.getByRole('button', { name: /随机发现/ }));

    expect(props.onTogglePlatform).toHaveBeenCalledOnce();
    expect(props.onToggleVerified).toHaveBeenCalledOnce();
    expect(props.onToggleBatch).toHaveBeenCalledOnce();
    expect(props.onDiscover).toHaveBeenCalledOnce();
    expect(screen.getByRole('link', { name: /最近更新/ }).getAttribute('href')).toBe('/updates');
    expect(screen.getByRole('link', { name: /下载历史/ }).getAttribute('href')).toBe('/downloads');
    expect(screen.getByRole('link', { name: /GitHub 加速/ }).getAttribute('href')).toBe('/github');
    expect(screen.getByRole('link', { name: /镜像状态/ }).getAttribute('href')).toBe('/status');
    expect(screen.getByRole('link', { name: /在线工具/ }).getAttribute('href')).toBe('/tools');
  });

  it('系统未确认时提供设备设置入口，目录加载前禁用随机发现', () => {
    const props = renderActions({ platformKnown: false, canDiscover: false });

    fireEvent.click(screen.getByRole('button', { name: /设置本机系统/ }));
    expect(props.onTogglePlatform).toHaveBeenCalledOnce();
    expect((screen.getByRole('button', { name: /随机发现/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
