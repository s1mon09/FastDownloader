import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HomeCategorySidebar, { type HomeCategoryGroup } from './HomeCategorySidebar';

afterEach(cleanup);

const groups: HomeCategoryGroup[] = [
  { key: '', label: '全部软件', count: 171 },
  { key: 'language', label: '编程语言', count: 21 },
  { key: 'runtime', label: '运行时', count: 4 },
  { key: 'editor', label: '编辑器', count: 12 },
  { key: 'cli', label: '命令行工具', count: 19 },
  { key: 'tool', label: '开发工具', count: 29 },
  { key: 'system', label: '系统工具', count: 17 },
  { key: 'network', label: '网络工具', count: 15 },
];

describe('首页软件分类', () => {
  it('明确显示更多分类入口并可展开剩余类别', () => {
    const onSelect = vi.fn();
    render(<HomeCategorySidebar groups={groups} category="" onSelect={onSelect} />);

    expect(screen.getByText(/7 个分类/)).toBeTruthy();
    const systemCategory = screen.getByRole('button', { name: /系统工具/ });
    expect(systemCategory.classList.contains('cat-nav-item-collapsed')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /更多分类/ }));
    expect(systemCategory.classList.contains('cat-nav-item-collapsed')).toBe(false);
    fireEvent.click(systemCategory);

    expect(onSelect).toHaveBeenCalledWith('system');
    expect(screen.getByRole('button', { name: /收起分类/ }).getAttribute('aria-expanded')).toBe('true');
  });

  it('当前筛选位于折叠区域时自动展开，避免筛选状态被隐藏', () => {
    render(<HomeCategorySidebar groups={groups} category="network" onSelect={vi.fn()} />);

    expect(screen.getByRole('button', { name: /网络工具/ }).classList.contains('cat-nav-item-collapsed')).toBe(false);
    expect(screen.getByRole('button', { name: /收起分类/ })).toBeTruthy();
  });
});
