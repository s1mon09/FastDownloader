import { cleanup, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { EmptyState } from './HomeStates';

afterEach(cleanup);

function renderEmpty(overrides: Partial<ComponentProps<typeof EmptyState>> = {}) {
  render(
    <MemoryRouter>
      <EmptyState query="视频剪辑 windows" {...overrides} />
    </MemoryRouter>,
  );
}

describe('空结果状态的 AI 兜底', () => {
  it('展示 AI 识别的类别、候选软件与命中原因，并链接到详情页', () => {
    renderEmpty({
      aiCategory: 'media',
      aiResults: [
        { id: 'kdenlive-26.08.0', slug: 'kdenlive', name: 'Kdenlive', reason: '名称命中「kdenlive」；支持 windows' },
        { id: 'shotcut-25.10', slug: 'shotcut', name: 'Shotcut', reason: '描述命中「视频剪辑」' },
      ],
    });

    expect(screen.getByText(/AI 理解/)).toBeTruthy();
    expect(screen.getByText(/多媒体/)).toBeTruthy();
    expect(screen.getByText('Kdenlive')).toBeTruthy();
    expect(screen.getByText('名称命中「kdenlive」；支持 windows')).toBeTruthy();
    expect(screen.getByText('Kdenlive').closest('a')?.getAttribute('href')).toBe('/software/kdenlive');
  });

  it('没有 AI 结果时不渲染该区块', () => {
    renderEmpty({ related: [{ id: 'gimp', name: 'GIMP' }] });
    expect(screen.queryByText(/AI 理解/)).toBeNull();
    expect(screen.getByText('GIMP')).toBeTruthy();
  });
});
