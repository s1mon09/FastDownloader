import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChecksumVerifier from './ChecksumVerifier';

vi.mock('../api', () => ({
  getCatalog: vi.fn(async () => []),
}));

vi.mock('../catalogCache', () => ({
  readCachedCatalog: () => null,
}));

afterEach(() => cleanup());

describe('ChecksumVerifier large-file handling', () => {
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
