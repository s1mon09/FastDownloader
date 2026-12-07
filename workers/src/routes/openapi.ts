/**
 * OpenAPI 规范
 *
 * 挂载于根路径：
 *   GET /openapi.json   OpenAPI 3.1 描述文件
 *
 * 面向 SDK / 自动化：把对外承诺的下载、元数据、版本、源探测、统计与订阅端点
 * 收敛成一份机器可读规范，脚本生成器可直接消费，无需逐个试探字段。
 * servers 使用请求来源动态生成，本地与生产部署都能正确指向自身。
 */
import { Hono } from 'hono';
import type { Env } from '../types';
import { APP_VERSION } from '../version';

const openapi = new Hono<{ Bindings: Env }>();

/** 规范本身很少变化，边缘缓存 1 小时 */
const CACHE_CONTROL = 'public, max-age=3600, stale-while-revalidate=86400';

/** 复用的错误响应定义 */
const ERROR_RESPONSE = {
  description: '请求失败',
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/Error' },
    },
  },
};

/** 路径参数定义 */
function pathParam(name: string, description: string) {
  return {
    name,
    in: 'path',
    required: true,
    description,
    schema: { type: 'string' },
  };
}

/** 查询参数定义 */
function queryParam(
  name: string,
  description: string,
  schema: Record<string, unknown> = { type: 'string' },
  required = false,
) {
  return { name, in: 'query', required, description, schema };
}

