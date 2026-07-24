/**
 * Cloudflare Workers 主入口
 * 多语言镜像下载站后端 API
 */
import { getSoftwareList, getSoftwareById } from './mirrors';
import { parseDirectoryListing, parseJsonApi, parseVersionDirectories, needsTwoLevelFetch } from './parser';
import { Cache } from './cache';
import type { Env, VersionInfo, SpeedTestResult } from './types';

/** CORS 头 */
const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

/** JSON 响应 */
function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

/** 错误响应 */
function errorResponse(error: string, message: string, status = 400): Response {
  return json({ error, message }, status);
}

/** 判断是否为 JSON API 类型的镜像 */
function isJsonApiSoftware(softwareId: string): boolean {
  return softwareId === 'chrome' || softwareId === 'vscode';
}

/** fetch 辅助：带超时和 UA */
async function fetchWithTimeout(url: string, timeoutMs = 12000): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) MirrorDownloadStation/1.0' },
    });
    return resp;
  } finally {
    clearTimeout(timeout);
  }
}

/** 获取版本列表（含缓存逻辑） */
async function handleGetVersions(
  softwareId: string,
  mirrorId: string,
  env: Env
): Promise<Response> {
  const software = getSoftwareById(softwareId);
  if (!software) {
    return errorResponse('not_found', `软件 ${softwareId} 不存在`, 404);
  }

  const mirror = software.mirrors.find((m) => m.id === mirrorId);
  if (!mirror) {
    return errorResponse('not_found', `镜像源 ${mirrorId} 不存在`, 404);
  }

  // 1. 查缓存
  const cache = new Cache(env.CACHE);
  const cached = await cache.getVersions(softwareId, mirrorId);
  if (cached) {
    return json({ source: 'cache', data: cached });
  }

  // 2. 缓存未命中，fetch 镜像站
  try {
    const resp = await fetchWithTimeout(mirror.baseUrl);
    if (!resp.ok) {
      return errorResponse('fetch_failed', `镜像站返回 ${resp.status}`, 502);
    }

    let versions: VersionInfo[] = [];

    if (isJsonApiSoftware(softwareId)) {
      // JSON API 类型（Chrome / VS Code）
      const data = await resp.json();
      versions = parseJsonApi(data, softwareId);
    } else if (needsTwoLevelFetch(softwareId)) {
      // 二级目录结构（Python/Node/Rust/OpenJDK）
      const html = await resp.text();
      const dirs = parseVersionDirectories(html, mirror.baseUrl, softwareId);
      if (dirs.length === 0) {
        return errorResponse('parse_empty', '未能解析到版本目录', 502);
      }

      // 并行 fetch 每个版本子目录，限制并发 8
      const semaphore = { count: 0, max: 8 };
      const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

      const subResults = await Promise.all(
        dirs.map(async (dir) => {
          // 简单并发限制
          while (semaphore.count >= semaphore.max) {
            await delay(10);
          }
          semaphore.count++;
          try {
            const subResp = await fetchWithTimeout(dir.dirUrl, 8000);
            if (!subResp.ok) return [];
            const subHtml = await subResp.text();
            return parseDirectoryListing(subHtml, dir.dirUrl, softwareId).filter(
              (v) => v.version === dir.version
            );
          } catch {
            return [];
          } finally {
            semaphore.count--;
          }
        })
      );

      versions = subResults.flat();
    } else {
      // 单级目录结构（Go/Git/Docker/.NET）
      const html = await resp.text();
      versions = parseDirectoryListing(html, mirror.baseUrl, softwareId);
    }

    if (versions.length === 0) {
      return errorResponse('parse_empty', '未能从镜像站解析到任何版本', 502);
    }

    // 3. 写入缓存
    await cache.setVersions(softwareId, mirrorId, versions);

    return json({ source: 'mirror', data: versions });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return errorResponse('fetch_error', `请求镜像站失败：${msg}`, 502);
  }
}

/** 测速 */
async function handleSpeedTest(softwareId: string): Promise<Response> {
  const software = getSoftwareById(softwareId);
  if (!software) {
    return errorResponse('not_found', `软件 ${softwareId} 不存在`, 404);
  }

  // 并行 HEAD 请求所有镜像源
  const tasks = software.mirrors.map(async (mirror) => {
    const start = Date.now();
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const resp = await fetch(mirror.baseUrl, {
        method: 'GET',
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 MirrorDownloadStation/1.0' },
      });
      clearTimeout(timeout);
      const latency = Date.now() - start;
      // 读取一小部分后关闭
      await resp.text().catch(() => {});
      return {
        mirrorId: mirror.id,
        mirrorName: mirror.name,
        latencyMs: latency,
        ok: resp.ok,
      } satisfies SpeedTestResult;
    } catch {
      return {
        mirrorId: mirror.id,
        mirrorName: mirror.name,
        latencyMs: Date.now() - start,
        ok: false,
      } satisfies SpeedTestResult;
    }
  });

  const results = await Promise.all(tasks);
  // 按延迟升序（失败的排最后）
  results.sort((a, b) => {
    if (a.ok && !b.ok) return -1;
    if (!a.ok && b.ok) return 1;
    return a.latencyMs - b.latencyMs;
  });

  return json({ data: results });
}

/** 主请求处理 */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // CORS 预检
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // 只允许 GET
    if (request.method !== 'GET') {
      return errorResponse('method_not_allowed', '仅支持 GET 请求', 405);
    }

    try {
      // 路由分发
      if (path === '/api/software-list') {
        const list = getSoftwareList();
        return json({ data: list });
      }

      if (path === '/api/versions') {
        const softwareId = url.searchParams.get('software');
        const mirrorId = url.searchParams.get('mirror');
        if (!softwareId || !mirrorId) {
          return errorResponse('missing_params', '需要 software 和 mirror 参数', 400);
        }
        return await handleGetVersions(softwareId, mirrorId, env);
      }

      if (path === '/api/speed-test') {
        const softwareId = url.searchParams.get('software');
        if (!softwareId) {
          return errorResponse('missing_params', '需要 software 参数', 400);
        }
        return await handleSpeedTest(softwareId);
      }

      // 根路径返回简单信息
      if (path === '/' || path === '/api') {
        return json({
          name: '镜像下载站 API',
          version: '1.0.0',
          endpoints: [
            'GET /api/software-list',
            'GET /api/versions?software=X&mirror=Y',
            'GET /api/speed-test?software=X',
          ],
        });
      }

      return errorResponse('not_found', `路径 ${path} 不存在`, 404);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return errorResponse('internal_error', msg, 500);
    }
  },
};
