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

describe('SoftwareCard time labels', () => {
  it('shows both the upstream release date and the catalog sync date', () => {
    render(
      <MemoryRouter>
        <SoftwareCard software={software} currentPlatform="windows" />
      </MemoryRouter>,
    );

    expect(screen.getByTitle('官方发布时间：2026-10-17')).toBeTruthy();
    expect(screen.getByTitle('本站目录自动同步时间：2026-11-29T09:52:42.542Z')).toBeTruthy();
    expect(screen.getByText('官方更新')).toBeTruthy();
    expect(screen.getByText('本站同步')).toBeTruthy();
  });
});
