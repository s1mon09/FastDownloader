export type SignalSensitivity = '常见信息' | '可组合识别特征';

export interface PrivacySignal {
  id: string;
  label: string;
  group: string;
  value: string;
  sensitivity: SignalSensitivity;
  explanation: string;
}

export interface WebRtcCandidateFinding {
  address: string;
  type: 'host' | 'srflx' | 'prflx' | 'relay' | 'unknown';
  protocol: string;
}

export type WebRtcProbeStatus = 'complete' | 'timeout' | 'unsupported' | 'error';

export interface WebRtcProbeResult {
  status: WebRtcProbeStatus;
  server: string;
  candidates: WebRtcCandidateFinding[];
  message: string;
}

export interface PrivacyReport {
  format: 'fastdownloader-privacy-check';
  version: 1;
  createdAt: string;
  signals: Record<string, string>;
  network?: {
    server: string;
    candidates: WebRtcCandidateFinding[];
  };
}

export interface SignalComparison {
  compared: number;
  matched: number;
  changed: string[];
  onlyCurrent: string[];
  onlyPrevious: string[];
}

export const REPORT_FORMAT = 'fastdownloader-privacy-check' as const;
export const MAX_REPORT_BYTES = 64 * 1024;
export const STUN_SERVER = 'stun:stun.l.google.com:19302';

const SIGNAL_IDS = new Set([
  'browser',
  'operating_system',
  'language',
  'timezone',
  'screen',
  'viewport',
  'pixel_ratio',
  'color_depth',
  'hardware_concurrency',
  'device_memory',
  'touch_points',
  'color_scheme',
  'reduced_motion',
  'do_not_track',
  'global_privacy_control',
  'cookies_enabled',
  'fonts',
  'canvas_hash',
  'webgl_renderer',
  'webgl_version',
  'site_feedback_marker',
]);

const UNAVAILABLE = '浏览器未提供或无法读取';

type ExtendedNavigator = Navigator & {
  deviceMemory?: number;
  globalPrivacyControl?: boolean;
  userAgentData?: {
    brands?: Array<{ brand: string; version: string }>;
    platform?: string;
  };
};

function classifyBrowser(nav: ExtendedNavigator): string {
  const brands = nav.userAgentData?.brands ?? [];
  const brand = brands.find((item) => !/not.?a.?brand/i.test(item.brand));
  if (brand) return `${brand.brand} ${brand.version}`;

  const ua = nav.userAgent ?? '';
  const patterns: Array<[RegExp, string]> = [
    [/EdgA?\/(\d+)/, 'Edge'],
    [/Firefox\/(\d+)/, 'Firefox'],
    [/CriOS\/(\d+)/, 'Chrome iOS'],
    [/FxiOS\/(\d+)/, 'Firefox iOS'],
    [/Chrome\/(\d+)/, 'Chrome'],
    [/Version\/(\d+).*Safari/, 'Safari'],
    [/Safari\/(\d+)/, 'Safari'],
  ];
  for (const [pattern, name] of patterns) {
    const match = ua.match(pattern);
    if (match) return `${name} ${match[1]}`;
  }
  return ua ? '其他浏览器（版本信息已省略）' : UNAVAILABLE;
}

function classifyOperatingSystem(nav: ExtendedNavigator): string {
  const platform = nav.userAgentData?.platform || nav.platform || '';
  const ua = nav.userAgent ?? '';
  const source = `${platform} ${ua}`;
  if (/iPhone|iPad|iPod/i.test(source)) return 'iOS / iPadOS';
  if (/Android/i.test(source)) return 'Android';
  if (/Windows/i.test(source)) return 'Windows';
  if (/Macintosh|Mac OS|macOS/i.test(source)) return 'macOS';
  if (/Linux|X11/i.test(source)) return 'Linux';
  return platform || UNAVAILABLE;
}

