/**
 * 教程数据聚合入口
 *
 * 采用 Vite glob 自动聚合同目录下的全部教程模块：每个模块 default 导出一个
 * `Record<softwareId, SoftwareTutorial>`（index.ts / types.ts 自身被排除）。
 * 新增教程只需往本目录丢一个 .ts 文件，无需再手动 import。
 */
import type { SoftwareTutorial } from './types';

const modules = import.meta.glob(['./*.ts', '!./index.ts', '!./types.ts'], { eager: true }) as Record<
  string,
  { default?: Record<string, SoftwareTutorial> }
>;

/** 全部软件教程，按 software.id 索引 */
export const TUTORIALS: Record<string, SoftwareTutorial> = Object.assign(
  {},
  ...Object.values(modules).map((m) => m.default ?? {}),
);

export * from './types';