import { act, cleanup, render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LiveUpdateStream from './LiveUpdateStream';

/**
 * LiveUpdateStream 订阅 SSE，jsdom 没有 EventSource，
 * 这里用一个可手动派发事件的假实现验证快照、增量与去重逻辑。
 */
class FakeEventSource {
  static instances: FakeEventSource[] = [];
  listeners = new Map<string, Array<(event: MessageEvent) => void>>();
  closed = false;
  url: string;

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  close() {
    this.closed = true;
  }

  emit(type: string, data: string) {
    for (const listener of this.listeners.get(type) ?? []) {
      listener({ data } as MessageEvent);
    }
  }
}

const snapshot = {
  updatedAt: '2026-10-29T10:00:00.000Z',
  events: [
    { id: 'demo', name: '示例软件', version: '1.1.0', previousVersion: '1.0.0', at: '2026-10-29T10:00:00.000Z' },
  ],
};

function renderStream() {
  return render(
    <BrowserRouter>
      <LiveUpdateStream />
    </BrowserRouter>,
  );
}

/** 事件由组件外部派发，必须在 act 内触发，才会同步刷新 DOM */
function emit(source: FakeEventSource, type: string, data: string) {
  act(() => {
    source.emit(type, data);
  });
}

beforeEach(() => {
  FakeEventSource.instances = [];
  vi.stubGlobal('EventSource', FakeEventSource as unknown as typeof EventSource);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('实时更新流组件', () => {
  it('连接 /api/stream 并先展示快照事件', () => {
    renderStream();
    const source = FakeEventSource.instances[0];
    expect(source).toBeTruthy();
    expect(source.url).toContain('/api/stream');

    emit(source, 'open', '');
    emit(source, 'snapshot', JSON.stringify(snapshot));

    expect(screen.getByText('示例软件')).toBeTruthy();
    expect(screen.getByText('v1.0.0 → v1.1.0')).toBeTruthy();
    expect(screen.getByText('实时')).toBeTruthy();
  });

  it('增量事件追加展示，同版本去重', () => {
    renderStream();
    const source = FakeEventSource.instances[0];
    emit(source, 'snapshot', JSON.stringify(snapshot));

    // 重复推送同一版本不应重复展示
    emit(source, 'update', JSON.stringify(snapshot.events[0]));
    expect(screen.getAllByText('示例软件')).toHaveLength(1);

    emit(source, 'update', JSON.stringify({
      id: 'demo',
      name: '示例软件',
      version: '1.2.0',
      previousVersion: '1.1.0',
      at: '2026-10-29T11:00:00.000Z',
    }));
    // 同一软件的新版本会作为一条新记录追加（最新在上）
    const names = screen.getAllByText('示例软件');
    expect(names).toHaveLength(2);
    expect(screen.getByText('v1.1.0 → v1.2.0')).toBeTruthy();
  });

  it('忽略字段类型错误或无效时间戳的 SSE 事件', () => {
    renderStream();
    const source = FakeEventSource.instances[0];
    emit(source, 'snapshot', JSON.stringify({
      updatedAt: snapshot.updatedAt,
      events: [
        snapshot.events[0],
        { id: 'bad-name', name: { value: '不应渲染' }, version: '1.0.0', previousVersion: '', at: snapshot.updatedAt },
        { id: 'bad-date', name: '无效时间', version: '1.0.0', previousVersion: '', at: 'not-a-date' },
      ],
    }));

    expect(screen.getByText('示例软件')).toBeTruthy();
    expect(screen.queryByText('不应渲染')).toBeNull();
    expect(screen.queryByText('无效时间')).toBeNull();
  });

  it('服务端主动结束连接时状态回到连接中，卸载时关闭连接', () => {
    const view = renderStream();
    const source = FakeEventSource.instances[0];
    emit(source, 'open', '');
    expect(screen.getByText('实时')).toBeTruthy();

    emit(source, 'bye', '{}');
    expect(screen.getByText('连接中…')).toBeTruthy();

    view.unmount();
    expect(source.closed).toBe(true);
  });

  it('浏览器不支持 EventSource 时给出提示而不是报错', () => {
    vi.unstubAllGlobals();
    renderStream();
    expect(screen.getByText('浏览器不支持')).toBeTruthy();
  });
});
