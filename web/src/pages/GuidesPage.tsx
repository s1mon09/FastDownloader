import { useState, useEffect, useCallback, useRef } from 'react';
import type { GuideEntry, GuideListItem, Platform, MirrorOption } from '../types';
import { getGuidesList, getGuide, ApiError, testMirrorLatency } from '../api';
import CopyButton from '../components/CopyButton';
import ScriptGenerator from '../components/ScriptGenerator';
import PlatformAutoHint from '../components/PlatformAutoHint';
import Explainer, { StepsStrip, SectionExplainer, CmdExplain } from '../components/Explainer';
import { resolveInitialPlatform, rememberPlatform } from '../platform';

/* ---------- guides 列表/详情 sessionStorage 缓存 ---------- */

const GUIDES_LIST_CACHE_KEY = 'ms_guides_list_cache_gp';
const GUIDES_DETAIL_CACHE_PREFIX = 'ms_guide_detail_gp_';
const GUIDES_CACHE_TTL = 10 * 60 * 1000; // 10 分钟

function readCachedGuidesList(): GuideListItem[] | null {
  try {
    const raw = sessionStorage.getItem(GUIDES_LIST_CACHE_KEY);
    if (!raw) return null;
    const { ts, data } = JSON.parse(raw);
    if (Date.now() - ts > GUIDES_CACHE_TTL) return null;
    return data as GuideListItem[];
  } catch {
    return null;
  }
}

