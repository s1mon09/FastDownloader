import { act, cleanup, render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LiveUpdateStream from './LiveUpdateStream';

/**
 * LiveUpdateStream 以 60 秒轮询 `GET /api/stream?once=1`（替代原 SSE 订阅，
 * 快照带 60 秒边缘缓存，绝大多数轮询不消耗 Worker 请求额度）。
 * 这里 stub 全局 fetch 并用假时钟验证轮询、去重与可见性行为。
 */

const snapshot = {
  updatedAt: '2026-10-29T10:00:00.000Z',
  events: [
    { id: 'demo', name: '示例软件', version: '1.1.0', previousVersion: '1.0.0', at: '2026-10-29T10:00:00.000Z' },
  ],
};

function jsonResponse(body: unknown) {
  return {
    ok: true,
    status: 200,
    text: () => Promise.resolve(JSON.stringify(body)),
  };
}

function renderStream() {
  return render(
    <BrowserRouter>
      <LiveUpdateStream />
    </BrowserRouter>,
  );
}

/** 冲刷组件内 async poll 产生的微任务，使状态与 DOM 同步刷新 */
async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
}

beforeEach(() => {
  vi.useFakeTimers();
  setVisibility('visible');
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  cleanup();
  setVisibility('visible');
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('实时更新流组件', () => {
  it('轮询 /api/stream?once=1 并展示快照事件', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse(snapshot) as Response);

    renderStream();
    await flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/stream?once=1');
    expect(screen.getByText('示例软件')).toBeTruthy();
    expect(screen.getByText('v1.0.0 → v1.1.0')).toBeTruthy();
    expect(screen.getByText('实时')).toBeTruthy();
  });

  it('周期轮询增量合并，同版本去重、新版本追加', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse(snapshot) as Response);
    renderStream();
    await flush();

    // 下一轮快照重复携带同一版本 + 新版本：去重后只追加一条
    fetchMock.mockResolvedValue(jsonResponse({
      updatedAt: '2026-10-29T11:00:00.000Z',
      events: [
        ...snapshot.events,
        { id: 'demo', name: '示例软件', version: '1.2.0', previousVersion: '1.1.0', at: '2026-10-29T11:00:00.000Z' },
      ],
    }) as Response);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(180000);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getAllByText('示例软件')).toHaveLength(2);
    expect(screen.getByText('v1.1.0 → v1.2.0')).toBeTruthy();
  });

  it('忽略字段类型错误或无效时间戳的快照事件', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse({
      updatedAt: snapshot.updatedAt,
      events: [
        snapshot.events[0],
        { id: 'bad-name', name: { value: '不应渲染' }, version: '1.0.0', previousVersion: '', at: snapshot.updatedAt },
        { id: 'bad-date', name: '无效时间', version: '1.0.0', previousVersion: '', at: 'not-a-date' },
      ],
    }) as Response);

    renderStream();
    await flush();

    expect(screen.getByText('示例软件')).toBeTruthy();
    expect(screen.queryByText('不应渲染')).toBeNull();
    expect(screen.queryByText('无效时间')).toBeNull();
  });

  it('请求失败时状态回到连接中，恢复后重新展示实时', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    renderStream();
    await flush();
    expect(screen.getByText('连接中…')).toBeTruthy();

    fetchMock.mockResolvedValue(jsonResponse(snapshot) as Response);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(180000);
    });
    expect(screen.getByText('实时')).toBeTruthy();
    expect(screen.getByText('示例软件')).toBeTruthy();
  });

  it('页面隐藏时不轮询，恢复可见立即补拉', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse(snapshot) as Response);
    renderStream();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    setVisibility('hidden');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    setVisibility('visible');
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('卸载后停止轮询', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse(snapshot) as Response);
    const view = renderStream();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    view.unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(180000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
