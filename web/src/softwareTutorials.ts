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
 *
 * 家族成员若无自身教程，则回退到家族父条目的教程（如各 OpenJDK 大版本共用
 * `openjdk` 家族教程），避免为每个成员重复编写。
 *
 * @returns 教程数据，若无匹配返回 null
 */
export function getSoftwareTutorial(software: SoftwareEntry): SoftwareTutorial | null {
  return TUTORIALS[software.id]
    ?? (software.familyId ? TUTORIALS[software.familyId] ?? null : null);
}