function buildSpec(origin: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'MIRROR_STATION API',
      version: APP_VERSION,
      summary: '国内镜像软件下载站的下载、元数据与状态接口',
      description:
        '提供软件目录、按平台/架构解析的下载地址、历史版本、下载源探测、统计与更新订阅。'
        + '所有端点均为只读（失效反馈除外），返回 JSON（订阅源为 RSS / JSON Feed）。',
    },
    servers: [{ url: origin, description: '当前部署地址' }],
    tags: [
      { name: 'catalog', description: '软件目录与详情' },
      { name: 'software', description: '面向脚本的稳定元数据' },
      { name: 'download', description: '下载与代理' },
      { name: 'sources', description: '下载源与镜像状态' },
      { name: 'stats', description: '下载统计' },
      { name: 'feed', description: '版本更新订阅' },
      { name: 'status', description: '服务状态' },
      { name: 'ai', description: '面向 AI / 大模型的搜索与 MCP' },
    ],
    paths: {
      '/api/health': {
        get: {
          tags: ['status'],
          summary: '健康检查',
          responses: {
            200: {
              description: '服务可用',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      status: { type: 'string', const: 'ok' },
                      version: { type: 'string' },
                      catalogCount: { type: 'integer' },
                    },
                    required: ['status', 'version', 'catalogCount'],
                  },
                },
              },
            },
            500: ERROR_RESPONSE,
          },
        },
      },
      '/api/home': {
        get: {
          tags: ['catalog'],
          summary: '首页聚合数据（目录 + 统计 + 排行）',
          description:
            '一次返回首页首屏所需的软件目录、全站统计与下载排行，'
            + '替代分别请求 /api/catalog、/api/stats、/api/stats/top/ranked。',
          responses: {
            200: {
              description: '目录、统计与排行',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['catalog', 'stats', 'topRanked'],
                    properties: {
                      catalog: { type: 'array', items: { $ref: '#/components/schemas/Software' } },
                      stats: { type: 'object', description: '与 /api/stats 响应体一致' },
                      topRanked: { type: 'object', description: '与 /api/stats/top/ranked 响应体一致' },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/catalog': {
        get: {
          tags: ['catalog'],
          summary: '获取软件目录',
          parameters: [
            queryParam('category', '类别 key，例如 language / editor / cli'),
            queryParam('q', '按名称、描述、厂商搜索的关键词'),
          ],
          responses: {
            200: {
              description: '软件条目数组',
              content: {
                'application/json': {
                  schema: { type: 'array', items: { $ref: '#/components/schemas/Software' } },
                },
              },
            },
          },
        },
      },
      '/api/catalog/{id}': {
        get: {
          tags: ['catalog'],
          summary: '获取指定软件详情',
          parameters: [pathParam('id', '版本化 id 或版本无关 slug，例如 python-3.14.6 / python')],
          responses: {
            200: {
              description: '软件详情（家族条目含 memberEntries）',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/Software' } },
              },
            },
            404: ERROR_RESPONSE,
          },
        },
      },
      '/api/catalog/{id}/versions': {
        get: {
          tags: ['catalog'],
          summary: '获取历史版本列表',
          parameters: [pathParam('id', '版本化 id 或版本无关 slug')],
          responses: {
            200: {
              description: '当前版本与历史版本',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      current: { type: 'string' },
                      versions: { type: 'array', items: { $ref: '#/components/schemas/VersionInfo' } },
                      fallback: { type: 'boolean' },
                      homepage: { type: 'string', format: 'uri' },
                    },
                    required: ['current', 'versions', 'fallback', 'homepage'],
                  },
                },
              },
            },
            404: ERROR_RESPONSE,
          },
        },
      },
      '/api/software': {
        get: {
          tags: ['software'],
          summary: '枚举全部软件的机器可读清单',
          description:
            '仅返回枚举与跳转所需字段（slug、版本、平台、下载与元数据端点），'
            + '体积远小于逐个请求 /api/software/{id}，适合 SDK 首次拉取或脚本遍历。',
          responses: {
            200: {
              description: '精简软件清单',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      apiVersion: { type: 'integer', const: 1 },
                      count: { type: 'integer' },
                      generatedAt: { type: 'string', format: 'date-time' },
                      items: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/SoftwareListItem' },
                      },
                    },
                    required: ['apiVersion', 'count', 'items'],
                  },
                },
              },
            },
          },
        },
      },
      '/api/software/{id}': {
        get: {
          tags: ['software'],
          summary: '获取面向脚本的机器可读元数据',
          description:
            '仅暴露对外承诺的字段：版本、各平台成品下载地址、按架构拆分链接、'
            + '下载与校验命令、SHA256、版本新鲜度证据及相关端点。字段稳定，可直接被脚本消费。',
          parameters: [pathParam('id', '版本化 id、版本无关 slug，可带 .json 后缀')],
          responses: {
            200: {
              description: '软件清单',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/SoftwareMetadata' } },
              },
            },
            404: ERROR_RESPONSE,
          },
        },
      },
      '/api/software/{id}/version-evidence': {
        get: {
          tags: ['software', 'ai'],
          summary: '获取版本新鲜度证据',
          description:
            '只返回「版本是否最新」的判断依据：最近核对时间、新鲜度、上游来源地址、'
            + '校验和覆盖、同步失败信息与可信度（confidence）。',
          parameters: [pathParam('id', '版本化 id 或版本无关 slug')],
          responses: {
            200: {
              description: '版本证据',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/VersionEvidence' } },
              },
            },
            404: ERROR_RESPONSE,
          },
        },
      },
      '/api/ai/search': {
        get: {
          tags: ['ai'],
          summary: '自然语言搜索（面向 AI）',
          description:
            '自动识别查询里的平台与类别，返回排序结果、每条命中的原因（match.reason）'
            + '以及版本新鲜度证据（versionEvidence）。排序与网站搜索框共用同一套规则。',
          parameters: [
            queryParam('q', '自然语言或关键词，例如“免费的视频剪辑软件 windows”'),
            queryParam('category', '可选类别 key，优先级高于自动识别'),
            queryParam('platform', '可选平台', { type: 'string', enum: ['windows', 'macos', 'linux'] }),
            queryParam('limit', '返回数量，默认 10，最大 30', { type: 'integer', minimum: 1, maximum: 30 }),
          ],
          responses: {
            200: {
              description: '搜索结果、解析结果与建议',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      apiVersion: { type: 'integer', const: 1 },
                      query: { type: 'string' },
                      interpreted: {
                        type: 'object',
                        properties: {
                          keywords: { type: 'array', items: { type: 'string' } },
                          category: { type: ['string', 'null'] },
                          categorySource: { type: 'string', enum: ['explicit', 'detected', 'none'] },
                          platform: { type: ['string', 'null'] },
                          intents: { type: 'array', items: { type: 'string' } },
                        },
                      },
                      total: { type: 'integer' },
                      returned: { type: 'integer' },
                      results: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/AiSearchResult' },
                      },
                      suggestions: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            id: { type: 'string' },
                            slug: { type: 'string' },
                            name: { type: 'string' },
                            category: { type: 'string' },
                          },
                        },
                      },
                    },
                    required: ['apiVersion', 'query', 'interpreted', 'total', 'results'],
                  },
                },
              },
            },
          },
        },
      },
      '/llms.txt': {
        get: {
          tags: ['ai'],
          summary: '面向大模型的站点与接口说明',
          responses: {
            200: {
              description: '纯文本说明',
              content: { 'text/plain': { schema: { type: 'string' } } },
            },
          },
        },
      },
      '/mcp': {
        get: {
          tags: ['ai'],
          summary: 'MCP 服务说明',
          description: '返回 MCP 服务名、协议版本、传输方式与工具清单。',
          responses: { 200: { description: '服务说明' } },
        },
        post: {
          tags: ['ai'],
          summary: 'MCP JSON-RPC 2.0 端点',
          description:
            '支持 initialize / ping / tools/list / tools/call 等方法，'
            + '工具包括 search_software、get_software、list_software、list_categories、'
            + 'check_latest_version、get_download_info。',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { type: 'object' } } },
          },
          responses: {
            200: { description: 'JSON-RPC 响应' },
            202: { description: '通知已接收（无响应体）' },
            400: ERROR_RESPONSE,
          },
        },
      },
      '/api/sources/{softwareId}': {
        get: {
          tags: ['sources'],
          summary: '获取各下载源的服务端探测结果',
          description: '按真实下载规则并行探测各候选源，返回 HTTP 状态、耗时与文件信息（缓存 10 分钟）。',
          parameters: [
            pathParam('softwareId', '版本化 id 或版本无关 slug'),
            queryParam('platform', '目标平台（省略时按 windows 处理）', { type: 'string', enum: ['windows', 'macos', 'linux'] }),
            queryParam('arch', '目标架构', { type: 'string', enum: ['x64', 'arm64', 'x86', 'universal'] }),
            queryParam('version', '历史版本号；省略表示当前版本'),
          ],
          responses: {
            200: {
              description: '各源探测结果',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/SourceHealth' } },
              },
            },
            400: ERROR_RESPONSE,
            404: ERROR_RESPONSE,
          },
        },
      },
      '/download/{softwareId}': {
        get: {
          tags: ['download'],
          summary: '流式代理下载',
          description:
            '服务端在官方源与国内镜像之间并发挑选可用源（国内镜像优先 302 重定向）。'
            + '直接用作 <a href> 即可开始下载。',
          parameters: [
            pathParam('softwareId', '版本化 id 或版本无关 slug'),
            queryParam('platform', '目标平台', { type: 'string', enum: ['windows', 'macos', 'linux'] }),
            queryParam('arch', '目标架构', { type: 'string', enum: ['x64', 'arm64', 'x86', 'universal'] }),
            queryParam('version', '历史版本号；省略表示当前版本'),
          ],
          responses: {
            200: { description: '文件流（支持 Range 断点续传）' },
            302: { description: '重定向到可用的国内镜像站' },
            400: ERROR_RESPONSE,
            404: ERROR_RESPONSE,
            410: ERROR_RESPONSE,
            502: ERROR_RESPONSE,
          },
        },
      },
      '/api/gh': {
        get: {
          tags: ['download'],
          summary: 'GitHub 资产 / raw 文件加速代理',
          parameters: [queryParam('url', '完整的 GitHub URL（需 URL 编码）', { type: 'string', format: 'uri' }, true)],
          responses: {
            200: { description: '文件流' },
            400: ERROR_RESPONSE,
          },
        },
      },
      '/api/stats': {
        get: {
          tags: ['stats'],
          summary: '获取全局下载统计',
          responses: {
            200: {
              description: '全局统计',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      data: {
                        type: 'object',
                        properties: {
                          totalDownloads: { type: 'integer' },
                          uniqueSoftware: { type: 'integer' },
                          lastUpdated: { type: ['string', 'null'], format: 'date-time' },
                        },
                        required: ['totalDownloads', 'uniqueSoftware', 'lastUpdated'],
                      },
                    },
                    required: ['data'],
                  },
                },
              },
            },
          },
        },
      },
      '/api/stats/{id}': {
        get: {
          tags: ['stats'],
          summary: '获取指定软件下载统计',
          parameters: [pathParam('id', '软件 id')],
          responses: {
            200: { description: '该软件的下载次数与最近下载时间' },
            404: ERROR_RESPONSE,
          },
        },
      },
      '/api/stats/top/ranked': {
        get: {
          tags: ['stats'],
          summary: '获取下载量排行',
          responses: {
            200: {
              description: '按下载次数降序的 Top 10',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      data: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            id: { type: 'string' },
                            name: { type: 'string' },
                            downloads: { type: 'integer' },
                            lastDownloaded: { type: ['string', 'null'], format: 'date-time' },
                          },
                          required: ['id', 'name', 'downloads'],
                        },
                      },
                    },
                    required: ['data'],
                  },
                },
              },
            },
          },
        },
      },
      '/api/mirror-test': {
        get: {
          tags: ['sources'],
          summary: '获取可测镜像清单（按包管理器分组）',
          responses: { 200: { description: '镜像清单' } },
        },
      },
      '/api/mirror-health': {
        get: {
          tags: ['sources'],
          summary: '获取镜像可用率与历史状态',
          parameters: [
            queryParam('hours', '统计窗口', { type: 'integer', enum: [24, 168] }),
          ],
          responses: { 200: { description: '镜像健康摘要' } },
        },
      },
      '/api/status-summary': {
        get: {
          tags: ['status'],
          summary: '获取统一服务状态摘要',
          description: '汇总健康检查、同步进度、镜像可靠性、失效反馈与事件，供状态页一次性展示。',
          responses: { 200: { description: '状态快照' } },
        },
      },
      '/feed.xml': {
        get: {
          tags: ['feed'],
          summary: '软件更新订阅（RSS 2.0）',
          responses: {
            200: {
              description: 'RSS 文档',
              content: { 'application/rss+xml': { schema: { type: 'string' } } },
            },
          },
        },
      },
      '/feed.json': {
        get: {
          tags: ['feed'],
          summary: '软件更新订阅（JSON Feed 1.1）',
          responses: {
            200: {
              description: 'JSON Feed 文档',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      version: { type: 'string', const: 'https://jsonfeed.org/version/1.1' },
                      title: { type: 'string' },
                      home_page_url: { type: 'string', format: 'uri' },
                      feed_url: { type: 'string', format: 'uri' },
                      description: { type: 'string' },
                      language: { type: 'string' },
                      items: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            id: { type: 'string' },
                            url: { type: 'string', format: 'uri' },
                            title: { type: 'string' },
                            content_text: { type: 'string' },
                            date_published: { type: 'string', format: 'date-time' },
                          },
                          required: ['id', 'url', 'title', 'content_text'],
                        },
                      },
                    },
                    required: ['version', 'title', 'feed_url', 'items'],
                  },
                },
              },
            },
          },
        },
      },
      '/api/stream': {
        get: {
          tags: ['feed'],
          summary: '实时版本更新流（SSE）',
          description:
            '连接后先收到 `snapshot` 事件（最近 60 条版本变化），之后每 5 秒推送新增的 `update` 事件；'
            + '前端以 `?once=1` 轮询该接口（响应带 60 秒边缘缓存）。不带 `once` 时为 SSE 长连接：'
            + '单条连接最长 90 秒，结束后客户端会自动重连。',
          parameters: [
            {
              name: 'once',
              in: 'query',
              required: false,
              description: '设为 1 时只推送快照并结束连接，适合脚本一次性拉取',
              schema: { type: 'string', enum: ['1'] },
            },
          ],
          responses: {
            200: {
              description: 'SSE 事件流（snapshot / update / bye）',
              content: { 'text/event-stream': { schema: { type: 'string' } } },
            },
          },
        },
      },
      '/api/indexnow': {
        get: {
          tags: ['status'],
          summary: '搜索引擎提交结果与待重试队列',
          description: '展示最近一次 IndexNow 提交的结果、累计统计以及等待下次一并重试的 URL。',
          responses: {
            200: {
              description: '提交状态',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      stats: {
                        type: 'object',
                        properties: {
                          lastAt: { type: 'string' },
                          lastUrls: { type: 'integer' },
                          lastIndexNowOk: { type: 'boolean' },
                          lastStatus: { type: 'integer', description: '最近一次提交的 HTTP 状态码，0 表示网络异常' },
                          lastError: { type: 'string', description: '最近一次网络异常的错误信息，其余情况为空字符串' },
                          totalRuns: { type: 'integer' },
                          totalUrls: { type: 'integer' },
                        },
                        required: ['lastAt', 'lastUrls', 'lastIndexNowOk', 'lastStatus', 'lastError', 'totalRuns', 'totalUrls'],
                      },
                      pendingCount: { type: 'integer' },
                      pendingSample: { type: 'array', items: { type: 'string', format: 'uri' } },
                    },
                    required: ['stats', 'pendingCount', 'pendingSample'],
                  },
                },
              },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        Error: {
          type: 'object',
          properties: {
            error: { type: 'string' },
            message: { type: 'string' },
          },
          required: ['error', 'message'],
        },
        Software: {
          type: 'object',
          description: '目录条目；内部同步字段随同步器演进，脚本请优先使用 /api/software/{id}。',
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            version: { type: 'string' },
            category: { type: 'string' },
            description: { type: 'string' },
            platforms: { type: 'array', items: { type: 'string' } },
            size: { type: 'integer' },
            releaseDate: { type: 'string', format: 'date' },
            lastSyncedAt: { type: 'string', format: 'date-time' },
            sha256: { type: 'string' },
            checksums: { type: 'object', additionalProperties: { type: 'string' } },
          },
          required: ['id', 'name', 'version', 'category', 'platforms'],
        },
        VersionInfo: {
          type: 'object',
          properties: {
            version: { type: 'string' },
            date: { type: 'string' },
            url: { type: 'string', format: 'uri' },
            mirrorUrls: { type: 'object', additionalProperties: { type: 'string' } },
          },
          required: ['version', 'url'],
        },
        PlatformManifest: {
          type: 'object',
          properties: {
            url: { type: ['string', 'null'], format: 'uri' },
            checksum: { type: ['string', 'null'] },
            architectures: { type: 'object', additionalProperties: { type: 'string' } },
            commands: {
              type: 'object',
              properties: {
                curl: { type: ['string', 'null'] },
                wget: { type: ['string', 'null'] },
                powershell: { type: ['string', 'null'] },
                verify: { type: ['string', 'null'] },
              },
            },
          },
        },
        SoftwareListItem: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            slug: { type: 'string' },
            name: { type: 'string' },
            category: { type: 'string' },
            version: { type: 'string' },
            releaseDate: { type: ['string', 'null'], format: 'date' },
            size: { type: 'integer' },
            lts: { type: 'boolean' },
            platforms: {
              type: 'array',
              items: { type: 'string', enum: ['windows', 'macos', 'linux'] },
            },
            sha256: { type: ['string', 'null'] },
            endpoints: {
              type: 'object',
              properties: {
                download: { type: 'string', format: 'uri' },
                metadata: { type: 'string', format: 'uri' },
              },
              required: ['download', 'metadata'],
            },
          },
          required: ['id', 'slug', 'name', 'version', 'platforms', 'endpoints'],
        },
        SoftwareMetadata: {
          type: 'object',
          properties: {
            apiVersion: { type: 'integer', const: 1 },
            id: { type: 'string' },
            slug: { type: 'string' },
            name: { type: 'string' },
            category: { type: 'string' },
            version: { type: 'string' },
            releaseDate: { type: ['string', 'null'], format: 'date' },
            vendor: { type: 'string' },
            homepage: { type: 'string', format: 'uri' },
            description: { type: 'string' },
            size: { type: 'integer' },
            sha256: { type: ['string', 'null'] },
            checksums: {
              type: 'object',
              properties: {
                windows: { type: ['string', 'null'] },
                macos: { type: ['string', 'null'] },
                linux: { type: ['string', 'null'] },
              },
            },
            platforms: {
              type: 'object',
              additionalProperties: { $ref: '#/components/schemas/PlatformManifest' },
            },
            versionEvidence: { $ref: '#/components/schemas/VersionEvidence' },
            endpoints: {
              type: 'object',
              properties: {
                download: { type: 'string', format: 'uri' },
                metadata: { type: 'string', format: 'uri' },
                versions: { type: 'string', format: 'uri' },
                sources: { type: 'string', format: 'uri' },
                catalog: { type: 'string', format: 'uri' },
                feed: { type: 'string', format: 'uri' },
                versionEvidence: { type: 'string', format: 'uri' },
              },
            },
            generatedAt: { type: 'string', format: 'date-time' },
          },
          required: ['apiVersion', 'id', 'slug', 'name', 'version', 'platforms', 'endpoints'],
        },
        VersionEvidence: {
          type: 'object',
          description: '版本新鲜度证据：用于判断当前收录版本是否可视为最新。',
          properties: {
            id: { type: 'string' },
            slug: { type: 'string' },
            version: { type: 'string' },
            releaseDate: { type: ['string', 'null'], format: 'date' },
            lastCheckedAt: { type: ['string', 'null'], format: 'date-time' },
            ageHours: { type: ['number', 'null'] },
            freshness: { type: 'string', enum: ['fresh', 'aging', 'stale', 'unknown'] },
            confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
            source: {
              type: 'object',
              properties: {
                type: { type: 'string' },
                description: { type: 'string' },
                url: { type: ['string', 'null'], format: 'uri' },
                repo: { type: ['string', 'null'] },
              },
            },
            checksum: {
              type: 'object',
              properties: {
                provided: { type: 'boolean' },
                platforms: { type: 'array', items: { type: 'string' } },
                source: { type: 'string', enum: ['release-asset', 'checksum-file', 'inline-json', 'none'] },
              },
            },
            signals: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  key: { type: 'string' },
                  ok: { type: 'boolean' },
                  label: { type: 'string' },
                  detail: { type: 'string' },
                },
              },
            },
            syncFailure: {
              type: ['object', 'null'],
              properties: {
                count: { type: 'integer' },
                error: { type: 'string' },
                lastFailAt: { type: 'string' },
              },
            },
            summary: { type: 'string' },
          },
          required: ['version', 'freshness', 'confidence', 'signals', 'summary'],
        },
        AiSearchResult: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            slug: { type: 'string' },
            name: { type: 'string' },
            version: { type: 'string' },
            category: { type: 'string' },
            description: { type: 'string' },
            vendor: { type: 'string' },
            platforms: { type: 'array', items: { type: 'string' } },
            releaseDate: { type: ['string', 'null'], format: 'date' },
            match: {
              type: 'object',
              properties: {
                score: { type: 'number' },
                reason: { type: 'string' },
              },
            },
            versionEvidence: {
              type: 'object',
              properties: {
                lastCheckedAt: { type: ['string', 'null'] },
                ageHours: { type: ['number', 'null'] },
                freshness: { type: 'string' },
                confidence: { type: 'string' },
                checksum: { type: 'boolean' },
                sourceUrl: { type: ['string', 'null'] },
              },
            },
            download: {
              type: 'object',
              properties: {
                page: { type: 'string', format: 'uri' },
                api: { type: 'string', format: 'uri' },
                metadata: { type: 'string', format: 'uri' },
                byPlatform: { type: 'object', additionalProperties: { type: 'string' } },
              },
            },
          },
          required: ['id', 'slug', 'name', 'version', 'platforms', 'match', 'download'],
        },
        SourceHealth: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            platform: { type: 'string' },
            architecture: { type: ['string', 'null'] },
            version: { type: 'string' },
            checkedAt: { type: 'string', format: 'date-time' },
            cached: { type: 'boolean' },
            sources: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  name: { type: 'string' },
                  url: { type: 'string', format: 'uri' },
                  ok: { type: 'boolean' },
                  status: { type: 'integer', description: '0 表示超时或网络错误' },
                  latency: { type: 'integer' },
                  acceptRanges: { type: 'boolean' },
                  size: { type: ['integer', 'null'] },
                },
                required: ['id', 'name', 'url', 'ok', 'status', 'latency'],
              },
            },
          },
          required: ['id', 'platform', 'version', 'checkedAt', 'sources'],
        },
      },
    },
  };
}

openapi.get('/openapi.json', (c) => {
  c.header('Cache-Control', CACHE_CONTROL);
  return c.json(buildSpec(new URL(c.req.url).origin));
});

export default openapi;
