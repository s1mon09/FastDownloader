import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  clearDownloadHistory,
  getDownloadHistory,
  type DownloadRecord,
} from '../downloads';
import { formatRelativeTime } from '../recent';

const PLATFORM_LABELS: Record<string, string> = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
};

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
      [item.name, item.id, item.version, item.platform, item.source]
        .some((value) => value.toLowerCase().includes(keyword)),
    );
  }, [query, records]);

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
        <h1 className="page-title">历史<span className="accent">下载</span></h1>
        <p className="page-sub">找回最近下载过的软件；记录只保存在当前浏览器，不会上传到服务器。</p>
      </header>

      <section className="history-toolbar" aria-label="历史下载工具栏">
        <div className="history-summary">
          <strong>{records.length}</strong>
          <span>条本机记录</span>
        </div>
        <label className="history-search">
          <span className="sr-only">搜索历史下载</span>
          <span aria-hidden="true">⌕</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索软件、版本或平台"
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

      {records.length === 0 ? (
        <section className="history-empty state">
          <div className="empty-mark" aria-hidden="true">↓</div>
          <h2>还没有下载记录</h2>
          <p>从软件目录选择一个安装包，下载后会自动出现在这里。</p>
          <Link to="/" className="btn btn-cyan">浏览软件目录</Link>
        </section>
      ) : filteredRecords.length === 0 ? (
        <section className="history-empty state">
          <div className="empty-mark" aria-hidden="true">⌕</div>
          <h2>没有匹配记录</h2>
          <p>换一个软件名称、版本号或平台关键词试试。</p>
          <button type="button" className="btn btn-cyan" onClick={() => setQuery('')}>显示全部</button>
        </section>
      ) : (
        <section className="history-list" aria-label="历史下载记录">
          {filteredRecords.map((item) => (
            <article className="history-item" key={`${item.id}-${item.platform}`}>
              <div className="history-item-main">
                <div className="history-item-title-row">
                  <h2>{item.name}</h2>
                  <span className="history-version">v{item.version}</span>
                </div>
                <div className="history-item-meta">
                  <span>{PLATFORM_LABELS[item.platform] ?? item.platform}</span>
                  <span>{item.source}</span>
                  <time dateTime={new Date(item.downloadedAt).toISOString()}>{formatRelativeTime(item.downloadedAt)}</time>
                </div>
              </div>
              <Link
                className="history-open-btn"
                to={`/software/${encodeURIComponent(item.id)}?${new URLSearchParams({
                  version: item.version,
                  platform: item.platform,
                }).toString()}`}
                title={`重新下载 ${item.name} v${item.version}（${PLATFORM_LABELS[item.platform] ?? item.platform}）`}
              >
                重新下载 v{item.version} <span aria-hidden="true">→</span>
              </Link>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
