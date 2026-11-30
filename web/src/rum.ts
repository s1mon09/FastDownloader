/**
 * 前端 RUM（Real User Monitoring）：采集 Core Web Vitals 并在页面隐藏时匿名上报。
 *
 * 采集 LCP / INP / CLS / TTFB 四项指标，通过 sendBeacon 上报到后端 /api/rum
 * （载荷不含 IP、Cookie、用户标识等可识别信息）。
 * 仅在生产构建启用；浏览器不支持对应 PerformanceObserver 入口时自动跳过。
 */
import { API_BASE } from './api';

/** 上报载荷（与后端 workers/src/routes/rum.ts 的字段约定保持一致） */
interface RumPayload {
  lcp?: number;
  inp?: number;
  cls?: number;
  ttfb?: number;
  path: string;
  device: 'mobile' | 'desktop';
  conn?: string;
}

export function initRum(): void {
  // 直接从隐私自查页进入时，不建立性能观察器、计时器或上报事件。
  const pagePath = location.pathname;
  if (pagePath.replace(/\/+$/, '') === '/privacy-check') return;
  if (!import.meta.env.PROD) return;
  if (typeof PerformanceObserver === 'undefined') return;
  // 采样上报：随机取约 1/4 的页面浏览量。每次上报 = 1 次 POST（无预检），
  // 全量上报会线性消耗 Workers 每日请求额度；抽样对 p75 等百分位统计影响可忽略。
  if (Math.random() >= 0.25) return;

  const metrics: Omit<RumPayload, 'path' | 'device' | 'conn'> = {};

  /** 注册单个入口类型的观察器；浏览器不支持时静默跳过 */
  const observe = (
    type: string,
    cb: (entries: PerformanceEntry[]) => void,
    extra?: Record<string, unknown>,
  ) => {
    try {
      const po = new PerformanceObserver((list) => cb(list.getEntries() as PerformanceEntry[]));
      po.observe({ type, buffered: true, ...extra } as PerformanceObserverInit);
    } catch {
      /* 不支持该入口类型，忽略 */
    }
  };

  // LCP：保留最后一次候选（用户交互后浏览器会停止上报，最终值即稳定值）
  observe('largest-contentful-paint', (entries) => {
    const last = entries[entries.length - 1];
    if (last) metrics.lcp = last.startTime;
  });

  // CLS：累计「非用户输入引起」的布局偏移
  let cls = 0;
  observe('layout-shift', (entries) => {
    for (const e of entries) {
      const entry = e as PerformanceEntry & { hadRecentInput?: boolean; value?: number };
      if (!entry.hadRecentInput && typeof entry.value === 'number') cls += entry.value;
    }
    metrics.cls = cls;
  });

  // INP：取交互事件中最长的一次处理耗时（近似指标）
  let maxEvent = 0;
  observe(
    'event',
    (entries) => {
      for (const e of entries) {
        const entry = e as PerformanceEntry & { interactionId?: number };
        if (entry.interactionId && typeof entry.duration === 'number' && entry.duration > maxEvent) {
          maxEvent = entry.duration;
        }
      }
      if (maxEvent > 0) metrics.inp = maxEvent;
    },
    { durationThreshold: 40 },
  );

  // TTFB：取自导航计时
  const nav = performance.getEntriesByType('navigation')[0] as
    | PerformanceNavigationTiming
    | undefined;
  if (nav) metrics.ttfb = nav.responseStart;

  let sent = false;
  const send = () => {
    if (sent) return;
    sent = true;
    const payload: RumPayload = {
      ...metrics,
      path: pagePath,
      device: window.innerWidth < 768 ? 'mobile' : 'desktop',
      conn: (navigator as Navigator & { connection?: { effectiveType?: string } }).connection
        ?.effectiveType,
    };
    try {
      const body = JSON.stringify(payload);
      const beaconSent = typeof navigator.sendBeacon === 'function'
        && navigator.sendBeacon(`${API_BASE}/api/rum`, body);
      if (!beaconSent && typeof fetch === 'function') {
        // 使用 text/plain（CORS 安全列表类型）：与 sendBeacon 字符串体一致，
        // 不会额外触发 OPTIONS 预检，单次上报只消耗 1 次 Worker 请求。
        // 服务端按文本读取后再 JSON.parse，不依赖 Content-Type。
        void fetch(`${API_BASE}/api/rum`, {
          method: 'POST',
          body,
          keepalive: true,
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        }).catch(() => undefined);
      }
    } catch {
      /* 上报失败不影响页面 */
    }
  };

  // 页面隐藏 / 卸载时上报，保证提前离开的会话指标不丢失
  window.addEventListener('pagehide', send);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') send();
  });

  // 可见时就先兜底上报一次：隐藏/卸载阶段发出的 beacon 常被浏览器取消，
  // 控制台会留下 net::ERR_ABORTED。提前在可见状态下发送，绝大多数会话都能拿到干净的 204 响应。
  // 代价是 CLS/INP 只统计到这一刻（约 15s），足以覆盖首屏骨架屏切换等主要布局偏移；
  // pagehide / visibilitychange 仍保留，供 15s 内就离开的会话上报。
  window.setTimeout(send, 15000);
}
