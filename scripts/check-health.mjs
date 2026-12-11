#!/usr/bin/env node
/**
 * 线上健康巡检：等价于 .github/workflows/sync-health-monitor.yml，
 * 但跑在本机或任意定时器（cron / 任务计划）上，不消耗 GitHub Actions 分钟数。
 *
 * 检查项与工作流保持一致：
 *   - /api/health 返回 status=ok
 *   - 定时同步 healthy 且未 stale
 *   - 没有持续失败的软件条目
 *
 * 用法:
 *   node scripts/check-health.mjs
 *   node scripts/check-health.mjs --json       # 输出完整 JSON（默认只打一行摘要）
 *   node scripts/check-health.mjs --quiet      # 仅在失败时输出，适合 cron
 *   node scripts/check-health.mjs --url https://api.kodao.site/api/health
 *   node scripts/check-health.mjs --help
 *
 * 退出码: 0 健康；1 异常（可直接交给 cron / 监控平台判断）
 *
 * 定时示例（每天 8:00）:
 *   crontab: 0 8 * * * cd /path/to/repo && /usr/bin/node scripts/check-health.mjs --quiet
 */
import { createPalette, printHelp } from './lib/cli.mjs';

const { dim, green, red } = createPalette();
const flags = process.argv.slice(2);

if (flags.includes('--help') || flags.includes('-h')) {
  printHelp({
    usage: '用法: node scripts/check-health.mjs [--json] [--quiet] [--url <health-url>]',
    details: [
      '  --json    输出完整健康 JSON（默认是一行摘要）',
      '  --quiet   仅在异常时输出',
      '  --url     覆盖检查地址，默认 https://api.kodao.site/api/health',
      '',
      '环境变量: HEALTH_URL / HEALTH_TIMEOUT_MS',
      '等价命令: npm run health',
    ],
  });
}

const urlIndex = flags.indexOf('--url');
const HEALTH_URL =
  (urlIndex >= 0 ? flags[urlIndex + 1] : undefined) ||
  process.env.HEALTH_URL ||
  'https://api.kodao.site/api/health';
const quiet = flags.includes('--quiet');
const asJson = flags.includes('--json');
const parsedTimeout = Number.parseInt(process.env.HEALTH_TIMEOUT_MS ?? '', 10);
const timeoutMs = Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 20_000;

function fail(message, detail) {
  console.error(`${red('unhealthy')} · ${message}`);
  if (detail) console.error(dim(detail));
  process.exit(1);
}

let response;
try {
  response = await fetch(HEALTH_URL, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': 'FastDownloader-Health-Check/1.0', Accept: 'application/json' },
  });
} catch (error) {
  fail(`请求失败 ${HEALTH_URL}`, error.message);
}

if (!response.ok) fail(`HTTP ${response.status} ${HEALTH_URL}`);

let health;
try {
  health = await response.json();
} catch (error) {
  fail(`响应不是合法 JSON（${HEALTH_URL}）`, error.message);
}

if (health.status !== 'ok') fail(`API status=${String(health.status)}`);

const sync = health.sync;
if (!sync || sync.healthy !== true || sync.stale === true) {
  fail('定时同步不健康或已过期', JSON.stringify(sync ?? null));
}

const persistentFailures = Array.isArray(sync.persistentFailures) ? sync.persistentFailures : [];
if (persistentFailures.length > 0) {
  fail(
    `持续同步失败 ${persistentFailures.length} 条`,
    persistentFailures
      .map((item) => `  · ${item.id}（连续 ${item.count} 次）：${item.error}`)
      .join('\n'),
  );
}

if (asJson) {
  console.log(
    JSON.stringify(
      {
        status: 'healthy',
        url: HEALTH_URL,
        lastBatchAt: sync.lastBatchAt,
        lastBatchSuccess: sync.lastBatchSuccess,
        lastBatchFailed: sync.lastBatchFailed,
        cyclesCompleted: sync.cyclesCompleted,
        catalogCount: health.catalogCount,
      },
      null,
      2,
    ),
  );
} else if (!quiet) {
  const parts = [
    green('healthy'),
    `最近一批 ${sync.lastBatchAt ?? '未知'}`,
    `成功 ${sync.lastBatchSuccess ?? 0} / 失败 ${sync.lastBatchFailed ?? 0}`,
    `周期 ${sync.cyclesCompleted ?? 0}`,
  ];
  if (Number.isFinite(health.catalogCount)) parts.push(`${health.catalogCount} 个软件`);
  console.log(parts.join(' · '));
}

process.exit(0);
