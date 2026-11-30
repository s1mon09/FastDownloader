import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CategoryPage from './CategoryPage';
import { getCatalog } from '../api';
import { readCachedCatalog, writeCachedCatalog } from '../catalogCache';
import type { SoftwareEntry } from '../types';

vi.mock('../api', () => ({
  getCatalog: vi.fn(),
  prefetchSoftwareById: vi.fn(async () => undefined),
}));

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.clearAllMocks();
});

const OFFICE_ENTRY: SoftwareEntry = {
  id: 'onlyoffice-10.0.0',
  name: 'ONLYOFFICE 桌面编辑器',
  description: '开源办公套件，兼容 Word、Excel、PPT 格式。',
  category: 'office',
  version: '10.0.0',
  platforms: ['windows', 'macos', 'linux'],
  vendor: 'ONLYOFFICE',
  homepage: 'https://www.onlyoffice.com/',
  originalUrl: 'https://example.com/onlyoffice.exe',
  mirrorUrl: '/download/onlyoffice-10.0.0',
  size: 299860896,
  sha256: '',
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/category/:key" element={<CategoryPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('分类落地页', () => {
  it('按分类拉取软件并渲染可点击卡片', async () => {
    vi.mocked(getCatalog).mockResolvedValue([OFFICE_ENTRY]);
    renderAt('/category/office');

    expect(await screen.findByText('ONLYOFFICE 桌面编辑器')).toBeTruthy();
    expect(getCatalog).toHaveBeenCalledWith({ category: 'office' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('办公协作');
    expect(document.title).toContain('办公协作下载');
  });

  it('先用会话缓存渲染，刷新失败时保留内容并允许重试', async () => {
    writeCachedCatalog([
      OFFICE_ENTRY,
      { ...OFFICE_ENTRY, id: 'firefox', name: 'Firefox', category: 'browser' },
    ]);
    vi.mocked(getCatalog)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([{ ...OFFICE_ENTRY, version: '11.0.0' }]);

    renderAt('/category/office');

    expect(screen.getByText('ONLYOFFICE 桌面编辑器')).toBeTruthy();
    expect(screen.queryByText('Firefox')).toBeNull();
    expect(await screen.findByText('正在显示缓存内容')).toBeTruthy();
    expect(getCatalog).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '重试' }));

    expect(await screen.findByText('v11.0.0')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('正在显示缓存内容')).toBeNull());
    expect(getCatalog).toHaveBeenCalledTimes(2);
    const cached = readCachedCatalog() ?? [];
    expect(cached.find((entry) => entry.id === OFFICE_ENTRY.id)?.version).toBe('11.0.0');
    expect(cached.some((entry) => entry.id === 'firefox')).toBe(true);
  });

  it('未知分类给出返回首页入口而不是空白页', () => {
    renderAt('/category/not-a-category');

    expect(screen.getByText('分类不存在')).toBeTruthy();
    expect(screen.getByRole('link', { name: /返回首页/ })).toBeTruthy();
    expect(getCatalog).not.toHaveBeenCalled();
  });

  it('跳过会话缓存中的畸形条目，避免分类页崩溃', async () => {
    sessionStorage.setItem('ms_catalog_cache', JSON.stringify({
      ts: Date.now(),
      data: [null, { id: 'broken' }, OFFICE_ENTRY],
    }));
    vi.mocked(getCatalog).mockRejectedValue(new Error('offline'));

    renderAt('/category/office');

    expect(screen.getByText('ONLYOFFICE 桌面编辑器')).toBeTruthy();
    expect(await screen.findByText('正在显示缓存内容')).toBeTruthy();
  });
});
