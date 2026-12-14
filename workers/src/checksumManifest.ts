/**
 * 校验和清单解析（纯函数，不依赖 Env）
 *
 * 官方发布页的校验和文件格式五花八门，而解析错一位就等于给用户一个必然
 * 失败的校验值。这里集中处理常见格式，供线上同步器与本地挖掘脚本共用：
 *
 *   "<hash>  <filename>"            GNU coreutils（Sums / checksums.txt）
 *   "<hash> *<filename>"            二进制模式
 *   "SHA256 (<filename>) = <hash>"  OpenSSL / BSD 风格
 *   "<hash>"                        单文件纯摘要
 *   PGP clearsign 包裹的上述内容     GitHub 上大量 .sha256 资产属于这种
 *
 * 只接受 64 位十六进制（SHA-256）：SHA-512 清单里是 128 位，混进来会写入
 * 一个长度不对的值，宁可不取。
 */

/** 文件名 → SHA-256。键为小写 basename，便于大小写不敏感匹配 */
export type ChecksumMap = Map<string, string>;

const SHA256_ONLY = /^[a-f0-9]{64}$/i;

/** 统一成「小写 basename」，去掉 ./ 前缀与引号 */
export function normalizeChecksumName(name: string): string {
  let value = name.trim().replace(/^["']|["']$/g, '');
  const slash = Math.max(value.lastIndexOf('/'), value.lastIndexOf('\\'));
  if (slash >= 0) value = value.slice(slash + 1);
  return value.replace(/^\.\//, '').toLowerCase();
}

/**
 * 判断资产名是否像「校验和清单」。
 *
 * 覆盖 SHA256SUMS、checksums.txt、frp_sha256_checksums.txt、
 * npp.8.9.8.1.checksums.sha256、deno-x.zip.sha256sum 等命名；
 * 不匹配安装包本身（如 foo-1.2-checksum-setup.exe）。
 */
export function isChecksumAssetName(name: string): boolean {
  if (!name) return false;
  const lower = name.toLowerCase();
  // 纯签名文件（.asc/.sig）内容不是哈希清单，单独归类
  if (/\.(asc|sig)$/.test(lower) && !/checksums?|sha256sums?/i.test(lower)) return false;
  if (/^(?:[a-z0-9._+-]*[._-])?sha(?:256|512)(?:sums?)?(?:[._-](?:txt|sha256|asc|sig))*$/.test(lower)) {
    return true;
  }
  return /^(?:[a-z0-9._+-]*[._-])?checksums?(?:[._-](?:txt|sha256|asc|sig))*$/.test(lower);
}

/** 判断资产名是否像签名文件（PGP / cosign / SLSA provenance） */
export function isSignatureAssetName(name: string): boolean {
  return /\.(asc|sig|pem)$/i.test(name) || /\.intoto\.jsonl$/i.test(name);
}

function setHash(map: ChecksumMap, name: string, hash: string): void {
  const key = normalizeChecksumName(name);
  const value = hash.toLowerCase();
  if (!SHA256_ONLY.test(value)) return;
  // 同一文件出现多次时保留首个（清单顺序即官方顺序）
  if (!map.has(key)) map.set(key, value);
}

/**
 * 解析校验和文本，返回「文件名 → SHA-256」。
 *
 * PGP clearsign 文件里的 `-----BEGIN PGP SIGNATURE-----` 之后是 base64，
 * 逐行跳过，避免把签名块里的字符误识别成哈希。
 */
/**
 * 统一清单文本编码。
 * 个别项目（如 PowerShell 的 hashes.sha256）用 UTF-16LE 保存清单，按 UTF-8
 * 读进来每个字符之间会夹一个 NUL，逐行正则全部匹配不上。去掉 NUL 与 BOM 后
 * 再解析；ASCII 清单内容天然不含 NUL，因此对其他格式没有影响。
 */
export function normalizeChecksumText(content: string): string {
  let text = content;
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (text.includes('\u0000')) text = text.replace(/\u0000/g, '');
  return text;
}

export function parseChecksumManifest(content: string): ChecksumMap {
  const map: ChecksumMap = new Map();
  const text = normalizeChecksumText(content);
  let inSignatureBlock = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^-----BEGIN PGP SIGNATURE-----/i.test(line)) {
      inSignatureBlock = true;
      continue;
    }
    if (/^-----END PGP SIGNATURE-----/i.test(line)) {
      inSignatureBlock = false;
      continue;
    }
    if (inSignatureBlock) continue;
    if (/^-----BEGIN PGP SIGNED MESSAGE-----/i.test(line)) continue;
    if (/^(hash|version|comment|charset):/i.test(line)) continue;
    // BSD / OpenSSL：SHA256 (file) = <hash>
    const bsd = /^SHA256\s*\((.+)\)\s*=\s*([a-f0-9]{64})$/i.exec(line);
    if (bsd) {
      setHash(map, bsd[1], bsd[2]);
      continue;
    }
    // GNU：<hash>  <file> / <hash> *<file>
    const gnu = /^([a-f0-9]{64})\s+\*?(.+)$/i.exec(line);
    if (gnu) {
      setHash(map, gnu[2], gnu[1]);
      continue;
    }
    // 单文件纯摘要：记为无名条目
    if (SHA256_ONLY.test(line)) {
      if (!map.has('')) map.set('', line.toLowerCase());
    }
  }
  return map;
}

/**
 * 按文件名从清单里取哈希；取不到返回 null（绝不回退成「清单第一个哈希」，
 * 否则会把 A 平台的哈希挂到 B 平台的安装包上）。
 */
export function pickChecksum(map: ChecksumMap, filename: string): string | null {
  const key = normalizeChecksumName(filename);
  const hit = map.get(key);
  if (hit) return hit;
  // 纯摘要文件（xxx.zip.sha256 里只有一行哈希）没有文件名，仅一个条目时可安全采用
  if (map.size === 1) {
    const only = map.get('');
    if (only) return only;
  }
  return null;
}
