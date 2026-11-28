/**
 * GitHub API 速率限制熔断
 *
 * Cloudflare Worker 共享出口 IP，GitHub API 的匿名配额（60/h）极易被多条目
 * 同步瞬间打满；即使配置了 token（5000/h），异常情况下也可能耗尽。配额耗尽后
 * GitHub 返回 403 + `x-ratelimit-remaining: 0`，继续请求只会在每个条目上重复
 * 等待一次注定失败的往返。
 *
 * 这里按 isolate 记录一个「限流截止时间」：
 *   - 收到剩余配额为 0 的响应时，用 `x-ratelimit-reset` 记录恢复时间；
 *   - 下一次 GitHub API 请求前先检查，未恢复则直接失败，让调用方走
 *     Atom 发布流 / 旧缓存等不消耗配额的回退路径。
 *
 * 状态只存内存（isolate 级）：批内共享即可阻止同批剩余条目继续撞墙，
 * 且不会额外消耗 KV 写入。跨 isolate 的精确共享不是必需项。
 */

/** 限流恢复时间戳（毫秒）；0 表示当前未限流 */
let limitedUntil = 0;

/** 从 GitHub 响应头读取限流截止时间；未耗尽配额时返回 null */
export function readRateLimitReset(resp: Response): number | null {
  if (resp.headers.get('x-ratelimit-remaining') !== '0') return null;
  const reset = Number(resp.headers.get('x-ratelimit-reset'));
  if (!Number.isFinite(reset) || reset <= 0) return null;
  return reset * 1000;
}

/** 记录一次 GitHub 响应：配额耗尽时更新熔断截止时间（取更晚者） */
export function noteGitHubResponse(resp: Response): void {
  const until = readRateLimitReset(resp);
  if (until !== null && until > limitedUntil) limitedUntil = until;
}

/** 当前是否处于 GitHub 限流熔断期 */
export function isGitHubLimited(now = Date.now()): boolean {
  return now < limitedUntil;
}

/** 限流恢复时间（毫秒）；未限流时为 0 */
export function githubLimitedUntil(): number {
  return limitedUntil;
}

/** 重置熔断状态（仅测试使用） */
export function resetGitHubLimit(): void {
  limitedUntil = 0;
}
