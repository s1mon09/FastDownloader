import { afterEach, describe, expect, it } from 'vitest';
import {
  githubLimitedUntil,
  isGitHubLimited,
  noteGitHubResponse,
  readRateLimitReset,
  resetGitHubLimit,
} from '../src/githubLimit';

/** 构造带 GitHub 限流响应头的响应 */
function response(headers: Record<string, string>): Response {
  return new Response(null, { status: 403, headers });
}

describe('GitHub 配额熔断', () => {
  afterEach(() => resetGitHubLimit());

  it('配额未耗尽时不进入熔断', () => {
    noteGitHubResponse(response({ 'x-ratelimit-remaining': '12', 'x-ratelimit-reset': '2000000000' }));
    expect(isGitHubLimited()).toBe(false);
    expect(githubLimitedUntil()).toBe(0);
  });

  it('剩余为 0 时按 reset 时间进入熔断，过期后自动恢复', () => {
    const resetSeconds = 2_000_000_000;
    noteGitHubResponse(
      response({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(resetSeconds) }),
    );
    expect(githubLimitedUntil()).toBe(resetSeconds * 1000);
    expect(isGitHubLimited(resetSeconds * 1000 - 1)).toBe(true);
    expect(isGitHubLimited(resetSeconds * 1000)).toBe(false);
  });

  it('缺少或非法 reset 时不建立熔断', () => {
    expect(readRateLimitReset(response({ 'x-ratelimit-remaining': '0' }))).toBeNull();
    expect(
      readRateLimitReset(response({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': 'abc' })),
    ).toBeNull();
    noteGitHubResponse(response({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': 'abc' }));
    expect(isGitHubLimited()).toBe(false);
  });

  it('连续响应取更晚的恢复时间，避免被较早的值缩短', () => {
    noteGitHubResponse(
      response({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '2000000000' }),
    );
    noteGitHubResponse(
      response({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '2000000100' }),
    );
    expect(githubLimitedUntil()).toBe(2_000_000_100_000);
  });
});
