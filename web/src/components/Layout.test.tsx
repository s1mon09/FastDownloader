import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkHealth, getCatalog, getGlobalStats } from '../api';
import Layout from './Layout';

vi.mock('../api', () => ({
  API_BASE: 'https://api.example.test',
  checkHealth: vi.fn(async () => ({ ok: true, version: 'test' })),
  getGlobalStats: vi.fn(async () => ({ totalDownloads: 10, uniqueSoftware: 2 })),
  getCatalog: vi.fn(async () => []),
}));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<div>软件目录</div>} />
          <Route path="/privacy-check" element={<div>隐私自查正文</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value: vi.fn(),
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('Layout API privacy guard', () => {
  it('does not request health, footer stats, or command catalog on a trailing-slash privacy route', async () => {
    renderAt('/privacy-check/');

    expect(screen.getByText('隐私自查正文')).toBeTruthy();
    expect(checkHealth).not.toHaveBeenCalled();

    const summary = document.querySelector('.author-sign summary') as HTMLElement;
    fireEvent.click(summary);
    expect(getGlobalStats).not.toHaveBeenCalled();
    expect(screen.getAllByText('隐私页不查询').length).toBeGreaterThan(0);

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(await screen.findByRole('dialog', { name: '命令面板' })).toBeTruthy();
    expect(getCatalog).not.toHaveBeenCalled();
  });

  it('keeps health, footer stats, and command catalog requests on normal routes', async () => {
    renderAt('/');

    await waitFor(() => expect(checkHealth).toHaveBeenCalledTimes(1));
    const summary = document.querySelector('.author-sign summary') as HTMLElement;
    fireEvent.click(summary);
    await waitFor(() => expect(getGlobalStats).toHaveBeenCalledTimes(1));

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await waitFor(() => expect(getCatalog).toHaveBeenCalledTimes(1));
  });
});

describe('Layout shortcut dialog focus', () => {
  it('traps focus and restores the trigger after Escape', async () => {
    const user = userEvent.setup();
    renderAt('/');
    const trigger = screen.getByRole('button', { name: '键盘快捷键' });

    await user.click(trigger);
    const close = screen.getByRole('button', { name: '关闭快捷键帮助面板' });
    expect(document.activeElement).toBe(close);

    await user.tab();
    expect(document.activeElement).toBe(close);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(close);

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: '键盘快捷键' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('opens with ? and returns focus to the trigger on close', async () => {
    const user = userEvent.setup();
    renderAt('/');
    const trigger = screen.getByRole('button', { name: '键盘快捷键' });
    trigger.focus();

    await user.keyboard('?');
    const close = screen.getByRole('button', { name: '关闭快捷键帮助面板' });
    expect(document.activeElement).toBe(close);

    await user.click(close);
    expect(screen.queryByRole('dialog', { name: '键盘快捷键' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
