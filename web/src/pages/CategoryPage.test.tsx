import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CategoryPage from './CategoryPage';
import { getCatalog } from '../api';
import type { SoftwareEntry } from '../types';

vi.mock('../api', () => ({
  getCatalog: vi.fn(),
}));

afterEach(() => {
  cleanup();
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

  it('未知分类给出返回首页入口而不是空白页', () => {
    renderAt('/category/not-a-category');

    expect(screen.getByText('分类不存在')).toBeTruthy();
    expect(screen.getByRole('link', { name: /返回首页/ })).toBeTruthy();
    expect(getCatalog).not.toHaveBeenCalled();
  });
});
