/**
 * 搜索引擎提交状态
 *
 * 挂载于 `/api/indexnow`：
 *   GET / 返回最近一次提交结果、累计统计与待重试队列概览。
 *
 * 只读展示，便于确认 IndexNow 提交是否正常工作；
 * 不提供手动触发提交的入口（提交跟随目录同步进行）。
 */
import { Hono } from 'hono';
import type { Env } from '../types';
import { readIndexNowStatus } from '../indexnow';

const indexnow = new Hono<{ Bindings: Env }>();

const CACHE_CONTROL = 'public, max-age=60';

indexnow.get('/', async (c) => {
  const status = await readIndexNowStatus(c.env);
  c.header('Cache-Control', CACHE_CONTROL);
  return c.json(status);
});

export default indexnow;
