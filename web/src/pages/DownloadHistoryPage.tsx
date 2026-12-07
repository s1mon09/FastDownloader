import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import {
  clearDownloadHistory,
  getDownloadHistory,
  type DownloadRecord,
} from '../downloads';
import { formatRelativeTime } from '../recent';
import { softwareIconUrl } from '../softwareIcons';
import { CATEGORY_LABELS } from '../types';
import { categoryTheme } from '../utils';

const PLATFORM_LABELS: Record<string, string> = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
};

const DAY_MS = 86_400_000;

function dayKey(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function dayLabel(timestamp: number, now: number): string {
  const target = new Date(timestamp);
  const today = new Date(now);
  const targetStart = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const days = Math.round((todayStart - targetStart) / DAY_MS);
  if (days === 0) return '今天';
  if (days === 1) return '昨天';
  return target.getFullYear() === today.getFullYear()
    ? `${target.getMonth() + 1}月${target.getDate()}日`
    : `${target.getFullYear()}年${target.getMonth() + 1}月${target.getDate()}日`;
}

function fullTimestamp(timestamp: number): string {
  return new Date(timestamp).toLocaleString('zh-CN', { hour12: false });
}

function HistoryAppIcon({ id, name, color }: { id: string; name: string; color: string }) {
  const iconUrl = softwareIconUrl(id);
  const [failed, setFailed] = useState(false);
  return (
    <span
      className="history-item-icon"
      style={{ '--cat-color': color } as CSSProperties}
      aria-hidden="true"
    >
      {iconUrl && !failed ? (
        <img
          src={iconUrl}
          alt=""
          width={24}
          height={24}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <span>{name.trim().slice(0, 1).toUpperCase() || '?'}</span>
      )}
    </span>
  );
}

export default function DownloadHistoryPage() {
  const [records, setRecords] = useState<DownloadRecord[]>([]);
  const [query, setQuery] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const refresh = () => setRecords(getDownloadHistory());

  useEffect(() => {
    refresh();
    const onChange = () => refresh();
    window.addEventListener('downloads-change', onChange);
    return () => window.removeEventListener('downloads-change', onChange);
  }, []);

  useEffect(() => {
    document.title = '历史下载 · MIRROR_STATION';
    return () => {
      document.title = '镜像下载加速平台 | 国内镜像一键加速下载';
    };
  }, []);

  const filteredRecords = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return records;
    return records.filter((item) =>
      [
        item.name,
        item.id,
        item.version,
        item.platform,
        PLATFORM_LABELS[item.platform] ?? item.platform,
        item.source,
        CATEGORY_LABELS[item.category] ?? item.category,
      ].some((value) => value.toLowerCase().includes(keyword)),
    );
  }, [query, records]);

  const groupedRecords = useMemo(() => {
    const now = Date.now();
    const groups = new Map<string, { label: string; items: DownloadRecord[] }>();
    for (const item of filteredRecords) {
      const key = dayKey(item.downloadedAt);
      const group = groups.get(key);
      if (group) {
        group.items.push(item);
      } else {
        groups.set(key, { label: dayLabel(item.downloadedAt, now), items: [item] });
      }
    }
    return [...groups.entries()].map(([key, group]) => ({ key, ...group }));
  }, [filteredRecords]);

  const uniqueCount = useMemo(
    () => new Set(records.map((item) => item.id)).size,
    [records],
  );

  const handleClear = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    clearDownloadHistory();
    setConfirmClear(false);
  };

  return (
    <div className="download-history-page">
      <header className="page-head download-history-head">
        <span className="page-eyebrow">LOCAL ACTIVITY</span>
        <div className="download-history-heading">
          <h1 className="page-title">历史<span className="accent">下载</span></h1>
          <span className="download-history-badge">仅保存在本机</span>
        </div>
        <p className="page-sub">
          这里记录你点击过的下载，不代表浏览器已完成文件保存；本站无法确认下载是否成功。记录只保存在当前浏览器，不会上传到服务器。
        </p>
      </header>

      <section className="history-toolbar" aria-label="历史下载工具栏">
        <div className="history-summary">
          <strong>{records.length}</strong>
          <span className="history-summary-copy">
            <span>条下载发起记录</span>
            <small>{uniqueCount} 个软件</small>
          </span>
        </div>
        <label className="history-search">
          <span className="sr-only">搜索历史下载</span>
          <span className="history-search-icon" aria-hidden="true">⌕</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索软件、版本、平台或来源"
            type="search"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="清除搜索">×</button>
          )}
        </label>
        {records.length > 0 && (
          <button
            type="button"
            className={`history-clear-btn${confirmClear ? ' is-confirming' : ''}`}
            onClick={handleClear}
            onBlur={() => setConfirmClear(false)}
          >
            {confirmClear ? '再次点击确认清空' : '清空历史'}
          </button>
        )}
      </section>

      {query && records.length > 0 && (
        <p className="history-filter-note" role="status">
          找到 <strong>{filteredRecords.length}</strong> 条匹配记录
        </p>
      )}

      {records.length === 0 ? (
        <section className="history-empty state">
          <div className="empty-mark" aria-hidden="true">↓</div>
          <h2>还没有下载发起记录</h2>
          <p>从软件目录选择软件并点击下载后，会在这里留下本机记录。</p>
          <Link to="/" className="btn btn-cyan">浏览软件目录</Link>
        </section>
      ) : filteredRecords.length === 0 ? (
        <section className="history-empty state">
          <div className="empty-mark" aria-hidden="true">⌕</div>
          <h2>没有匹配记录</h2>
          <p>换一个软件名称、版本号、平台或来源关键词试试。</p>
          <button type="button" className="btn btn-cyan" onClick={() => setQuery('')}>显示全部</button>
        </section>
      ) : (
        <section className="history-list" aria-label="历史下载记录">
          {groupedRecords.map((group) => (
            <section className="history-group" key={group.key} aria-label={group.label}>
              <h2 className="history-group-title">{group.label}</h2>
              {group.items.map((item) => {
                const platformLabel = PLATFORM_LABELS[item.platform] ?? item.platform;
                const theme = categoryTheme(item.category);
                const detailTo = `/software/${encodeURIComponent(item.id)}`;
                const downloadTo = `${detailTo}?${new URLSearchParams({
                  version: item.version,
                  platform: item.platform,
                }).toString()}`;
                return (
                  <article className="history-item" key={`${item.id}-${item.platform}`}>
                    <HistoryAppIcon id={item.id} name={item.name} color={theme.color} />
                    <div className="history-item-main">
                      <div className="history-item-title-row">
                        <h3>{item.name}</h3>
                        <span className="history-version">v{item.version}</span>
                      </div>
                      <div className="history-item-meta">
                        <span className={`history-platform history-platform-${item.platform}`}>
                          {platformLabel}
                        </span>
                        <span
                          className="history-status"
                          title="记录在点击下载链接时创建；本站无法确认浏览器是否完成保存。"
                        >
                          已发起 · 未确认完成
                        </span>
                        <span className="history-source">{item.source}</span>
                        <time
                          dateTime={new Date(item.downloadedAt).toISOString()}
                          title={fullTimestamp(item.downloadedAt)}
                        >
                          {formatRelativeTime(item.downloadedAt)}
                        </time>
                      </div>
                    </div>
                    <div className="history-item-actions">
                      <Link
                        className="history-detail-btn"
                        to={detailTo}
                        aria-label={`查看 ${item.name} 详情`}
                      >
                        详情
                      </Link>
                      <Link
                        className="history-open-btn"
                        to={downloadTo}
                        aria-label={`再次尝试下载 v${item.version}（${item.name}）`}
                        title={`再次尝试下载 ${item.name} v${item.version}（${platformLabel}）`}
                      >
                        再次尝试 <span aria-hidden="true">→</span>
                      </Link>
                    </div>
                  </article>
                );
              })}
            </section>
          ))}
        </section>
      )}
    </div>
  );
}
