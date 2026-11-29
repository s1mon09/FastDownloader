/**
 * MCP（Model Context Protocol）服务
 *
 * 挂载于根路径：
 *   GET  /mcp   服务说明（工具清单与端点），方便人工/探针确认能力
 *   POST /mcp   JSON-RPC 2.0 端点（Streamable HTTP 传输，应用 JSON 响应）
 *
 * 提供六个只读工具：搜索、详情、枚举、类别、版本证据、下载信息。
 * 全部工具返回结构化 JSON（structuredContent），同时附带一份文本内容，
 * 兼容只读取 content[].text 的客户端。
 */
import { Hono } from 'hono';
import type { Env, SoftwareEntry, Platform } from '../types';
import type { UrlPlatform, UrlArchitecture } from '../../../shared/constants';
import {
  CATEGORY_META,
  resolvePlatformUrl,
  resolveArchitectureUrl,
  softwareSlug,
} from '../../../shared/constants';
import localCatalog from '../data/catalog.json';
import { getSyncedCatalog, getSyncFailures } from '../sync';
import { searchCatalog, normalizeLimit, explainHit } from '../aiSearch';
import { buildVersionEvidence } from '../versionEvidence';
import { APP_VERSION } from '../version';

const mcp = new Hono<{ Bindings: Env }>();

/** 支持的 MCP 协议版本（客户端请求其他版本时回退到此版本） */
const PROTOCOL_VERSION = '2025-06-18';
const SERVER_NAME = 'mirror-station';
const CACHE_CONTROL = 'public, max-age=300, stale-while-revalidate=600';
const PLATFORMS: UrlPlatform[] = ['windows', 'macos', 'linux'];
const ARCHITECTURES: UrlArchitecture[] = ['x64', 'arm64', 'x86', 'universal'];

type JsonRpcId = string | number | null;

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: JsonRpcId;
  method?: string;
  params?: Record<string, unknown>;
}

function rpcResult(id: JsonRpcId, result: unknown) {
  return { jsonrpc: '2.0', id, result };
}

function rpcError(id: JsonRpcId, code: number, message: string) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

/** 工具返回：文本 + 结构化内容；isError 用于业务失败（如软件不存在） */
function toolResult(data: unknown, text: string, isError = false) {
  return {
    content: [{ type: 'text', text }],
    structuredContent: data,
    isError,
  };
}

function findEntry(entries: SoftwareEntry[], rawId: string): SoftwareEntry | undefined {
  const id = rawId.replace(/\.json$/i, '');
  return entries.find((entry) => entry.id === id) ?? entries.find((entry) => softwareSlug(entry.id) === id);
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** 工具定义（JSON Schema），描述面向模型，参数名保持英文 */
const TOOLS = [
  {
    name: 'search_software',
    title: '搜索软件',
    description:
      '按自然语言或关键词搜索本站收录的软件。会自动识别平台（windows/macos/linux）与类别，'
      + '返回排序结果、命中原因和版本新鲜度证据。用户想找某个软件或某类软件时优先调用。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '搜索词，支持中文自然语言，如“免费的视频剪辑软件 windows”' },
        category: { type: 'string', description: '可选类别 key，如 media / browser / editor / cli' },
        platform: { type: 'string', enum: ['windows', 'macos', 'linux'], description: '可选目标平台' },
        limit: { type: 'integer', minimum: 1, maximum: 30, description: '返回数量，默认 10' },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_software',
    title: '获取软件详情',
    description: '按 id 或 slug 获取单个软件的完整信息：版本、平台下载地址、SHA-256 与版本证据。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '软件 id 或版本无关 slug，例如 python-3.14.6 / python' },
      },
      required: ['id'],
    },
  },
  {
    name: 'list_software',
    title: '枚举软件',
    description: '枚举本站收录的软件（可按类别或平台过滤），用于“你们收录了什么”这类问题。',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', description: '可选类别 key' },
        platform: { type: 'string', enum: ['windows', 'macos', 'linux'], description: '可选目标平台' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: '返回数量，默认 30' },
      },
    },
  },
  {
    name: 'list_categories',
    title: '列出类别',
    description: '列出全部软件类别及各分类下的软件数量。',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'check_latest_version',
    title: '检查版本是否最新',
    description:
      '判断某个软件当前收录的版本是否可信为最新：返回最近核对时间、新鲜度、'
      + '上游来源地址、校验和与同步失败信息，并给出 confidence。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '软件 id 或 slug' },
      },
      required: ['id'],
    },
  },
  {
    name: 'get_download_info',
    title: '获取下载信息',
    description: '获取某个软件在指定平台/架构下的下载地址、校验和与命令行示例。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '软件 id 或 slug' },
        platform: { type: 'string', enum: ['windows', 'macos', 'linux'], description: '目标平台，默认 windows' },
        arch: { type: 'string', enum: ARCHITECTURES, description: '目标架构，默认 x64' },
      },
      required: ['id'],
    },
  },
] as const;

