import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { API_BASE } from '../api';
import { formatRelativeTime } from '../recent';

/**
 * 实时版本更新流
 *
 * 轮询后端 `GET /api/stream?once=1` 获取最近版本变化快照。快照内容只随
 * cron 目录同步变化（约 15 分钟一轮），因此 180 秒轮询已足够及时；
 * 响应带 60 秒边缘缓存，绝大多数轮询由 Workers Cache 直接返回，
 * 不执行 Worker、不计入免费版每日请求额度（此前 SSE 长连接每 90 秒
 * 重连一次，每个可见标签页每小时约消耗 40 次 Worker 请求）。
 *
 * 仅在页面可见时轮询：进入后台时暂停，回到前台立即补拉一次，
 * 快照会带上期间的全部变化。
 */

interface LiveUpdateEvent {
  id: string;
  name: string;
  version: string;
  previousVersion: string;
  at: string;
}

type StreamStatus = 'connecting' | 'live';

/** 轮询间隔：目录每 15 分钟才变化一次，3 分钟一轮足够及时且显著减少请求 */
const POLL_INTERVAL_MS = 180000;

/** 最多展示的条目数，超出后丢弃最旧的 */
const MAX_ITEMS = 8;

/** 事件去重键，与后端 updateEventKey 保持一致 */
function eventKey(event: LiveUpdateEvent): string {
  return `${event.id}@${event.version}`;
}

function isLiveUpdateEvent(value: unknown): value is LiveUpdateEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const event = value as Partial<LiveUpdateEvent>;
  return typeof event.id === 'string'
    && event.id.length > 0 && event.id.length <= 200
    && typeof event.name === 'string' && event.name.length <= 200
    && typeof event.version === 'string' && event.version.length > 0 && event.version.length <= 100
    && typeof event.previousVersion === 'string' && event.previousVersion.length <= 100
    && typeof event.at === 'string' && event.at.length <= 40
    && Number.isFinite(Date.parse(event.at));
}

const STATUS_TEXT: Record<StreamStatus, string> = {
  connecting: '连接中…',
  live: '实时',
};

export default function LiveUpdateStream() {
  const [events, setEvents] = useState<LiveUpdateEvent[]>([]);
  const [status, setStatus] = useState<StreamStatus>('connecting');

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;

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

    const poll = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/stream?once=1`, {
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) throw new Error(`stream ${res.status}`);
        const data = JSON.parse(await res.text()) as { events?: unknown };
        if (cancelled) return;
        merge(Array.isArray(data?.events) ? data.events : []);
        setStatus('live');
      } catch {
        if (!cancelled) setStatus('connecting');
      }
    };

    // 周期轮询；到期时页面在后台就跳过本次（快照 60s 边缘缓存 + 下轮照常补拉，
    // 后台标签页不产生任何请求）
    const schedule = () => {
      timer = window.setTimeout(() => {
        if (document.visibilityState === 'visible') void poll();
        schedule();
      }, POLL_INTERVAL_MS);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void poll();
    };

    void poll();
    schedule();
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return (
    <section className="live-stream reveal" aria-label="实时版本更新流">
      <div className="live-stream-head">
        <span className={`live-dot live-dot-${status}`} aria-hidden="true" />
        <span className="live-title">实时更新流</span>
        <span className="live-status">{STATUS_TEXT[status]}</span>
      </div>
      {events.length === 0 ? (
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
