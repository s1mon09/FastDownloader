/**
 * 软件专题教程 — 对外唯一入口
 *
 * 类型定义与全部教程数据均已拆分至 ./tutorials/ 目录，此处仅做 re-export，
 * 详情页等消费方继续从本文件 import，路径保持不变。
 */
import type { SoftwareEntry } from './types';
import { TUTORIALS } from './tutorials';
import type { SoftwareTutorial } from './tutorials/types';

export type {
  InstallStep,
  SwapCommand,
  TutorialPlugin,
  SoftwareTutorial,
} from './tutorials/types';

/**
 * 获取软件的专题教程
 * @returns 教程数据，若无匹配返回 null
 */
export function getSoftwareTutorial(software: SoftwareEntry): SoftwareTutorial | null {
  return TUTORIALS[software.id] ?? null;
}
