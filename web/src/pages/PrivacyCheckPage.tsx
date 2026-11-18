import { useMemo, useRef, useState } from 'react';
import {
  buildPrivacyReport,
  collectAdvancedSignals,
  collectEnvironmentSignals,
  compareSignalMaps,
  parsePrivacyReport,
  runWebRtcExposureCheck,
  STUN_SERVER,
  type PrivacyReport,
  type PrivacySignal,
  type WebRtcCandidateFinding,
  type WebRtcProbeResult,
} from '../privacyAudit';

const CANDIDATE_LABELS: Record<WebRtcCandidateFinding['type'], string> = {
  host: '本地候选',
  srflx: '公网出口候选',
  prflx: '对等反射候选',
  relay: '中继候选',
  unknown: '未知类型',
};

const SIGNAL_NAMES: Record<string, string> = {
  browser: '浏览器家族与版本',
  operating_system: '操作系统类别',
  language: '语言偏好',
  timezone: '时区',
  screen: '屏幕尺寸与方向',
  viewport: '页面视口',
  pixel_ratio: '设备像素比',
  color_depth: '屏幕色彩深度',
  hardware_concurrency: '逻辑处理器数',
  device_memory: '设备内存估计',
  touch_points: '触控点上限',
  color_scheme: '偏好配色',
  reduced_motion: '减少动态效果偏好',
  do_not_track: 'Do Not Track',
  global_privacy_control: 'Global Privacy Control',
  cookies_enabled: 'Cookie 功能状态',
  fonts: '候选字体差异',
  canvas_hash: 'Canvas 渲染摘要',
  webgl_renderer: 'WebGL/GPU 渲染器',
  webgl_version: 'WebGL 版本',
  webgl_capabilities: 'WebGL 能力参数',
  webdriver: '自动化浏览器标记',
  plugins: '可枚举插件名称',
  pdf_viewer_enabled: '内置 PDF 查看器',
  network_hints: '网络类型提示',
  media_features: '显示与输入媒体能力',
  secure_context: '安全上下文',
  geolocation_permission: '定位权限状态',
  camera_permission: '相机权限状态',
  microphone_permission: '麦克风权限状态',
  notifications_permission: '通知权限状态',
  ua_ch_architecture: 'UA-CH CPU 架构',
  ua_ch_bitness: 'UA-CH 位数',
  ua_ch_model: 'UA-CH 设备型号',
  ua_ch_platform_version: 'UA-CH 系统版本',
  ua_ch_full_versions: 'UA-CH 完整浏览器版本',
  web_audio_hash: 'Web Audio 离线渲染摘要',
  site_feedback_marker: '本站反馈去重标记',
  network_candidates: 'WebRTC 候选地址',
};

function signalMap(signals: PrivacySignal[]): Record<string, string> {
  return Object.fromEntries(signals.map(({ id, value }) => [id, value]));
}

interface ImportedReport {
  name: string;
  report: PrivacyReport;
}

const ADVANCED_SIGNAL_IDS = new Set([
  'ua_ch_architecture',
  'ua_ch_bitness',
  'ua_ch_model',
  'ua_ch_platform_version',
  'ua_ch_full_versions',
  'web_audio_hash',
]);

function networkMap(report: PrivacyReport | null, network: WebRtcProbeResult | null): Record<string, string> {
  const result: Record<string, string> = {};
  if (network?.candidates.length) {
    result.network_candidates = network.candidates
      .map((candidate) => `${candidate.type}|${candidate.protocol}|${candidate.address}`)
      .sort()
      .join('\n');
  } else if (report?.network) {
    result.network_candidates = report.network.candidates
      .map((candidate) => `${candidate.type}|${candidate.protocol}|${candidate.address}`)
      .sort()
      .join('\n');
  }
  return result;
}

function SignalCard({ signal }: { signal: PrivacySignal }) {
  return (
    <article className="privacy-signal-card">
      <div className="privacy-signal-topline">
        <span className="privacy-signal-group">{signal.group}</span>
        <span className={`privacy-sensitivity${signal.sensitivity === '可组合识别特征' ? ' elevated' : ''}`}>
          {signal.sensitivity}
        </span>
      </div>
      <h3>{signal.label}</h3>
      <p className="privacy-signal-value">{signal.value}</p>
      {signal.id === 'canvas_hash' ? <p className="privacy-signal-hash-note">此摘要仅用于本地报告对比，不是本站生成或保存的用户 ID。</p> : null}
      <p className="privacy-signal-explanation">{signal.explanation}</p>
    </article>
  );
}

