/**
 * KV 缓存层
 * 缓存版本列表，避免频繁请求镜像站
 */
import type { VersionInfo } from './types';

/** 缓存键前缀（v2 表示修正解析器后的版本，可绕过旧缓存） */
const PREFIX = 'versions_v2';
/** 默认 TTL：1 小时 */
const DEFAULT_TTL = 3600;

export class Cache {
  constructor(private kv: KVNamespace) {}

  /** 生成缓存键 */
  private key(softwareId: string, mirrorId: string): string {
    return `${PREFIX}:${softwareId}:${mirrorId}`;
  }

  /** 读取缓存的版本列表 */
  async getVersions(softwareId: string, mirrorId: string): Promise<VersionInfo[] | null> {
    try {
      const raw = await this.kv.get(this.key(softwareId, mirrorId));
      if (!raw) return null;
      return JSON.parse(raw) as VersionInfo[];
    } catch {
      return null;
    }
  }

  /** 写入版本列表缓存 */
  async setVersions(softwareId: string, mirrorId: string, data: VersionInfo[], ttlSeconds = DEFAULT_TTL): Promise<void> {
    try {
      await this.kv.put(this.key(softwareId, mirrorId), JSON.stringify(data), {
        expirationTtl: ttlSeconds,
      });
    } catch {
      // 缓存写入失败不影响主流程
    }
  }

  /** 使缓存失效 */
  async invalidate(softwareId: string, mirrorId: string): Promise<void> {
    try {
      await this.kv.delete(this.key(softwareId, mirrorId));
    } catch {
      // 忽略
    }
  }
}