async function loadEntries(env: Env): Promise<SoftwareEntry[]> {
  return getSyncedCatalog(env, localCatalog as SoftwareEntry[]);
}

/** 按工具名分发调用，返回 MCP tool result */
async function callTool(
  env: Env,
  origin: string,
  name: string,
  args: Record<string, unknown>,
): Promise<ReturnType<typeof toolResult>> {
  const entries = await loadEntries(env);

  switch (name) {
    case 'search_software': {
      const query = asString(args.query) ?? '';
      const limit = normalizeLimit(args.limit as number | undefined);
      const outcome = searchCatalog(entries, {
        query,
        category: asString(args.category),
        platform: asString(args.platform),
      });
      const items = outcome.hits.slice(0, limit).map((hit) => ({
        id: hit.entry.id,
        slug: softwareSlug(hit.entry.id),
        name: hit.entry.name,
        version: hit.entry.version,
        category: hit.entry.category,
        description: hit.entry.description,
        platforms: hit.entry.platforms,
        reason: explainHit(hit.entry, outcome.interpreted.keywords),
        // 在线工具没有安装包，直接给出站点地址；普通软件给出镜像下载入口
        ...(hit.entry.webTool
          ? { webTool: true, url: hit.entry.homepage }
          : { download: `${origin}/download/${softwareSlug(hit.entry.id)}` }),
        metadata: `${origin}/api/software/${softwareSlug(hit.entry.id)}`,
      }));
      const data = {
        query,
        interpreted: outcome.interpreted,
        total: outcome.total,
        results: items,
        suggestions: outcome.suggestions,
      };
      return toolResult(
        data,
        items.length > 0
          ? `找到 ${outcome.total} 个结果（返回 ${items.length} 个）：\n${items
              .map((item) => `- ${item.name} ${item.version}（${item.category}）：${item.reason}`)
              .join('\n')}`
          : '没有找到匹配的软件。可参考 suggestions 中的同类条目。',
      );
    }

    case 'get_software': {
      const id = asString(args.id);
      if (!id) return toolResult({ error: 'missing_argument', message: '缺少 id' }, '缺少 id 参数', true);
      const entry = findEntry(entries, id);
      if (!entry) return toolResult({ error: 'not_found', message: `软件不存在: ${id}` }, `软件不存在: ${id}`, true);
      const failures = await getSyncFailures(env);
      const slug = softwareSlug(entry.id);
      const data = {
        id: entry.id,
        slug,
        name: entry.name,
        version: entry.version,
        category: entry.category,
        description: entry.description,
        vendor: entry.vendor,
        homepage: entry.homepage,
        releaseDate: entry.releaseDate ?? null,
        platforms: entry.platforms,
        size: entry.size,
        checksums: {
          windows: entry.checksums?.windows ?? entry.sha256 ?? null,
          macos: entry.checksums?.macos ?? null,
          linux: entry.checksums?.linux ?? null,
        },
        versionEvidence: buildVersionEvidence(entry, failures[entry.id]),
        ...(entry.webTool ? { webTool: true, useUrl: entry.homepage } : {}),
        download: {
          api: entry.webTool ? entry.homepage : `${origin}/download/${slug}`,
          metadata: `${origin}/api/software/${slug}`,
          versions: `${origin}/api/catalog/${encodeURIComponent(entry.id)}/versions`,
        },
      };
      return toolResult(
        data,
        `${entry.name} ${entry.version}（${entry.category}）：${entry.description}\n`
          + (entry.webTool ? `在线使用：${entry.homepage}\n` : `下载：${data.download.api}\n`)
          + `版本证据：${data.versionEvidence.summary}`,
      );
    }

    case 'list_software': {
      const category = asString(args.category);
      const platform = asString(args.platform);
      const limit = Math.min(100, normalizeLimit(args.limit as number | undefined) * 3);
      const items = entries
        .filter((entry) => !entry.hidden)
        .filter((entry) => !category || entry.category === category)
        .filter((entry) => !platform || (entry.platforms ?? []).includes(platform))
        .slice(0, limit)
        .map((entry) => ({
          id: entry.id,
          slug: softwareSlug(entry.id),
          name: entry.name,
          version: entry.version,
          category: entry.category,
          platforms: entry.platforms,
          ...(entry.webTool ? { webTool: true, url: entry.homepage } : {}),
        }));
      return toolResult(
        { total: items.length, items },
        `共 ${items.length} 个软件：${items.map((item) => item.name).join('、')}`,
      );
    }

    case 'list_categories': {
      const counts = new Map<string, number>();
      for (const entry of entries) {
        if (entry.hidden) continue;
        counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1);
      }
      const items = CATEGORY_META.filter((meta) => meta.key).map((meta) => ({
        key: meta.key,
        label: meta.label,
        description: meta.desc,
        count: counts.get(meta.key) ?? 0,
      }));
      return toolResult(
        { total: items.reduce((sum, item) => sum + item.count, 0), categories: items },
        items.map((item) => `${item.key}（${item.label}）：${item.count} 个`).join('\n'),
      );
    }

    case 'check_latest_version': {
      const id = asString(args.id);
      if (!id) return toolResult({ error: 'missing_argument', message: '缺少 id' }, '缺少 id 参数', true);
      const entry = findEntry(entries, id);
      if (!entry) return toolResult({ error: 'not_found', message: `软件不存在: ${id}` }, `软件不存在: ${id}`, true);
      const failures = await getSyncFailures(env);
      const evidence = buildVersionEvidence(entry, failures[entry.id]);
      return toolResult(
        evidence,
        `${entry.name} 当前收录版本 ${entry.version}。${evidence.summary}。`
          + `可信度：${evidence.confidence}；上游来源：${evidence.source.url ?? '未知'}`
          + (evidence.confidence === 'low' ? '（不足以断言为最新，建议打开来源页确认）' : ''),
      );
    }

    case 'get_download_info': {
      const id = asString(args.id);
      if (!id) return toolResult({ error: 'missing_argument', message: '缺少 id' }, '缺少 id 参数', true);
      const entry = findEntry(entries, id);
      if (!entry) return toolResult({ error: 'not_found', message: `软件不存在: ${id}` }, `软件不存在: ${id}`, true);

      // 在线工具没有平台安装包，返回站点地址而不是伪造的下载链接
      if (entry.webTool) {
        return toolResult(
          { id: entry.id, name: entry.name, webTool: true, url: entry.homepage },
          `${entry.name} 是在线工具，无需下载，请直接访问：${entry.homepage}`,
        );
      }

      const platform = (asString(args.platform) ?? 'windows') as UrlPlatform;
      if (!PLATFORMS.includes(platform)) {
        return toolResult({ error: 'bad_argument', message: `不支持的平台: ${platform}` }, '不支持的平台', true);
      }
      const arch = (asString(args.arch) ?? 'x64') as UrlArchitecture;
      if (!ARCHITECTURES.includes(arch)) {
        return toolResult({ error: 'bad_argument', message: `不支持的架构: ${arch}` }, '不支持的架构', true);
      }

      const slug = softwareSlug(entry.id);
      const url = resolveArchitectureUrl(entry, platform, arch) ?? resolvePlatformUrl(entry, platform);
      const checksum = entry.checksums?.[platform as Platform] ?? (platform === 'windows' ? entry.sha256 : null);
      const alternatives = PLATFORMS
        .map((item) => ({ platform: item, url: resolvePlatformUrl(entry, item) }))
        .filter((item) => Boolean(item.url));

      const data = {
        id: entry.id,
        slug,
        name: entry.name,
        version: entry.version,
        platform,
        arch,
        url: url || null,
        mirrorUrl: `${origin}/download/${slug}?platform=${platform}&arch=${arch}`,
        checksum: checksum || null,
        alternatives,
        size: entry.size,
        releaseDate: entry.releaseDate ?? null,
      };
      return toolResult(
        data,
        url
          ? `${entry.name} ${entry.version}（${platform}/${arch}）\n官方地址：${url}\n镜像：${data.mirrorUrl}\n`
            + `SHA256：${checksum ?? '官方未提供'}`
          : `${entry.name} 未提供 ${platform}/${arch} 的下载地址。`,
      );
    }

    default:
      return toolResult({ error: 'unknown_tool', message: `未知工具: ${name}` }, `未知工具: ${name}`, true);
  }
}

