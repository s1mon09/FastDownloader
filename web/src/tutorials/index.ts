/**
 * 教程数据聚合入口
 *
 * 按类别拆分到独立文件，便于维护；此处统一合并为 Record<softwareId, SoftwareTutorial>。
 */
import type { SoftwareTutorial } from './types';
import language from './language';
import runtime from './runtime';
import browser from './browser';
import editor from './editor';
import tool from './tool';
import tool2 from './tool2';
import cli from './cli';
import database from './database';
import devops from './devops';
import ai from './ai';
import security from './security';
import media from './media';
import extended from './extended';

/** 全部软件教程，按 software.id 索引 */
export const TUTORIALS: Record<string, SoftwareTutorial> = {
  ...language,
  ...runtime,
  ...browser,
  ...editor,
  ...tool,
  ...tool2,
  ...cli,
  ...database,
  ...devops,
  ...ai,
  ...security,
  ...media,
  ...extended,
};

export * from './types';
