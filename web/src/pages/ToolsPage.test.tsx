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
    expect(await screen.findByLabelText('密码', {}, { timeout: 5000 })).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: /音乐解锁/ }));
    expect(await screen.findByText('选择或拖入加密音乐文件', {}, { timeout: 5000 })).toBeTruthy();
    expect(window.location.hash).toBe('#music');
  }, 15000);

  it('可切换到哈希、JWT、二维码与番茄钟工具', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/tools']}>
        <ToolsPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('tab', { name: /哈希校验/ }));
    expect(await screen.findByLabelText('摘要算法', {}, { timeout: 5000 })).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: /JWT 解码/ }));
    expect(await screen.findByLabelText('JWT Token', {}, { timeout: 5000 })).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: /二维码/ }));
    expect(await screen.findByLabelText('文本 / 链接', {}, { timeout: 5000 })).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: /文本处理/ }));
    expect(await screen.findByText('非空白字符', {}, { timeout: 5000 })).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: /URL 与 IP/ }));
    expect(await screen.findByLabelText('地址 / 前缀', {}, { timeout: 5000 })).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: /单位换算/ }));
    expect(await screen.findByLabelText('数值', {}, { timeout: 5000 })).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: /番茄钟/ }));
    expect(await screen.findByRole('progressbar', {}, { timeout: 5000 })).toBeTruthy();
  }, 30000);
});