/** 处理单条 JSON-RPC 消息；通知类返回 null（HTTP 202） */
async function handleMessage(env: Env, origin: string, message: JsonRpcRequest) {
  const id = message.id ?? null;
  const method = message.method;

  if (!method) {
    return rpcError(id, -32600, 'Invalid Request: missing method');
  }

  // 通知（无 id）不需要响应体
  if (method.startsWith('notifications/')) {
    return null;
  }

  switch (method) {
    case 'initialize':
      return rpcResult(id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: { name: SERVER_NAME, version: APP_VERSION },
        instructions:
          '国内镜像软件下载站。用 search_software 找软件，用 get_software 取详情，'
          + '用 check_latest_version 判断版本是否可信为最新，用 get_download_info 获取下载地址。'
          + '所有接口只读，下载通过 /download/{slug} 走国内镜像加速。',
      });

    case 'ping':
      return rpcResult(id, {});

    case 'tools/list':
      return rpcResult(id, { tools: TOOLS });

    case 'tools/call': {
      const params = message.params ?? {};
      const name = asString(params.name);
      if (!name) return rpcError(id, -32602, 'Invalid params: missing tool name');
      const args = (params.arguments && typeof params.arguments === 'object')
        ? (params.arguments as Record<string, unknown>)
        : {};
      try {
        return rpcResult(id, await callTool(env, origin, name, args));
      } catch (error) {
        return rpcError(id, -32603, `工具执行失败: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    // 部分客户端会先探测这几类能力；明确返回空列表而不是报错
    case 'resources/list':
      return rpcResult(id, { resources: [] });
    case 'resources/templates/list':
      return rpcResult(id, { resourceTemplates: [] });
    case 'prompts/list':
      return rpcResult(id, { prompts: [] });

    default:
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

/** 服务说明：GET /mcp 与 /.well-known/mcp.json 共用 */
function describeServer(origin: string) {
  return {
    name: SERVER_NAME,
    version: APP_VERSION,
    protocolVersion: PROTOCOL_VERSION,
    transport: 'streamable-http',
    endpoint: `${origin}/mcp`,
    description: '国内镜像软件下载站的 MCP 服务：搜索软件、获取版本证据与下载信息。',
    capabilities: { tools: { listChanged: false } },
    tools: TOOLS.map((tool) => ({ name: tool.name, title: tool.title, description: tool.description })),
    openapi: `${origin}/openapi.json`,
    llms: `${origin}/llms.txt`,
  };
}

mcp.get('/mcp', (c) => {
  c.header('Cache-Control', CACHE_CONTROL);
  return c.json(describeServer(new URL(c.req.url).origin));
});

mcp.get('/.well-known/mcp.json', (c) => {
  c.header('Cache-Control', CACHE_CONTROL);
  return c.json(describeServer(new URL(c.req.url).origin));
});

mcp.post('/mcp', async (c) => {
  let payload: unknown;
  try {
    payload = await c.req.json();
  } catch {
    return c.json(rpcError(null, -32700, 'Parse error'), 400);
  }

  const origin = new URL(c.req.url).origin;

  // JSON-RPC 批量请求：逐个处理，通知类不产生响应
  if (Array.isArray(payload)) {
    if (payload.length === 0) return c.json(rpcError(null, -32600, 'Invalid Request: empty batch'), 400);
    const responses = (
      await Promise.all(
        payload.map((item) =>
          handleMessage(c.env, origin, (item ?? {}) as JsonRpcRequest),
        ),
      )
    ).filter((item): item is NonNullable<typeof item> => item !== null);
    if (responses.length === 0) return c.body(null, 202);
    return c.json(responses);
  }

  const response = await handleMessage(c.env, origin, (payload ?? {}) as JsonRpcRequest);
  if (response === null) return c.body(null, 202);
  return c.json(response);
});

export default mcp;
