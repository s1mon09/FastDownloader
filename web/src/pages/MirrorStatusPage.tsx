import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { getMirrorTargets, testMirrorLatency, ApiError } from '../api';
import type { MirrorTarget } from '../api';
import Explainer from '../components/Explainer';

/* ---------- 镜像清单 sessionStorage 缓存 ---------- */

const TARGETS_CACHE_KEY = 'ms_mirror_targets_cache';
const TARGETS_CACHE_TTL = 30 * 60 * 1000; // 30 分钟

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

/** 按延迟返回颜色 */
function latencyColor(state: LatencyState): string {
  if (state === 'idle' || state === 'testing') return 'var(--text-faint)';
  if (state === -1) return 'var(--neon-pink)';
  if (state < 150) return 'var(--neon-green)';
  if (state < 400) return 'var(--neon-cyan)';
  if (state < 900) return 'var(--neon-yellow)';
  return 'var(--neon-pink)';
}

/** 测速状态文案 */
function latencyText(state: LatencyState): string {
  if (state === 'idle') return '待测';
  if (state === 'testing') return '测速中...';
  if (state === -1) return '超时';
  return `${state}ms`;
}

/**
 * 镜像可用性看板 /status
 *
 * 汇总所有换源指南中的镜像源，并「从你当前网络」逐一测速（HEAD 探测），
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
  const [lastTestedAt, setLastTestedAt] = useState<number | null>(null);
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

  /** 全部去重后的镜像 URL */
  const allUrls = useMemo(() => {
    const set = new Set<string>();
    for (const g of targets) for (const m of g.mirrors) set.add(m.url);
    return [...set];
  }, [targets]);

  /** url → 展示名（取首个出现的名称） */
  const nameByUrl = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of targets) {
      for (const m of g.mirrors) if (!map.has(m.url)) map.set(m.url, m.name);
    }
    return map;
  }, [targets]);

  /** 单条镜像测速 */
  const testOne = useCallback(async (url: string) => {
    setLatencies((prev) => ({ ...prev, [url]: 'testing' }));
    const latency = await testMirrorLatency(url);
    if (abortRef.current) return;
    setLatencies((prev) => ({ ...prev, [url]: latency }));
    return latency;
  }, []);

  /** 全部测速（带并发上限，避免被镜像站限流） */
  const testAll = useCallback(async () => {
    if (allUrls.length === 0 || testingAll) return;
    abortRef.current = false;
    setTestingAll(true);
    setLatencies(() => {
      const next: Record<string, LatencyState> = {};
      for (const u of allUrls) next[u] = 'testing';
      return next;
    });

    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < allUrls.length) {
        const url = allUrls[cursor++];
        if (abortRef.current) return;
        await testOne(url);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(PROBE_CONCURRENCY, allUrls.length) }, () => worker()),
    );

    if (!abortRef.current) {
      setTestingAll(false);
      setLastTestedAt(Date.now());
    }
  }, [allUrls, testingAll, testOne]);

  // 清单就绪后自动测速一次（用 ref 防抖，避免 React StrictMode 下重复触发）
  const autoTestedRef = useRef(false);
  useEffect(() => {
    if (!autoTestedRef.current && allUrls.length > 0) {
      autoTestedRef.current = true;
      testAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allUrls.length]);

  // 组件卸载时中止状态写入
  useEffect(() => {
    return () => {
      abortRef.current = true;
    };
  }, []);

  /** 汇总统计 */
  const summary = useMemo(() => {
    let ok = 0;
    let fail = 0;
    let sum = 0;
    let fastest: { url: string; latency: number } | null = null;
    for (const u of allUrls) {
      const s = latencies[u];
      if (s == null || s === 'idle' || s === 'testing') {
        continue;
      } else if (s === -1) {
        fail++;
      } else {
        ok++;
        sum += s;
        if (!fastest || s < fastest.latency) fastest = { url: u, latency: s };
      }
    }
    return {
      total: allUrls.length,
      ok,
      fail,
      avg: ok > 0 ? Math.round(sum / ok) : null,
      fastest,
    };
  }, [allUrls, latencies]);

  return (
    <>
      <div className="reveal">
        <Explainer variant="info" title="这个看板有什么用？" noMargin>
          所有镜像源都在<b>你当前的网络环境</b>下逐一测速（HEAD 探测），因此结果就是你实际访问这些镜像的快慢。
          点击「全部测速」可刷新，<b>绿色代表又快又稳</b>，红色代表当前不可达。换源时优先选择绿色镜像。
        </Explainer>
      </div>

      <div className="page-head reveal" style={{ animationDelay: '60ms' }}>
        <div className="page-eyebrow">STATUS // 镜像状态</div>
        <h1 className="page-title">
          镜像可用性<span className="accent">看板</span>
          <span className="cursor" aria-hidden="true" />
        </h1>
        <p className="page-sub">
          汇总所有换源指南中的国内镜像源，从你的网络实时测速，帮你挑出最快的源。
        </p>
      </div>

      {loadError ? (
        <div className="state error reveal">
          <div className="empty-mark">[!]</div>
          <h3>加载失败</h3>
          <p>{loadError}</p>
        </div>
      ) : loading && targets.length === 0 ? (
        <div className="state reveal">
          <div className="scanner" />
          <h3>正在加载镜像清单</h3>
          <p>正在获取可测镜像列表...</p>
        </div>
      ) : (
        <>
          {/* 工具栏 + 汇总 */}
          <div className="status-toolbar reveal" style={{ animationDelay: '90ms' }}>
            <div className="status-summary">
              <span className="status-chip">
                共 <b>{summary.total}</b> 个镜像
              </span>
              <span className="status-chip ok">
                可用 <b>{summary.ok}</b>
              </span>
              <span className="status-chip fail">
                超时 <b>{summary.fail}</b>
              </span>
              {summary.avg != null && (
                <span className="status-chip">
                  平均延迟 <b>{summary.avg}ms</b>
                </span>
              )}
              {summary.fastest && (
                <span className="status-chip fast">
                  最快 <b>{nameByUrl.get(summary.fastest.url) ?? '镜像'}</b>
                  <span className="dim"> {summary.fastest.latency}ms</span>
                </span>
              )}
            </div>
            <button
              className="test-all-btn"
              onClick={testAll}
              disabled={testingAll || allUrls.length === 0}
              title="重新测量所有镜像的延迟"
            >
              {testingAll ? '⏳ 测速中...' : '⚡ 全部测速'}
            </button>
          </div>

          {lastTestedAt && (
            <div className="status-timestamp">
              最后测速：{new Date(lastTestedAt).toLocaleTimeString('zh-CN')}
            </div>
          )}

          {/* 按包管理器分组展示 */}
          <div className="status-groups">
            {targets.map((group) => {
              const groupOk = group.mirrors.filter((m) => {
                const s = latencies[m.url];
                return typeof s === 'number' && s > 0;
              }).length;
              return (
                <div className="status-group reveal" key={group.manager}>
                  <div className="status-group-head">
                    <span className="status-group-name">{group.displayName}</span>
                    <span className="status-group-count">
                      {groupOk}/{group.mirrors.length} 可用
                    </span>
                  </div>
                  <div className="status-rows">
                    {group.mirrors.map((m) => {
                      const state = latencies[m.url] ?? 'idle';
                      const isTesting = state === 'testing';
                      const isOk = typeof state === 'number' && state > 0;
                      const isFail = state === -1;
                      return (
                        <div className="status-row" key={m.url}>
                          <div className="status-row-main">
                            <div className="status-row-head">
                              <span
                                className="status-dot-mark"
                                data-ok={isOk ? 'true' : 'false'}
                                data-fail={isFail ? 'true' : 'false'}
                              />
                              <span className="status-row-name">{m.name}</span>
                              <span className="status-latency" style={{ color: latencyColor(state) }}>
                                {latencyText(state)}
                              </span>
                            </div>
                            <div className="status-row-url">{m.url}</div>
                            {m.provider && <div className="status-row-provider">{m.provider}</div>}
                          </div>
                          <button
                            type="button"
                            className="test-one-btn"
                            onClick={() => testOne(m.url)}
                            disabled={isTesting}
                          >
                            重测
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
