import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { SoftwareEntry } from '../types';
import DownloadDialog from './DownloadDialog';

// 模拟一台用 Chrome 159 的 Windows 机器
vi.mock('../deviceDetection', () => ({
  detectBrowserDeviceProfile: vi.fn(async () => ({
    platform: 'windows',
    architecture: 'x64',
    unsupportedMobile: false,
    browserName: 'Chrome/Chromium',
    browserVersion: '159.0.0.0',
    detectionMode: 'client-hints',
    confidence: 'high',
  })),
}));

vi.mock('../api', () => ({
  getDownloadUrl: (id: string) => `https://api.example.test/download/${encodeURIComponent(id)}`,
  getSoftwareVersions: vi.fn(async () => ({
    current: '160.0.8195.19',
    versions: [],
    fallback: false,
    homepage: 'https://googlechromelabs.github.io/chrome-for-testing/',
  })),
  getCachedSoftwareById: vi.fn(() => null),
  getSoftwareById: vi.fn(async () => null),
  reportFailure: vi.fn(async () => ({ count: 1, hidden: false, duplicate: false })),
  testMirrorLatency: vi.fn(async () => 42),
  getSourceHealth: vi.fn(async () => ({ sources: [], checkedAt: new Date().toISOString(), cached: false })),
}));

vi.mock('../downloads', () => ({ recordDownload: vi.fn(), getDownloadedVersion: vi.fn(() => null) }));

const chromedriver = {
  id: 'chromedriver-154.0.8037.92',
  name: 'ChromeDriver',
  description: 'Chrome 浏览器自动化驱动',
  category: 'tool',
  version: '160.0.8195.19',
  originalUrl: 'https://storage.example.test/160/win64/chromedriver.zip',
  mirrorUrl: '',
  size: 9400000,
  sha256: '',
  platforms: ['windows'],
  vendor: 'Google LLC',
  homepage: 'https://googlechromelabs.github.io/chrome-for-testing/',
  platformUrls: {
    windows: 'https://storage.example.test/{version}/win64/chromedriver.zip',
  },
  versionSync: {
    type: 'json-api',
    url: 'https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json',
    jsonPath: { version: 'channels.Stable.version' },
  },
} as unknown as SoftwareEntry;

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('DownloadDialog 浏览器驱动版本比对', () => {
  it('驱动主版本与本机浏览器不一致时给出提示与升级路径', async () => {
    render(
      <MemoryRouter>
        <DownloadDialog software={chromedriver} open onClose={() => {}} />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/本机 Chrome 是 159，这里的驱动是 160/)).toBeTruthy();
    expect(screen.getByText(/session not created/)).toBeTruthy();
    const official = screen.getByRole('link', { name: '官方页面' });
    expect(official.getAttribute('href')).toBe(chromedriver.homepage);
  });

  it('非驱动类软件不出现该提示', async () => {
    const editor = { ...chromedriver, id: 'vscode', name: 'Visual Studio Code', version: '1.150.0' } as SoftwareEntry;
    render(
      <MemoryRouter>
        <DownloadDialog software={editor} open onClose={() => {}} />
      </MemoryRouter>,
    );

    await screen.findByRole('link', { name: /立即下载/ });
    expect(screen.queryByText(/本机 Chrome 是/)).toBeNull();
  });
});
