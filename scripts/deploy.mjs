#!/usr/bin/env node
/**
 * 本地部署：替代 .github/workflows/deploy.yml，把「校验 → 构建 → 发布 → 冒烟」跑在本机。
 *
 * 为什么需要它：GitHub Actions 免费分钟数用完后，push 到 main 既不会部署也不会报错，
 * 线上会悄悄停在旧版本。这个脚本把同一条链路搬到本地，一条命令走完。
 *
 * 用法:
 *   node scripts/deploy.mjs                  # 校验 + 构建 + 发布 Worker 与 Pages + 冒烟
 *   node scripts/deploy.mjs --web-only       # 只发前端（改样式/文案时最省时间）
 *   node scripts/deploy.mjs --worker-only    # 只发后端
 *   node scripts/deploy.mjs --skip-check     # 跳过本地 CI（确认刚跑过时用）
 *   node scripts/deploy.mjs --skip-build     # 复用 web/dist（--skip-check 时才有意义）
 *   node scripts/deploy.mjs --skip-smoke     # 跳过部署后冒烟
 *   node scripts/deploy.mjs --skip-indexnow  # 跳过搜索引擎提交
 *   node scripts/deploy.mjs --dry-run        # 只打印将要执行的命令
 *   node scripts/deploy.mjs --help
 *
 * 凭据（按优先级）:
 *   1. 环境变量 CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID
 *   2. 仓库根目录 .env.local（已加入 .gitignore，不会提交）
 *   3. 本机 `npx wrangler login` 的 OAuth 登录态（脚本检测不到时直接沿用）
 *
 * Pages 项目名默认 mirror-download-station，可用 CLOUDFLARE_PAGES_PROJECT 覆盖。
 */
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createPalette,
  formatMs,
  loadEnvFiles,
  nodeOptionsWithTypeStripping,
  npmBin,
  printHelp,
  spawnStep,
} from './lib/cli.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const wranglerBin = join(
  root,
  'workers',
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler',
);
const { dim, bold, green, red, cyan, yellow } = createPalette();

const flags = new Set(process.argv.slice(2));
if (flags.has('--help') || flags.has('-h')) {
  printHelp({
    usage: '用法: node scripts/deploy.mjs [--web-only | --worker-only] [--skip-check] [--skip-build] [--skip-smoke] [--skip-indexnow] [--dry-run]',
    details: [
      '  --web-only       只构建并发布 Pages，跳过 Worker',
      '  --worker-only    只发布 Worker，跳过前端构建与 Pages',
      '  --skip-check     跳过本地 CI（npm run ci）',
      '  --skip-build     复用现有 web/dist',
      '  --skip-smoke     跳过部署后线上冒烟',
      '  --skip-indexnow  跳过 IndexNow 提交',
      '  --dry-run        只打印将执行的命令，不实际发布',
      '',
      '凭据：.env.local 里的 CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID，或本机 wrangler login。',
    ],
  });
}

const dryRun = flags.has('--dry-run');
const webOnly = flags.has('--web-only');
const workerOnly = flags.has('--worker-only');
const skipCheck = flags.has('--skip-check');
const skipBuild = flags.has('--skip-build') || workerOnly;
const skipSmoke = flags.has('--skip-smoke');
const skipIndexNow = flags.has('--skip-indexnow');

if (webOnly && workerOnly) {
  console.error('--web-only 与 --worker-only 不能同时使用');
  process.exit(1);
}

loadEnvFiles(root);

const apiBase = process.env.VITE_API_BASE || 'https://api.kodao.site';
const pagesProject = process.env.CLOUDFLARE_PAGES_PROJECT || 'mirror-download-station';
const hasToken = Boolean(process.env.CLOUDFLARE_API_TOKEN);
const hasAccount = Boolean(process.env.CLOUDFLARE_ACCOUNT_ID);
const buildEnv = {
  VITE_API_BASE: apiBase,
  NODE_OPTIONS: nodeOptionsWithTypeStripping(),
};

function git(...args) {
  return (
    spawnSync('git', args, { cwd: root, encoding: 'utf8' }).stdout?.trim() ?? ''
  );
}

function exec(label, cmd, args, options = {}) {
  console.log(`${cyan('▸')} ${label}`);
  if (dryRun) {
    console.log(dim(`  $ ${cmd} ${args.join(' ')}`) + '\n');
    return;
  }
  const started = Date.now();
  const result = spawnStep(cmd, args, {
    cwd: options.cwd ?? root,
    stdio: 'inherit',
    env: { ...process.env, ...options.env },
  });
  if (result.status !== 0) {
    console.log(`\n${red(bold('部署中断'))} · ${label} 失败（退出码 ${result.status ?? 'n/a'}）`);
    console.log(dim('后续步骤未执行；已发布的部分保持原样。按上面的报错处理后重跑即可。\n'));
    process.exit(1);
  }
  console.log(`${green('✓')} ${label} ${dim(formatMs(Date.now() - started))}\n`);
}

// ---------- 预检 ----------
const branch = git('rev-parse', '--abbrev-ref', 'HEAD') || 'unknown';
const commit = git('rev-parse', '--short', 'HEAD') || 'unknown';
const scope = webOnly ? '仅前端' : workerOnly ? '仅后端' : '前端 + 后端';

console.log(`\n${bold('本地部署')} ${dim(`· ${scope} · ${branch}@${commit}`)}\n`);

