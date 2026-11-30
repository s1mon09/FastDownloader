import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { recordDownload } from '../downloads';
import DownloadHistoryPage from './DownloadHistoryPage';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('DownloadHistoryPage', () => {
  it('重新下载链接保留上次的版本与平台', () => {
    recordDownload({
      id: 'python-3.14.6',
      name: 'Python',
      category: 'language',
      version: '3.13.2',
      platform: 'macos',
      source: '本平台镜像',
    });

    render(
      <MemoryRouter>
        <DownloadHistoryPage />
      </MemoryRouter>,
    );

    const link = screen.getByRole('link', { name: /重新下载 v3\.13\.2/ });
    expect(link.getAttribute('href')).toBe('/software/python-3.14.6?version=3.13.2&platform=macos');
  });
});
