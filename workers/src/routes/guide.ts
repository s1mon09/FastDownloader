import { Hono } from 'hono';
import type { Env, GuideEntry } from '../types';
import guidesData from '../data/guides.json';

/**
 * 换源指南路由
 *
 * 挂载于 `/api/guide` 与 `/api/guides`：
 * - GET /                  返回所有指南列表（仅 manager、displayName、description、mirrorsCount）
 * - GET /:manager          返回指定包管理器的完整换源配置
 * - GET /:manager/commands 仅返回换源命令数组
 *
 * manager 名称匹配不区分大小写（如 `PIP` 也能命中 pip）。
 */
const guide = new Hono<{ Bindings: Env }>();

const guides = guidesData as GuideEntry[];

// 预构建小写名称索引，实现 O(1) 大小写不敏感查找
const guidesByLowerManager = new Map<string, GuideEntry>();
for (const g of guides) {
  guidesByLowerManager.set(g.manager.toLowerCase(), g);
}

/** 所有可用的 manager 名称，供 404 响应参考 */
const availableManagers = guides.map((g) => g.manager);

/**
 * 根据 manager 名称查找指南（大小写不敏感）。
 */
function findGuide(manager: string): GuideEntry | null {
  return guidesByLowerManager.get(manager.toLowerCase()) ?? null;
}

/**
 * 构造 404 响应体，附带可用 manager 列表便于调试。
 */
function notFoundResponse(manager: string) {
  return {
    error: 'not_found' as const,
    message: `Guide for '${manager}' not found`,
    available: availableManagers,
  };
}

/**
 * GET /  — 返回所有指南列表（仅 manager、displayName、description、mirrorsCount 字段）
 *
 * 同时响应 `/api/guide` 与 `/api/guides`。
 */
guide.get('/', (c) => {
  const list = guides.map((g) => ({
    manager: g.manager,
    displayName: g.displayName,
    description: g.description,
    mirrorsCount: g.mirrors?.length ?? 0,
  }));
  return c.json({
    data: list,
    total: list.length,
  });
});

/**
 * GET /:manager — 返回完整指南详情
 *
 * 响应结构：manager / displayName / description / mirror / commands /
 * configFile / configPath{windows,macos,linux} / rollback
 */
guide.get('/:manager', (c) => {
  const manager = c.req.param('manager');
  const entry = findGuide(manager);

  if (!entry) {
    return c.json(notFoundResponse(manager), 404);
  }

  return c.json(entry);
});

/**
 * GET /:manager/commands — 仅返回换源命令数组
 */
guide.get('/:manager/commands', (c) => {
  const manager = c.req.param('manager');
  const entry = findGuide(manager);

  if (!entry) {
    return c.json(notFoundResponse(manager), 404);
  }

  return c.json({
    manager: entry.manager,
    commands: entry.commands,
  });
});

export default guide;