if (!existsSync(wranglerBin)) {
  console.error(red(`找不到 wrangler（${wranglerBin}）`));
  console.error(dim('先安装依赖：npm ci --prefix workers\n'));
  process.exit(1);
}

if (!hasToken || !hasAccount) {
  const missing = [!hasToken && 'CLOUDFLARE_API_TOKEN', !hasAccount && 'CLOUDFLARE_ACCOUNT_ID']
    .filter(Boolean)
    .join(' / ');
  console.log(yellow('! ') + dim(`未检测到 ${missing}，将沿用本机 wrangler 登录态。`));
  console.log(dim('  确认身份：cd workers && npx wrangler whoami'));
  console.log(dim('  或写入仓库根目录 .env.local：CLOUDFLARE_API_TOKEN=... / CLOUDFLARE_ACCOUNT_ID=...\n'));
}

// Pages 的 --branch 固定为 main，无论本地在哪个分支都会覆盖生产站；
// 分支不对时给个显眼提示，避免把实验分支发上线。
if (branch !== 'main') {
  console.log(yellow('! ') + dim(`当前分支是 ${branch}，不是 main；发布会把这些改动直接覆盖到生产站。`));
}

const dirty = git('status', '--porcelain');
if (dirty) {
  const count = dirty.split('\n').filter(Boolean).length;
  console.log(yellow('! ') + dim(`工作区有 ${count} 处未提交改动，会一并打进这次发布（构建读的是磁盘，不是 git）。`));
}

if (!workerOnly && skipBuild && existsSync(join(root, 'web', 'dist', 'index.html'))) {
  // 复用旧产物最容易「改了没生效」：dist 比当前提交还旧时直接点出来。
  const distTime = statSync(join(root, 'web', 'dist', 'index.html')).mtimeMs;
  const commitTime = Number(git('log', '-1', '--format=%ct')) * 1000;
  if (Number.isFinite(commitTime) && commitTime > 0 && distTime + 1000 < commitTime) {
    console.log(
      yellow('! ') +
        dim(`web/dist 生成于 ${new Date(distTime).toLocaleString()}，早于当前提交；发布前请确认这是想上线的内容。`),
    );
  }
}

if ((branch !== 'main' || dirty) && !dryRun) console.log('');

const startedAll = Date.now();

// ---------- 1. 校验 ----------
if (!skipCheck) {
  // worker-only 时没有前端产物要发，让 CI 省掉构建（约 2 秒，主要是省掉一次无意义的 prerender 写盘）。
  const ciArgs = [join(root, 'scripts', 'ci.mjs')];
  if (workerOnly) ciArgs.push('--no-build');
  exec('本地 CI（目录校验 + 类型检查 + 测试' + (workerOnly ? '' : ' + 构建') + '）', process.execPath, ciArgs, {
    env: buildEnv,
  });
} else if (!skipBuild) {
  exec(`构建前端（VITE_API_BASE=${apiBase}）`, npmBin, ['run', 'build', '--prefix', 'web'], {
    env: buildEnv,
  });
}

if (!workerOnly && !existsSync(join(root, 'web', 'dist', 'index.html'))) {
  console.error(red('web/dist 不存在，无法发布前端。去掉 --skip-build 重新执行。\n'));
  process.exit(1);
}

// ---------- 2. 发布 ----------
if (!webOnly) {
  exec('发布 Worker → api.kodao.site', wranglerBin, ['deploy'], { cwd: join(root, 'workers') });
}

if (!workerOnly) {
  exec(`发布 Pages → ${pagesProject}`, wranglerBin, [
    'pages',
    'deploy',
    'web/dist',
    '--project-name',
    pagesProject,
    '--branch',
    'main',
  ]);
}

// ---------- 3. 部署后验证 ----------
if (!skipSmoke) {
  exec('线上冒烟（API + 站点 + Service Worker）', process.execPath, [
    join(root, 'scripts', 'smoke-deploy.mjs'),
  ]);
}

if (!skipIndexNow && !workerOnly) {
  // 搜索引擎侧故障不该让部署显示为失败，这里只告警不中断。
  console.log(`${cyan('▸')} 提交 URL 到 IndexNow ${dim('（失败不影响部署）')}`);
  if (dryRun) {
    console.log(dim('  $ node scripts/indexnow.mjs') + '\n');
  } else {
    const result = spawnStep(process.execPath, [join(root, 'scripts', 'indexnow.mjs')], {
      cwd: root,
      stdio: 'inherit',
    });
    console.log(
      result.status === 0
        ? `${green('✓')} IndexNow 提交完成\n`
        : `${yellow('! ')}${dim('IndexNow 提交失败，已忽略。\n')}`,
    );
  }
}

if (dryRun) {
  console.log(dim('dry-run 结束，未执行任何命令。\n'));
  process.exit(0);
}

console.log(`${green(bold('部署完成'))} · ${branch}@${commit} · 总耗时 ${formatMs(Date.now() - startedAll)}`);
console.log(dim('站点 https://kodao.site · 接口 https://api.kodao.site'));
console.log(
  dim(
    webOnly
      ? '回滚：Cloudflare Pages → 项目 Deployments，选中上一个成功版本 Rollback。\n'
      : '回滚：Pages 用 Deployments 里的 Rollback；Worker 用 `wrangler rollback`（workers/ 目录下）。\n',
  ),
);
