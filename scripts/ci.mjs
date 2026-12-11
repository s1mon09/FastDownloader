#!/usr/bin/env node
/**
 * 本地 CI：把原本跑在 GitHub Actions 上的校验链路搬到本机，不消耗 Actions 分钟数。
 *
 * 对应 .github/workflows/ci.yml 的 workers + web 两个 job：
 *   目录校验 → 双端类型检查 → 双端测试 → 前端生产构建
 *
 * 用法:
 *   node scripts/ci.mjs                # 全量（含生产构建）
 *   node scripts/ci.mjs --quick        # 快速：不含构建与审计，供 pre-push 钩子使用
 *   node scripts/ci.mjs --no-build     # 跳过前端构建
 *   node scripts/ci.mjs --audit        # 额外跑 npm audit（需要联网，较慢）
 *   node scripts/ci.mjs --verbose      # 打印每一步的完整命令
 *   node scripts/ci.mjs --help
 *
 * 退出码: 0 全部通过；1 任一步骤失败（立即停止，不再往下跑）。
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createPalette,
  formatMs,
  nodeOptionsWithTypeStripping,
  npmBin,
  printHelp,
  spawnStep,
} from './lib/cli.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { dim, bold, green, red, cyan, yellow } = createPalette();
const flags = new Set(process.argv.slice(2));

if (flags.has('--help') || flags.has('-h')) {
  printHelp({
    usage: '用法: node scripts/ci.mjs [--quick] [--no-build] [--audit] [--verbose]',
    details: [
      '  --quick      跳过构建与审计，只跑校验 + 类型检查 + 测试（pre-push 钩子用）',
      '  --no-build   跳过前端生产构建',
      '  --audit      额外执行 npm audit（前后端生产依赖，high 及以上阻断）',
      '  --verbose    打印每一步的完整命令与子进程输出',
      '',
      '等价命令: npm run ci / npm run ci:quick / npm run ci:audit',
    ],
  });
}

const quick = flags.has('--quick');
const verbose = flags.has('--verbose');
const withAudit = flags.has('--audit') && !quick;
const withBuild = !quick && !flags.has('--no-build');
const apiBase = process.env.VITE_API_BASE || 'https://api.kodao.site';
const nodeOptions = nodeOptionsWithTypeStripping();

// 依赖没装时，tsc / vitest 的报错会指向 node_modules 内部，很难看懂；
// 提前拦下并给出可复制的修复命令。
const missingDeps = [
  ['workers', join(root, 'workers', 'node_modules')],
  ['web', join(root, 'web', 'node_modules')],
].filter(([, dir]) => !existsSync(dir));

if (missingDeps.length > 0) {
  const names = missingDeps.map(([name]) => name).join('、');
  console.error(`${red('依赖未安装')}：${names} 缺少 node_modules`);
  console.error(dim('先在仓库根目录执行：npm ci --prefix workers && npm ci --prefix web\n'));
  process.exit(1);
}

/** @type {{name: string, cmd: string, args: string[], env?: Record<string,string>, hint?: string}[]} */
const steps = [];
const add = (name, cmd, args, extra = {}) => steps.push({ name, cmd, args, ...extra });

// 依赖审计默认关闭：只读取 registry 信息，与代码正确性无关，
// 需要时用 --audit 显式开启（本地 CI 不必每跑一次都等它）。
if (withAudit) {
  add(
    '安全审计 · workers（生产依赖）',
    npmBin,
    ['audit', '--omit=dev', '--audit-level=high', '--prefix', 'workers'],
    { hint: 'npm audit --omit=dev --prefix workers' },
  );
  add(
    '安全审计 · web（生产依赖）',
    npmBin,
    ['audit', '--omit=dev', '--audit-level=high', '--prefix', 'web'],
    { hint: 'npm audit --omit=dev --prefix web' },
  );
}

add('目录校验（catalog 字段与双份一致性）', npmBin, ['run', 'validate:catalog'], {
  hint: 'npm run validate:catalog',
});
add('类型检查 · workers', npmBin, ['run', 'typecheck', '--prefix', 'workers'], {
  hint: 'npm run typecheck --prefix workers',
});
add('类型检查 · web', npmBin, ['run', 'typecheck', '--prefix', 'web'], {
  hint: 'npm run typecheck --prefix web',
});
add('单元测试 · workers', npmBin, ['test', '--prefix', 'workers'], {
  hint: 'npm test --prefix workers',
});
add('单元与交互测试 · web', npmBin, ['test', '--prefix', 'web'], {
  hint: 'npm test --prefix web',
});

if (withBuild) {
  add('生产构建 · web（tsc + vite + 预渲染）', npmBin, ['run', 'build', '--prefix', 'web'], {
    env: { VITE_API_BASE: apiBase, NODE_OPTIONS: nodeOptions },
    hint: `VITE_API_BASE=${apiBase} npm run build --prefix web`,
  });
}

function run(step) {
  if (verbose) console.log(dim(`  $ ${step.cmd} ${step.args.join(' ')}`));
  return spawnStep(step.cmd, step.args, {
    cwd: root,
    stdio: verbose ? 'inherit' : ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, ...step.env },
  });
}

console.log(
  `\n${bold('本地 CI')} ${dim(
    `· ${steps.length} 步 · node ${process.versions.node} · ${
      withBuild ? `构建 API_BASE=${apiBase}` : '不构建'
    }`,
  )}\n`,
);

const startedAll = Date.now();

for (const [index, step] of steps.entries()) {
  const label = `[${index + 1}/${steps.length}] ${step.name}`;
  process.stdout.write(`${cyan('▸')} ${label} ${dim('…')}\n`);
  const started = Date.now();
  const result = run(step);
  const elapsed = Date.now() - started;

  const reason = result.error
    ? result.error.message
    : result.status === 0
      ? null
      : `退出码 ${result.status}`;

  if (reason) {
    console.log(`${red('✗')} ${label} ${dim(formatMs(elapsed))} ${red(reason)}\n`);
    if (step.hint) console.log(`${dim('单独重跑：')}${step.hint}`);
    const skipped = steps.length - index - 1;
    if (skipped > 0) console.log(dim(`其余 ${skipped} 步未执行。`));
    console.log(
      `\n${red(bold('CI 失败'))} · ${step.name}（${reason}）· 总计 ${formatMs(Date.now() - startedAll)}\n`,
    );
    process.exit(1);
  }

  console.log(`${green('✓')} ${label} ${dim(formatMs(elapsed))}\n`);
}

console.log(
  `${green(bold('CI 通过'))} · ${steps.length} 步全部成功 · 总计 ${formatMs(Date.now() - startedAll)}\n`,
);

if (!withBuild && !quick) {
  console.log(yellow('! ') + dim('本次未构建前端；发布前请确认 web/dist 是最新的。\n'));
}
