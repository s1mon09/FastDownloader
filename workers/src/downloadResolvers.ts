/**
 * 运行时下载地址解析器
 *
 * 少数上游不提供稳定直链：下载地址由「下载页 → 选择版本 → 选择镜像服务器」
 * 两步表单换取一次性签名链接（如 TechPowerUp 的 GPU-Z）。这类条目不能把
 * 某一时刻的签名链接写进 catalog（几小时后必然 404），只能在用户点击下载时
 * 现场解析。
 *
 * 解析结果按版本做 isolate 内存缓存（签名有效期约 12 小时，缓存 10 分钟足够
 * 覆盖一次下载过程的重复请求，又能在上游刷新 token 后自然失效）。
 */

/** 依赖注入，便于单元测试替换 fetch 与时钟 */
export interface ResolverDeps {
  fetchImpl?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
}

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/** GPU-Z 官方下载页：列出最近多个版本及其表单 id */
const GPUZ_PAGE = 'https://www.techpowerup.com/download/techpowerup-gpu-z/';

/** 签名直链的合法主机与路径形态（us1-dl ~ us9-dl） */
const TECH_POWER_UP_FILE_URL = /^https:\/\/us\d+-dl\.techpowerup\.com\/files\/[^/]+\/\d+\//;

const CACHE_TTL_MS = 10 * 60 * 1000;
/** 单次解析的总时间预算：页面 + 服务器列表 + 镜像选择共用一个截止时间 */
const DEFAULT_TIMEOUT_MS = 12000;
/** 单个请求最长等待时间，避免一次慢响应吃光全部预算 */
const MAX_REQUEST_MS = 6000;
/** 预算耗尽时仍允许的最小尝试时间 */
const MIN_REQUEST_MS = 1500;

const resolveCache = new Map<string, { url: string; exp: number }>();

/** 清空解析缓存（测试用） */
export function clearDownloadResolverCache(): void {
  resolveCache.clear();
}

/** 判断主机是否为 TechPowerUp 的签名文件服务器 */
export function isTechPowerUpFileHost(host: string): boolean {
  return /^us\d+-dl\.techpowerup\.com$/.test(host);
}

function withTimeout(deadline: number, now: () => number): { signal: AbortSignal; done: () => void } {
  const remaining = Math.min(MAX_REQUEST_MS, Math.max(MIN_REQUEST_MS, deadline - now()));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), remaining);
  return { signal: controller.signal, done: () => clearTimeout(timer) };
}

/**
 * 从 GPU-Z 下载页中按版本找到标准版安装包的表单 id。
 *
 * 页面同时列出「标准版」与「ASUS ROG 主题版」，两者文件名不同
 * （`GPU-Z.<version>.exe` / `GPU-Z_ASUS_ROG_<version>.exe`），必须精确匹配前者。
 */
export function findGpuZFileId(html: string, version: string): string | null {
  const expected = `GPU-Z.${version}.exe`;
  for (const block of html.matchAll(/<li class="file[\s\S]*?<\/li>/g)) {
    const filename = /class="filename"[^>]*>([^<]+)</.exec(block[0])?.[1]?.trim();
    if (filename !== expected) continue;
    const id = /name="id"\s+value="(\d+)"/.exec(block[0])?.[1];
    if (id) return id;
  }
  return null;
}

/**
 * 解析 GPU-Z 指定版本的真实下载地址。
 *
 * 流程：
 * 1. 抓下载页，按 `GPU-Z.<version>.exe` 文件名找到对应表单隐藏的 `id`；
 * 2. POST `id`，拿到带 `server_id` 的镜像服务器列表；
 * 3. 依次 POST `id + server_id`，取第一个 302 到 `us*-dl.techpowerup.com/files/...` 的地址。
 *
 * 任一步失败返回 null，由调用方决定降级方式（不要返回 HTML 页面冒充安装包）。
 */
export async function resolveTechPowerUpGpuZ(
  version: string,
  deps: ResolverDeps = {},
): Promise<string | null> {
  const now = deps.now?.() ?? Date.now();
  const cached = resolveCache.get(version);
  if (cached && cached.exp > now) return cached.url;

  const fetchImpl = deps.fetchImpl ?? fetch;
  const nowFn = deps.now ?? Date.now;
  const deadline = now + (deps.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const request = async (url: string, init: RequestInit): Promise<Response | null> => {
    if (nowFn() >= deadline) return null;
    const { signal, done } = withTimeout(deadline, nowFn);
    try {
      return await fetchImpl(url, {
        ...init,
        redirect: 'manual',
        signal,
        headers: {
          'User-Agent': BROWSER_UA,
          Referer: GPUZ_PAGE,
          ...(init.headers as Record<string, string> | undefined),
        },
      });
    } catch {
      return null;
    } finally {
      done();
    }
  };

  const pageRes = await request(GPUZ_PAGE, {
    method: 'GET',
    headers: { Accept: 'text/html,application/xhtml+xml' },
  });
  if (!pageRes?.ok) return null;
  const pageHtml = await pageRes.text();

  // 每个文件是独立的 <li class="file"> 块，块内依次是文件名、校验和、含隐藏 id 的表单。
  // 按块匹配而不是「文件名后 400 字符内找 id」：校验和区块会把两者拉开，
  // 固定窗口会漏匹配或误连到下一个文件的表单。
  const id = findGpuZFileId(pageHtml, version);
  if (!id) return null;

  const formHeaders = { 'Content-Type': 'application/x-www-form-urlencoded' };
  const serverRes = await request(GPUZ_PAGE, {
    method: 'POST',
    headers: formHeaders,
    body: `id=${id}`,
  });
  if (!serverRes?.ok) return null;
  const serverHtml = await serverRes.text();

  const serverIds: string[] = [];
  for (const match of serverHtml.matchAll(/name="server_id"\s+value="(\d+)"/g)) {
    if (!serverIds.includes(match[1])) serverIds.push(match[1]);
  }
  if (serverIds.length === 0) return null;

  // 只尝试前 4 个镜像服务器：正常情况下第一个即可返回 302，
  // 过多尝试会拖慢用户下载且在服务器端留下无谓请求。
  for (const serverId of serverIds.slice(0, 4)) {
    const redirectRes = await request(GPUZ_PAGE, {
      method: 'POST',
      headers: formHeaders,
      body: `id=${id}&server_id=${serverId}`,
    });
    if (!redirectRes) continue;
    const location = redirectRes.headers.get('Location');
    try {
      await redirectRes.body?.cancel();
    } catch {
      /* 释放响应体失败不影响解析 */
    }
    if (location && TECH_POWER_UP_FILE_URL.test(location)) {
      if (resolveCache.size > 100) resolveCache.clear();
      resolveCache.set(version, { url: location, exp: now + CACHE_TTL_MS });
      return location;
    }
  }
  return null;
}
