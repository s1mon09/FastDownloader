import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { SoftwareEntry } from '../types';
import SoftwareCard from './SoftwareCard';

const software = {
  id: 'sample-tool',
  name: 'Sample Tool',
  description: 'A test application',
  category: 'tool',
  version: '2.0.0',
  releaseDate: '2026-10-17',
  lastSyncedAt: '2026-11-29T09:52:42.542Z',
  originalUrl: 'https://download.example.test/sample.zip',
  mirrorUrl: '/download/sample-tool',
  size: 1024,
  sha256: '',
  platforms: ['windows'],
  vendor: 'Example',
  homepage: 'https://example.test',
} as SoftwareEntry;

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('SoftwareCard 时间信息', () => {
  it('把发行时间与同步时间收进版本号提示，不再各占一行', () => {
    render(
      <MemoryRouter>
        <SoftwareCard software={software} currentPlatform="windows" />
      </MemoryRouter>,
    );

    const title = screen.getByText('v2.0.0').getAttribute('title') ?? '';
    expect(title).toContain('官方发布于');
    expect(title).toContain('本站同步于');

    expect(screen.queryByText('官方更新')).toBeNull();
    expect(screen.queryByText('本站同步')).toBeNull();
  });
});