export default function PrivacyCheckPage() {
  const [signals, setSignals] = useState<PrivacySignal[]>([]);
  const [scannedAt, setScannedAt] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [advancedConsent, setAdvancedConsent] = useState(false);
  const [advancedScanning, setAdvancedScanning] = useState(false);
  const [advancedError, setAdvancedError] = useState('');
  const [networkConsent, setNetworkConsent] = useState(false);
  const [networkChecking, setNetworkChecking] = useState(false);
  const [networkResult, setNetworkResult] = useState<WebRtcProbeResult | null>(null);
  const [includeNetworkInExport, setIncludeNetworkInExport] = useState(false);
  const [previousReports, setPreviousReports] = useState<ImportedReport[]>([]);
  const [reportMessage, setReportMessage] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const groups = useMemo(() => {
    const map = new Map<string, PrivacySignal[]>();
    for (const signal of signals) {
      const group = map.get(signal.group) ?? [];
      group.push(signal);
      map.set(signal.group, group);
    }
    return [...map.entries()];
  }, [signals]);

  const comparisons = useMemo(() => {
    if (!previousReports.length || signals.length === 0) return [];
    const current = { ...signalMap(signals), ...networkMap(null, networkResult) };
    return previousReports.map(({ name, report }) => {
      const previous = { ...report.signals, ...networkMap(report, null) };
      const result = compareSignalMaps(current, previous);
      const matched = Object.keys(current).filter((id) => previous[id] !== undefined && current[id] === previous[id]);
      return { name, report, result, matched };
    });
  }, [previousReports, signals, networkResult]);

  const handleScan = async () => {
    setScanning(true);
    setScanError('');
    setReportMessage('');
    try {
      const result = await collectEnvironmentSignals();
      setSignals(result);
      setScannedAt(new Date().toISOString());
      setNetworkResult(null);
      setNetworkConsent(false);
      setAdvancedConsent(false);
      setAdvancedError('');
    } catch {
      setScanError('浏览器检测失败。请更新浏览器后重试；没有检测数据被保存。');
    } finally {
      setScanning(false);
    }
  };

  const handleAdvancedScan = async () => {
    if (!advancedConsent || !signals.length || scanning || advancedScanning) return;
    setAdvancedScanning(true);
    setAdvancedError('');
    try {
      const result = await collectAdvancedSignals();
      setSignals((current) => [
        ...current.filter((signal) => !ADVANCED_SIGNAL_IDS.has(signal.id)),
        ...result,
      ]);
      setScannedAt(new Date().toISOString());
    } catch {
      setAdvancedError('高级检测未完成；已有基础检测结果保持不变。');
    } finally {
      setAdvancedScanning(false);
    }
  };

  const handleNetworkCheck = async () => {
    if (!networkConsent || networkChecking) return;
    setNetworkChecking(true);
    setNetworkResult(null);
    setReportMessage('');
    try {
      const result = await runWebRtcExposureCheck();
      setNetworkResult(result);
    } catch {
      setNetworkResult({
        status: 'error',
        server: STUN_SERVER,
        candidates: [],
        message: '检测未能完成。没有将检测结果发送到 FastDownloader。',
      });
    } finally {
      setNetworkChecking(false);
    }
  };

  const handleImport = async (selectedFiles?: FileList | null) => {
    const files = Array.from(selectedFiles ?? []);
    if (files.length === 0) return;
    if (files.length > 8) {
      setReportMessage('一次最多导入 8 份报告；文件未读取。');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    try {
      const imported = await Promise.all(files.map(async (file) => {
        if (file.size > 64 * 1024) throw new Error(`「${file.name}」超过 64 KiB，未读取。`);
        return { name: file.name, report: parsePrivacyReport(await file.text()) };
      }));
      setPreviousReports(imported);
      setReportMessage(`已在本机载入 ${imported.length} 份报告；文件未上传。`);
    } catch (error) {
      setReportMessage(error instanceof Error ? error.message : '报告读取失败。');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExport = () => {
    if (!signals.length) return;
    const report = buildPrivacyReport(
      signals,
      new Date().toISOString(),
      networkResult ?? undefined,
      includeNetworkInExport,
    );
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `privacy-check-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setReportMessage(includeNetworkInExport && networkResult?.candidates.length
      ? '报告已由浏览器下载，包含你选择加入的 WebRTC 地址；请勿公开分享。'
      : '报告已由浏览器下载；WebRTC 地址未包含。请注意文件中包含设备环境特征。');
  };

  const clearResults = () => {
    setSignals([]);
    setScannedAt(null);
    setNetworkResult(null);
    setNetworkConsent(false);
    setAdvancedConsent(false);
    setAdvancedError('');
    setIncludeNetworkInExport(false);
    setPreviousReports([]);
    setScanError('');
    setReportMessage('本页状态已清除；没有写入或删除浏览器持久存储。');
  };

  const availableCount = signals.filter((signal) => !signal.value.includes('未提供')
    && !signal.value.includes('无法读取')
    && !signal.value.includes('不可读取')
    && !signal.value.includes('未检测到')).length;

  return (
    <div className="privacy-page">
      <header className="page-head privacy-page-head">
        <div className="page-eyebrow">LOCAL PRIVACY RESEARCH</div>
        <h1 className="page-title">浏览器隐私<span className="accent">自查</span></h1>
        <p className="page-sub">
          看看当前浏览器会暴露哪些环境信号，并在不同浏览器或设备上各自运行后比较报告。检测只在本机页面完成，不生成持久用户 ID。
        </p>
      </header>

      <section className="privacy-notice panel" aria-labelledby="privacy-local-title">
        <div className="panel-head"><span className="brand-mark privacy-mark" aria-hidden="true">{'>'}_</span>LOCAL-FIRST // 本地检测</div>
        <div className="panel-body privacy-notice-body">
          <h2 id="privacy-local-title">检测结果留在这个页面</h2>
          <p>普通检测只读取当前浏览器可提供的环境信息，在内存中展示；不会向 FastDownloader API 发送检测字段，也不会写入 Cookie、localStorage 或后台数据库。刷新或关闭页面后，未导出的检测结果会消失。</p>
          <p>像访问任何网站一样，载入本页仍需要网络连接，网站托管/边缘服务会处理普通 HTTP 连接信息（例如来源 IP）。本页关闭了 FastDownloader 的页面性能遥测和后端健康探测；仓库源码未手动加载第三方分析信标，但 Cloudflare Pages 可在后台配置边缘注入式 Web Analytics，其开关不在本仓库中，无法仅靠代码确认线上是否启用。浏览器、网络服务商和托管基础设施的常规连接日志也不受本页控制。</p>
        </div>
      </section>

      <section className="privacy-site-disclosure panel" aria-labelledby="privacy-site-title">
        <div className="panel-head">SITE TRANSPARENCY // 本站现有反馈机制</div>
        <div className="panel-body">
          <h2 id="privacy-site-title">关于“反馈下载失效”</h2>
          <p>代码审查确认：只有在用户主动点击“反馈失效”时，FastDownloader 才会读取或生成一个基于浏览器特征的 SHA-256 去重标识（包含 User-Agent、语言、屏幕参数、时区、处理器/内存粗略信息及平台），并将其保存在本站 localStorage（键名 <code>fd:device:v1</code>）后随反馈提交。服务端还会用该次请求的 IP 与 User-Agent 计算另一个哈希去重键。</p>
          <p>本自查页只检测该键是否存在，不读取、显示、修改或提交其值。此说明针对本仓库当前源码中的反馈功能；常规 HTTP 请求仍会向承载服务的网站基础设施暴露连接源 IP。</p>
        </div>
      </section>

      <section className="privacy-scan-panel panel" aria-labelledby="privacy-scan-title">
        <div className="panel-head">ENVIRONMENT SCAN // 环境信号</div>
        <div className="panel-body privacy-scan-body">
          <div className="privacy-scan-copy">
            <h2 id="privacy-scan-title">运行本机环境检测</h2>
            <p>将读取浏览器标识、插件与自动化提示、网络类型提示、区域偏好、媒体能力、少量字体及 Canvas/WebGL 特征，并只查询定位、相机、麦克风与通知的权限状态。不会请求当前位置、读取坐标、打开相机或麦克风，也不会弹出权限申请框。数量不是“指纹唯一性”或被追踪概率；本站没有全球用户群数据，无法可靠估算熵值。</p>
          </div>
          <div className="privacy-actions">
            <button type="button" className="btn btn-primary" onClick={handleScan} disabled={scanning}>
              {scanning ? '检测中…' : signals.length ? '重新检测' : '开始本机检测'}
            </button>
            {signals.length > 0 ? (
              <button type="button" className="btn btn-ghost" onClick={handleExport}>导出本地报告</button>
            ) : null}
            {signals.length > 0 ? (
              <button type="button" className="btn btn-ghost" onClick={clearResults}>清除本页结果</button>
            ) : null}
          </div>
          <div className="privacy-advanced-check">
            <h3>高级本地指纹特征（可选）</h3>
            <p>完成基础扫描后，可读取浏览器提供的 UA-CH 高熵字段（若支持），并由 OfflineAudioContext 本地合成音调计算摘要。不会调用麦克风、录音或发送网络请求。</p>
            <label className="privacy-consent">
              <input type="checkbox" checked={advancedConsent} disabled={!signals.length || scanning || advancedScanning} onChange={(event) => setAdvancedConsent(event.target.checked)} />
              <span>我了解高级检测可能显示设备型号、系统版本等更细信息，并同意在本机运行。</span>
            </label>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleAdvancedScan}
              disabled={!advancedConsent || !signals.length || scanning || advancedScanning}
            >
              {advancedScanning ? '高级检测中…' : '运行高级本地检测'}
            </button>
            {advancedError ? <p className="privacy-error" role="alert">{advancedError}</p> : null}
          </div>
          {scanError ? <p className="privacy-error" role="alert">{scanError}</p> : null}
          {signals.length > 0 ? (
            <div className="privacy-summary" role="status" aria-live="polite">
              <div><strong>{availableCount}</strong><span>项浏览器环境信号可读取</span></div>
              <div><strong>{signals.filter((signal) => signal.sensitivity === '可组合识别特征').length}</strong><span>项属于可组合区分特征</span></div>
              <p>这不是人群唯一性分数，也不表示网站一定能识别你。扫描时间：{scannedAt ? new Date(scannedAt).toLocaleString() : '刚刚'}。</p>
            </div>
          ) : null}
        </div>
      </section>

      {groups.length > 0 ? (
        <section className="privacy-results" aria-label="本机环境检测结果">
          {groups.map(([group, groupSignals]) => (
            <div className="privacy-signal-group-block" key={group}>
              <h2>{group}</h2>
              <div className="privacy-signal-grid">
                {groupSignals.map((signal) => <SignalCard key={signal.id} signal={signal} />)}
              </div>
            </div>
          ))}
        </section>
      ) : null}

      <section className="privacy-network-panel panel" aria-labelledby="privacy-network-title">
        <div className="panel-head">OPTIONAL NETWORK TEST // 可选网络检测</div>
        <div className="panel-body">
          <h2 id="privacy-network-title">WebRTC / STUN 地址检查</h2>
          <p>普通网页脚本无法直接读取你的公网 IP。此可选测试会让浏览器向 <code>{STUN_SERVER}</code> 发起一次 STUN/ICE 协商；该 STUN 服务会看到发起连接的公网地址，并可能返回网络候选地址。本测试不把结果发送给 FastDownloader，不会自动运行，也不会保存。仅勾选同意并点击按钮才会从本页触发；浏览器的 CSP <code>connect-src</code> 并不能阻止 WebRTC 连接，因此这不是可依赖的强制网络隔离措施。</p>
          <label className="privacy-consent">
            <input type="checkbox" checked={networkConsent} onChange={(event) => setNetworkConsent(event.target.checked)} />
            <span>我已阅读提示，允许浏览器连接上述 STUN 服务进行一次检测。</span>
          </label>
          <button type="button" className="btn btn-cyan" onClick={handleNetworkCheck} disabled={!networkConsent || networkChecking}>
            {networkChecking ? '正在连接 STUN…' : '开始 WebRTC 网络检测'}
          </button>
          {networkResult ? (
            <div className="privacy-network-result" role="status" aria-live="polite">
              <p>{networkResult.message}</p>
              {networkResult.candidates.length ? (
                <ul>
                  {networkResult.candidates.map((candidate) => (
                    <li key={`${candidate.type}|${candidate.protocol}|${candidate.address}`}>
                      <span>{CANDIDATE_LABELS[candidate.type]}</span>
                      <code>{candidate.address}</code>
                      <small>{candidate.protocol.toUpperCase()}</small>
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="privacy-caution">没有候选结果不代表绝对没有 IP 暴露；浏览器策略、VPN、代理和网络环境都会影响检测。</p>
            </div>
          ) : null}
        </div>
      </section>

      <section className="privacy-compare-panel panel" aria-labelledby="privacy-compare-title">
        <div className="panel-head">CROSS-ENVIRONMENT // 跨环境本地比较</div>
        <div className="panel-body">
          <h2 id="privacy-compare-title">比较多台设备或浏览器</h2>
          <p>先在当前环境运行检测并导出 JSON，再在另一个浏览器或设备运行检测。你可以一次导入最多 8 份旧报告逐一比较；每份文件最多 64 KiB，比较只在本机完成，文件不会上传或持久保存。报告可能暴露设备配置，请不要公开分享。</p>
          <div className="privacy-compare-actions">
            <input
              ref={fileInputRef}
              className="sr-only"
              type="file"
              accept="application/json,.json"
              multiple
              aria-label="选择此前导出的隐私检测报告"
              onChange={(event) => void handleImport(event.target.files)}
            />
            <button type="button" className="btn btn-ghost" onClick={() => fileInputRef.current?.click()}>
              导入本地旧报告
            </button>
            {networkResult?.candidates.length ? (
              <label className="privacy-export-network">
                <input type="checkbox" checked={includeNetworkInExport} onChange={(event) => setIncludeNetworkInExport(event.target.checked)} />
                导出文件包含 WebRTC 地址（默认不含）
              </label>
            ) : null}
          </div>
          {previousReports.map(({ name, report }, index) => (
            <p className="privacy-imported" key={`${name}-${report.createdAt}-${index}`}>
              对比基准 {index + 1}：{name} · {new Date(report.createdAt).toLocaleString()}
            </p>
          ))}
          {comparisons.map(({ name, report, result, matched }, index) => (
            <article className="privacy-comparison" role="status" aria-live="polite" key={`${name}-${report.createdAt}-${index}`}>
              <h3>{name}</h3>
              <p>{new Date(report.createdAt).toLocaleString()}</p>
              <strong>{result.matched} / {result.compared} 个共同字段完全相同</strong>
              <p>这是两份本地报告字段的精确匹配数，不是“同一用户”的概率或追踪结论。</p>
              <p>一致：{matched.length ? matched.map((id) => SIGNAL_NAMES[id] ?? id).join('、') : '没有完全一致的共同字段'}</p>
              {result.changed.length ? (
                <ul>{result.changed.map((id) => <li key={id}>{SIGNAL_NAMES[id] ?? id}：两次检测不同</li>)}</ul>
              ) : <p>共同字段没有变化。</p>}
              {result.onlyCurrent.length || result.onlyPrevious.length ? (
                <p>另有 {result.onlyCurrent.length + result.onlyPrevious.length} 项只出现在其中一份报告。</p>
              ) : null}
            </article>
          ))}
          {reportMessage ? <p className="privacy-report-message" role="status">{reportMessage}</p> : null}
        </div>
      </section>

      <footer className="privacy-limit-note">
        <h2>如何理解结果</h2>
        <ul>
          <li>网站可能组合多项普通信号形成浏览器指纹；相同信号不等于确定身份，不同信号也不代表无法关联。</li>
          <li>本工具只显示浏览器报告的权限状态，不读取实际位置、影像或声音；需要位置服务的网站应在明确授权后直接向用户说明用途。</li>
          <li>本工具不能读取你的浏览历史、其他网站的 Cookie/存储，也不能证明某个网站实际使用了指纹识别。</li>
          <li>本地自查不等于 0day 漏洞检测或安全认证；不会运行漏洞利用、绕过权限或尝试访问其他设备。</li>
          <li>可尝试限制第三方 Cookie、启用严格反跟踪、减少扩展和字体差异；这些设置可能影响网站兼容性，且不能保证完全匿名。</li>
        </ul>
      </footer>
    </div>
  );
}
