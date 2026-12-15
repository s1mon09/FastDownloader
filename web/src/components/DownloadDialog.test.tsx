import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { SoftwareEntry } from '../types';
import { testMirrorLatency } from '../api';
import { clearLatencyCache } from '../mirrorLatency';
import DownloadDialog from './DownloadDialog';

vi.mock('../api', () => ({
  getSoftwareVersions: vi.fn(async () => ({
    current: '2.0.0',
    versions: [{ version: '1.9.0', date: '2026-09-01' }],
    fallback: false,
    homepage: 'https://example.test',
  })),
  getDownloadUrl: (id: string) => `https://api.example.test/download/${encodeURIComponent(id)}`,
  // 列表接口不再下发下载模板，弹窗会按需取详情；测试的 fixture 已自带完整模板，
  // 这两个接口正常不会被调用，保留 mock 避免 mock 模块缺导出时报错。
  getCachedSoftwareById: vi.fn(() => null),
  getSoftwareById: vi.fn(async () => null as never),
  reportFailure: vi.fn(async () => ({ count: 1, hidden: false, duplicate: false })),
  testMirrorLatency: vi.fn(async () => 42),
  getSourceHealth: vi.fn(async () => ({    id: 'sample-tool',
    platform: 'linux',
    architecture: 'arm64',
    version: '2.0.0',
    checkedAt: new Date().toISOString(),
    cached: false,
    sources: [
      {
        id: 'official',
        name: '官方源',
        url: 'https://download.example.test/x',
        ok: true,
        status: 200,
        latency: 88,
        acceptRanges: true,
        size: 12345678,
      },
    ],
  })),
}));

vi.mock('../downloads', () => ({ recordDownload: vi.fn(), getDownloadedVersion: vi.fn(() => null) }));

const software = {
  id: 'sample-tool',
  name: 'Sample Tool',
  description: 'A test application',
  category: 'tool',
  version: '2.0.0',
  releaseDate: '2026-10-17',
  lastSyncedAt: '2026-11-29T09:52:42.542Z',
  originalUrl: 'https://download.example.test/{version}/sample.zip',
  mirrorUrl: '',
  size: 1024,
  sha256: '',
  platforms: ['windows', 'linux'],
  vendor: 'Example',
  homepage: 'https://example.test',
  platformUrls: {
    windows: 'https://download.example.test/{version}/windows/sample.exe',
    linux: 'https://download.example.test/{version}/linux/sample-{version}.tar.gz',
  },
  architectureUrls: {
    windows: {
      x64: 'https://download.example.test/{version}/windows/x64/sample.exe',
      arm64: 'https://download.example.test/{version}/windows/arm64/sample.exe',
    },
    linux: {
      x64: 'https://download.example.test/{version}/linux/x64/sample.tar.gz',
      arm64: 'https://download.example.test/{version}/linux/arm64/sample.tar.gz',
    },
  },
  historicalVersions: true,
} as unknown as SoftwareEntry;

function setLinuxArm64Profile(): void {
  localStorage.setItem('ms_platform_pref', 'linux');
  localStorage.setItem('ms_architecture_pref', 'arm64');
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  clearLatencyCache();
  vi.clearAllMocks();
  vi.mocked(testMirrorLatency).mockReset().mockResolvedValue(42);
});

