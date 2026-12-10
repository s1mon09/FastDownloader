import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { getMirrorTargets, getMirrorHealth, getFailureReports, getSyncStatus, testMirrorLatency, ApiError } from '../api';
import type { MirrorTarget, MirrorHealthSummary, FailureReportEntry, SyncStatusResponse } from '../api';
import { formatReleaseDate } from '../utils';
import CopyButton from '../components/CopyButton';
import CodeText from '../components/CodeText';
import { buildEcosystems, groupEntriesByUrl, sortStationsByLatency } from '../mirrorEcosystems';
import type { Station } from '../mirrorEcosystems';

/* ---------- 镜像清单 sessionStorage 缓存 ---------- */

const TARGETS_CACHE_KEY = 'ms_mirror_targets_cache';
const TARGETS_CACHE_TTL = 30 * 60 * 1000; // 30 分钟

/**
 * 用户是否已同意自动测速。
 *
 * 测速是向各镜像站发起的跨域探测请求，浏览器会在控制台为每条探测留下
 * `net::ERR_ABORTED` 记录（即便探测成功，这是 Chromium 对跨域请求的固有行为，
 * 网页侧无法消除）。为避免「首次进入就把控制台刷满」，默认不自动测速；
 * 用户点击过一次「开始测速」后记住选择，之后访问自动测速。
 */
const AUTOTEST_KEY = 'ms_status_autotest';

function readAutoTestPref(): boolean {
  try {
    return localStorage.getItem(AUTOTEST_KEY) === '1';
  } catch {
    return false;
  }
}

function writeAutoTestPref() {
  try {
    localStorage.setItem(AUTOTEST_KEY, '1');
  } catch {
    /* ignore */
  }
}

function readCachedTargets(): MirrorTarget[] | null {
  try {
    const raw = sessionStorage.getItem(TARGETS_CACHE_KEY);
    if (!raw) return null;
    const { ts, data } = JSON.parse(raw);
    if (Date.now() - ts > TARGETS_CACHE_TTL) return null;
    return data as MirrorTarget[];
  } catch {
    return null;
  }
}

function writeCachedTargets(data: MirrorTarget[]) {
  try {
    sessionStorage.setItem(TARGETS_CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    /* ignore */
  }
}

/** 单条镜像的测速状态：未测 | 测速中 | 延迟毫秒数（-1 表示超时/不可达） */
type LatencyState = 'idle' | 'testing' | number;

/** 测速并发上限，避免一次性发起过多跨域请求被镜像站限流 */
const PROBE_CONCURRENCY = 6;

/** 将 144 个十分钟采样压缩为最多 48 根柱，保留 24 小时趋势且适合手机屏幕。 */
function compressSamples(samples: MirrorHealthSummary['samples'], max = 48) {
  if (samples.length <= max) return samples;
  const size = Math.ceil(samples.length / max);
  return Array.from({ length: Math.ceil(samples.length / size) }, (_, index) => {
    const bucket = samples.slice(index * size, (index + 1) * size);
    const ok = bucket.every((sample) => sample.ok);
    const latencies = bucket.filter((sample) => sample.ok && sample.latency > 0).map((sample) => sample.latency);
    return {
      ...bucket[bucket.length - 1],
      ok,
      latency: latencies.length > 0 ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length) : 0,
      t: bucket[0].t,
    };
  });
}

/** 按延迟返回颜色 */
function latencyColor(state: LatencyState): string {
  if (state === 'idle' || state === 'testing') return 'var(--text-faint)';
  if (state === -1) return 'var(--neon-pink)';
  if (state < 150) return 'var(--neon-green)';
  if (state < 400) return 'var(--neon-cyan)';
  if (state < 900) return 'var(--neon-yellow)';
  // 900ms 以上是「慢」而不是「坏」：用警示色，粉色留给真正超时的站点
  return 'var(--warning)';
}