function readFontCandidates(scope: Window): string {
  try {
    const canvas = scope.document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) return UNAVAILABLE;

    const sample = 'mmmmmmmmmmlliWW 0123456789';
    const size = 72;
    context.font = `${size}px monospace`;
    const baseline = context.measureText(sample).width;
    const candidates = [
      'Arial',
      'Arial Black',
      'Courier New',
      'Georgia',
      'Microsoft YaHei',
      'Noto Sans CJK SC',
      'PingFang SC',
      'Roboto',
      'Segoe UI',
      'Times New Roman',
    ];
    const likelyAvailable = candidates.filter((font) => {
      context.font = `${size}px "${font}", monospace`;
      return Math.abs(context.measureText(sample).width - baseline) > 0.1;
    });
    return likelyAvailable.length > 0 ? likelyAvailable.join('、') : '未检测到与基准不同的候选字体';
  } catch {
    return UNAVAILABLE;
  }
}

async function canvasSignature(scope: Window): Promise<string> {
  try {
    const canvas = scope.document.createElement('canvas');
    canvas.width = 280;
    canvas.height = 84;
    const context = canvas.getContext('2d');
    if (!context) return UNAVAILABLE;

    context.fillStyle = '#f0e8dc';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#d97757';
    context.fillRect(9, 9, 73, 23);
    context.font = '16px Arial, sans-serif';
    context.textBaseline = 'alphabetic';
    context.fillStyle = '#202020';
    context.fillText('Privacy check • 浏览器 012345', 12, 57);
    context.strokeStyle = '#3977a8';
    context.beginPath();
    context.arc(205, 43, 17, 0, Math.PI * 1.65);
    context.stroke();

    const bytes = new TextEncoder().encode(canvas.toDataURL());
    const digest = await scope.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  } catch {
    return UNAVAILABLE;
  }
}

function webGlDetails(scope: Window): { renderer: string; version: string } {
  try {
    const canvas = scope.document.createElement('canvas');
    const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!context) return { renderer: UNAVAILABLE, version: UNAVAILABLE };

    const debugInfo = context.getExtension('WEBGL_debug_renderer_info') as {
      UNMASKED_VENDOR_WEBGL: number;
      UNMASKED_RENDERER_WEBGL: number;
    } | null;
    const renderer = debugInfo
      ? `${String(context.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL))} / ${String(context.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL))}`
      : `浏览器隐藏详细 GPU 信息（${String(context.getParameter(context.RENDERER))}）`;
    const version = String(context.getParameter(context.VERSION) ?? UNAVAILABLE);
    const loseContext = context.getExtension('WEBGL_lose_context') as { loseContext?: () => void } | null;
    loseContext?.loseContext?.();
    return { renderer, version };
  } catch {
    return { renderer: UNAVAILABLE, version: UNAVAILABLE };
  }
}

