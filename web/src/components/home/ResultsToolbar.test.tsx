import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ResultsToolbar from './ResultsToolbar';
import type { ToolbarDevice, ToolbarFilters } from './ResultsToolbar';

const device: ToolbarDevice = {
  platform: 'windows',
  architecture: 'x64',
  known: true,
  architectureKnown: true,
  source: 'detected',
  panelOpen: false,
};

const filters: ToolbarFilters = {
  onlyMyPlatform: false,
  onlyVerified: false,
  selectMode: false,
  sortBy: 'default',
};

function renderToolbar(overrides: {
  device?: Partial<ToolbarDevice>;
  filters?: Partial<ToolbarFilters>;
} = {}) {
  const props = {
    total: 248,
    visible: 248,
    device: { ...device, ...overrides.device },
    filters: { ...filters, ...overrides.filters },
    onTogglePlatform: vi.fn(),
    onToggleDevicePanel: vi.fn(),
    onToggleVerified: vi.fn(),
    onToggleSelectMode: vi.fn(),
    onSortChange: vi.fn(),
  };
  render(<ResultsToolbar {...props} />);
  return props;
}

describe('ResultsToolbar', () => {
  it('keeps only the two primary entries on the bar and hides low-frequency controls in the panel', () => {
    renderToolbar();

    expect(screen.getByRole('button', { name: /只看本机/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^筛选$/ })).toBeTruthy();
    // 排序与校验筛选在面板里，未展开时不出现在结果条上
    expect(screen.queryByRole('combobox', { name: '结果排序方式' })).toBeNull();
    expect(screen.queryByRole('button', { name: /只看提供 SHA-256/ })).toBeNull();
  });

  it('opens the panel with sorting and the two low-frequency options', async () => {
    const user = userEvent.setup();
    renderToolbar();

    await user.click(screen.getByRole('button', { name: /^筛选$/ }));

    expect(screen.getByRole('combobox', { name: '结果排序方式' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /只看提供 SHA-256/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /批量选择下载/ })).toBeTruthy();
  });

  it('closes the panel on Escape without leaving the button stuck open', async () => {
    const user = userEvent.setup();
    renderToolbar();

    const trigger = screen.getByRole('button', { name: /^筛选$/ });
    await user.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    await user.keyboard('{Escape}');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps the panel open after picking a sort option', async () => {
    const user = userEvent.setup();
    const props = renderToolbar();

    await user.click(screen.getByRole('button', { name: /^筛选$/ }));
    await user.click(screen.getByRole('combobox', { name: '结果排序方式' }));
    await user.click(screen.getByRole('option', { name: '最近更新' }));

    expect(props.onSortChange).toHaveBeenCalledWith('updated');
    expect(screen.getByRole('combobox', { name: '结果排序方式' })).toBeTruthy();
  });

  it('shows the active state and a shortcut back out of batch mode', async () => {
    const user = userEvent.setup();
    const props = renderToolbar({ filters: { selectMode: true, onlyVerified: true } });

    expect(screen.getByRole('button', { name: '退出批量选择' })).toBeTruthy();
    expect(screen.getByText('仅显示已提供 SHA256')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: '退出批量选择' }));
    expect(props.onToggleSelectMode).toHaveBeenCalled();
  });

  it('falls back to a short label when the device is unknown', () => {
    renderToolbar({ device: { known: false, source: 'unsupported' } });

    const trigger = screen.getByRole('button', { name: /选择系统/ });
    expect(trigger.textContent).not.toContain('移动设备');
    expect(trigger.getAttribute('title')).toContain('无法运行桌面软件');
  });
});
