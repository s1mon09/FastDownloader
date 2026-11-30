/**
 * 在线工具：JSON / 时间戳 / 密码生成等纯函数
 */

/** 格式化 JSON；缩进为 0 时等价于压缩。解析失败时抛出带位置的可读错误 */
export function formatJson(input: string, indent = 2): string {
  const value = parseJson(input);
  return JSON.stringify(value, null, indent);
}

export function minifyJson(input: string): string {
  return JSON.stringify(parseJson(input));
}

function parseJson(input: string): unknown {
  if (!input.trim()) throw new Error('请输入 JSON 内容');
  try {
    return JSON.parse(input);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`JSON 解析失败：${message}`);
  }
}

export interface TimestampResult {
  /** 原始时间对应的毫秒时间戳 */
  milliseconds: number;
  /** 原始时间对应的秒时间戳 */
  seconds: number;
  /** 本地时区可读时间 */
  local: string;
  /** UTC 可读时间 */
  utc: string;
  /** ISO 8601 */
  iso: string;
}

/**
 * 解析时间戳或日期字符串。
 *
 * - 纯数字：<= 10 位按秒解释，否则按毫秒解释；
 * - 其他文本：交给 Date 解析（支持 2026-01-01、2026/01/01 12:00 等）。
 */
export function parseTimestamp(input: string): TimestampResult {
  const trimmed = input.trim();
  if (!trimmed) throw new Error('请输入时间戳或日期');
  let date: Date;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    const value = Number(trimmed);
    const milliseconds = Math.abs(value) < 1e11 ? value * 1000 : value;
    date = new Date(milliseconds);
  } else {
    date = new Date(trimmed);
  }
  if (Number.isNaN(date.getTime())) throw new Error('无法识别的时间格式');
  return {
    milliseconds: date.getTime(),
    seconds: Math.floor(date.getTime() / 1000),
    local: date.toLocaleString('zh-CN', { hour12: false }),
    utc: date.toUTCString(),
    iso: date.toISOString(),
  };
}

export interface PasswordOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  digits: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
}

const UPPERCASE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWERCASE = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';
const SYMBOLS = '!@#$%^&*()-_=+[]{};:,.?/';
const AMBIGUOUS = new Set(['0', 'O', 'o', '1', 'l', 'I', '5', 'S', '2', 'Z']);

/** 密码强度粗估：字符集大小与长度决定的熵（比特） */
export function passwordEntropy(password: string): number {
  let pool = 0;
  if (/[A-Z]/.test(password)) pool += 26;
  if (/[a-z]/.test(password)) pool += 26;
  if (/[0-9]/.test(password)) pool += 10;
  if (/[^A-Za-z0-9]/.test(password)) pool += 24;
  if (!pool || !password) return 0;
  return Math.round(password.length * Math.log2(pool));
}

/** 使用 crypto.getRandomValues 生成密码，采用拒绝采样避免取模偏差 */
export function generatePassword(options: PasswordOptions): string {
  const groups: string[] = [];
  if (options.uppercase) groups.push(UPPERCASE);
  if (options.lowercase) groups.push(LOWERCASE);
  if (options.digits) groups.push(DIGITS);
  if (options.symbols) groups.push(SYMBOLS);
  if (groups.length === 0) throw new Error('请至少选择一种字符类型');

  const filter = (group: string) =>
    options.excludeAmbiguous
      ? Array.from(group).filter((char) => !AMBIGUOUS.has(char)).join('')
      : group;
  const pools = groups.map(filter).filter(Boolean);
  const alphabet = pools.join('');
  const length = Math.max(pools.length, Math.min(128, Math.round(options.length)));

  const randomIndex = (max: number): number => {
    if (max <= 0) return 0;
    // 拒绝采样：丢弃落在 max 整数倍以外的随机值，保证均匀分布
    const limit = Math.floor(0xffffffff / max) * max;
    const buffer = new Uint32Array(1);
    for (let attempt = 0; attempt < 32; attempt++) {
      crypto.getRandomValues(buffer);
      if (buffer[0] < limit) return buffer[0] % max;
    }
    return buffer[0] % max;
  };

  // 先保证每种选中的字符至少出现一次，再填充剩余长度
  const password = pools.map((pool) => pool[randomIndex(pool.length)]);
  while (password.length < length) {
    password.push(alphabet[randomIndex(alphabet.length)]);
  }
  // Fisher–Yates 洗牌，避免必选字符固定在开头
  for (let i = password.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [password[i], password[j]] = [password[j], password[i]];
  }
  return password.join('');
}