/** 收集只留在内存中的环境信号；该函数不联网、不写入 storage，也不生成持久标识。 */
export async function collectEnvironmentSignals(scope: Window = window): Promise<PrivacySignal[]> {
  const nav = scope.navigator as ExtendedNavigator;
  const viewport = `${scope.innerWidth} × ${scope.innerHeight} CSS 像素`;
  const screenSize = `${scope.screen.width} × ${scope.screen.height} CSS 像素`;
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || UNAVAILABLE;
  const languages = nav.languages?.length ? nav.languages.join(', ') : nav.language || UNAVAILABLE;
  const orientation = scope.screen.orientation?.type;
  const screenValue = orientation ? `${screenSize} · ${orientation}` : screenSize;
  const webgl = webGlDetails(scope);
  const mql = (query: string): string => {
    try {
      return scope.matchMedia(query).matches ? '是' : '否';
    } catch {
      return UNAVAILABLE;
    }
  };
  let feedbackMarker = UNAVAILABLE;
  try {
    feedbackMarker = scope.localStorage.getItem('fd:device:v1') ? '存在（只检测是否存在，未读取标识值）' : '不存在';
  } catch {
    feedbackMarker = '本地存储不可读取';
  }

  const signals: PrivacySignal[] = [
    { id: 'browser', label: '浏览器家族与主版本', group: '浏览器标识', value: classifyBrowser(nav), sensitivity: '常见信息', explanation: '浏览器通常会向访问的网站提供家族与版本线索；本工具不导出完整 User-Agent。' },
    { id: 'operating_system', label: '操作系统类别', group: '浏览器标识', value: classifyOperatingSystem(nav), sensitivity: '常见信息', explanation: '系统类别会缩小设备环境范围，但单独不能识别个人。' },
    { id: 'language', label: '语言偏好', group: '区域与显示', value: languages, sensitivity: '常见信息', explanation: '语言及其顺序可与其他信号组合。' },
    { id: 'timezone', label: '时区', group: '区域与显示', value: timezone, sensitivity: '可组合识别特征', explanation: '时区可能透露大致地域；与语言、时间行为组合时更有区分度。' },
    { id: 'screen', label: '屏幕尺寸与方向', group: '区域与显示', value: screenValue, sensitivity: '可组合识别特征', explanation: '屏幕尺寸、方向可能随窗口或系统缩放变化。' },
    { id: 'viewport', label: '页面视口', group: '区域与显示', value: viewport, sensitivity: '可组合识别特征', explanation: '视口大小会因窗口尺寸、工具栏和页面布局变化。' },
    { id: 'pixel_ratio', label: '设备像素比', group: '区域与显示', value: Number.isFinite(scope.devicePixelRatio) ? String(scope.devicePixelRatio) : UNAVAILABLE, sensitivity: '可组合识别特征', explanation: '浏览器可报告 CSS 像素与物理像素的大致缩放关系。' },
    { id: 'color_depth', label: '屏幕色彩深度', group: '区域与显示', value: scope.screen.colorDepth ? `${scope.screen.colorDepth} bit` : UNAVAILABLE, sensitivity: '常见信息', explanation: '多为粗粒度显示能力信息。' },
    { id: 'hardware_concurrency', label: '逻辑处理器数', group: '设备能力', value: nav.hardwareConcurrency ? String(nav.hardwareConcurrency) : UNAVAILABLE, sensitivity: '可组合识别特征', explanation: '这是浏览器提供的近似并行能力，不等于 CPU 型号或核心真实数量。' },
    { id: 'device_memory', label: '设备内存估计', group: '设备能力', value: nav.deviceMemory ? `约 ${nav.deviceMemory} GiB（浏览器粗略值）` : UNAVAILABLE, sensitivity: '可组合识别特征', explanation: '仅部分浏览器提供，且通常经过粗化。' },
    { id: 'touch_points', label: '触控点上限', group: '设备能力', value: Number.isFinite(nav.maxTouchPoints) ? String(nav.maxTouchPoints) : UNAVAILABLE, sensitivity: '常见信息', explanation: '帮助判断设备是否支持多点触控。' },
    { id: 'color_scheme', label: '偏好配色', group: '浏览器偏好', value: mql('(prefers-color-scheme: dark)') === '是' ? '深色' : mql('(prefers-color-scheme: dark)') === '否' ? '浅色或未设置深色' : UNAVAILABLE, sensitivity: '常见信息', explanation: '网站可通过媒体查询读取系统深色模式偏好。' },
    { id: 'reduced_motion', label: '减少动态效果偏好', group: '浏览器偏好', value: mql('(prefers-reduced-motion: reduce)'), sensitivity: '常见信息', explanation: '辅助功能偏好可能会被网站读取。' },
    { id: 'do_not_track', label: 'Do Not Track 信号', group: '隐私设置', value: nav.doNotTrack === '1' ? '已启用' : nav.doNotTrack === '0' ? '未启用' : '未提供', sensitivity: '常见信息', explanation: '这是浏览器发送的偏好信号，不会自动阻止网站收集数据。' },
    { id: 'global_privacy_control', label: 'Global Privacy Control', group: '隐私设置', value: typeof nav.globalPrivacyControl === 'boolean' ? (nav.globalPrivacyControl ? '已启用' : '未启用') : '未提供', sensitivity: '常见信息', explanation: '这是部分浏览器提供的隐私偏好信号；网站是否遵从取决于服务方。' },
    { id: 'cookies_enabled', label: 'Cookie 功能状态', group: '隐私设置', value: typeof nav.cookieEnabled === 'boolean' ? (nav.cookieEnabled ? '浏览器允许' : '浏览器禁用') : UNAVAILABLE, sensitivity: '常见信息', explanation: '只检查浏览器能力标志，不创建或读取 Cookie。' },
    { id: 'fonts', label: '候选字体差异', group: '渲染特征', value: readFontCandidates(scope), sensitivity: '可组合识别特征', explanation: '这是对少量常见字体的本地测量，不是完整字体清单；受字体回退影响，可能误判。' },
    { id: 'canvas_hash', label: 'Canvas 渲染摘要', group: '渲染特征', value: await canvasSignature(scope), sensitivity: '可组合识别特征', explanation: '摘要由本机 Canvas 测试图像计算，不上传；它不是用户 ID，也不保存在浏览器。' },
    { id: 'webgl_renderer', label: 'WebGL/GPU 渲染器', group: '渲染特征', value: webgl.renderer, sensitivity: '可组合识别特征', explanation: '浏览器可能隐藏或规范化 GPU 信息；暴露的渲染器字符串可与其他信号组合。' },
    { id: 'webgl_version', label: 'WebGL 版本', group: '渲染特征', value: webgl.version, sensitivity: '常见信息', explanation: '用于描述图形接口实现；本工具不会运行 GPU 基准测试。' },
    { id: 'site_feedback_marker', label: '本站反馈去重标记', group: '本站本地数据', value: feedbackMarker, sensitivity: '常见信息', explanation: '仅读取 fd:device:v1 是否存在，不读取或导出其标识值，也不会创建该项。' },
  ];
  return signals;
}

