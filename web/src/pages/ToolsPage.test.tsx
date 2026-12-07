import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ToolsPage from './ToolsPage';

vi.mock('../api', () => ({ getCatalog: vi.fn(async () => []) }));
vi.mock('../catalogCache', () => ({ readCachedCatalog: () => null }));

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

  it('可搜索筛选工具，并在无匹配时给出提示', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/tools']}>
        <ToolsPage />
      </MemoryRouter>,
    );

    const search = screen.getByLabelText('搜索工具');
    await user.type(search, '二维码');

    expect(screen.getByRole('tab', { name: /二维码/ })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: /音乐解锁/ })).toBeNull();
    expect(screen.queryByRole('tab', { name: /番茄钟/ })).toBeNull();

    await user.clear(search);
    await user.type(search, '不存在的工具');
    expect(screen.getByText(/没有找到与/)).toBeTruthy();
  }, 15000);

  it('标签支持方向键、Home/End 键盘导航与 roving tabindex', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/tools']}>
        <ToolsPage />
      </MemoryRouter>,
    );

    const first = screen.getByRole('tab', { name: /文本加密/ });
    const second = screen.getByRole('tab', { name: /编码转换/ });
    first.focus();
    expect(document.activeElement).toBe(first);
    expect(first.tabIndex).toBe(0);
    expect(second.tabIndex).toBe(-1);

    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(second);
    expect(second.getAttribute('aria-selected')).toBe('true');
    expect(second.tabIndex).toBe(0);
    expect(first.tabIndex).toBe(-1);
    expect(window.location.hash).toBe('#encoding');

    await user.keyboard('{Home}');
    expect(document.activeElement).toBe(first);
    expect(first.getAttribute('aria-selected')).toBe('true');
    expect(first.tabIndex).toBe(0);

    await user.keyboard('{End}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: /番茄钟/ }));
    expect(window.location.hash).toBe('#pomodoro');

    // 从末项继续右移应循环回首项
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(first);
    expect(window.location.hash).toBe('#text');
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

  it('可从 #checksum 深链直接打开官方文件校验工具', async () => {
    window.history.replaceState(null, '', '/tools?software=sample-tool&platform=linux#checksum');
    render(
      <MemoryRouter initialEntries={['/tools?software=sample-tool&platform=linux#checksum']}>
        <ToolsPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('tab', { name: /文件校验/ }).getAttribute('aria-selected')).toBe('true');
    expect(await screen.findByLabelText('选择要校验的文件', {}, { timeout: 5000 })).toBeTruthy();
  }, 15000);
});
