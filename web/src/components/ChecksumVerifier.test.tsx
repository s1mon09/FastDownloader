import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { getCatalog } from '../api';
import type { SoftwareEntry } from '../types';
import ChecksumVerifier from './ChecksumVerifier';

vi.mock('../api', () => ({
  getCatalog: vi.fn(async () => []),
}));

vi.mock('../catalogCache', () => ({
  readCachedCatalog: () => null,
}));

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

describe('ChecksumVerifier large-file handling', () => {
  it('reads software and platform from a deep link and fills the official checksum', async () => {
    const checksum = 'b'.repeat(64);
    const linkedSoftware = {
      id: 'sample-tool',
      name: 'Sample Tool',
      version: '1.0.0',
      platforms: ['linux'],
      checksums: { linux: checksum },
    } as unknown as SoftwareEntry;
    vi.mocked(getCatalog).mockResolvedValueOnce([linkedSoftware]);
    window.history.replaceState(null, '', '/tools?software=sample-tool&platform=linux#checksum');

    render(<ChecksumVerifier />);

    const softwareSelect = await screen.findByLabelText('选择软件');
    await waitFor(() => expect((softwareSelect as HTMLSelectElement).value).toBe('sample-tool'));
    const expectedHash = screen.getByLabelText('官方 SHA256 校验和') as HTMLInputElement;
    await waitFor(() => expect(expectedHash.value).toBe(checksum));
  });

  it('does not read an oversized file into memory and provides commands with its real name', async () => {
    const user = userEvent.setup();
    render(<ChecksumVerifier />);

    const file = new File(['small placeholder'], 'large installer.iso');
    Object.defineProperty(file, 'size', { value: 513 * 1024 * 1024 });
    const arrayBuffer = vi.fn(async () => new ArrayBuffer(0));
    Object.defineProperty(file, 'arrayBuffer', { value: arrayBuffer });
    const input = screen.getByLabelText('选择要校验的文件');

    await user.upload(input, file);

    expect(arrayBuffer).not.toHaveBeenCalled();
    expect(screen.getByRole('note').textContent).toContain('已跳过浏览器端计算');
    expect(screen.getByText("Get-FileHash '.\\large installer.iso' -Algorithm SHA256")).toBeTruthy();
    expect(screen.getByText('certutil -hashfile "large installer.iso" SHA256')).toBeTruthy();
    expect(screen.getByText("shasum -a 256 './large installer.iso'")).toBeTruthy();
    expect(screen.queryByText(/正在计算 SHA256/)).toBeNull();
  });
});
