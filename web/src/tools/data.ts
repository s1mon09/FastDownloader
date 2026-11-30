/**
 * 在线工具：CSV / URL / IPv4-CIDR / 日期计算
 */

/* ---------------- CSV ---------------- */

/** RFC 4180 风格 CSV 解析（支持引号、转义引号与换行） */
export function parseCsv(text: string, delimiter = ','): string[][] {
  if (!text.trim()) return [];
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') inQuotes = true;
    else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }
  row.push(field);
  rows.push(row);
  if (rows.length > 0 && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') {
    rows.pop();
  }
  return rows;
}

/** CSV → JSON 对象数组（首行作为表头） */
export function csvToJson(text: string, delimiter = ','): string {
  const rows = parseCsv(text, delimiter);
  if (rows.length === 0) throw new Error('请输入 CSV 内容');
  const header = rows[0].map((name, index) => name.trim() || `column_${index + 1}`);
  const data = rows.slice(1).map((row) => {
    const record: Record<string, string> = {};
    header.forEach((key, index) => {
      record[key] = row[index] ?? '';
    });
    return record;
  });
  return JSON.stringify(data, null, 2);
}

function escapeCsvField(value: string, delimiter: string): string {
  if (value.includes(delimiter) || value.includes('"') || /[\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** JSON 对象数组 → CSV */
export function jsonToCsv(text: string, delimiter = ','): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`JSON 解析失败：${error instanceof Error ? error.message : String(error)}`);
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('JSON 需要是非空数组');
  }
  if (parsed.every((item) => Array.isArray(item))) {
    return parsed
      .map((row) => (row as unknown[]).map((cell) => escapeCsvField(String(cell ?? ''), delimiter)).join(delimiter))
      .join('\n');
  }
  if (!parsed.every((item) => item && typeof item === 'object' && !Array.isArray(item))) {
    throw new Error('JSON 数组元素需要是对象或数组');
  }
  const records = parsed as Array<Record<string, unknown>>;
  const header: string[] = [];
  for (const record of records) {
    for (const key of Object.keys(record)) {
      if (!header.includes(key)) header.push(key);
    }
  }
  const lines = [header.map((key) => escapeCsvField(key, delimiter)).join(delimiter)];
  for (const record of records) {
    lines.push(
      header
        .map((key) => {
          const value = record[key];
          const cell =
            value === undefined || value === null
              ? ''
              : typeof value === 'object'
                ? JSON.stringify(value)
                : String(value);
          return escapeCsvField(cell, delimiter);
        })
        .join(delimiter),
    );
  }
  return lines.join('\n');
}

/* ---------------- URL ---------------- */

export interface UrlParam {
  key: string;
  value: string;
}

export interface UrlInfo {
  href: string;
  protocol: string;
  username: string;
  password: string;
  host: string;
  hostname: string;
  port: string;
  origin: string;
  pathname: string;
  search: string;
  hash: string;
  params: UrlParam[];
}

export function parseUrlInfo(input: string): UrlInfo {
  const trimmed = input.trim();
  if (!trimmed) throw new Error('请输入 URL');
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error('URL 格式不正确，请包含协议，例如 https://example.com/path?id=1');
  }
  const params: UrlParam[] = [];
  url.searchParams.forEach((value, key) => params.push({ key, value }));
  return {
    href: url.href,
    protocol: url.protocol.replace(':', ''),
    username: url.username,
    password: url.password,
    host: url.host,
    hostname: url.hostname,
    port: url.port,
    origin: url.origin,
    pathname: url.pathname,
    search: url.search,
    hash: url.hash,
    params,
  };
}

/* ---------------- IPv4 / CIDR ---------------- */

export interface CidrInfo {
  address: string;
  prefix: number;
  network: string;
  broadcast: string;
  netmask: string;
  wildcard: string;
  firstHost: string;
  lastHost: string;
  hostCount: number;
}

function ipToInt(ip: string): number {
  const parts = ip.split('.');
  if (parts.length !== 4) throw new Error('IPv4 地址需要 4 段');
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) throw new Error('IPv4 每段必须是 0-255 的数字');
    const octet = Number(part);
    if (octet > 255) throw new Error('IPv4 每段必须在 0-255 之间');
    value = (value << 8) + octet;
  }
  return value >>> 0;
}

function intToIp(value: number): string {
  const unsigned = value >>> 0;
  return [24, 16, 8, 0].map((shift) => (unsigned >>> shift) & 0xff).join('.');
}

export function parseCidr(input: string): CidrInfo {
  const trimmed = input.trim();
  const [address, prefixText] = trimmed.split('/');
  if (!address) throw new Error('请输入 IPv4 地址，例如 192.168.1.10/24');
  const prefix = prefixText === undefined ? 32 : Number(prefixText);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    throw new Error('前缀长度需要在 0-32 之间');
  }
  const ip = ipToInt(address);
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const wildcard = (~mask) >>> 0;
  const network = (ip & mask) >>> 0;
  const broadcast = (network | wildcard) >>> 0;
  const hostCount = prefix === 32 ? 1 : prefix === 31 ? 2 : 2 ** (32 - prefix) - 2;
  return {
    address,
    prefix,
    network: intToIp(network),
    broadcast: intToIp(broadcast),
    netmask: intToIp(mask),
    wildcard: intToIp(wildcard),
    firstHost: intToIp(prefix >= 31 ? network : network + 1),
    lastHost: intToIp(prefix >= 31 ? broadcast : broadcast - 1),
    hostCount,
  };
}

/* ---------------- 日期计算 ---------------- */

export interface DateDiff {
  milliseconds: number;
  absoluteMilliseconds: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  human: string;
}

function toDate(input: string, label: string): Date {
  if (!input.trim()) throw new Error(`请输入${label}`);
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) throw new Error(`${label}格式无法识别`);
  return date;
}

export function dateDifference(from: string, to: string): DateDiff {
  const start = toDate(from, '开始时间');
  const end = toDate(to, '结束时间');
  const milliseconds = end.getTime() - start.getTime();
  const abs = Math.abs(milliseconds);
  const days = Math.floor(abs / 86400000);
  const hours = Math.floor((abs % 86400000) / 3600000);
  const minutes = Math.floor((abs % 3600000) / 60000);
  const seconds = Math.floor((abs % 60000) / 1000);
  const direction = milliseconds === 0 ? '相同' : milliseconds > 0 ? '之后' : '之前';
  const human = milliseconds === 0 ? '两个时间相同' : `${days} 天 ${hours} 小时 ${minutes} 分 ${seconds} 秒`;
  return {
    milliseconds,
    absoluteMilliseconds: abs,
    days,
    hours,
    minutes,
    seconds,
    human: `${direction === '相同' ? human : `${human}（结束时间在开始时间${direction}）`}`,
  };
}

export function addDays(input: string, days: number): { local: string; iso: string } {
  const date = toDate(input, '基准时间');
  if (!Number.isFinite(days)) throw new Error('请输入有效天数');
  const result = new Date(date.getTime() + days * 86400000);
  return {
    local: result.toLocaleString('zh-CN', { hour12: false }),
    iso: result.toISOString(),
  };
}
