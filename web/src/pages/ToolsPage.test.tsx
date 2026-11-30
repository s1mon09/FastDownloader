import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import ToolsPage from './ToolsPage';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

describe('在线工具页', () => {
  it('默认展示文本加密工具，并可通过标签切换', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/tools']}>
        <ToolsPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: /在线工具/ })).toBeTruthy();
    expect(screen.getByLabelText('密码')).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: /音乐解锁/ }));
    expect(screen.getByText('选择或拖入加密音乐文件')).toBeTruthy();
    expect(window.location.hash).toBe('#music');
  });

  it('可切换到哈希、JWT、二维码与番茄钟工具', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/tools']}>
        <ToolsPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('tab', { name: /哈希校验/ }));
    expect(screen.getByLabelText('摘要算法')).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: /JWT 解码/ }));
    expect(screen.getByLabelText('JWT Token')).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: /二维码/ }));
    expect(screen.getByLabelText('文本 / 链接')).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: /文本处理/ }));
    expect(screen.getByText('非空白字符')).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: /URL 与 IP/ }));
    expect(screen.getByLabelText('地址 / 前缀')).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: /单位换算/ }));
    expect(screen.getByLabelText('数值')).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: /番茄钟/ }));
    expect(screen.getByRole('progressbar')).toBeTruthy();
  });
});