function parseCandidate(candidate: RTCIceCandidate): WebRtcCandidateFinding | null {
  const raw = candidate.candidate.trim();
  const parts = raw.split(/\s+/);
  const typePart = parts.indexOf('typ');
  const typeRaw = candidate.type ?? (typePart >= 0 ? parts[typePart + 1] : undefined) ?? 'unknown';
  const allowedTypes = new Set(['host', 'srflx', 'prflx', 'relay']);
  const type = (allowedTypes.has(typeRaw) ? typeRaw : 'unknown') as WebRtcCandidateFinding['type'];
  const address = candidate.address ?? (parts.length > 4 ? parts[4] : '');
  if (!address) return null;
  return {
    address: address.slice(0, 255),
    type,
    protocol: (candidate.protocol ?? parts[2] ?? 'unknown').slice(0, 16).toLowerCase(),
  };
}

/** 仅在用户明确点击后创建一次 STUN 请求；不访问 FastDownloader API 或保存结果。 */
export async function runWebRtcExposureCheck(timeoutMs = 7000): Promise<WebRtcProbeResult> {
  const server = STUN_SERVER;
  const PeerConnection = window.RTCPeerConnection;
  if (typeof PeerConnection !== 'function') {
    return { status: 'unsupported', server, candidates: [], message: '此浏览器或内嵌 WebView 不支持 WebRTC ICE 检测。' };
  }

  let peer: RTCPeerConnection;
  try {
    peer = new PeerConnection({ iceServers: [{ urls: server }] });
  } catch {
    return { status: 'error', server, candidates: [], message: '浏览器拒绝启动 WebRTC 检测。' };
  }

  const candidates = new Map<string, WebRtcCandidateFinding>();
  let timer: number | undefined;
  try {
    return await new Promise<WebRtcProbeResult>((resolve) => {
      let settled = false;
      const finish = (status: WebRtcProbeStatus, message: string) => {
        if (settled) return;
        settled = true;
        if (timer !== undefined) window.clearTimeout(timer);
        resolve({ status, server, candidates: [...candidates.values()], message });
      };
      timer = window.setTimeout(() => {
        finish(
          'timeout',
          candidates.size
            ? '检测超时，以下是截止前发现的候选地址。'
            : '在时限内没有获得候选地址；这不代表没有公网 IP 暴露。',
        );
      }, timeoutMs);
      peer.onicecandidate = (event) => {
        if (event.candidate) {
          const finding = parseCandidate(event.candidate);
          if (finding) candidates.set(`${finding.type}|${finding.protocol}|${finding.address}`, finding);
        } else {
          finish('complete', candidates.size
            ? 'ICE 收集完成。候选地址只显示在本机页面中。'
            : '未收到 ICE 候选地址；浏览器可能隐藏了地址或网络阻止了检测。');
        }
      };
      peer.onicegatheringstatechange = () => {
        if (peer.iceGatheringState === 'complete') {
          finish('complete', candidates.size
            ? 'ICE 收集完成。候选地址只显示在本机页面中。'
            : '未收到 ICE 候选地址；浏览器可能隐藏了地址或网络阻止了检测。');
        }
      };
      void (async () => {
        try {
          peer.createDataChannel('privacy-check');
          const offer = await peer.createOffer();
          await peer.setLocalDescription(offer);
        } catch {
          finish('error', 'WebRTC 协商失败；请检查浏览器权限或网络策略。');
        }
      })();
    });
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
    peer.onicecandidate = null;
    peer.onicegatheringstatechange = null;
    peer.close();
  }
}

