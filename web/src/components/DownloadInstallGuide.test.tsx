import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Platform, SoftwareEntry } from '../types';
import DownloadInstallGuide from './DownloadInstallGuide';

const software = {
  id: 'python',
  name: 'Python',
  category: 'language',
  version: '3.15.2',
  platforms: ['windows', 'macos', 'linux'],
} as SoftwareEntry;

afterEach(() => cleanup());

describe('DownloadInstallGuide', () => {
  it('shows Windows installer steps and the matching package-manager command', async () => {
    const user = userEvent.setup();
    render(
      <DownloadInstallGuide
        software={software}
        platform="windows"
        downloadUrl="https://example.test/Python%20Setup.msi"
      />,
    );

    await user.click(screen.getByRole('button', { name: /下载后怎么安装/ }));
    expect(screen.getByText(/双击 MSI 安装包/)).toBeTruthy();
    expect(screen.getByText('msiexec /i "Python Setup.msi"')).toBeTruthy();
    expect(screen.getByText('winget install --id Python.Python.3.13 -e')).toBeTruthy();
    expect(screen.getByRole('button', { name: '复制 winget 安装命令' })).toBeTruthy();
  });

  it('switches to macOS DMG guidance without retaining Windows commands', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <DownloadInstallGuide
        software={software}
        platform="windows"
        downloadUrl="https://example.test/python.exe"
      />,
    );
    await user.click(screen.getByRole('button', { name: /下载后怎么安装/ }));

    rerender(
      <DownloadInstallGuide
        software={software}
        platform="macos"
        downloadUrl="https://example.test/python.dmg"
      />,
    );

    expect(screen.getByText(/将应用拖入“应用程序”/)).toBeTruthy();
    expect(screen.getByText('brew install python')).toBeTruthy();
    expect(screen.queryByText(/winget install/)).toBeNull();
  });

  it.each<[Platform, string, string]>([
    ['linux', 'https://example.test/tool.deb', 'sudo apt install "./tool.deb"'],
    ['linux', 'https://example.test/tool.rpm', 'sudo dnf install "./tool.rpm"'],
    ['linux', 'https://example.test/tool.AppImage', 'chmod +x "./tool.AppImage" && "./tool.AppImage"'],
  ])('generates the correct Linux install command for %s', async (platform, url, command) => {
    const user = userEvent.setup();
    render(<DownloadInstallGuide software={software} platform={platform} downloadUrl={url} />);

    await user.click(screen.getByRole('button', { name: /下载后怎么安装/ }));
    expect(screen.getByText(command)).toBeTruthy();
    expect(screen.getByRole('button', { name: '复制安装命令' })).toBeTruthy();
  });
});
