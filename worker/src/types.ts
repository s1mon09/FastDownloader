/**
 * 类型定义 — 镜像下载站后端
 */

/** 镜像源 */
export interface Mirror {
  id: string;
  name: string;
  baseUrl: string;
  region: string;
}

/** 软件 */
export interface Software {
  id: string;
  name: string;
  description: string;
  category: 'language' | 'tool';
  icon: string;
  homepage: string;
  mirrors: Mirror[];
}

/** 版本信息 */
export interface VersionInfo {
  version: string;
  fileName: string;
  url: string;
  sizeBytes: number;
  sizeDisplay: string;
  platform: string;
  arch: string;
}

/** 测速结果 */
export interface SpeedTestResult {
  mirrorId: string;
  mirrorName: string;
  latencyMs: number;
  ok: boolean;
}

/** API 错误响应 */
export interface ApiError {
  error: string;
  message: string;
}

/** Worker 环境绑定 */
export interface Env {
  CACHE: KVNamespace;
}
