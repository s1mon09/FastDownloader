import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import Select from './Select';
import type { SelectOption } from './Select';

const OPTIONS: SelectOption[] = [
  { value: '', label: '最新版 v2.0.0', badge: '最新', note: '2026-12-01' },
  { value: '1.9.0', label: 'v1.9.0', note: '2026-09-01' },
  { value: '1.8.0', label: 'v1.8.0', badge: '下载过', badgeTone: 'success' },
];

function renderSelect(overrides: Partial<ComponentProps<typeof Select>> = {}) {
  const onChange = vi.fn();
  render(
    <Select
      ariaLabel="选择版本"
      value=""
      options={OPTIONS}
      onChange={onChange}
      {...overrides}
    />,
  );
  return { onChange, trigger: screen.getByRole('combobox', { name: '选择版本' }) };
}

describe('Select', () => {
  afterEach(cleanup);

  it('shows the current option inline with its badge and note', () => {
    const { trigger } = renderSelect();
    expect(trigger.textContent).toContain('最新版 v2.0.0');
    expect(trigger.textContent).toContain('最新');
    expect(trigger.textContent).toContain('2026-12-01');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('opens the listbox and selects an option with the mouse', async () => {
    const user = userEvent.setup();
    const { onChange, trigger } = renderSelect();

    await user.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('option')).toHaveLength(3);

    await user.click(screen.getByRole('option', { name: /v1\.9\.0/ }));
    expect(onChange).toHaveBeenCalledWith('1.9.0');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('supports arrow keys, Enter and Escape', async () => {
    const user = userEvent.setup();
    const { onChange, trigger } = renderSelect();
    trigger.focus();

    await user.keyboard('{ArrowDown}');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    // 打开时从当前项开始，第一次下移落在 v1.9.0 上
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('option', { name: /v1\.9\.0/ }).getAttribute('data-active')).toBe('true');
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('1.9.0');

    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Escape}');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it('jumps to an option by typing its first characters', async () => {
    const user = userEvent.setup();
    const { trigger } = renderSelect();
    await user.click(trigger);

    await user.keyboard('1.8');
    expect(screen.getByRole('option', { name: /v1\.8\.0/ }).getAttribute('data-active')).toBe('true');
  });

  it('skips disabled options when navigating', async () => {
    const user = userEvent.setup();
    const { trigger } = renderSelect({
      options: [
        { value: 'a', label: 'Windows' },
        { value: 'b', label: 'macOS', disabled: true },
        { value: 'c', label: 'Linux' },
      ],
      value: 'a',
    });
    await user.click(trigger);
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('option', { name: 'Linux' }).getAttribute('data-active')).toBe('true');
  });

  it('falls back to the placeholder when no option matches the value', () => {
    const { trigger } = renderSelect({ value: 'missing', placeholder: '请选择目标系统' });
    expect(trigger.textContent).toContain('请选择目标系统');
  });
});
