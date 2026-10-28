/**
 * 镜像源测速缓存与「本机最快镜像」记忆
 *
 * 从 DownloadDialog 抽出的纯工具模块：
 * - 测速结果缓存只在内存中保存 5 分钟，跨弹窗复用，避免重复探测；
 * - 「本机最快镜像主机」记录到 localStorage，7 天后过期，
 *   下次打开弹窗时在测速完成前用它预排序。
 *
 * 两个函数都做了容错：localStorage 不可用（隐私模式、配额满）时只是放弃记忆，
 * 不影响下载流程。
 */

/** 测速结果缓存有效期（5 分钟），仅内存、不落 localStorage */
export const LATENCY_CACHE_TTL_MS = 5 * 60 * 1000;

/** 模块级测速缓存：url → { latency, at } */
const latencyCache = new Map<string, { latency: number; at: number }>();

/** 读取缓存，命中且未过期返回延迟值；过期则清理并返回 undefined */
export function readLatencyCache(url: string): number | undefined {
  const hit = latencyCache.get(url);
  if (!hit) return undefined;
  if (Date.now() - hit.at > LATENCY_CACHE_TTL_MS) {
    latencyCache.delete(url);
    return undefined;
  }
  return hit.latency;
}

/** 写入测速缓存 */
export function writeLatencyCache(url: string, latency: number): void {
  latencyCache.set(url, { latency, at: Date.now() });
}

/** 清空测速缓存（测试与调试用） */
export function clearLatencyCache(): void {
  latencyCache.clear();
}

const FAST_ORIGIN_KEY = 'ms_fast_mirror_origin';
const FAST_ORIGIN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface FastOrigin {
  origin: string;
  latency: number;
  at: number;
}

/** 取 URL 的 origin，非法 URL 返回 null */
export function urlOrigin(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** 读取上次记录的最快镜像主机；过期或格式非法时清理并返回 null */
export function readFastOrigin(): FastOrigin | null {
  try {
    const raw = localStorage.getItem(FAST_ORIGIN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FastOrigin>;
    if (
      typeof parsed.origin !== 'string'
      || typeof parsed.latency !== 'number'
      || typeof parsed.at !== 'number'
    ) {
      return null;
    }
    if (Date.now() - parsed.at > FAST_ORIGIN_TTL_MS) {
      localStorage.removeItem(FAST_ORIGIN_KEY);
      return null;
    }
    return { origin: parsed.origin, latency: parsed.latency, at: parsed.at };
  } catch {
    return null;
  }
}

/** 记录最快镜像主机；latency 为负（探测失败）时不记录 */
export function rememberFastOrigin(url: string, latency: number): void {
  const origin = urlOrigin(url);
  if (!origin || latency < 0) return;
  try {
    localStorage.setItem(
      FAST_ORIGIN_KEY,
      JSON.stringify({ origin, latency, at: Date.now() } satisfies FastOrigin),
    );
  } catch {
    /* localStorage 不可用时仅放弃记忆，不影响下载 */
  }
}

/**
 * 生成测速徽章文案与配色类。
 * 复用项目已有的 swap-tag 配色类：快=绿、一般=青、较慢=黄、未测出/测速中=暗。
 * latency 为 undefined 表示尚在测速，-1 表示探测未返回结果（超时或被 CDN 拦截）。
 *
 * 注意：探测使用 no-cors HEAD，无法区分「源真的不可用」与「HEAD 被拦截/重定向」，
 * 因此失败时只说「未测出」，不武断地宣称不可达，避免把可用镜像吓退。
 */
export function describeLatency(latency: number | undefined): { text: string; cls: string; hint: string } {
  if (latency === undefined) return { text: '测速中…', cls: 'tag-dim', hint: '正在从你的网络探测该源' };
  if (latency === -1) {
    return {
      text: '未测出',
      cls: 'tag-dim',
      hint: '测速未返回结果，该源通常仍可下载；已排到列表末尾',
    };
  }
  if (latency <= 300) return { text: `快 · ${latency}ms`, cls: 'tag-green', hint: '基于你当前网络的测速结果' };
  if (latency <= 800) return { text: `一般 · ${latency}ms`, cls: 'tag-cyan', hint: '基于你当前网络的测速结果' };
  return { text: `较慢 · ${latency}ms`, cls: 'tag-yellow', hint: '基于你当前网络的测速结果' };
}
