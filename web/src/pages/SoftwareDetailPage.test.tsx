import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SoftwareEntry } from '../types';
import { getCatalog, getSoftwareById } from '../api';
import { getPrerenderEntry } from '../prerender';
import SoftwareDetailPage from './SoftwareDetailPage';
import { rememberPlatform } from '../platform';

vi.mock('../api', () => ({
  getSoftwareById: vi.fn(),
  getCachedSoftwareById: vi.fn(() => null),
  getCatalog: vi.fn(async () => []),
  getDownloadUrl: (id: string) => `/download/${encodeURIComponent(id)}`,
  reportFailure: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

vi.mock('../prerender', () => ({
  getPrerenderEntry: vi.fn(),
}));

vi.mock('../components/DownloadDialog', () => ({
  default: ({ initialVersion, initialPlatform }: { initialVersion?: string; initialPlatform?: string }) => (
    <div data-testid="download-dialog" data-version={initialVersion} data-platform={initialPlatform} />
  ),
}));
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
    expect(screen.getByRole('button', { name: /^选择系统后下载|^下载 / })).toBeTruthy();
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

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('无法获取软件信息')).toBeTruthy();
    expect(screen.queryByText('当前显示预渲染内容')).toBeNull();
  });

  it('retries a failed detail request without leaving the page', async () => {
    const user = userEvent.setup();
    vi.mocked(getPrerenderEntry).mockReturnValue(null);
    vi.mocked(getSoftwareById)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(PRERENDERED);

    renderAt('/software/python');

    await user.click(await screen.findByRole('button', { name: '重新加载' }));

    expect((await screen.findByRole('heading', { level: 1 })).textContent).toContain('Python');
    expect(getSoftwareById).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('clears the previous entry when client-side navigation to another detail fails', async () => {
    const user = userEvent.setup();
    vi.mocked(getPrerenderEntry).mockReturnValue(null);
    vi.mocked(getSoftwareById)
      .mockResolvedValueOnce(PRERENDERED)
      .mockRejectedValueOnce(new Error('offline'));

    render(
      <MemoryRouter initialEntries={['/software/python']}>
        <Link to="/software/missing">打开缺失软件</Link>
        <Routes>
          <Route path="/software/:id" element={<SoftwareDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect((await screen.findByRole('heading', { level: 1 })).textContent).toContain('Python');
    await user.click(screen.getByRole('link', { name: '打开缺失软件' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('无法获取软件信息')).toBeTruthy();
    expect(screen.getByText('offline')).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 1, name: /Python/ })).toBeNull();
    expect(screen.getByRole('button', { name: '重新加载' })).toBeTruthy();
  });

  it('updates platform support when the device preference changes', async () => {
    vi.mocked(getPrerenderEntry).mockReturnValue({
      ...PRERENDERED,
      platforms: ['windows'],
      platformUrls: { windows: PRERENDERED.originalUrl },
    });
    vi.mocked(getSoftwareById).mockRejectedValue(new Error('offline'));
    // 显式固定初始设备系统：jsdom 的 navigator.platform 随宿主 OS 变化，
    // 若依赖默认值，Linux CI 会识别为 Linux 而导致断言不稳定。
    act(() => rememberPlatform('windows'));

    const { container } = renderAt();
    expect(container.querySelector('.pf-cur')?.textContent).toBe('Windows');
    expect(screen.queryByText('本机不支持')).toBeNull();

    act(() => rememberPlatform('macos'));

    expect(screen.getByText('本机不支持')).toBeTruthy();
    expect(screen.getByTitle(/不支持 macOS/)).toBeTruthy();
  });

  it('spells out the detected platform on the download button', async () => {
    vi.mocked(getPrerenderEntry).mockReturnValue(null);
    vi.mocked(getSoftwareById).mockResolvedValue(PRERENDERED);
    act(() => rememberPlatform('windows'));

    renderAt();

    expect(await screen.findByRole('button', { name: /下载 Windows 版/ })).toBeTruthy();
    expect(screen.getByText(/已按你上次选择的系统预设/)).toBeTruthy();
  });

  it('lets people switch the target system inline and updates the primary button', async () => {
    vi.mocked(getPrerenderEntry).mockReturnValue(null);
    vi.mocked(getSoftwareById).mockResolvedValue({
      ...PRERENDERED,
      platformUrls: {
        windows: 'https://www.python.org/ftp/python/3.14.0/python-3.14.0-amd64.exe',
        macos: 'https://www.python.org/ftp/python/3.14.0/python-3.14.0-macos11.pkg',
        linux: 'https://www.python.org/ftp/python/3.14.0/Python-3.14.0.tar.xz',
      },
    } as SoftwareEntry);
    act(() => rememberPlatform('windows'));

    renderAt();

    expect(await screen.findByRole('button', { name: /下载 Windows 版/ })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: '系统不对？切换' }));
    const group = screen.getByRole('group', { name: '切换目标系统' });
    await userEvent.click(within(group).getByRole('button', { name: /macOS/ }));

    expect(screen.getByRole('button', { name: /下载 macOS 版/ })).toBeTruthy();
    expect(localStorage.getItem('ms_platform_pref')).toBe('macos');
    expect(screen.queryByRole('group', { name: '切换目标系统' })).toBeNull();
  });

  it('tells phone visitors the installer is for a computer and asks for a desktop system', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    });
    try {
      vi.mocked(getPrerenderEntry).mockReturnValue(null);
      vi.mocked(getSoftwareById).mockResolvedValue({
        ...PRERENDERED,
        platformUrls: {
          windows: 'https://www.python.org/ftp/python/3.14.0/python-3.14.0-amd64.exe',
          macos: 'https://www.python.org/ftp/python/3.14.0/python-3.14.0-macos11.pkg',
          linux: 'https://www.python.org/ftp/python/3.14.0/Python-3.14.0.tar.xz',
        },
      } as SoftwareEntry);

      renderAt();

      expect(await screen.findByRole('button', { name: /选择电脑系统后下载/ })).toBeTruthy();
      expect(screen.getByText(/检测到你在手机上访问：安装包用于电脑/)).toBeTruthy();
      expect(screen.getByRole('button', { name: '选择电脑系统' })).toBeTruthy();
      // 还没选定电脑系统时，不能把目录里 Windows 安装包的大小当成所有平台的体积
      expect(screen.getByText('以所选安装包为准')).toBeTruthy();
    } finally {
      if (original) Object.defineProperty(navigator, 'userAgent', original);
      else delete (navigator as { userAgent?: string }).userAgent;
    }
  });

  it('asks which system to use when the software has no build for this device', async () => {
    vi.mocked(getPrerenderEntry).mockReturnValue({
      ...PRERENDERED,
      platforms: ['windows'],
      platformUrls: { windows: PRERENDERED.originalUrl },
    });
    vi.mocked(getSoftwareById).mockRejectedValue(new Error('offline'));
    act(() => rememberPlatform('macos'));

    renderAt();

    expect(await screen.findByRole('button', { name: /选择系统后下载/ })).toBeTruthy();
    expect(screen.getByText(/该软件不提供 macOS 版/)).toBeTruthy();
  });

  it('opens the download dialog with the version and platform from a history link', async () => {
    vi.mocked(getPrerenderEntry).mockReturnValue(null);
    vi.mocked(getSoftwareById).mockResolvedValue(PRERENDERED);

    renderAt('/software/python-3.14.0?version=3.13.2&platform=macos');

    const dialog = await screen.findByTestId('download-dialog');
    expect(dialog.getAttribute('data-version')).toBe('3.13.2');
    expect(dialog.getAttribute('data-platform')).toBe('macos');
  });
});
