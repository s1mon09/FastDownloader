#!/usr/bin/env node
/**
 * 部署后冒烟检查
 *
 * 在 GitHub Actions 部署完成后运行，验证两条链路真的生效：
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
];

const RETRIES = 6;
const RETRY_DELAY_MS = 5000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function checkOnce(check) {
  const res = await fetch(check.url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'FastDownloader-Deploy-Smoke/1.0' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (!check.validate(text)) throw new Error('响应内容不符合预期');
}

async function main() {
  const failures = [];
  for (const check of CHECKS) {
    let lastError = null;
    let passed = false;
    for (let attempt = 1; attempt <= RETRIES; attempt += 1) {
      try {
        await checkOnce(check);
        passed = true;
        console.log(`✓ ${check.name} (${check.url})`);
        break;
      } catch (error) {
        lastError = error;
        console.log(`… ${check.name} 第 ${attempt}/${RETRIES} 次失败: ${error.message}`);
        if (attempt < RETRIES) await sleep(RETRY_DELAY_MS);
      }
    }
    if (!passed) {
      failures.push(`${check.name}: ${lastError?.message ?? '未知错误'}`);
    }
  }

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
