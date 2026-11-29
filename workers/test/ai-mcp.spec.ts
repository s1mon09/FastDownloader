import { describe, it, expect } from 'vitest';
import worker from '../src/index';
import type { Env, SoftwareEntry } from '../src/types';
import { explainHit, searchCatalog } from '../src/aiSearch';

/** 内存版 KV mock（与其他路由测试保持一致的最小实现） */
function createKvMock() {
  const store = new Map<string, string>();
  return {
    get: async (key: string, type?: string) => {
      const raw = store.get(key);
      if (raw === undefined) return null;
      return type === 'json' ? JSON.parse(raw) : raw;
    },
    put: async (key: string, value: string) => {
      store.set(key, value);
    },
    delete: async (key: string) => {
      store.delete(key);
    },
  };
}

function createEnv(): Env {
  return {
    UPSTREAM_API: '',
    CATALOG_CACHE: createKvMock(),
    ALLOWED_ORIGINS: '',
    REPORT_VERIFY: '0',
  } as unknown as Env;
}

const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

function request(path: string) {
  return worker.fetch(new Request(`https://api.kodao.site${path}`), createEnv(), ctx);
}

function rpc(body: unknown) {
  return worker.fetch(
    new Request('https://api.kodao.site/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    createEnv(),
    ctx,
  );
}

describe('AI 自然语言搜索', () => {
  it('识别平台并返回带证据的结果', async () => {
    const res = await request('/api/ai/search?q=视频剪辑%20windows');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('max-age=300');

    const body: any = await res.json();
    expect(body.apiVersion).toBe(1);
    expect(body.interpreted.platform).toBe('windows');
    expect(body.total).toBeGreaterThan(0);
    expect(body.results.length).toBeGreaterThan(0);

    const first = body.results[0];
    expect(first.slug).toBeTruthy();
    expect(first.match.reason).toBeTruthy();
    expect(first.versionEvidence).toBeTruthy();
    expect(['fresh', 'aging', 'stale', 'unknown']).toContain(first.versionEvidence.freshness);
    expect(['high', 'medium', 'low']).toContain(first.versionEvidence.confidence);
    expect(first.download.api).toContain('/download/');
  });

  it('名称命中排在前面，并给出命中字段原因', async () => {
    const res = await request('/api/ai/search?q=python');
    const body: any = await res.json();
    expect(body.results[0].name).toBe('Python');
    expect(body.results[0].match.reason).toContain('名称');
  });

  it('无结果时给出同类目建议', async () => {
    const res = await request('/api/ai/search?q=完全不存在的软件zzz');
    const body: any = await res.json();
    expect(body.total).toBe(0);
    expect(Array.isArray(body.suggestions)).toBe(true);
    expect(body.suggestions.length).toBeGreaterThan(0);
  });

  it('识别出类别并直接命中对应软件（杀毒 → ClamAV）', async () => {
    const res = await request('/api/ai/search?q=杀毒');
    const body: any = await res.json();
    expect(body.interpreted.category).toBe('security');
    expect(body.total).toBeGreaterThan(0);
    expect(body.results[0].name).toBe('ClamAV');
    expect(body.results[0].category).toBe('security');
    expect(body.results[0].match.reason).toContain('名称命中');
  });

  it('类别兜底时只保留触发词命中的条目（解压 → 压缩工具，不含无关系统工具）', async () => {
    const body: any = await (await request(`/api/ai/search?q=${encodeURIComponent('买一个解压软件')}`)).json();
    expect(body.interpreted.category).toBe('system');
    expect(body.results.length).toBeGreaterThan(0);
    expect(['7-Zip', 'Bandizip']).toContain(body.results[0].name);
    expect(body.results.map((r: any) => r.name)).not.toContain('GPU-Z');
  });

  it('流程图归入办公类，draw.io 优先', async () => {
    const body: any = await (await request(`/api/ai/search?q=${encodeURIComponent('画流程图')}`)).json();
    expect(body.interpreted.category).toBe('office');
    expect(body.results[0].name).toContain('draw.io');
  });

  it('关键词无任何命中、但识别出类别时，退回该类目并标注按类别推荐', () => {
    // 用最小目录验证兜底路径：条目文本不含「杀毒」，仅靠类别识别应能返回安全类条目
    const entries = [
      { id: 'alpha', name: 'Alpha', category: 'security', description: '示例安全工具', platforms: ['windows'] },
      { id: 'beta', name: 'Beta', category: 'browser', description: '示例浏览器', platforms: ['windows'] },
    ] as unknown as SoftwareEntry[];
    const outcome = searchCatalog(entries, { query: '杀毒' });
    expect(outcome.interpreted.category).toBe('security');
    expect(outcome.total).toBe(1);
    expect(outcome.hits[0].entry.name).toBe('Alpha');
    expect(explainHit(outcome.hits[0].entry, outcome.interpreted.keywords)).toContain('按类别推荐');
  });

  it('空查询返回浏览列表', async () => {
    const res = await request('/api/ai/search');
    const body: any = await res.json();
    expect(body.total).toBeGreaterThan(100);
    expect(body.returned).toBe(10);
  });
});

describe('llms.txt 与能力说明', () => {
  it('GET /llms.txt 返回纯文本并说明主要端点', async () => {
    const res = await request('/llms.txt');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/plain');
    const text = await res.text();
    expect(text).toContain('/api/ai/search');
    expect(text).toContain('/mcp');
    expect(text).toContain('versionEvidence');
  });

  it('GET /api/ai 列出 AI 端点', async () => {
    const res = await request('/api/ai');
    expect(res.status).toBe(200);
    const body: any = await res.json();
    expect(body.endpoints.search).toContain('/api/ai/search');
    expect(body.endpoints.mcp).toContain('/mcp');
  });
});

describe('版本新鲜度证据', () => {
  it('GET /api/software/:id/version-evidence 返回证据与信号', async () => {
    const res = await request('/api/software/python/version-evidence');
    expect(res.status).toBe(200);

    const body: any = await res.json();
    expect(body.apiVersion).toBe(1);
    expect(body.slug).toBe('python');
    expect(body.version).toBeTruthy();
    expect(Array.isArray(body.signals)).toBe(true);
    expect(body.signals.length).toBeGreaterThan(0);
    expect(body.signals.every((s: any) => typeof s.ok === 'boolean' && s.label && s.detail)).toBe(true);
    expect(body.summary).toBeTruthy();
    expect(['high', 'medium', 'low']).toContain(body.confidence);
  });

  it('软件详情携带 versionEvidence', async () => {
    const res = await request('/api/software/python');
    const body: any = await res.json();
    expect(body.versionEvidence).toBeTruthy();
    expect(body.versionEvidence.version).toBe(body.version);
    expect(body.endpoints.versionEvidence).toContain('/version-evidence');
  });

  it('未知软件返回 404', async () => {
    const res = await request('/api/software/definitely-not-exist/version-evidence');
    expect(res.status).toBe(404);
  });
});

describe('MCP 服务', () => {
  it('GET /mcp 返回服务说明与工具清单', async () => {
    const res = await request('/mcp');
    expect(res.status).toBe(200);
    const body: any = await res.json();
    expect(body.name).toBe('mirror-station');
    expect(body.transport).toBe('streamable-http');
    expect(Array.isArray(body.tools)).toBe(true);
    const names = body.tools.map((t: any) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'search_software',
        'get_software',
        'list_software',
        'list_categories',
        'check_latest_version',
        'get_download_info',
      ]),
    );
  });

  it('initialize 返回协议版本与工具能力', async () => {
    const res = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    expect(res.status).toBe(200);
    const body: any = await res.json();
    expect(body.jsonrpc).toBe('2.0');
    expect(body.id).toBe(1);
    expect(body.result.protocolVersion).toBeTruthy();
    expect(body.result.capabilities.tools).toBeTruthy();
    expect(body.result.serverInfo.name).toBe('mirror-station');
  });

  it('notifications/initialized 返回 202', async () => {
    const res = await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' });
    expect(res.status).toBe(202);
  });

  it('tools/list 列出全部工具', async () => {
    const res = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const body: any = await res.json();
    expect(body.result.tools).toHaveLength(6);
    expect(body.result.tools[0].inputSchema.type).toBe('object');
  });

  it('tools/call search_software 返回结构化结果', async () => {
    const res = await rpc({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'search_software', arguments: { query: 'python', limit: 3 } },
    });
    const body: any = await res.json();
    const result = body.result;
    expect(result.isError).toBe(false);
    expect(result.structuredContent.results.length).toBeGreaterThan(0);
    expect(result.structuredContent.results[0].name).toBe('Python');
    expect(result.content[0].type).toBe('text');
  });

  it('tools/call check_latest_version 返回可信度', async () => {
    const res = await rpc({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'check_latest_version', arguments: { id: 'python' } },
    });
    const body: any = await res.json();
    expect(body.result.structuredContent.confidence).toBeTruthy();
    expect(body.result.structuredContent.signals.length).toBeGreaterThan(0);
  });

  it('tools/call get_download_info 返回平台地址', async () => {
    const res = await rpc({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'get_download_info', arguments: { id: 'python', platform: 'windows' } },
    });
    const body: any = await res.json();
    expect(body.result.structuredContent.platform).toBe('windows');
    expect(body.result.structuredContent.mirrorUrl).toContain('/download/python');
  });

  it('未知工具与未知方法分别返回业务错误与 -32601', async () => {
    const unknownTool = await rpc({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: { name: 'no_such_tool', arguments: {} },
    });
    const toolBody: any = await unknownTool.json();
    expect(toolBody.result.isError).toBe(true);

    const unknownMethod = await rpc({ jsonrpc: '2.0', id: 7, method: 'no/such' });
    const methodBody: any = await unknownMethod.json();
    expect(methodBody.error.code).toBe(-32601);
  });
});