describe('DownloadDialog user flows', () => {
  it('opens with focus on the primary download action', async () => {
    setLinuxArm64Profile();
    render(<DownloadDialog software={software} open onClose={() => {}} />);

    const download = await screen.findByRole('link', { name: /立即下载/ });
    await waitFor(() => expect(document.activeElement).toBe(download));
    expect(screen.queryByText('当前条目没有官方校验和，请在官网核对签名后再安装')).toBeNull();
  });

  it('separates the official release date from the catalog sync date', async () => {
    setLinuxArm64Profile();
    render(<DownloadDialog software={software} open onClose={() => {}} />);

    expect(await screen.findByTitle('官方发布时间：2026-10-17')).toBeTruthy();
    expect(screen.getByTitle(/本站自动同步时间/)).toBeTruthy();
    expect(screen.getByText('官方更新')).toBeTruthy();
    expect(screen.getByText('本站同步')).toBeTruthy();
  });

  it('recommends the matching ARM64 package and allows a deliberate x64 switch', async () => {
    setLinuxArm64Profile();
    const user = userEvent.setup();
    render(<DownloadDialog software={software} open onClose={() => {}} />);

    const arm64 = await screen.findByRole('radio', { name: /ARM64/ });
    await waitFor(() => expect(arm64.getAttribute('aria-checked')).toBe('true'));
    const download = screen.getByRole('link', { name: /立即下载/ });
    expect(download.getAttribute('href')).toContain('platform=linux');
    expect(download.getAttribute('href')).toContain('arch=arm64');

    await user.click(screen.getByRole('radio', { name: /x64/ }));
    expect(download.getAttribute('href')).toContain('arch=x64');
  });

  it('supports arrow-key platform selection and skips unsupported systems', async () => {
    localStorage.setItem('ms_platform_pref', 'windows');
    localStorage.setItem('ms_architecture_pref', 'x64');
    const user = userEvent.setup();
    render(<DownloadDialog software={software} open onClose={() => {}} />);

    const windows = await screen.findByRole('radio', { name: /Windows/ });
    const macos = screen.getByRole('radio', { name: /macOS/ });
    const linux = screen.getByRole('radio', { name: /Linux/ });
    expect(windows.tabIndex).toBe(0);
    expect(linux.tabIndex).toBe(-1);
    expect(macos.hasAttribute('disabled')).toBe(true);

    windows.focus();
    await user.keyboard('{ArrowRight}');

    expect(linux.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(linux);
    expect(linux.tabIndex).toBe(0);
    expect(windows.tabIndex).toBe(-1);
    expect(screen.getByRole('link', { name: /立即下载/ }).getAttribute('href')).toContain('platform=linux');
  });

  it('supports roving arrow-key focus and selection for architecture options', async () => {
    setLinuxArm64Profile();
    const user = userEvent.setup();
    render(<DownloadDialog software={software} open onClose={() => {}} />);

    const arm64 = await screen.findByRole('radio', { name: /ARM64/ });
    const x64 = screen.getByRole('radio', { name: /x64/ });
    expect(arm64.tabIndex).toBe(0);
    expect(x64.tabIndex).toBe(-1);

    arm64.focus();
    await user.keyboard('{ArrowRight}');

    expect(x64.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(x64);
    expect(x64.tabIndex).toBe(0);
    expect(arm64.tabIndex).toBe(-1);
    expect(screen.getByRole('link', { name: /立即下载/ }).getAttribute('href')).toContain('arch=x64');
  });

  it('shows current release date and changes the download URL for a selected historical version', async () => {
    setLinuxArm64Profile();
    const user = userEvent.setup();
    render(<DownloadDialog software={software} open onClose={() => {}} />);

    const versionSelect = await screen.findByRole('combobox', { name: '选择要下载的版本' });
    await user.click(versionSelect);
    const latestOption = screen.getByRole('option', { name: /最新版 v2\.0\.0/ });
    expect(latestOption.textContent).toContain('2026');
    await user.click(screen.getByRole('option', { name: /v1\.9\.0/ }));
    expect(screen.getByText(/历史版本建议使用/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /立即下载/ }).getAttribute('href')).toContain('version=1.9.0');
    expect(screen.getByRole('heading', { name: /Sample Tool/ }).textContent).toContain('v1.9.0');
  });

  it('closes only the version dropdown on Escape, keeping the download dialog open', async () => {
    setLinuxArm64Profile();
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<DownloadDialog software={software} open onClose={onClose} />);

    const versionSelect = await screen.findByRole('combobox', { name: '选择要下载的版本' });
    await user.click(versionSelect);
    expect(screen.getByRole('listbox')).toBeTruthy();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('opens the fallback-source list for a user who needs to retry', async () => {
    setLinuxArm64Profile();
    const user = userEvent.setup();
    render(<DownloadDialog software={software} open onClose={() => {}} />);

    // 打开即预连接候选下载源，减少点击后的 DNS/TLS 握手等待
    expect(document.querySelectorAll('link[rel="preconnect"]').length).toBeGreaterThan(0);

    await user.click(await screen.findByRole('button', { name: /下载失败？换个下载源/ }));
    expect(screen.getByRole('link', { name: /官方原版/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /访问官网/ })).toBeTruthy();
    // 展开后展示服务端探测结果（含 HTTP 状态，浏览器侧测速拿不到）
    expect(await screen.findByText('服务端检测')).toBeTruthy();
    expect(screen.getByText('官方源')).toBeTruthy();
    // 服务端探测到的文件大小与断点续传能力用于辅助选择大文件下载源
    expect(screen.getByText(/支持断点续传/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /下载失败？换个下载源/ }).getAttribute('aria-expanded')).toBe('true');
  });

  it('offers the next untried source after a download is started', async () => {
    setLinuxArm64Profile();
    const user = userEvent.setup();
    render(<DownloadDialog software={software} open onClose={() => {}} />);

    // 首选源已尝试后，弹窗保留并直接给出下一个未尝试的源（官方原版）
    await user.click(await screen.findByRole('link', { name: /立即下载/ }));
    const next = await screen.findByRole('link', { name: /换下一个源/ });
    expect(next.getAttribute('href')).toContain('download.example.test');
    expect(screen.getByRole('status').textContent).toContain('交给浏览器下载管理器');
  });

  it('preselects a historical version from a ?version= deep link', async () => {
    setLinuxArm64Profile();
    render(
      <DownloadDialog software={software} open onClose={() => {}} initialVersion="1.9.0" />,
    );

    const versionSelect = await screen.findByRole('combobox', { name: '选择要下载的版本' });
    await waitFor(() => expect(versionSelect.textContent).toContain('v1.9.0'));
    expect(screen.getByRole('link', { name: /立即下载/ }).getAttribute('href')).toContain('version=1.9.0');
    // 历史版本可一键复制带版本的分享链接
    expect(screen.getByRole('button', { name: /复制此版本链接/ })).toBeTruthy();
  });

  it('uses the platform from a re-download link instead of the saved device preference', async () => {
    localStorage.setItem('ms_platform_pref', 'windows');
    localStorage.setItem('ms_architecture_pref', 'x64');
    render(
      <DownloadDialog software={software} open onClose={() => {}} initialPlatform="linux" />,
    );

    const linux = await screen.findByRole('radio', { name: /Linux/ });
    expect(linux.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('link', { name: /立即下载/ }).getAttribute('href')).toContain('platform=linux');
  });

  it('links to local SHA-256 verification with the current software and platform', async () => {
    localStorage.setItem('ms_platform_pref', 'windows');
    localStorage.setItem('ms_architecture_pref', 'x64');
    const checksummedSoftware = { ...software, sha256: 'a'.repeat(64) } as SoftwareEntry;

    render(
      <MemoryRouter>
        <DownloadDialog software={checksummedSoftware} open onClose={() => {}} />
      </MemoryRouter>,
    );

    const verifyLink = await screen.findByRole('link', { name: /下载后校验文件/ });
    expect(verifyLink.getAttribute('href')).toBe('/tools?software=sample-tool&platform=windows#checksum');
    expect(verifyLink.textContent).toContain('文件不会上传');
    const readiness = screen.getByRole('group', { name: '下载安心检查' });
    expect(within(readiness).getByText(/官方校验值可用/)).toBeTruthy();
    expect(within(readiness).getByText(/下载后核对/)).toBeTruthy();
  });

  it('says the checksum will appear after choosing a system instead of claiming the vendor did not provide one', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    });
    try {
      const checksummedSoftware = {
        ...software,
        checksums: { windows: 'b'.repeat(64), linux: 'c'.repeat(64) },
      } as SoftwareEntry;

      render(<DownloadDialog software={checksummedSoftware} open onClose={() => {}} />);

      expect(await screen.findByText('选好系统后显示')).toBeTruthy();
      expect(screen.queryByText('官方未提供')).toBeNull();
      // 展开后的说明同样指向「先选系统」，而不是下定论说官方没提供
      expect(screen.getByText(/先在上方选择系统和架构/)).toBeTruthy();

      // 目录里完全没有校验值的软件，选系统前也直接如实说「官方未提供」
      cleanup();
      render(<DownloadDialog software={software} open onClose={() => {}} />);
      expect(screen.getByText('官方未提供')).toBeTruthy();
    } finally {
      if (original) Object.defineProperty(navigator, 'userAgent', original);
      else delete (navigator as { userAgent?: string }).userAgent;
    }
  });

  it('summarizes the target package without claiming the file is already verified', async () => {
    setLinuxArm64Profile();
    render(<DownloadDialog software={software} open onClose={() => {}} />);

    const readiness = screen.getByRole('group', { name: '下载安心检查' });
    expect(within(readiness).getByText(/Linux · ARM64/)).toBeTruthy();
    expect(within(readiness).queryByText(/校验值/)).toBeNull();
    // 系统与架构已经在上方选项中展示过，核对条不再重复一遍
    expect(within(readiness).queryByText('目标系统')).toBeNull();
    expect(within(readiness).queryByText('安装架构')).toBeNull();
    expect(screen.queryByRole('link', { name: /下载后校验文件/ })).toBeNull();
  });

  it('keeps an older re-download version even when it is outside the recent archive', async () => {
    setLinuxArm64Profile();
    render(
      <DownloadDialog software={software} open onClose={() => {}} initialVersion="1.8.0" />,
    );

    const versionSelect = await screen.findByRole('combobox', { name: '选择要下载的版本' });
    await waitFor(() => expect(versionSelect.textContent).toContain('v1.8.0'));
    expect(screen.getByRole('link', { name: /立即下载/ }).getAttribute('href')).toContain('version=1.8.0');
  });

  it('shows contextual installation steps next to the download action', async () => {
    localStorage.setItem('ms_platform_pref', 'windows');
    localStorage.setItem('ms_architecture_pref', 'x64');
    const user = userEvent.setup();
    render(<DownloadDialog software={software} open onClose={() => {}} />);

    await user.click(await screen.findByRole('button', { name: /下载后怎么安装/ }));
    expect(screen.getByText(/双击下载的 EXE 安装程序/)).toBeTruthy();
    expect(screen.getByText(/SmartScreen/)).toBeTruthy();
  });

  it('limits mirror latency probes to three concurrent requests', async () => {
    localStorage.setItem('ms_platform_pref', 'windows');
    localStorage.setItem('ms_architecture_pref', 'x64');
    const nodeSoftware = {
      ...software,
      id: 'node-sample',
      name: 'Node.js',
      originalUrl: 'https://nodejs.org/dist/v2.0.0/node-v2.0.0-x64.msi',
      platformUrls: {
        windows: 'https://nodejs.org/dist/v2.0.0/node-v2.0.0-x64.msi',
        linux: 'https://nodejs.org/dist/v2.0.0/node-v2.0.0-linux-x64.tar.gz',
      },
      architectureUrls: undefined,
      historicalVersions: false,
    } as SoftwareEntry;
    const pending: Array<() => void> = [];
    let active = 0;
    let maxActive = 0;
    vi.mocked(testMirrorLatency).mockImplementation(
      () =>
        new Promise((resolve) => {
          active += 1;
          maxActive = Math.max(maxActive, active);
          pending.push(() => {
            active -= 1;
            resolve(42);
          });
        }),
    );
    const user = userEvent.setup();
    render(<DownloadDialog software={nodeSoftware} open onClose={() => {}} />);

    await user.click(await screen.findByRole('button', { name: /下载失败？换个下载源/ }));
    await waitFor(() => expect(testMirrorLatency).toHaveBeenCalledTimes(3));
    expect(maxActive).toBe(3);

    for (let completed = 0; completed < 9; completed += 1) {
      await waitFor(() => expect(pending.length).toBeGreaterThan(0));
      await act(async () => {
        pending.shift()?.();
      });
    }

    await waitFor(() => expect(testMirrorLatency).toHaveBeenCalledTimes(9));
    expect(maxActive).toBe(3);
  });

  it('remembers the last manually chosen source and can clear it', async () => {
    setLinuxArm64Profile();
    const user = userEvent.setup();
    const { unmount } = render(<DownloadDialog software={software} open onClose={() => {}} />);

    await user.click(await screen.findByRole('button', { name: /下载失败？换个下载源/ }));
    await user.click(screen.getByRole('link', { name: /官方原版/ }));

    expect(localStorage.getItem('ms_mirror_pref')).toBe('official');
    expect(screen.getByText(/已记住上次选择的下载源/)).toBeTruthy();
    // 主按钮已切换为用户选择的源
    expect(screen.getByRole('link', { name: /立即下载/ }).getAttribute('href')).toContain(
      'download.example.test',
    );

    unmount();
    render(<DownloadDialog software={software} open onClose={() => {}} />);
    await waitFor(() =>
      expect(screen.getByRole('link', { name: /立即下载/ }).getAttribute('href')).toContain(
        'download.example.test',
      ),
    );

    await user.click(screen.getByRole('button', { name: /恢复自动推荐/ }));
    expect(localStorage.getItem('ms_mirror_pref')).toBeNull();
  });
});
