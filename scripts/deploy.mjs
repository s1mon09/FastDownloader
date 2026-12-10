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
 *
 * 凭据（按优先级）:
 *   1. 环境变量 CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID
 *   2. 仓库根目录 .env.local（已加入 .gitignore，不会提交）
 *   3. 本机 `npx wrangler login` 的 OAuth 登录态（脚本检测不到时直接沿用）
 *
 * Pages 项目名默认 mirror-download-station，可用 CLOUDFLARE_PAGES_PROJECT 覆盖。
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const wranglerBin = join(
  root,
  'workers',
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler',
);

const flags = new Set(process.argv.slice(2));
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

/** 极简 .env 读取：只支持 KEY=VALUE，够用且不引入 dotenv 依赖 */
function loadEnvFile(file) {
  if (!existsSync(file)) return;
  for (const rawLine of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(rawLine);
    if (!match) continue;
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[match[1]] === undefined) process.env[match[1]] = value;
  }
}

loadEnvFile(join(root, '.env.local'));
loadEnvFile(join(root, '.env'));

const apiBase = process.env.VITE_API_BASE || 'https://api.kodao.site';
const pagesProject = process.env.CLOUDFLARE_PAGES_PROJECT || 'mirror-download-station';
const hasToken = Boolean(process.env.CLOUDFLARE_API_TOKEN);
const hasAccount = Boolean(process.env.CLOUDFLARE_ACCOUNT_ID);

// 与 scripts/ci.mjs 同源：Node 22 早期版本需要显式开启类型擦除，预渲染才能 import shared/*.ts。
const [nodeMajor, nodeMinor] = process.versions.node.split('.').map(Number);
const needsStripTypes = nodeMajor < 23 || (nodeMajor === 23 && nodeMinor < 6);
const nodeOptions = [process.env.NODE_OPTIONS, needsStripTypes ? '--experimental-strip-types' : '']
  .filter(Boolean)
  .join(' ');
const buildEnv = { VITE_API_BASE: apiBase, NODE_OPTIONS: nodeOptions };

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (text) => (useColor ? `\u001b[${code}m${text}\u001b[0m` : text);
const dim = paint('2');
const bold = paint('1');
const green = paint('32');
const red = paint('31');
const cyan = paint('36');
const yellow = paint('33');

function formatMs(ms) {
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
}

// Windows 无法直接 spawn .cmd（npm.cmd / wrangler.cmd），必须过 shell；
// 把参数拼成一条已加引号的命令，避免仓库路径含空格时被拆开。
function spawnStep(cmd, cmdArgs, options) {
  if (process.platform === 'win32') {
    const line = [cmd, ...cmdArgs]
      .map((part) => (/[\s"]/.test(part) ? `"${part.replace(/"/g, '\\"')}"` : part))
      .join(' ');
    return spawnSync(line, { ...options, shell: true });
  }
  return spawnSync(cmd, cmdArgs, options);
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
    console.log(dim('线上版本未被这次操作改动完，请按上面的报错处理后重跑。\n'));
    process.exit(1);
  }
  console.log(`${green('✓')} ${label} ${dim(formatMs(Date.now() - started))}\n`);
}

// ---------- 预检 ----------
console.log(`\n${bold('本地部署')} ${dim(`· ${webOnly ? '仅前端' : workerOnly ? '仅后端' : '前端 + 后端'}`)}\n`);

if (!existsSync(wranglerBin)) {
  console.error(red(`找不到 wrangler（${wranglerBin}）。先在仓库根目录执行 npm --prefix workers ci。`));
  process.exit(1);
}

if (!hasToken || !hasAccount) {
  console.log(
    yellow('! ') +
      dim(
        `未检测到 ${!hasToken ? 'CLOUDFLARE_API_TOKEN' : ''}${!hasToken && !hasAccount ? ' / ' : ''}${
          !hasAccount ? 'CLOUDFLARE_ACCOUNT_ID' : ''
        }，将沿用本机 wrangler 登录态。`,
      ),
  );
  console.log(dim('  确认身份：node_modules/.bin/wrangler whoami（在 workers/ 下执行）'));
  console.log(dim('  或写入仓库根目录 .env.local：CLOUDFLARE_API_TOKEN=... / CLOUDFLARE_ACCOUNT_ID=...\n'));
}

if (!webOnly && !skipBuild && !existsSync(join(root, 'web', 'dist', 'index.html'))) {
  // 正常路径会先构建，这里只是提示，不阻断
  console.log(dim('web/dist 尚不存在，稍后构建会生成。\n'));
}

// Pages 的 --branch 固定为 main，无论本地在哪个分支都会覆盖生产站；
// 分支不对时给个显眼提示，避免把实验分支发上线。
const branchResult = spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
  cwd: root,
  encoding: 'utf8',
});
const branch = branchResult.stdout?.trim();
if (branch && branch !== 'main') {
  console.log(
    yellow('! ') + dim(`当前分支是 ${branch}，不是 main；发布会把这些改动直接覆盖到生产站。\n`),
  );
}

const startedAll = Date.now();

// ---------- 1. 校验 ----------
if (!skipCheck) {
  exec('本地 CI（目录校验 + 类型检查 + 测试 + 构建）', process.execPath, [join(root, 'scripts', 'ci.mjs')], {
    env: buildEnv,
  });
} else if (!skipBuild) {
  exec(`构建前端（VITE_API_BASE=${apiBase}）`, npm, ['run', 'build', '--prefix', 'web'], {
    env: buildEnv,
  });
}

if (!workerOnly && !existsSync(join(root, 'web', 'dist', 'index.html'))) {
  console.error(red('web/dist 不存在，无法发布前端。去掉 --skip-build 重新执行。'));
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
  exec('线上冒烟（API + 站点 + Service Worker）', process.execPath, [join(root, 'scripts', 'smoke-deploy.mjs')]);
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
    if (result.status !== 0) {
      console.log(yellow('! ') + dim('IndexNow 提交失败，忽略。\n'));
    } else {
      console.log(`${green('✓')} IndexNow 提交完成\n`);
    }
  }
}

if (dryRun) {
  console.log(dim('dry-run 结束，未执行任何命令。\n'));
  process.exit(0);
}

console.log(`${green(bold('部署完成'))} · 总耗时 ${formatMs(Date.now() - startedAll)}`);
console.log(dim(`站点 https://kodao.site · 接口 https://api.kodao.site\n`));
