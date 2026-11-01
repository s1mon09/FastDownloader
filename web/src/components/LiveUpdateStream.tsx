import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { API_BASE } from '../api';
import { formatRelativeTime } from '../recent';

/**
 * 实时版本更新流
 *
 * 订阅后端 `/api/stream`（SSE）：建立连接后先收到快照，之后每次目录同步
 * 发现版本变化会即时推送一条 `update` 事件。服务端单条连接 90 秒后主动
 * 断开，EventSource 会自动重连，因此这里只需要展示「连接中 / 实时」状态。
 *
 * 浏览器不支持 EventSource 时退化为一行说明，不影响整页内容。
 */

interface LiveUpdateEvent {
  id: string;
  name: string;
  version: string;
  previousVersion: string;
  at: string;
}

type StreamStatus = 'connecting' | 'live' | 'unsupported';

/** 最多展示的条目数，超出后丢弃最旧的 */
const MAX_ITEMS = 8;

/** 事件去重键，与后端 updateEventKey 保持一致 */
function eventKey(event: LiveUpdateEvent): string {
  return `${event.id}@${event.version}`;
}

function isLiveUpdateEvent(value: unknown): value is LiveUpdateEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const event = value as Partial<LiveUpdateEvent>;
  return typeof event.id === 'string' && event.id.length > 0 && event.id.length <= 200
    && typeof event.name === 'string' && event.name.length <= 200
    && typeof event.version === 'string' && event.version.length > 0 && event.version.length <= 100
    && typeof event.previousVersion === 'string' && event.previousVersion.length <= 100
    && typeof event.at === 'string' && event.at.length <= 40
    && Number.isFinite(Date.parse(event.at));
}

const STATUS_TEXT: Record<StreamStatus, string> = {
  connecting: '连接中…',
  live: '实时',
  unsupported: '浏览器不支持',
};

export default function LiveUpdateStream() {
  const [events, setEvents] = useState<LiveUpdateEvent[]>([]);
  const [status, setStatus] = useState<StreamStatus>('connecting');

  useEffect(() => {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
      setStatus('unsupported');
      return;
    }

    const merge = (incoming: LiveUpdateEvent[]) => {
      if (incoming.length === 0) return;
      setEvents((prev) => {
        const map = new Map(prev.map((event) => [eventKey(event), event]));
        for (const event of incoming) {
          if (!isLiveUpdateEvent(event)) continue;
          const key = eventKey(event);
          if (!map.has(key)) map.set(key, event);
        }
        return [...map.values()]
          .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
          .slice(0, MAX_ITEMS);
      });
    };

    const parse = (raw: string): LiveUpdateEvent[] => {
      try {
        const data = JSON.parse(raw);
        // snapshot 是 { updatedAt, events }，update 是单条事件
        if (Array.isArray(data?.events)) return data.events.filter(isLiveUpdateEvent);
        return isLiveUpdateEvent(data) ? [data] : [];
      } catch {
        return [];
      }
    };

    // 连接按需建立：页面进入后台时主动断开，避免被浏览器冻结的请求反复重连，
    // 也省掉后台页面的无效流量与电量；回到前台时重新订阅，快照会补齐期间的变化。
    let source: EventSource | null = null;
    const connect = () => {
      if (source) return;
      source = new EventSource(`${API_BASE}/api/stream`);
      source.addEventListener('open', () => setStatus('live'));
      source.addEventListener('snapshot', (event) => {
        merge(parse((event as MessageEvent).data));
        setStatus('live');
      });
      source.addEventListener('update', (event) => {
        merge(parse((event as MessageEvent).data));
      });
      // 服务端到时主动断开：保持「连接中」，等浏览器自动重连
      source.addEventListener('bye', () => setStatus('connecting'));
      source.addEventListener('error', () => setStatus('connecting'));
    };

    const disconnect = () => {
      if (!source) return;
      source.close();
      source = null;
      setStatus('connecting');
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') connect();
      else disconnect();
    };

    connect();
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      disconnect();
    };
  }, []);

  return (
    <section className="live-stream reveal" aria-label="实时版本更新流">
      <div className="live-stream-head">
        <span className={`live-dot live-dot-${status}`} aria-hidden="true" />
        <span className="live-title">实时更新流</span>
        <span className="live-status">{STATUS_TEXT[status]}</span>
      </div>
      {status === 'unsupported' ? (
        <p className="live-empty">当前浏览器不支持实时推送，可改用 RSS 订阅。</p>
      ) : events.length === 0 ? (
        <p className="live-empty">静候新版本发布，有变化会立即出现在这里。</p>
      ) : (
        <ul className="live-list">
          {events.map((event) => (
            <li key={eventKey(event)} className="live-item">
              <Link className="live-name" to={`/software/${encodeURIComponent(event.id)}`}>
                {event.name}
              </Link>
              <span className="live-version">
                {event.previousVersion ? `v${event.previousVersion} → ` : ''}v{event.version}
              </span>
              <time className="live-item-time" dateTime={event.at}>
                {formatRelativeTime(Date.parse(event.at))}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
