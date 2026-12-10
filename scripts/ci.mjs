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
 *
 * 退出码: 0 全部通过；1 任一步骤失败（立即停止，不再往下跑）。
 */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const flags = new Set(process.argv.slice(2));

const quick = flags.has('--quick');
const verbose = flags.has('--verbose');
const withAudit = flags.has('--audit') && !quick;
const withBuild = !quick && !flags.has('--no-build');
const apiBase = process.env.VITE_API_BASE || 'https://api.kodao.site';

// 预渲染脚本会直接 import shared/*.ts。Node 23.6 起默认支持类型擦除，
// 更早的 22.x 需要显式开启，否则构建最后一步报 ERR_UNKNOWN_FILE_EXTENSION。
const [nodeMajor, nodeMinor] = process.versions.node.split('.').map(Number);
const needsStripTypes = nodeMajor < 23 || (nodeMajor === 23 && nodeMinor < 6);
const nodeOptions = [process.env.NODE_OPTIONS, needsStripTypes ? '--experimental-strip-types' : '']
  .filter(Boolean)
  .join(' ');

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (text) => (useColor ? `\u001b[${code}m${text}\u001b[0m` : text);
const dim = paint('2');
const bold = paint('1');
const green = paint('32');
const red = paint('31');
const cyan = paint('36');

/** @type {{name: string, cmd: string, args: string[], env?: Record<string,string>}[]} */
const steps = [];
const add = (name, cmd, args, extra = {}) => steps.push({ name, cmd, args, ...extra });

// 依赖审计默认关闭：只读取 registry 信息，与代码正确性无关，
// 需要时用 --audit 显式开启（本地 CI 不必每跑一次都等它）。
if (withAudit) {
  add('安全审计 · workers（生产依赖）', npm, ['audit', '--omit=dev', '--audit-level=high', '--prefix', 'workers']);
  add('安全审计 · web（生产依赖）', npm, ['audit', '--omit=dev', '--audit-level=high', '--prefix', 'web']);
}

add('目录校验（catalog 字段与双份一致性）', npm, ['run', 'validate:catalog']);
add('类型检查 · workers', npm, ['run', 'typecheck', '--prefix', 'workers']);
add('类型检查 · web', npm, ['run', 'typecheck', '--prefix', 'web']);
add('单元测试 · workers', npm, ['test', '--prefix', 'workers']);
add('单元与交互测试 · web', npm, ['test', '--prefix', 'web']);

if (withBuild) {
  add('生产构建 · web（tsc + vite + 预渲染）', npm, ['run', 'build', '--prefix', 'web'], {
    env: { VITE_API_BASE: apiBase, NODE_OPTIONS: nodeOptions },
  });
}

function formatMs(ms) {
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
}

// Windows 无法直接 spawn .cmd（npm.cmd），必须过 shell；此时把参数整体拼成一条
// 已加引号的命令，避免仓库路径含空格时被拆开。
function spawnStep(cmd, cmdArgs, options) {
  if (process.platform === 'win32') {
    const line = [cmd, ...cmdArgs]
      .map((part) => (/[\s"]/.test(part) ? `"${part.replace(/"/g, '\\"')}"` : part))
      .join(' ');
    return spawnSync(line, { ...options, shell: true });
  }
  return spawnSync(cmd, cmdArgs, options);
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
  `\n${bold('本地 CI')} ${dim(`· ${steps.length} 步 · API_BASE=${withBuild ? apiBase : '未构建'}`)}\n`,
);

const failures = [];
const startedAll = Date.now();

for (const [index, step] of steps.entries()) {
  const label = `[${index + 1}/${steps.length}] ${step.name}`;
  process.stdout.write(`${cyan('▸')} ${label} ${dim('…')}\n`);
  const started = Date.now();
  const result = run(step);
  const elapsed = Date.now() - started;

  if (result.error) {
    failures.push({ step, reason: result.error.message });
    console.log(`${red('✗')} ${label} ${dim(formatMs(elapsed))} ${red(result.error.message)}\n`);
    break;
  }
  if (result.status !== 0) {
    failures.push({ step, reason: `退出码 ${result.status}` });
    console.log(`${red('✗')} ${label} ${dim(formatMs(elapsed))} ${red(`退出码 ${result.status}`)}\n`);
    break;
  }
  console.log(`${green('✓')} ${label} ${dim(formatMs(elapsed))}\n`);
}

const total = formatMs(Date.now() - startedAll);

if (failures.length) {
  const { step, reason } = failures[0];
  console.log(`${red(bold('CI 失败'))} · ${step.name}（${reason}）· 总计 ${total}`);
  console.log(dim('修复后重跑：node scripts/ci.mjs\n'));
  process.exit(1);
}

console.log(`${green(bold('CI 通过'))} · ${steps.length} 步全部成功 · 总计 ${total}\n`);
