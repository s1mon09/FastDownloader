#!/usr/bin/env node
/**
 * 部署后冒烟检查
 *
 * 在部署完成后运行（本地 `npm run deploy` 或 GitHub Actions），验证两条链路真的生效：
 * - Worker（api.kodao.site）：根路由、软件元数据、RSS/JSON Feed
 * - Pages（kodao.site）：首页与详情页
 *
 * 每次请求失败会重试，给 Cloudflare 边缘传播留出时间；
 * 任一项最终失败则以非零退出码结束，让工作流显式失败。
 */
const CHECKS = [
  {
    name: 'API 根路由',
    url: 'https://api.kodao.site/',
    validate: (text) => text.includes('/api/software/:id') && text.includes('/feed.xml'),
  },
  {
    name: 'API 健康检查',
    url: 'https://api.kodao.site/api/health',
    validate: (text) => {
      try {
        const data = JSON.parse(text);
        return data.status === 'ok' && Number.isFinite(data.catalogCount);
      } catch {
        return false;
      }
    },
  },
  {
    name: '软件元数据',
    url: 'https://api.kodao.site/api/software/python',
    validate: (text) => text.includes('"apiVersion"') && text.includes('"platforms"'),
  },
  {
    name: 'RSS 订阅',
    url: 'https://api.kodao.site/feed.xml',
    validate: (text) => text.includes('<rss version="2.0"') && text.includes('<item>'),
  },
  {
    name: 'JSON Feed',
    url: 'https://api.kodao.site/feed.json',
    validate: (text) => text.includes('jsonfeed.org/version/1.1') && text.includes('"items"'),
  },
  {
    name: '站点首页',
    url: 'https://kodao.site/',
    validate: (text) => text.length > 500,
  },
  {
    name: '软件详情页',
    url: 'https://kodao.site/software/python-3.14.6/',
    validate: (text) => text.includes('Python') && text.includes('历史版本'),
  },
  {
    name: 'PWA Manifest',
    url: 'https://kodao.site/manifest.webmanifest',
    validate: (text) => {
      try {
        const data = JSON.parse(text);
        return typeof data.name === 'string' && Array.isArray(data.icons) && data.icons.length > 0;
      } catch {
        return false;
      }
    },
  },
  {
    name: 'Service Worker',
    url: 'https://kodao.site/sw.js',
    validate: (text) => text.length > 100 && text.includes('precacheAndRoute') && text.includes('self.skipWaiting'),
  },
];

const RETRIES = 6;
const RETRY_DELAY_MS = 5000;
const parsedTimeout = Number.parseInt(process.env.SMOKE_TIMEOUT_MS ?? '', 10);
const REQUEST_TIMEOUT_MS = Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 15000;
const parsedTotalTimeout = Number.parseInt(process.env.SMOKE_TOTAL_TIMEOUT_MS ?? '', 10);
const TOTAL_TIMEOUT_MS = Number.isFinite(parsedTotalTimeout) && parsedTotalTimeout > 0 ? parsedTotalTimeout : 600_000;
const parsedConcurrency = Number.parseInt(process.env.SMOKE_CONCURRENCY ?? '', 10);
const CONCURRENCY = Number.isFinite(parsedConcurrency) && parsedConcurrency > 0 ? parsedConcurrency : 3;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function mapLimit(items, limit, mapper) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await mapper(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function withHardTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
    timer.unref?.();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function fetchText(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      headers: { 'User-Agent': 'FastDownloader-Deploy-Smoke/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function checkOnce(check, timeoutMs) {
  await withHardTimeout((async () => {
    const text = await fetchText(check.url, timeoutMs);
    if (!check.validate(text)) throw new Error('响应内容不符合预期');
  })(), timeoutMs + 1000, '请求超时');
}

async function main() {
  const deadline = Date.now() + TOTAL_TIMEOUT_MS;
  const outcomes = await mapLimit(CHECKS, CONCURRENCY, async (check) => {
    let lastError = null;
    for (let attempt = 1; attempt <= RETRIES; attempt += 1) {
      const remaining = deadline - Date.now();
      if (remaining <= 1000) {
        lastError = new Error('总超时');
        break;
      }
      try {
        await checkOnce(check, Math.min(REQUEST_TIMEOUT_MS, remaining - 1000));
        console.log(`✓ ${check.name} (${check.url})`);
        return { check, passed: true };
      } catch (error) {
        lastError = error;
        console.log(`… ${check.name} 第 ${attempt}/${RETRIES} 次失败: ${error.message}`);
        if (attempt < RETRIES) {
          const delay = Math.min(RETRY_DELAY_MS, Math.max(0, deadline - Date.now()));
          if (delay > 0) await sleep(delay);
        }
      }
    }
    return { check, passed: false, error: lastError };
  });

  const failures = outcomes
    .filter((outcome) => !outcome.passed)
    .map((outcome) => `${outcome.check.name}: ${outcome.error?.message ?? '未知错误'}`);
  if (failures.length > 0) {
    console.error('\n部署冒烟检查失败:');
    for (const failure of failures) console.error(`- ${failure}`);
    process.exit(1);
  }
  console.log('\n全部冒烟检查通过');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
