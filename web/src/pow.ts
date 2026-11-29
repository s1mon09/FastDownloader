/**
 * 前端失效上报的工作量证明与设备身份
 *
 * - getDeviceId()：由稳定的浏览器特征派生一个匿名的设备指纹（SHA-256 十六进制），
 *   缓存在 localStorage，用于服务端跨 IP 识别同一设备、降低误报。
 * - solveReportPow()：在提交上报前求出满足难度要求的 nonce（用户无感，默认约百毫秒）。
 */
import { sha256Hex, solvePow, buildPowInput, powTimeBucket, DEFAULT_POW_DIFFICULTY } from '../../shared/pow';

const DEVICE_KEY = 'fd:device:v1';

function randomDeviceId(): string {
  try {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    // 极端环境（无 crypto）下退化为随机数拼接，仅用于去重
    return sha256Hex(`rand|${Date.now()}|${Math.random()}`);
  }
}

/** 采集稳定特征并哈希为设备指纹（不发送原始特征，仅发送摘要） */
function computeFingerprint(): string {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return randomDeviceId();
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const parts = [
    nav.userAgent,
    nav.language,
    (nav.languages ?? []).join(','),
    String(screen.width),
    String(screen.height),
    String(screen.colorDepth),
    String(window.devicePixelRatio || 1),
    Intl.DateTimeFormat().resolvedOptions().timeZone ?? '',
    String(nav.hardwareConcurrency || 0),
    String(nav.deviceMemory || 0),
    nav.platform ?? '',
  ];
  try {
    return sha256Hex(`fp1|${parts.join('|')}`);
  } catch {
    return randomDeviceId();
  }
}

/** 读取（或生成并缓存）本设备的匿名指纹 */
export function getDeviceId(): string {
  if (typeof window === 'undefined') return randomDeviceId();
  try {
    const cached = window.localStorage.getItem(DEVICE_KEY);
    if (cached && /^[a-f0-9]{16,64}$/i.test(cached)) return cached;
    const id = computeFingerprint();
    window.localStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return computeFingerprint();
  }
}

/**
 * 求解上报所需的工作量证明 nonce。
 * 失败（超过尝试上限）返回 -1，调用方应提示重试。
 */
export function solveReportPow(softwareId: string, deviceId: string, difficulty = DEFAULT_POW_DIFFICULTY): number {
  if (difficulty <= 0) return 0;
  return solvePow(buildPowInput(softwareId, deviceId, powTimeBucket()), difficulty);
}