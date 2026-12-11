/**
 * 本地脚本共用的小工具：颜色、计时、跨平台 spawn、.env 读取、Node 类型擦除参数。
 *
 * 这些脚本是开发者直接执行的 CLI（不经打包），所以保持零依赖、纯 ESM。
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const isWindows = process.platform === 'win32';
export const npmBin = isWindows ? 'npm.cmd' : 'npm';

/** 只在 TTY 且未禁用颜色时上色，重定向到文件/CI 日志时保持纯文本 */
export function createPalette(stream = process.stdout) {
  const enabled = Boolean(stream.isTTY) && !process.env.NO_COLOR;
  const paint = (code) => (text) => (enabled ? `\u001b[${code}m${text}\u001b[0m` : text);
  return {
    dim: paint('2'),
    bold: paint('1'),
    green: paint('32'),
    red: paint('31'),
    yellow: paint('33'),
    cyan: paint('36'),
  };
}

export function formatMs(ms) {
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
}

/**
 * Windows 无法直接 spawn .cmd（npm.cmd / wrangler.cmd），必须过 shell；
 * 此时把参数拼成一条已加引号的命令，避免仓库路径含空格时被拆开。
 */
export function spawnStep(cmd, args, options = {}) {
  if (isWindows) {
    const line = [cmd, ...args]
      .map((part) => (/[\s"]/.test(part) ? `"${part.replace(/"/g, '\\"')}"` : part))
      .join(' ');
    return spawnSync(line, { ...options, shell: true });
  }
  return spawnSync(cmd, args, options);
}

/**
 * 预渲染脚本会直接 import shared/*.ts。Node 23.6 起默认支持类型擦除，
 * 更早的 22.x 需要显式开启，否则构建最后一步报 ERR_UNKNOWN_FILE_EXTENSION。
 */
export function nodeOptionsWithTypeStripping(base = process.env.NODE_OPTIONS) {
  const [major, minor] = process.versions.node.split('.').map(Number);
  const needsFlag = major < 23 || (major === 23 && minor < 6);
  return [base, needsFlag ? '--experimental-strip-types' : ''].filter(Boolean).join(' ');
}

/** 极简 .env 读取：只支持 KEY=VALUE / export KEY=VALUE，不覆盖已有环境变量 */
export function loadEnvFiles(root, files = ['.env.local', '.env']) {
  for (const name of files) {
    const file = join(root, name);
    if (!existsSync(file)) continue;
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
}

/** 打印 --help 并退出；usage 为第一行，details 为后续说明段落 */
export function printHelp({ usage, details = [] }) {
  console.log(`\n${usage}\n`);
  for (const line of details) console.log(line);
  console.log('');
  process.exit(0);
}
