import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HomeQuickActions from './HomeQuickActions';

afterEach(cleanup);

function renderActions(overrides: Partial<ComponentProps<typeof HomeQuickActions>> = {}) {
  const props: ComponentProps<typeof HomeQuickActions> = {
    canDiscover: true,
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

describe('首页页面直达', () => {
  it('给出常用页面入口与随机发现', () => {
    const props = renderActions();

    expect(screen.getByRole('link', { name: /最近更新/ }).getAttribute('href')).toBe('/updates');
    expect(screen.getByRole('link', { name: /下载历史/ }).getAttribute('href')).toBe('/downloads');
    expect(screen.getByRole('link', { name: /镜像状态/ }).getAttribute('href')).toBe('/status');
    expect(screen.getByRole('link', { name: /在线工具/ }).getAttribute('href')).toBe('/tools');

    fireEvent.click(screen.getByRole('button', { name: /随机发现/ }));
    expect(props.onDiscover).toHaveBeenCalledOnce();
  });

  it('目录加载前禁用随机发现', () => {
    renderActions({ canDiscover: false });
    expect((screen.getByRole('button', { name: /随机发现/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