export function buildPrivacyReport(
  signals: PrivacySignal[],
  createdAt = new Date().toISOString(),
  network?: WebRtcProbeResult,
  includeNetwork = false,
): PrivacyReport {
  const report: PrivacyReport = {
    format: REPORT_FORMAT,
    version: 1,
    createdAt,
    signals: Object.fromEntries(signals.map(({ id, value }) => [id, value])),
  };
  if (includeNetwork && network?.candidates.length) {
    report.network = {
      server: network.server,
      candidates: network.candidates.map(({ address, type, protocol }) => ({ address, type, protocol })),
    };
  }
  return report;
}

export function parsePrivacyReport(text: string): PrivacyReport {
  if (text.length > MAX_REPORT_BYTES) throw new Error('报告文件过大（上限 64 KiB）。');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('文件不是有效的 JSON 报告。');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('报告结构无效。');
  const value = parsed as Record<string, unknown>;
  if (value.format !== REPORT_FORMAT) throw new Error('这不是 FastDownloader 隐私自查报告。');
  if (value.version !== 1) throw new Error('报告版本不受支持。');
  if (typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt))) throw new Error('报告时间无效。');
  if (!value.signals || typeof value.signals !== 'object' || Array.isArray(value.signals)) throw new Error('报告特征数据无效。');

  const source = value.signals as Record<string, unknown>;
  const signals: Record<string, string> = {};
  for (const [key, entry] of Object.entries(source)) {
    if (!SIGNAL_IDS.has(key) || typeof entry !== 'string' || entry.length > 2000) {
      throw new Error('报告包含无效或未知的特征字段。');
    }
    signals[key] = entry;
  }

  let network: PrivacyReport['network'];
  if (value.network !== undefined) {
    if (!value.network || typeof value.network !== 'object' || Array.isArray(value.network)) throw new Error('报告中的网络数据无效。');
    const input = value.network as Record<string, unknown>;
    if (typeof input.server !== 'string' || input.server.length > 255 || !Array.isArray(input.candidates) || input.candidates.length > 32) {
      throw new Error('报告中的网络数据无效。');
    }
    const candidates: WebRtcCandidateFinding[] = [];
    for (const item of input.candidates) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('报告中的候选地址无效。');
      const candidate = item as Record<string, unknown>;
      const types = ['host', 'srflx', 'prflx', 'relay', 'unknown'];
      if (typeof candidate.address !== 'string' || candidate.address.length === 0 || candidate.address.length > 255
        || typeof candidate.protocol !== 'string' || candidate.protocol.length > 16
        || typeof candidate.type !== 'string' || !types.includes(candidate.type)) {
        throw new Error('报告中的候选地址无效。');
      }
      candidates.push({
        address: candidate.address,
        protocol: candidate.protocol,
        type: candidate.type as WebRtcCandidateFinding['type'],
      });
    }
    network = { server: input.server, candidates };
  }

  return {
    format: REPORT_FORMAT,
    version: 1,
    createdAt: value.createdAt,
    signals,
    ...(network ? { network } : {}),
  };
}

export function compareSignalMaps(
  current: Record<string, string>,
  previous: Record<string, string>,
): SignalComparison {
  const currentKeys = new Set(Object.keys(current));
  const previousKeys = new Set(Object.keys(previous));
  const shared = [...currentKeys].filter((key) => previousKeys.has(key));
  const changed = shared.filter((key) => current[key] !== previous[key]);
  return {
    compared: shared.length,
    matched: shared.length - changed.length,
    changed,
    onlyCurrent: [...currentKeys].filter((key) => !previousKeys.has(key)),
    onlyPrevious: [...previousKeys].filter((key) => !currentKeys.has(key)),
  };
}
