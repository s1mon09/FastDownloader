import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SoftwareEntry } from '../types';
import { getSoftwareVersions } from '../api';
import { getDownloadHistory } from '../downloads';
import { rememberArchitecture } from '../architecture';
import VersionHistory from './VersionHistory';

vi.mock('../api', () => ({
  getSoftwareVersions: vi.fn(),
  getDownloadUrl: (id: string) => `/download/${encodeURIComponent(id)}`,
}));

vi.mock('../deviceDetection', () => ({
  detectBrowserDeviceProfile: vi.fn().mockResolvedValue({
    platform: null,
    architecture: null,
    unsupportedMobile: false,
  }),
}));

const SOFTWARE: SoftwareEntry = {
  id: 'alpha-2.0.0',
  name: 'Alpha',
  description: '测试软件',
  category: 'tool',
  version: '2.0.0',
  originalUrl: 'https://example.test/alpha-2.0.0.dmg',
  mirrorUrl: '/download/alpha-2.0.0',
  size: 1024,
  sha256: '',
  platforms: ['macos', 'windows'],
  platformUrls: {
    macos: 'https://example.test/alpha-2.0.0.dmg',
    windows: 'https://example.test/alpha-2.0.0.exe',
  },
  vendor: 'Example',
  homepage: 'https://example.test',
};

const LINUX_ARCH_SOFTWARE: SoftwareEntry = {
  ...SOFTWARE,
  id: 'node-2.0.0',
  name: 'Node',
  platforms: ['linux'],
  platformUrls: { linux: 'https://example.test/node-v2.0.0-linux-x64.tar.xz' },
  architectureUrls: {
    linux: {
      x64: 'https://example.test/node-v{version_v}-linux-x64.tar.xz',
      arm64: 'https://example.test/node-v{version_v}-linux-arm64.tar.xz',
    },
  },
};

beforeEach(() => {
  vi.mocked(getSoftwareVersions).mockResolvedValue({
    current: '2.0.0',
    versions: [{ version: '1.5.0', url: 'https://example.test/alpha-1.5.0.dmg' }],
    fallback: false,
    homepage: SOFTWARE.homepage,
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

describe('VersionHistory', () => {
  it('按当前平台生成主下载链接，并把历史版本写入下载记录', async () => {
    const user = userEvent.setup();
    render(<VersionHistory software={SOFTWARE} platform="macos" />);

    const link = await screen.findByRole('link', { name: '下载 v1.5.0' });
    expect(link.getAttribute('href')).toBe('/download/alpha?platform=macos&version=1.5.0');

    await user.click(link);

    expect(getDownloadHistory()[0]).toMatchObject({
      id: SOFTWARE.id,
      name: SOFTWARE.name,
      version: '1.5.0',
      platform: 'macos',
      source: '本平台镜像',
    });
  });

  it('从其他源下载历史版本时同样记录版本、平台与来源', async () => {
    const user = userEvent.setup();
    vi.mocked(getSoftwareVersions).mockResolvedValue({
      current: '2.0.0',
      versions: [{
        version: '1.5.0',
        url: 'https://github.com/example/alpha/releases/tag/v1.5.0',
        mirrorUrls: { huawei: 'https://mirrors.example.test/alpha-1.5.0.exe' },
      }],
      fallback: false,
      homepage: SOFTWARE.homepage,
    });
    render(<VersionHistory software={SOFTWARE} platform="windows" />);

    await user.click(await screen.findByRole('button', { name: /其他源/ }));
    await user.click(screen.getByRole('link', { name: /官方下载/ }));

    expect(getDownloadHistory()[0]).toMatchObject({
      version: '1.5.0',
      platform: 'windows',
      source: '官方下载',
    });
  });

  it('macOS 只使用本平台代理，不展示版本归档中的 Windows 其他源', async () => {
    vi.mocked(getSoftwareVersions).mockResolvedValue({
      current: '2.0.0',
      versions: [{
        version: '1.5.0',
        url: 'https://example.test/alpha-1.5.0.exe',
        mirrorUrls: {
          huawei: 'https://mirrors.example.test/alpha-1.5.0.exe',
          nju: 'https://mirror.example.test/alpha-1.5.0.exe',
        },
      }],
      fallback: false,
      homepage: SOFTWARE.homepage,
    });
    render(<VersionHistory software={SOFTWARE} platform="macos" />);

    const link = await screen.findByRole('link', { name: '下载 v1.5.0' });
    expect(link.getAttribute('href')).toBe('/download/alpha?platform=macos&version=1.5.0');
    expect(screen.queryByRole('button', { name: /其他源/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /^(官方下载|华为云镜像|南京大学镜像)$/ })).toBeNull();
  });

  it('macOS 无法重建历史版本时不回退到 Windows 安装包', async () => {
    vi.mocked(getSoftwareVersions).mockResolvedValue({
      current: '2.0.0',
      versions: [{ version: '1.5.0', url: 'https://example.test/alpha-1.5.0.exe' }],
      fallback: false,
      homepage: SOFTWARE.homepage,
    });
    render(
      <VersionHistory
        software={{ ...SOFTWARE, platformUrls: { macos: 'https://example.test/alpha.dmg' } }}
        platform="macos"
      />,
    );

    expect(await screen.findByText('暂无 macOS 历史直链')).toBeTruthy();
    expect(screen.queryByRole('link', { name: '下载 v1.5.0' })).toBeNull();
    expect(screen.queryByRole('button', { name: /其他源/ })).toBeNull();
  });

  it('ARM64 设备的历史版本直链带上架构参数', async () => {
    rememberArchitecture('arm64');
    vi.mocked(getSoftwareVersions).mockResolvedValue({
      current: '2.0.0',
      versions: [{ version: '1.5.0', url: 'https://example.test/node-v1.5.0-linux-x64.tar.xz' }],
      fallback: false,
      homepage: LINUX_ARCH_SOFTWARE.homepage,
    });
    render(<VersionHistory software={LINUX_ARCH_SOFTWARE} platform="linux" />);

    const link = await screen.findByRole('link', { name: '下载 v1.5.0' });
    expect(link.getAttribute('href')).toBe('/download/node?platform=linux&version=1.5.0&arch=arm64');
  });

  it('芯片未知且无通用包时不提供可能装错架构的历史直链', async () => {
    vi.mocked(getSoftwareVersions).mockResolvedValue({
      current: '2.0.0',
      versions: [{ version: '1.5.0', url: 'https://example.test/node-v1.5.0-linux-x64.tar.xz' }],
      fallback: false,
      homepage: LINUX_ARCH_SOFTWARE.homepage,
    });
    render(<VersionHistory software={LINUX_ARCH_SOFTWARE} platform="linux" />);

    expect(await screen.findByText('请先在首页「下载设备设置」确认芯片架构')).toBeTruthy();
    expect(screen.queryByRole('link', { name: '下载 v1.5.0' })).toBeNull();
  });
});