function writeCachedGuidesList(data: GuideListItem[]) {
  try {
    sessionStorage.setItem(GUIDES_LIST_CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    /* ignore */
  }
}

function readCachedGuideDetail(manager: string): GuideEntry | null {
  try {
    const raw = sessionStorage.getItem(`${GUIDES_DETAIL_CACHE_PREFIX}${manager}`);
    if (!raw) return null;
    const { ts, data } = JSON.parse(raw);
    if (Date.now() - ts > GUIDES_CACHE_TTL) return null;
    return data as GuideEntry;
  } catch {
    return null;
  }
}

function writeCachedGuideDetail(manager: string, data: GuideEntry) {
  try {
    sessionStorage.setItem(`${GUIDES_DETAIL_CACHE_PREFIX}${manager}`, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    /* ignore */
  }
}

/** 平台 tab 选项 */
const PLATFORM_OPTIONS: { key: Platform; label: string }[] = [
  { key: 'windows', label: 'Windows' },
  { key: 'macos', label: 'macOS' },
  { key: 'linux', label: 'Linux' },
];

/** 延迟状态：未测试 | 测试中 | 延迟值 | 超时 */
type LatencyState = 'idle' | 'testing' | number | -1;

/** 延迟等级颜色 */
function latencyColor(latency: LatencyState): string {
  if (latency === 'idle' || latency === 'testing') return 'var(--text-faint)';
  if (latency === -1) return 'var(--neon-pink)';
  if (latency < 100) return 'var(--neon-green)';
  if (latency < 300) return 'var(--neon-cyan)';
  if (latency < 800) return 'var(--neon-yellow)';
  return 'var(--neon-pink)';
}

/** 延迟文本 */
function latencyText(latency: LatencyState): string {
  if (latency === 'idle') return '待测';
  if (latency === 'testing') return '测速中...';
  if (latency === -1) return '超时';
  return `${latency}ms`;
}

/**
 * 镜像源补充说明（推荐指数 / 适用网络 / 参考定位）。
 * 仅对已知来源标注，未收录的保持不显示，避免凭空给出评分。
 */
const MIRROR_META: Record<string, { stars: number; network: string; tier: string }> = {
  'mirrors.huaweicloud.com': { stars: 5, network: '国内直连', tier: '首选' },
  'repo.huaweicloud.com': { stars: 5, network: '国内直连', tier: '首选' },
  'mirrors.cloud.tencent.com': { stars: 5, network: '国内直连', tier: '首选' },
  'registry.npmmirror.com': { stars: 5, network: '国内直连', tier: '首选' },
  'goproxy.cn': { stars: 5, network: '国内直连', tier: '首选' },
  'rsproxy.cn': { stars: 5, network: '国内直连', tier: '首选' },
  'pub.flutter-io.cn': { stars: 5, network: '国内直连', tier: '首选' },
  'mirrors.aliyun.com': { stars: 4, network: '国内直连', tier: '备用' },
  'maven.aliyun.com': { stars: 4, network: '国内直连', tier: '备用' },
  'goproxy.io': { stars: 4, network: '国内直连', tier: '备用' },
  'hf-mirror.com': { stars: 4, network: '国内直连', tier: '备用' },
  'mirrors.ustc.edu.cn': { stars: 4, network: '教育网', tier: '备用' },
  'pypi.mirrors.ustc.edu.cn': { stars: 4, network: '教育网', tier: '备用' },
  'mirrors.bfsu.edu.cn': { stars: 4, network: '教育网', tier: '备用' },
  'mirrors.tuna.tsinghua.edu.cn': { stars: 4, network: '教育网', tier: '备用' },
  'pypi.tuna.tsinghua.edu.cn': { stars: 4, network: '教育网', tier: '备用' },
  'docker.1ms.run': { stars: 4, network: '国内直连', tier: '备用' },
  'docker.m.daocloud.io': { stars: 4, network: '国内直连', tier: '备用' },
  'athens.azurefd.net': { stars: 4, network: '全球 CDN', tier: '备用' },
  'docker.1panel.live': { stars: 3, network: '国内直连', tier: '备用' },
  'docker.xuanyuan.me': { stars: 3, network: '国内直连', tier: '备用' },
};

/** 按 URL 主机名查镜像补充说明，未收录返回 null */
function mirrorMeta(url: string): { stars: number; network: string; tier: string } | null {
  try {
    return MIRROR_META[new URL(url).host] ?? null;
  } catch {
    return null;
  }
}

/**
 * 换源指南页 /guides
 *
 * 左侧列出所有包管理器，右侧展示选中包管理器的多镜像源选择、
 * 延迟测试、换源命令（带复制按钮）、配置文件内容与回滚命令。
 */
export default function GuidesPage() {
  const [managers, setManagers] = useState<GuideListItem[]>([]);
  const [selected, setSelected] = useState<string>('');
  const [guide, setGuide] = useState<GuideEntry | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingGuide, setLoadingGuide] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [guideError, setGuideError] = useState<string | null>(null);
  const [platform, setPlatform] = useState<Platform>(() => resolveInitialPlatform());

  // SEO：动态 title 和 meta description
  useEffect(() => {
    const prevTitle = document.title;
    const prevDesc = document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '';
    const newTitle = '换源指南 · 包管理器国内镜像源切换命令 | MIRROR_STATION';
    const newDesc = 'pip / npm / yarn / pnpm / cargo / composer / apt / brew / go 等包管理器一键换源到华为云、南京大学镜像，附延迟测速与配置文件说明，加速依赖安装 10-50 倍。';
    document.title = newTitle;
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) descMeta.setAttribute('content', newDesc);
    return () => {
      document.title = prevTitle;
      if (descMeta) descMeta.setAttribute('content', prevDesc);
    };
  }, []);

  // 多镜像状态
  const [selectedMirrorIdx, setSelectedMirrorIdx] = useState(0);
  const [latencies, setLatencies] = useState<Record<number, LatencyState>>({});
  const [testingAll, setTestingAll] = useState(false);
  const abortRef = useRef(false);
  // 用户是否手动选过镜像：选过就不再被「自动选最快」覆盖
  const userPickedRef = useRef(false);
  // 已自动测速过的包管理器，避免重复触发
  const autoTestedRef = useRef<string>('');

  // 加载包管理器列表（优先读 sessionStorage 缓存，后台静默刷新）
  useEffect(() => {
    let cancelled = false;
    setLoadingList(true);
    setListError(null);

    // 优先用缓存快速渲染
    const cached = readCachedGuidesList();
    if (cached && cached.length > 0) {
      setManagers(cached);
      setSelected(cached[0].manager);
      setLoadingList(false);
    }

    getGuidesList()
      .then((res) => {
        if (cancelled) return;
        const list = res.data ?? [];
        setManagers(list);
        writeCachedGuidesList(list);
        // 仅在没缓存时设置默认选中（避免覆盖用户选择）
        if (list.length > 0 && !selected) {
          setSelected(list[0].manager);
        }
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        // 有缓存则不报错
        if (!cached) setListError(e instanceof ApiError ? e.message : '加载指南列表失败');
      })
      .finally(() => {
        if (!cancelled) setLoadingList(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 加载选中包管理器的指南详情（优先读缓存快速渲染，后台静默刷新）
  const fetchGuide = useCallback((manager: string) => {
    if (!manager) return;
    let cancelled = false;
    setLoadingGuide(true);
    setGuideError(null);
    setSelectedMirrorIdx(0);
    setLatencies({});
    // 切换包管理器：重置「用户已手动选择」与「自动测速」标记
    userPickedRef.current = false;
    autoTestedRef.current = '';

    // 优先用缓存快速渲染
    const cached = readCachedGuideDetail(manager);
    if (cached) setGuide(cached);

    getGuide(manager)
      .then((data) => {
        if (!cancelled) {
          setGuide(data);
          writeCachedGuideDetail(manager, data);
        }
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        // 有缓存则不报错
        if (!cached) {
          setGuide(null);
          setGuideError(e instanceof ApiError ? e.message : '加载换源指南失败');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingGuide(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selected) return;
    const cleanup = fetchGuide(selected);
    return cleanup;
  }, [selected, fetchGuide]);

  /** 测试单个镜像延迟，返回实测值（超时为 -1，供自动选最快使用） */
  const testOne = useCallback(async (idx: number, url: string): Promise<number> => {
    setLatencies((prev) => ({ ...prev, [idx]: 'testing' }));
    const result = await testMirrorLatency(url);
    if (abortRef.current) return result;
    setLatencies((prev) => ({ ...prev, [idx]: result }));
    return result;
  }, []);

  /** 测试所有镜像延迟，并自动选中最快的一个（用户手动选过则不覆盖） */
  const testAll = useCallback(async () => {
    if (!guide?.mirrors || guide.mirrors.length === 0 || testingAll) return;
    abortRef.current = false;
    setTestingAll(true);
    // 重置所有状态为测速中
    const reset: Record<number, LatencyState> = {};
    guide.mirrors.forEach((_, i) => { reset[i] = 'testing'; });
    setLatencies(reset);

    // 并行测试所有镜像，收集实测值
    const results = await Promise.all(
      guide.mirrors.map((m, i) => testOne(i, m.url)),
    );
    setTestingAll(false);
    if (abortRef.current) return;

    // 自动选中延迟最低的可用镜像（实测值 >= 0 才计入）
    if (!userPickedRef.current) {
      let bestIdx = -1;
      let best = Infinity;
      results.forEach((r, i) => {
        if (typeof r === 'number' && r >= 0 && r < best) {
          best = r;
          bestIdx = i;
        }
      });
      if (bestIdx >= 0) setSelectedMirrorIdx(bestIdx);
    }
  }, [guide, testingAll, testOne]);

  // 进入某个包管理器后自动测速一次（≥2 个镜像时才有意义）
  useEffect(() => {
    if (!guide?.manager) return;
    if (!guide.mirrors || guide.mirrors.length < 2) return;
    if (autoTestedRef.current === guide.manager) return;
    autoTestedRef.current = guide.manager;
    testAll();
    // 仅在切换包管理器时触发一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guide?.manager]);

  /** 手动选择镜像：记录用户意图，之后不再被自动选最快覆盖 */
  const pickMirror = useCallback((idx: number) => {
    userPickedRef.current = true;
    setSelectedMirrorIdx(idx);
  }, []);

  /** 延迟最低的镜像下标（用于「最快」标记），无有效结果时返回 -1 */
  const fastestIdx = (() => {
    let bestIdx = -1;
    let best = Infinity;
    Object.entries(latencies).forEach(([k, v]) => {
      if (typeof v === 'number' && v >= 0 && v < best) {
        best = v;
        bestIdx = Number(k);
      }
    });
    return bestIdx;
  })();

  // 组件卸载或切换 guide 时中止测速
  useEffect(() => {
    // 切换 guide 时重置中止标志，否则单条测速结果会被丢弃
    abortRef.current = false;
    return () => { abortRef.current = true; };
  }, [selected]);

  const currentPath = guide ? guide.configPath[platform] : '';

  /** 切换目标平台：同步记住，供其它页面（下载弹窗 / 环境变量 / 脚本）预设 */
  const handlePlatformChange = useCallback((p: Platform) => {
    setPlatform(p);
    rememberPlatform(p);
  }, []);

  // 当前选中的镜像（优先从 mirrors 数组取，回退到默认字段）
  const currentMirror: MirrorOption | null = guide?.mirrors && guide.mirrors.length > 0
    ? guide.mirrors[selectedMirrorIdx]
    : guide
      ? { name: '默认', url: guide.mirror, commands: guide.commands, configFile: guide.configFile }
      : null;

  // 当前选中镜像的全部换源命令合并文本（用于「复制全部」一次拷走）
  const allCmdText = (currentMirror?.commands ?? []).filter(Boolean).join('\n');

  return (
    <>
      {/* 新手引导提示条 — 一句话说明，降低信息负担 */}
      <div className="reveal">
        <Explainer
          variant="info"
          title="换源是什么？"
          noMargin
        >
          把包管理器默认的<b>国外源</b>替换为<b>国内镜像</b>，下载/安装速度可提升 10-50 倍。
          本页命令<b>只改配置文件</b>，不卸载软件，可随时回滚。
        </Explainer>
      </div>

      <div className="page-head reveal" style={{ animationDelay: '60ms' }}>
        <div className="page-eyebrow">GUIDES // 换源指南</div>
        <h1 className="page-title">
          包管理器<span className="accent">换源</span>
          <span className="cursor" aria-hidden="true" />
        </h1>
        <p className="page-sub">
          选好包管理器后，页面会<b>自动测速并选中最快的国内镜像</b>，你只要复制命令到终端执行。
        </p>
        <StepsStrip
          steps={[
            { n: 1, label: '选包管理器' },
            { n: 2, label: '复制命令' },
            { n: 3, label: '终端执行' },
          ]}
        />
      </div>

      {/* 一键换源脚本生成器：把逐个复制的命令合成为一份可执行脚本 */}
      <div className="reveal" style={{ animationDelay: '90ms' }}>
        <ScriptGenerator managers={managers} platform={platform} onPlatformChange={handlePlatformChange} />
      </div>

      {listError ? (
        <div className="state error reveal">
          <div className="empty-mark">[!]</div>
          <h3>加载失败</h3>
          <p>{listError}</p>
        </div>
      ) : (
        <div className="guides-layout">
          {/* 左侧：包管理器列表 */}
          <aside className="manager-list reveal" aria-label="包管理器列表">
            <div className="manager-list-head">package_managers</div>
            {loadingList ? (
              <div className="guide-list-skeleton">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div className="gl-skel-item" key={i}>
                    <div className="gl-skel-icon" />
                    <div className="gl-skel-line skeleton-line w-50" />
                  </div>
                ))}
              </div>
            ) : (
              managers.map((m) => (
                <button
                  key={m.manager}
                  className={`manager-item ${selected === m.manager ? 'active' : ''}`}
                  onClick={() => setSelected(m.manager)}
                  title={m.description}
                >
                  <span className="pm-icon" aria-hidden="true">
                    {m.manager.charAt(0).toUpperCase()}
                  </span>
                  <span className="pm-name">{m.displayName}</span>
                  {m.mirrorsCount != null && m.mirrorsCount > 0 && (
                    <span className="pm-badge">{m.mirrorsCount}</span>
                  )}
                </button>
              ))
            )}
          </aside>

          {/* 右侧：指南详情 */}
          <div className="guide-detail">
            {loadingGuide ? (
              <div className="guide-detail-skeleton">
                <div className="skeleton-line" style={{ height: 28, width: '45%', marginBottom: 8 }} />
                <div className="skeleton-line w-90" style={{ height: 13 }} />
                <div className="gd-skel-gap" />
                <div className="gd-skel-stitle skeleton-line w-30" />
                <div className="gd-skel-card" />
                <div className="gd-skel-card" />
                <div className="gd-skel-gap" />
                <div className="gd-skel-stitle skeleton-line w-30" />
                <div className="gd-skel-cmd" />
                <div className="gd-skel-cmd" />
                <div className="gd-skel-gap" />
                <div className="gd-skel-stitle skeleton-line w-30" />
                <div className="gd-skel-code" />
              </div>
            ) : guideError ? (
              <div className="state error reveal">
                <div className="empty-mark">[!]</div>
                <h3>加载失败</h3>
                <p>{guideError}</p>
              </div>
            ) : !guide ? (
              <div className="state reveal">
                <div className="empty-mark">{'</>'}</div>
                <h3>请选择包管理器</h3>
                <p>从左侧列表选择一个包管理器以查看换源指南。</p>
              </div>
            ) : (
              <>
                {/* 指南头部 */}
                <div className="guide-header reveal" style={{ animationDelay: '0ms' }}>
                  <h2 className="guide-name">
                    <span className="prefix">$</span> {guide.displayName}
                  </h2>
                  <p className="guide-desc">{guide.description}</p>
                </div>

                {/* 左右双栏：左=镜像源选择 右=换源命令/配置文件/回滚 */}
                {guide.mirrors && guide.mirrors.length > 0 ? (
                  <div className="guide-grid">
                    {/* 左侧：镜像源选择 + 测速 */}
                    <div className="section guide-col-left reveal" style={{ animationDelay: '60ms' }}>
                      <div className="section-title">
                        镜像源
                        <button
                          className="test-all-btn"
                          onClick={testAll}
                          disabled={testingAll}
                          title="重新测试所有镜像源的延迟"
                        >
                          {testingAll ? '测速中…' : '重新测速'}
                        </button>
                      </div>
                      <SectionExplainer>
                        {testingAll
                          ? '正在测速，完成后会自动选中最快的镜像…'
                          : fastestIdx >= 0
                            ? <>已自动选中最快镜像，你也可以点其它镜像切换。</>
                            : <>点任一镜像即可切换，右侧命令会同步更新。</>}
                      </SectionExplainer>
                      <div className="mirror-list">
                        {guide.mirrors.map((m, i) => {
                          const meta = mirrorMeta(m.url);
                          return (
                          <div
                            key={i}
                            role="button"
                            tabIndex={0}
                            aria-pressed={selectedMirrorIdx === i}
                            className={`mirror-card ${selectedMirrorIdx === i ? 'active' : ''}`}
                            onClick={() => pickMirror(i)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                pickMirror(i);
                              }
                            }}
                          >
                            <div className="mirror-card-head">
                              <span className="mirror-name">
                                {selectedMirrorIdx === i ? '●' : '○'} {m.name}
                                {fastestIdx === i && (
                                  <span className="mirror-fastest-badge">最快</span>
                                )}
                              </span>
                              <span
                                className="mirror-latency"
                                style={{ color: latencyColor(latencies[i] ?? 'idle') }}
                              >
                                {latencyText(latencies[i] ?? 'idle')}
                              </span>
                            </div>
                            <div className="mirror-url">{m.url}</div>
                            {meta && (
                              <div className="mirror-meta">
                                <span className={`mirror-tier${meta.tier === '首选' ? ' primary' : ''}`}>
                                  {meta.tier}
                                </span>
                                <span
                                  className="mirror-stars"
                                  title={`推荐指数 ${meta.stars} / 5`}
                                  aria-label={`推荐指数 ${meta.stars} 星，共 5 星`}
                                >
                                  {'★'.repeat(meta.stars)}
                                  <span className="dim">{'★'.repeat(5 - meta.stars)}</span>
                                </span>
                                <span className="mirror-network">{meta.network}</span>
                              </div>
                            )}
                            {m.provider && (
                              <div className="mirror-provider">{m.provider}</div>
                            )}
                          </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* 右侧：换源命令 + 配置文件 + 回滚命令 */}
                    <div className="guide-col-right">
                      {/* 换源命令 */}
                      <div className="section reveal" style={{ animationDelay: '120ms' }}>
                        <div className="section-title">
                          换源命令
                          {currentMirror && (
                            <span className="section-hint">
                              当前镜像: {currentMirror.name}
                            </span>
                          )}
                          {currentMirror && currentMirror.commands.length > 1 && (
                            <CopyButton text={allCmdText} label="复制全部" copiedLabel="已复制全部" />
                          )}
                        </div>
                        <SectionExplainer>
                          点右侧「复制」复制单条，或点「复制全部」一次拷走当前镜像的
                          <b>全部命令</b>，在<b>终端</b>（Windows 用 PowerShell / macOS、Linux 用 Bash）依次粘贴执行即可。
                        </SectionExplainer>
                        {currentMirror?.commands.map((cmd, i) => (
                          <div key={i}>
                            <div className="cmd-block">
                              <span className="cmd-prompt">$</span>
                              <code className="cmd-text">{cmd}</code>
                              <CopyButton text={cmd} label="复制" />
                            </div>
                            <CmdExplain>
                              {i === 0
                                ? `设置 ${guide.displayName} 使用 ${currentMirror.name} 作为下载源`
                                : i === 1
                                  ? '验证当前源是否已切换成功'
                                  : `第 ${i + 1} 步附加操作`}
                            </CmdExplain>
                          </div>
                        ))}
                      </div>

                      {/* 配置文件 */}
                      <div className="section reveal" style={{ animationDelay: '180ms' }}>
                        <div className="section-title">
                          配置文件
                          {currentMirror && (
                            <span className="section-hint">
                              当前镜像: {currentMirror.name}
                            </span>
                          )}
                        </div>
                        <SectionExplainer>
                          换源命令就是在写入这个文件；也可以<b>手动编辑</b>达到同样效果，路径按系统自动切换。
                        </SectionExplainer>
                        <div className="path-tabs" role="tablist" aria-label="配置文件路径平台切换">
                          {PLATFORM_OPTIONS.map((opt) => (
                            <button
                              key={opt.key}
                              type="button"
                              role="tab"
                              aria-selected={platform === opt.key}
                              className={`path-tab ${platform === opt.key ? 'active' : ''}`}
                              onClick={() => handlePlatformChange(opt.key)}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        <PlatformAutoHint />
                        <div className="code-block">
                          <div className="code-head">
                            <span className="fname">
                              {currentPath || '（该平台不适用）'}
                            </span>
                            <CopyButton
                              text={currentMirror?.configFile ?? guide.configFile}
                              label="复制配置"
                            />
                          </div>
                          <pre className="code-body">{currentMirror?.configFile ?? guide.configFile}</pre>
                        </div>
                      </div>

                      {/* 回滚命令 */}
                      <div className="section reveal" style={{ animationDelay: '240ms' }}>
                        <div className="section-title">
                          回滚命令
                        </div>
                        <Explainer variant="warn" title="什么时候用回滚？">
                          如果换源后<b>下载出错、镜像宕机、或想恢复官方源</b>，执行此命令即可还原为默认状态，<b>不影响已安装的软件</b>。
                        </Explainer>
                        <div className="cmd-block rollback-block">
                          <span className="cmd-prompt">#</span>
                          <code className="cmd-text">{guide.rollback}</code>
                          <CopyButton text={guide.rollback} label="复制" />
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* 向后兼容：无 mirrors 数组时显示单个镜像 */
                  <div className="section reveal" style={{ animationDelay: '60ms' }}>
                    <div className="section-title">
                      镜像地址
                    </div>
                    <div className="info-rows">
                      <div className="info-row">
                        <span className="ik">mirror_url</span>
                        <span className="iv cyan">{guide.mirror}</span>
                        <CopyButton text={guide.mirror} />
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
