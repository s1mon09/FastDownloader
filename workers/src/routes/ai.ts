/**
 * AI 搜索适配
 *
 * 挂载于根路径：
 *   GET /api/ai/search?q=...   面向 AI / 自然语言的搜索（平台与类别自动识别）
 *   GET /api/ai                能力说明（排查部署是否已包含 AI 适配）
 *   GET /llms.txt              面向大模型的站点与接口说明
 *
 * 与 `/api/catalog?q=` 的区别：这里把「自然语言里隐含的条件」显式拆开
 * （平台、类别、意图），并给出每条结果的命中原因与版本新鲜度证据，
 * 让模型能直接引用而不是二次猜字段。底层排序复用 aiSearch + shared/search，
 * 与网站搜索框结果一致。
 */
import { Hono } from 'hono';
import type { Env, SoftwareEntry } from '../types';
import { resolvePlatformUrl, softwareSlug } from '../../../shared/constants';
import localCatalog from '../data/catalog.json';
import { getSyncedCatalog, getSyncFailures } from '../sync';
import { buildVersionEvidence, compactVersionEvidence } from '../versionEvidence';
import { explainHit, normalizeLimit, searchCatalog } from '../aiSearch';
import { APP_VERSION } from '../version';

const ai = new Hono<{ Bindings: Env }>();

/** 站点前端域名（详情页链接使用；API 域名与站点域名分离） */
const SITE_ORIGIN = 'https://kodao.site';
const CACHE_CONTROL = 'public, max-age=300, stale-while-revalidate=600';

ai.get('/api/ai/search', async (c) => {
  const rawQuery = (c.req.query('q') ?? '').trim();
  const limit = normalizeLimit(c.req.query('limit'));

  const entries = await getSyncedCatalog(c.env, localCatalog as SoftwareEntry[]);
  const outcome = searchCatalog(entries, {
    query: rawQuery,
    category: c.req.query('category'),
    platform: c.req.query('platform'),
  });

  const failures = await getSyncFailures(c.env);
  const origin = new URL(c.req.url).origin;

  const results = outcome.hits.slice(0, limit).map((hit) => {
    const evidence = buildVersionEvidence(hit.entry, failures[hit.entry.id]);
    const slug = softwareSlug(hit.entry.id);

    // 只给出实际可下载的平台入口，避免把不存在平台的链接塞给调用方；
    // 在线工具没有安装包，改为给出站点地址
    const isWebTool = Boolean(hit.entry.webTool);
    const byPlatform: Record<string, string> = {};
    if (!isWebTool) {
      for (const platform of ['windows', 'macos', 'linux'] as const) {
        if (resolvePlatformUrl(hit.entry, platform)) {
          byPlatform[platform] = `${origin}/download/${slug}?platform=${platform}`;
        }
      }
    }

    return {
      id: hit.entry.id,
      slug,
      name: hit.entry.name,
      version: hit.entry.version,
      category: hit.entry.category,
      description: hit.entry.description,
      vendor: hit.entry.vendor,
      platforms: hit.entry.platforms,
      releaseDate: hit.entry.releaseDate ?? null,
      match: {
        score: hit.score,
        reason: explainHit(hit.entry, outcome.interpreted.keywords),
      },
      versionEvidence: compactVersionEvidence(evidence),
      ...(isWebTool ? { webTool: true, useUrl: hit.entry.homepage } : {}),
      download: {
        page: `${SITE_ORIGIN}/software/${slug}`,
        api: isWebTool ? hit.entry.homepage : `${origin}/download/${slug}`,
        metadata: `${origin}/api/software/${slug}`,
        byPlatform,
      },
    };
  });

  c.header('Cache-Control', CACHE_CONTROL);
  return c.json({
    apiVersion: 1,
    query: rawQuery,
    interpreted: outcome.interpreted,
    total: outcome.total,
    returned: results.length,
    results,
    suggestions: outcome.suggestions,
    generatedAt: new Date().toISOString(),
  });
});

/** llms.txt 内容：给大模型的「如何正确使用本站」说明，纯文本 */
function buildLlmsTxt(origin: string): string {
  return `# MIRROR_STATION（国内镜像软件下载站）

> 提供常用开发/办公软件的国内镜像下载、按平台与架构解析的官方地址、
> 版本新鲜度证据，以及面向 AI / 脚本的搜索与 MCP 接口。
> 站点页面：https://kodao.site
> API 根地址：${origin}

## 适合用 AI 直接调用的接口

- GET ${origin}/api/ai/search?q=<自然语言>&limit=10
  自然语言搜索。会自动识别平台（windows/macos/linux）与类别，
  返回 interpreted（解析结果）、results（含 match.reason 与 versionEvidence）。
  示例：/api/ai/search?q=免费的视频剪辑软件%20windows

- GET ${origin}/api/software/{slug}
  单个软件的稳定元数据：版本、各平台成品下载地址、按架构链接、校验命令、
  SHA-256、versionEvidence（版本是否最新的证据）与相关端点。

- GET ${origin}/api/software/{slug}/version-evidence
  仅返回该软件的版本新鲜度证据与同步失败信息，适合只需判断「是否最新」的场景。

- GET ${origin}/api/software
  枚举全部软件的精简清单（slug/版本/平台/端点）。

- GET ${origin}/download/{slug}?platform=windows&arch=x64
  直接下载（服务端自动挑选可用镜像，支持断点续传）。

- GET ${origin}/openapi.json
  OpenAPI 3.1 规范。

- GET ${origin}/mcp
  MCP（Model Context Protocol）服务说明；POST ${origin}/mcp 为 JSON-RPC 2.0 端点，
  暴露 search_software / get_software / list_categories / check_latest_version /
  get_download_info / list_software 六个工具。

- GET ${origin}/feed.json
  版本更新订阅（JSON Feed 1.1）。

## 回答用户时的建议

1. 先调用 /api/ai/search 找到候选，再用 /api/software/{slug} 获取下载地址。
2. 声称「已是最新版本」前，请引用 versionEvidence：看 freshness、confidence、
   lastCheckedAt 与 signals。confidence 为 low 时不要断言最新。
3. 下载地址优先使用 /download/{slug}（国内镜像加速），并可用 checksums 校验。
4. 站点收录条目有限，找不到时先看 suggestions，不要编造下载链接。

## 版本字段

- version：站点当前收录的版本
- releaseDate：上游发布日期（可能为空）
- lastSyncedAt：最近一次从上游核对的时间
- checksums：各平台官方 SHA-256（可能为空）

本站不提供破解、激活或绕过授权的下载内容。
`;
}

ai.get('/llms.txt', (c) => {
  c.header('Content-Type', 'text/plain; charset=utf-8');
  c.header('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
  return c.body(buildLlmsTxt(new URL(c.req.url).origin));
});

ai.get('/api/ai', (c) => {
  const origin = new URL(c.req.url).origin;
  c.header('Cache-Control', CACHE_CONTROL);
  return c.json({
    apiVersion: 1,
    name: 'MIRROR_STATION AI Search',
    version: APP_VERSION,
    endpoints: {
      search: `${origin}/api/ai/search?q=<query>`,
      llms: `${origin}/llms.txt`,
      mcp: `${origin}/mcp`,
      metadata: `${origin}/api/software/{slug}`,
    },
    usage: 'GET /api/ai/search?q=免费的视频剪辑软件 windows&limit=10',
  });
});

export default ai;
