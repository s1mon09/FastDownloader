import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SoftwareEntry } from '../types';
import { getCatalog, getSoftwareById } from '../api';
import { getPrerenderEntry } from '../prerender';
import SoftwareDetailPage from './SoftwareDetailPage';

vi.mock('../api', () => ({
  getSoftwareById: vi.fn(),
  getCatalog: vi.fn(async () => []),
  getDownloadUrl: (id: string) => `/download/${encodeURIComponent(id)}`,
  reportFailure: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

vi.mock('../prerender', () => ({
  getPrerenderEntry: vi.fn(),
}));

vi.mock('../components/DownloadDialog', () => ({ default: () => null }));
vi.mock('../components/FamilyVariantPicker', () => ({ default: () => null }));
vi.mock('../components/VersionHistory', () => ({ default: () => null }));
vi.mock('../components/OneLineInstall', () => ({ default: () => null }));
vi.mock('../components/DeveloperPanel', () => ({ default: () => null }));

const PRERENDERED: SoftwareEntry = {
  id: 'python-3.14.0',
  name: 'Python',
  description: '预渲染的软件说明',
  category: 'language',
  version: '3.14.0',
  releaseDate: '2026-10-01',
  originalUrl: 'https://www.python.org/ftp/python/3.14.0/python-3.14.0-amd64.exe',
  mirrorUrl: '/download/python-3.14.0',
  size: 30 * 1024 * 1024,
  sha256: 'a'.repeat(64),
  platforms: ['windows', 'macos', 'linux'],
  vendor: 'Python Software Foundation',
  homepage: 'https://www.python.org/',
  platformUrls: {
    windows: 'https://www.python.org/ftp/python/3.14.0/python-3.14.0-amd64.exe',
  },
};

function renderAt(path = '/software/python') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/software/:id" element={<SoftwareDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

describe('SoftwareDetailPage prerender fallback', () => {
  it('keeps prerendered details and download actions usable when the catalog request fails', async () => {
    vi.mocked(getPrerenderEntry).mockReturnValue(PRERENDERED);
    vi.mocked(getSoftwareById).mockRejectedValue(new Error('offline'));

    renderAt();

    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Python');
    expect(await screen.findByText('当前显示预渲染内容')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^下载/ })).toBeTruthy();
    expect(screen.getByText('a'.repeat(64))).toBeTruthy();
    expect(screen.queryByText('无法获取软件信息')).toBeNull();
  });

  it('shows prerendered content immediately and replaces it after a background refresh', async () => {
    let resolveDetail!: (entry: SoftwareEntry) => void;
    vi.mocked(getPrerenderEntry).mockReturnValue(PRERENDERED);
    vi.mocked(getSoftwareById).mockReturnValue(
      new Promise((resolve) => {
        resolveDetail = resolve;
      }),
    );

    const { container } = renderAt();

    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('v3.14.0');
    expect(container.querySelector('.detail-skeleton')).toBeNull();

    await act(async () => {
      resolveDetail({ ...PRERENDERED, id: 'python-3.15.0', version: '3.15.0' });
    });

    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('v3.15.0');
    expect(screen.queryByText('当前显示预渲染内容')).toBeNull();
    expect(getCatalog).toHaveBeenCalled();
  });

  it('still shows the error state when no prerendered entry is available', async () => {
    vi.mocked(getPrerenderEntry).mockReturnValue(null);
    vi.mocked(getSoftwareById).mockRejectedValue(new Error('offline'));

    renderAt('/software/missing');

    expect(await screen.findByText('无法获取软件信息')).toBeTruthy();
    expect(screen.queryByText('当前显示预渲染内容')).toBeNull();
  });
});