/** 测速状态文案 */
function latencyText(state: LatencyState): string {
  if (state === 'idle') return '待测';
  if (state === 'testing') return '测速中...';
  if (state === -1) return '超时';
  return `${state}ms`;
}

/**
 * 延迟信号格（1–4 格）：比纯数字更快扫读。
 * 4 格 <150ms、3 格 <400ms、2 格 <900ms、1 格更慢，超时与待测为 0 格。
 */
function latencyBars(state: LatencyState): number {
  if (typeof state !== 'number' || state <= 0) return 0;
  if (state < 150) return 4;
  if (state < 400) return 3;
  if (state < 900) return 2;
  return 1;
}

/**
 * 镜像可用性看板 /status
 *
 * 汇总所有可测镜像源，并「从你当前网络」逐一测速（HEAD 探测），
 * 直观展示每个镜像是否可达、响应多快，帮你挑出最快的源。
 *
 * 为什么在浏览器侧测速：延迟取决于「你 ↔ 镜像」之间的网络，后端出口
 * （Cloudflare）到国内镜像常被限流或不可达，服务端结果无法代表你的真实体验。
 */
export default function MirrorStatusPage() {
  const [targets, setTargets] = useState<MirrorTarget[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [latencies, setLatencies] = useState<Record<string, LatencyState>>({});
  const [testingAll, setTestingAll] = useState(false);
  const [autoTest, setAutoTest] = useState(readAutoTestPref);
  const [lastTestedAt, setLastTestedAt] = useState<number | null>(null);
  // 用户提交的下载失效反馈及处理进度（数据来自 GET /api/report）
  const [reports, setReports] = useState<FailureReportEntry[]>([]);
  // 同步与链接健康度（数据来自 GET /api/sync），让普通用户也能看到数据新鲜度与可疑链接
  const [syncStatus, setSyncStatus] = useState<SyncStatusResponse | null>(null);
  const [mirrorHistory, setMirrorHistory] = useState<MirrorHealthSummary[]>([]);
  const [mirrorHistoryUpdatedAt, setMirrorHistoryUpdatedAt] = useState<string | null>(null);
  const abortRef = useRef(false);

  // SEO：动态 title 和 meta description
  useEffect(() => {
    const prevTitle = document.title;
    const descMeta = document.querySelector('meta[name="description"]');
    const prevDesc = descMeta?.getAttribute('content') ?? '';
    document.title = '镜像状态看板 · 国内镜像源可用性与延迟 | MIRROR_STATION';
    if (descMeta) {
      descMeta.setAttribute(
        'content',
        '从你的网络实时检测 pip / npm / cargo / apt / brew 等包管理器国内镜像源（华为云、清华 TUNA、阿里云、南京大学）的可用性与响应延迟，一键查看最快镜像。',
      );
    }
    return () => {
      document.title = prevTitle;
      if (descMeta) descMeta.setAttribute('content', prevDesc);
    };
  }, []);

  // 加载镜像清单（优先读缓存，后台静默刷新）
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    const cached = readCachedTargets();
    if (cached && cached.length > 0) {
      setTargets(cached);
      setLoading(false);
    }
    getMirrorTargets()
      .then((data) => {
        if (cancelled) return;
        setTargets(data);
        writeCachedTargets(data);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        if (!cached) setLoadError(e instanceof ApiError ? e.message : '加载镜像清单失败');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 服务端历史与浏览器实时测速分开加载：前者反映 Cloudflare 出口，后者反映用户本地网络。
  useEffect(() => {
    let cancelled = false;
    getMirrorHealth()
      .then((response) => {
        if (cancelled) return;
        setMirrorHistory(response.data);
        setMirrorHistoryUpdatedAt(response.updatedAt);
      })
      .catch(() => {
        // 首次部署尚未产生快照时隐藏历史区，不影响浏览器实时测速。
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 加载失效反馈处理进度：失败静默，不影响测速主功能
  useEffect(() => {
    let cancelled = false;
    getFailureReports()
      .then((r) => {
        if (!cancelled) setReports(Array.isArray(r.data) ? r.data : []);
      })
      .catch(() => {
        /* 状态页测速不依赖该数据，忽略加载失败 */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 加载同步与链接健康度：失败静默，仅隐藏该区块
  useEffect(() => {
    let cancelled = false;
    getSyncStatus()
      .then((s) => {
        if (!cancelled) setSyncStatus(s);
      })
      .catch(() => {
        /* 同步健康度不可用时隐藏区块，不影响测速 */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /** id → 软件名称，用于把同步异常条目翻译成可读名称 */
  const syncNameById = useMemo(
    () => new Map((syncStatus?.items ?? []).map((i) => [i.id, i.name])),
    [syncStatus],
  );

  /** 持续失效条目与最近一批可疑链接 */
  const syncIssues = useMemo(
    () => ({
      failures: syncStatus?.persistentFailures ?? [],
      warnings: syncStatus?.health?.lastBatchWarnings ?? [],
    }),
    [syncStatus],
  );

  /** 无机器可读版本源、需要维护者手动适配的条目 */
  const staticItems = useMemo(
    () => (syncStatus?.items ?? []).filter((item) => item.syncType === 'static'),
    [syncStatus],
  );

  /** 最近反馈记录（按时间倒序，最多展示 8 条）与处理状态计数 */
  const reportSummary = useMemo(() => {
    const sorted = [...reports].sort(
      (a, b) => (Date.parse(b.lastReported) || 0) - (Date.parse(a.lastReported) || 0),
    );
    return {
      recent: sorted.slice(0, 8),
      recovered: sorted.filter((r) => !r.active).length,
      pending: sorted.filter((r) => r.active && r.unavailable).length,
    };
  }, [reports]);

  /** 全部去重后的镜像 URL */
  const allUrls = useMemo(() => {
    const set = new Set<string>();
    for (const g of targets) for (const m of g.mirrors) set.add(m.url);
    return [...set];
  }, [targets]);

  /** 生态 → 站点 两层结构：二十多个包管理器折叠成 8 个生态、十几个站点 */
  const ecosystems = useMemo(() => buildEcosystems(targets), [targets]);

  /**
   * origin → 代表探测 URL（同源镜像只探测一次）。
   *
   * 同一镜像站的多个仓库路径（如 TUNA 的 pip / npm / cargo / apt）位于同一主机，
   * 网络往返延迟几乎相同。若逐个探测，60+ 个 URL 会发起 60+ 次请求，既慢，
   * 又会在超时中止时于控制台刷出大量 net::ERR_ABORTED。按 origin 去重后，
   * 每个镜像站只探测一次，结果映射回该站下所有 URL。
   */
  const probeByOrigin = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of allUrls) {
      let origin: string;
      try {
        origin = new URL(u).origin;
      } catch {
        origin = u;
      }
      if (!map.has(origin)) map.set(origin, u);
    }
    return map;
  }, [allUrls]);

  /** 站点的测速状态：结果按 origin 存储，同站点的多条配置共用一次探测 */
  const stateOfStation = useCallback(
    (station: Station): LatencyState => latencies[probeByOrigin.get(station.origin) ?? station.origin] ?? 'idle',
    [latencies, probeByOrigin],
  );

  /** 去重后的实际探测目标：每个 origin 一个代表 URL */
  const probeTargets = useMemo(() => [...probeByOrigin.values()], [probeByOrigin]);

  /** 单条镜像测速 */
  const testOne = useCallback(async (url: string) => {
    setLatencies((prev) => ({ ...prev, [url]: 'testing' }));
    const latency = await testMirrorLatency(url);
    if (abortRef.current) return;
    setLatencies((prev) => ({ ...prev, [url]: latency }));
    return latency;
  }, []);

  /** 全部测速（带并发上限，避免被镜像站限流；按 origin 去重，每个镜像站只测一次） */
  const testAll = useCallback(async () => {
    if (probeTargets.length === 0 || testingAll) return;
    abortRef.current = false;
    setTestingAll(true);
    setLatencies(() => {
      const next: Record<string, LatencyState> = {};
      for (const u of probeTargets) next[u] = 'testing';
      return next;
    });

    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < probeTargets.length) {
        const url = probeTargets[cursor++];
        if (abortRef.current) return;
        await testOne(url);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(PROBE_CONCURRENCY, probeTargets.length) }, () => worker()),
    );

    if (!abortRef.current) {
      setTestingAll(false);
      setLastTestedAt(Date.now());
    }
  }, [probeTargets, testingAll, testOne]);

  // 用户点击「开始测速」：记住选择，之后访问自动测速
  const autoTestedRef = useRef(false);
  const runAllManual = useCallback(() => {
    autoTestedRef.current = true;
    setAutoTest(true);
    writeAutoTestPref();
    void testAll();
  }, [testAll]);

  // 仅在用户已同意（至少点击过一次测速）时自动测速，避免首次进入即刷满控制台
  useEffect(() => {
    if (!autoTestedRef.current && autoTest && probeTargets.length > 0) {
      autoTestedRef.current = true;
      void testAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoTest, probeTargets.length]);

  // 组件卸载时中止状态写入
  useEffect(() => {
    return () => {
      abortRef.current = true;
    };
  }, []);

  /** 汇总统计：按站点（origin）计数——同一站点的多条配置只算一次 */
  const summary = useMemo(() => {
    const nameByOrigin = new Map<string, string>();
    for (const group of ecosystems) {
      for (const station of group.stations) {
        if (!nameByOrigin.has(station.origin)) nameByOrigin.set(station.origin, station.name);
      }
    }
    let ok = 0;
    let fail = 0;
    let sum = 0;
    let fastest: { origin: string; name: string; latency: number } | null = null;
    for (const [origin, probeUrl] of probeByOrigin) {
      const state = latencies[probeUrl];
      if (state == null || state === 'idle' || state === 'testing') continue;
      if (state === -1) {
        fail++;
      } else {
        ok++;
        sum += state;
        if (!fastest || state < fastest.latency) {
          fastest = { origin, name: nameByOrigin.get(origin) ?? origin, latency: state };
        }
      }
    }
    return {
      total: probeByOrigin.size,
      ok,
      fail,
      tested: ok + fail,
      avg: ok > 0 ? Math.round(sum / ok) : null,
      fastest,
    };
  }, [ecosystems, latencies, probeByOrigin]);

  /** 是否已产生过测速结果（用于区分按钮文案：开始测速 / 全部测速） */
  const hasResult = useMemo(
    () => Object.values(latencies).some((v) => typeof v === 'number'),
    [latencies],
  );

  /** 生态视图：测过速之后，每个生态内按延迟重排（快 → 慢 → 超时） */
  const ecosystemView = useMemo(() => {
    if (summary.tested === 0) return ecosystems;
    return ecosystems.map((group) => ({
      ...group,
      stations: sortStationsByLatency(group.stations, stateOfStation),
    }));
  }, [ecosystems, summary.tested, stateOfStation]);

  return (
    <>
      <div className="page-head reveal">
        <h1 className="page-title">镜像可用性看板</h1>
        <p className="page-sub">
          按生态归类、同一镜像站只列一次；点开站点可看各包管理器的配置地址。测速从你的网络实测，
          <b>绿色又快又稳</b>，红色当前不可达 —— 首次请点「开始测速」，之后访问会自动测速。
        </p>
      </div>

      {loadError ? (
        <div className="state error reveal">
          <div className="empty-mark">[!]</div>
          <h3>加载失败</h3>
          <p>{loadError}</p>
        </div>
      ) : loading && targets.length === 0 ? (
        // 撑满视口：否则加载期页脚会落在首屏内，数据到达后被推出视口，
        // 记一次约 0.4 的布局位移
        <div className="state state-fill">
          <div className="scanner" />
          <h3>正在加载镜像清单</h3>
          <p>正在获取可测镜像列表...</p>
        </div>
      ) : (
        <>
          {/* 工具栏 + 汇总：一个总数、一条可用率分布条、两个关键指标 */}
          <div className="status-toolbar reveal">
            <div className="status-overview">
              <div className="status-score">
                <span className="status-score-v">
                  {summary.tested > 0 ? `${summary.ok}/${summary.tested}` : summary.total}
                </span>
                <span className="status-score-k">
                  {summary.tested > 0
                    ? `个站点可用${summary.fail > 0 ? ` · ${summary.fail} 个超时` : ''}`
                    : `个站点 · ${allUrls.length} 条配置`}
                </span>
              </div>
              {summary.tested > 0 ? (
                <div
                  className="status-meter"
                  role="img"
                  aria-label={`共 ${summary.total} 个站点，可用 ${summary.ok}，超时 ${summary.fail}，待测 ${summary.total - summary.tested}`}
                >
                  {summary.ok > 0 && <i className="status-meter-seg ok" style={{ flexGrow: summary.ok }} />}
                  {summary.fail > 0 && <i className="status-meter-seg fail" style={{ flexGrow: summary.fail }} />}
                  {summary.total - summary.tested > 0 && (
                    <i className="status-meter-seg idle" style={{ flexGrow: summary.total - summary.tested }} />
                  )}
                </div>
              ) : (
                <p className="status-hint">实测每个站点到你这里的延迟，结果按快慢分档</p>
              )}
              {summary.tested > 0 && (
                <div className="status-facts">
                  <span>
                    <b>{summary.avg == null ? '—' : `${summary.avg}ms`}</b>
                    <em>平均延迟</em>
                  </span>
                  <span>
                    <b>{summary.fastest ? `${summary.fastest.latency}ms` : '—'}</b>
                    <em>{summary.fastest ? `最快 ${summary.fastest.name}` : '最快站点'}</em>
                  </span>
                </div>
              )}
            </div>
            <button
              className="test-all-btn"
              onClick={runAllManual}
              disabled={testingAll || allUrls.length === 0}
              title="重新测量所有站点的延迟"
            >
              {testingAll ? '测速中…' : hasResult ? '重新测速' : '开始测速'}
            </button>
          </div>

          {lastTestedAt && (
            <div className="status-timestamp">
              最后测速：{new Date(lastTestedAt).toLocaleTimeString('zh-CN')}
            </div>
          )}

          {/* 按生态归类；同一生态内按站点（origin）去重。
              同一批镜像站常常同时提供 npm / yarn / pnpm / bun，逐个包管理器铺卡片
              会把十几个站点重复列成二十多张卡片，用户还得逐张找自己在用的那个。 */}
          {ecosystemView.length === 0 ? (
            <div className="state reveal">
              <div className="empty-mark">[ ]</div>
              <h3>暂无可测镜像</h3>
              <p>镜像清单为空或暂时没有可用的包管理器来源，请稍后刷新重试。</p>
            </div>
          ) : (
            <div className="eco-list">
              {ecosystemView.map((eco) => {
                let ecoOk = 0;
                for (const station of eco.stations) {
                  const state = stateOfStation(station);
                  if (typeof state === 'number' && state > 0) ecoOk++;
                }
                return (
                  <section className="eco reveal" key={eco.id}>
                    <header className="eco-head">
                      <h2 className="eco-name">{eco.name}</h2>
                      <span className="eco-hint">{eco.hint}</span>
                      <span className="eco-stat">
                        {summary.tested > 0
                          ? `${ecoOk}/${eco.stations.length} 个站可用`
                          : `${eco.stations.length} 个站 · ${eco.managerCount} 个包管理器`}
                      </span>
                    </header>
                    <div className="eco-stations">
                      {eco.stations.map((station) => {
                        const state = stateOfStation(station);
                        const isTesting = state === 'testing';
                        const isOk = typeof state === 'number' && state > 0;
                        const isFail = state === -1;
                        const managers = [...new Set(station.entries.map((entry) => entry.manager))];
                        return (
                          <details className="station" key={station.origin}>
                            {/* 摘要行只保留「哪一站、管哪些生态、多快」；
                                具体地址与复制按钮收进展开体，列表因此能一屏扫完 */}
                            <summary className="station-summary">
                              <span className="station-dot" data-ok={isOk ? 'true' : 'false'} data-fail={isFail ? 'true' : 'false'} />
                              <span className="station-name">{station.name}</span>
                              <span className="station-tags">
                                {managers.map((manager) => (
                                  <i key={manager}>{manager}</i>
                                ))}
                              </span>
                              <span className="station-lat" style={{ color: latencyColor(state) }}>
                                <span className="lat-signal" aria-hidden="true">
                                  {[1, 2, 3, 4].map((n) => (
                                    <i key={n} className={n <= latencyBars(state) ? 'on' : undefined} />
                                  ))}
                                </span>
                                {latencyText(state)}
                              </span>
                              <button
                                type="button"
                                className="station-test"
                                onClick={(event) => {
                                  // summary 的点击会开合展开体，测速按钮要吃掉这次事件
                                  event.preventDefault();
                                  event.stopPropagation();
                                  void testOne(probeByOrigin.get(station.origin) ?? station.origin);
                                }}
                                disabled={isTesting}
                                title={`测一测 ${station.name} 的延迟`}
                              >
                                {isTesting ? '…' : '测速'}
                              </button>
                            </summary>
                            <div className="station-body">
                              {groupEntriesByUrl(station.entries).map((entry) => (
                                <div className="station-entry" key={entry.url}>
                                  <span className="station-entry-mgr">
                                    {entry.managers.map((manager) => (
                                      <i key={manager}>{manager}</i>
                                    ))}
                                  </span>
                                  <CodeText className="station-entry-url" text={entry.url} />
                                  <CopyButton
                                    text={entry.url}
                                    label="复制"
                                    copiedLabel="已复制"
                                    className="station-copy"
                                    showToast={false}
                                  />
                                </div>
                              ))}
                              {station.provider && <p className="station-provider">运营方：{station.provider}</p>}
                            </div>
                          </details>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {/* 次要诊断（历史 / 反馈 / 同步）默认折叠，首屏只保留测速与镜像列表 */}
          <details className="status-more reveal">
            <summary>
              <span className="status-more-summary-main">
                <span className="status-more-title">更多诊断</span>
                <span className="status-more-sub">24 小时历史 · 失效反馈 · 目录同步健康</span>
              </span>
              <span className="status-more-toggle" aria-hidden="true" />
            </summary>
            <div className="status-more-body">
              {mirrorHistory.length > 0 ? (
                <section className="mirror-history-panel" aria-label="镜像 24 小时历史状态">
                  <div className="mirror-history-head">
                    <div>
                      <h2 className="mirror-history-title">24 小时服务端历史</h2>
                      <p className="mirror-history-sub">
                        每 10 分钟采样一次；最后更新 {mirrorHistoryUpdatedAt ? new Date(mirrorHistoryUpdatedAt).toLocaleString('zh-CN') : '未知'}。
                      </p>
                    </div>
                    <span className="mirror-history-legend"><i className="history-legend-ok" />可用 <i className="history-legend-fail" />失败</span>
                  </div>
                  <div className="mirror-history-list">
                    {mirrorHistory.map((item) => (
                      <div className="mirror-history-row" key={item.id}>
                        <div className="mirror-history-meta">
                          <span className="mirror-history-name">{item.name}</span>
                          <span className="mirror-history-stats">
                            {item.availability == null ? '暂无样本' : `${item.availability}% 可用`}
                            {item.averageLatency != null ? ` · 平均 ${item.averageLatency}ms` : ''}
                            {item.p95Latency != null ? ` · P95 ${item.p95Latency}ms` : ''}
                            {item.consecutiveFailures > 0 ? ` · 连续失败 ${item.consecutiveFailures}` : ''}
                          </span>
                        </div>
                        <div className="mirror-history-bars" aria-label={`${item.name} 最近 24 小时状态`}>
                          {compressSamples(item.samples).map((sample, index) => (
                            <span
                              className={`mirror-history-bar ${sample.ok ? 'ok' : 'fail'}`}
                              key={`${sample.t}-${index}`}
                              style={{ height: sample.ok ? `${Math.min(100, Math.max(20, sample.latency / 10))}%` : '24%' }}
                              title={`${new Date(sample.t).toLocaleString('zh-CN')} · ${sample.ok ? `${sample.latency}ms` : '失败'}`}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ) : (
                <p className="status-more-empty">服务端历史尚未积累足够采样，实时测速不受影响。</p>
              )}

              {/* 失效反馈处理进度：公示已确认不可用、观察中与已恢复的条目 */}
              {reportSummary.recent.length > 0 ? (
                <section className="status-reports">
                  <div className="status-group-head">
                    <span className="status-group-name">失效反馈处理进度</span>
                    <span className="status-group-count">
                      已恢复 {reportSummary.recovered} · 待处理 {reportSummary.pending}
                    </span>
                  </div>
                  <div className="status-rows">
                    {reportSummary.recent.map((r) => {
                      const state = !r.active ? 'recovered' : r.unavailable ? 'down' : 'watch';
                      return (
                        <Link
                          key={r.id}
                          to={`/software/${encodeURIComponent(r.id)}`}
                          className="status-report-row"
                        >
                          <span className={`status-report-dot ${state}`} aria-hidden="true" />
                          <span className="status-report-main">
                            <span className="status-report-name">{r.name}</span>
                            <span className="status-report-meta">
                              {r.count} 人反馈
                              {r.lastReported
                                ? ` · 最近 ${formatReleaseDate(r.lastReported, true) ?? r.lastReported}`
                                : ''}
                            </span>
                          </span>
                          <span className={`status-report-state ${state}`}>
                            {state === 'recovered' ? '已恢复' : state === 'down' ? '已确认不可用' : '观察中'}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                  <div className="status-reports-note">
                    上报仅在有效期内参与判定；镜像恢复后会自动解除「暂不可用」，无需等待软件发新版。
                  </div>
                </section>
              ) : (
                <p className="status-more-empty">当前没有处于有效期内的用户失效反馈。</p>
              )}

          {/* 同步与链接健康：向用户公开数据新鲜度、可疑链接与持续失效条目 */}
          {syncStatus && (
            <section className="status-reports">
              <div className="status-group-head">
                <span className="status-group-name">同步与链接健康</span>
                <span className="status-group-count">
                  {syncStatus.stale
                    ? '定时同步可能停滞'
                    : syncStatus.health
                      ? `最近同步 ${formatReleaseDate(syncStatus.health.lastBatchAt, true) ?? syncStatus.health.lastBatchAt}`
                      : '尚无同步记录'}
                </span>
              </div>
              {syncStatus.health && (
                <div className="status-reports-note">
                  最近一批成功 {syncStatus.health.lastBatchSuccess} · 失败 {syncStatus.health.lastBatchFailed}
                  {` · 已同步 ${syncStatus.synced}/${syncStatus.autoSyncable}`}
                  {syncStatus.health.lastCycleCompletedAt
                    ? ` · 上一整轮完成于 ${formatReleaseDate(syncStatus.health.lastCycleCompletedAt, true) ?? syncStatus.health.lastCycleCompletedAt}`
                    : ''}
                </div>
              )}
              {syncStatus.retries.length > 0 && (
                <details className="status-retry-details">
                  <summary className="status-reports-note status-retry-note">
                    {syncStatus.retries.length} 个条目已进入自动重试队列；最近一次失败不会立即判定为永久失效。
                    <span className="status-retry-toggle" aria-hidden="true" />
                  </summary>
                  <div className="status-retry-list">
                    {syncStatus.retries.slice(0, 8).map((retry) => (
                      <Link
                        key={`sync-retry-${retry.id}`}
                        to={`/software/${encodeURIComponent(retry.id)}`}
                        className="status-report-row"
                      >
                        <span className="status-report-dot pending" aria-hidden="true" />
                        <span className="status-report-main">
                          <span className="status-report-name">{retry.name}</span>
                          <span className="status-report-meta">
                            第 {retry.attempt} 次尝试 · 下次 {formatReleaseDate(retry.nextRetryAt, true) ?? retry.nextRetryAt} · {retry.lastError}
                          </span>
                        </span>
                        <span className="status-report-state pending">自动重试</span>
                      </Link>
                    ))}
                  </div>
                </details>
              )}
              {staticItems.length > 0 && (
                <details className="status-retry-details">
                  <summary className="status-reports-note status-retry-note">
                    {staticItems.length} 个条目暂无机器可读版本源，由维护者手动适配版本。
                    <span className="status-retry-toggle" aria-hidden="true" />
                  </summary>
                  <div className="status-retry-list">
                    <div className="status-reports-note">
                      这些软件暂无机器可读版本源，需要维护者手动更新。
                      <a
                        className="request-software-link"
                        href={`https://github.com/s1mon09/FastDownloader/issues/new?template=software-request.yml&title=${encodeURIComponent('[适配] 补充自动更新源')}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        申请适配 →
                      </a>
                    </div>
                    {staticItems.map((item) => (
                      <Link
                        key={`sync-static-${item.id}`}
                        to={`/software/${encodeURIComponent(item.id)}`}
                        className="status-report-row"
                      >
                        <span className="status-report-dot" aria-hidden="true" />
                        <span className="status-report-main">
                          <span className="status-report-name">{item.name}</span>
                          <span className="status-report-meta">当前版本 {item.version} · 手动维护</span>
                        </span>
                        <span className="status-report-state">静态</span>
                      </Link>
                    ))}
                  </div>
                </details>
              )}
              {syncIssues.failures.length === 0 && syncIssues.warnings.length === 0 ? (
                <div className="status-reports-note">当前没有持续失效或可疑链接。</div>
              ) : (
                <div className="status-rows">
                  {syncIssues.failures.slice(0, 8).map((f) => (
                    <Link
                      key={`sync-fail-${f.id}`}
                      to={`/software/${encodeURIComponent(f.id)}`}
                      className="status-report-row"
                    >
                      <span className="status-report-dot down" aria-hidden="true" />
                      <span className="status-report-main">
                        <span className="status-report-name">{syncNameById.get(f.id) ?? f.id}</span>
                        <span className="status-report-meta">
                          连续失败 {f.count} 次 · {f.error}
                        </span>
                      </span>
                      <span className="status-report-state down">同步失败</span>
                    </Link>
                  ))}
                  {syncIssues.warnings.slice(0, 8).map((w) => (
                    <Link
                      key={`sync-warn-${w.id}`}
                      to={`/software/${encodeURIComponent(w.id)}`}
                      className="status-report-row"
                    >
                      <span className="status-report-dot watch" aria-hidden="true" />
                      <span className="status-report-main">
                        <span className="status-report-name">{syncNameById.get(w.id) ?? w.id}</span>
                        <span className="status-report-meta">{w.warning}</span>
                      </span>
                      <span className="status-report-state watch">链接可疑</span>
                    </Link>
                  ))}
                </div>
              )}
              <div className="status-reports-note">
                「链接可疑」表示链接中的版本号或文件大小与目录记录不一致，系统已优先保留上一版可用链接；
                「同步失败」表示该条目连续多轮同步失败，可能是上游接口变更。
              </div>
            </section>
          )}
            </div>
          </details>
        </>
      )}
    </>
  );
}
