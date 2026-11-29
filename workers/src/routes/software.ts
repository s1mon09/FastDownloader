/**
 * 开发者元数据 API
 *
 * 挂载于 `/api/software`：
 *   GET /api/software            返回精简软件清单（供 SDK / 脚本枚举全部软件）
 *   GET /api/software/:id        返回稳定、可直接被脚本消费的软件清单
 *
 * 与 `/api/catalog/:id` 的区别：
 * - 目录接口返回内部同步配置（versionSync / urlTemplates 等），字段会随同步器演进；
 * - 这里只暴露对外承诺的字段（版本、各平台地址、校验和、相关端点），
 *   并解析出成品下载 URL，脚本无需了解模板占位符与镜像规则。
 *
 * `:id` 同时接受版本化 id 与版本无关 slug（如 `python-3.14.6` / `python`）。
 */
import { Hono } from 'hono';
import type { Env, SoftwareEntry } from '../types';
import type { UrlPlatform, UrlArchitecture } from '../../../shared/constants';
import {
  softwareSlug,
  resolvePlatformUrl,
  resolveArchitectureUrl,
} from '../../../shared/constants';
import localCatalog from '../data/catalog.json';
import { getSyncedCatalog, getSyncFailures } from '../sync';
import { buildVersionEvidence } from '../versionEvidence';

const software = new Hono<{ Bindings: Env }>();

const PLATFORMS: UrlPlatform[] = ['windows', 'macos', 'linux'];
const ARCHITECTURES: UrlArchitecture[] = ['x64', 'arm64', 'x86', 'universal'];

/** 边缘缓存 5 分钟，与目录接口保持一致 */
const CACHE_CONTROL = 'public, max-age=300, stale-while-revalidate=600';

interface PlatformManifest {
  url: string | null;
  checksum: string | null;
  architectures: Partial<Record<UrlArchitecture, string>>;
  commands: {
    curl: string | null;
    wget: string | null;
    powershell: string | null;
    verify: string | null;
  };
}

/** 从成品下载地址取一个适合命令行的文件名；不把上游 query 当作文件名。 */
function filenameFromUrl(raw: string | null): string {
  if (!raw) return 'download';
  try {
    const pathname = new URL(raw).pathname;
    const segment = pathname.split('/').filter(Boolean).pop();
    return segment ? decodeURIComponent(segment).replace(/[\\/\r\n"']/g, '_') : 'download';
  } catch {
    return 'download';
  }
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function findSoftware(list: SoftwareEntry[], id: string): SoftwareEntry | undefined {
  return list.find((s) => s.id === id) ?? list.find((s) => softwareSlug(s.id) === id);
}

/** 汇总某平台的可下载信息：主链接、校验和与按架构拆分的链接 */
function buildPlatform(entry: SoftwareEntry, platform: UrlPlatform): PlatformManifest {
  const architectures: Partial<Record<UrlArchitecture, string>> = {};
  for (const architecture of ARCHITECTURES) {
    const url = resolveArchitectureUrl(entry, platform, architecture);
    if (url) architectures[architecture] = url;
  }
  const url = resolvePlatformUrl(entry, platform);
  const checksum = entry.checksums?.[platform] ?? (platform === 'windows' ? entry.sha256 : null);
  const filename = filenameFromUrl(url);
  const quotedUrl = url ? shellQuote(url) : null;
  const quotedFilename = shellQuote(filename);
  return {
    url,
    checksum,
    architectures,
    commands: {
      curl: quotedUrl ? `curl -fL --retry 3 --retry-delay 1 -o ${quotedFilename} ${quotedUrl}` : null,
      wget: quotedUrl ? `wget --https-only --show-progress -O ${quotedFilename} ${quotedUrl}` : null,
      powershell: quotedUrl
        ? `Invoke-WebRequest -Uri ${JSON.stringify(url)} -OutFile ${JSON.stringify(filename)}`
        : null,
      verify: checksum
        ? platform === 'windows'
          ? `if ((Get-FileHash ${JSON.stringify(filename)} -Algorithm SHA256).Hash -ne '${checksum.toUpperCase()}') { throw 'SHA256 mismatch' }`
          : `echo '${checksum.toLowerCase()}  ${filename.replace(/'/g, "'\\''")}' | sha256sum -c -`
        : null,
    },
  };
}

/**
 * GET /api/software
 *
 * 精简清单：只给「枚举 + 跳转」所需字段，不含各平台命令与架构明细，
 * 体积远小于逐个请求 /api/software/:id，适合 SDK 首次拉取或脚本遍历。
 * 家族成员（hidden）与目录列表一致不返回。
 */
software.get('/', async (c) => {
  const entries = await getSyncedCatalog(c.env, localCatalog as SoftwareEntry[]);
  const origin = new URL(c.req.url).origin;
  const items = entries
    .filter((entry) => !entry.hidden)
    .map((entry) => {
      const slug = softwareSlug(entry.id);
      const platforms = PLATFORMS.filter((platform) => Boolean(resolvePlatformUrl(entry, platform)));
      return {
        id: entry.id,
        slug,
        name: entry.name,
        category: entry.category,
        version: entry.version,
        releaseDate: entry.releaseDate ?? null,
        size: entry.size,
        lts: entry.lts ?? false,
        ...(entry.webTool ? { webTool: true, useUrl: entry.homepage } : {}),
        platforms: entry.webTool ? ['windows', 'macos', 'linux'] : platforms,
        sha256: entry.checksums?.windows ?? entry.sha256 ?? null,
        endpoints: {
          download: `${origin}/download/${slug}`,
          metadata: `${origin}/api/software/${slug}`,
        },
      };
    });

  c.header('Cache-Control', CACHE_CONTROL);
  return c.json({
    apiVersion: 1,
    count: items.length,
    generatedAt: new Date().toISOString(),
    items,
  });
});

software.get('/:id', async (c) => {
  const rawId = c.req.param('id').replace(/\.json$/i, '');
  const entries = await getSyncedCatalog(c.env, localCatalog as SoftwareEntry[]);
  const entry = findSoftware(entries, rawId);
  if (!entry) {
    return c.json({ error: 'not_found', message: `软件不存在: ${rawId}` }, 404);
  }

  const origin = new URL(c.req.url).origin;
  const slug = softwareSlug(entry.id);

  const platforms: Partial<Record<UrlPlatform, PlatformManifest>> = {};
  for (const platform of PLATFORMS) {
    const manifest = buildPlatform(entry, platform);
    if (manifest.url || Object.keys(manifest.architectures).length > 0) {
      platforms[platform] = manifest;
    }
  }

  // 家族父条目：给出成员版本清单，便于脚本枚举各变体
  const variants = (entry.memberEntries ?? [])
    .map((member) => ({
      id: member.id,
      slug: softwareSlug(member.id),
      name: member.name,
      version: member.version,
      lts: member.lts ?? false,
      size: member.size,
      sha256: member.sha256 || null,
      platforms: Object.fromEntries(
        PLATFORMS.map((platform) => [platform, resolvePlatformUrl(member, platform)]).filter(
          ([, url]) => Boolean(url),
        ),
      ),
    }));

  // 版本新鲜度证据：说明「当前版本是否可视为最新」的事实依据
  const failures = await getSyncFailures(c.env);
  const versionEvidence = buildVersionEvidence(entry, failures[entry.id]);

  const body = {
    apiVersion: 1,
    id: entry.id,
    slug,
    name: entry.name,
    category: entry.category,
    version: entry.version,
    releaseDate: entry.releaseDate ?? null,
    vendor: entry.vendor,
    homepage: entry.homepage,
    description: entry.description,
    lts: entry.lts ?? false,
    ...(entry.webTool ? { webTool: true, useUrl: entry.homepage } : {}),
    installerType: entry.installerType ?? 'offline',
    historicalVersions: entry.historicalVersions !== false,
    updatedAt: entry.lastSyncedAt ?? null,
    size: entry.size,
    sha256: entry.checksums?.windows ?? entry.sha256 ?? null,
    checksums: {
      windows: entry.checksums?.windows ?? entry.sha256 ?? null,
      macos: entry.checksums?.macos ?? null,
      linux: entry.checksums?.linux ?? null,
    },
    verification: {
      status: (entry.checksums?.windows ?? entry.checksums?.macos ?? entry.checksums?.linux ?? entry.sha256)
        ? 'sha256_available'
        : 'unverified',
      message: (entry.checksums?.windows ?? entry.checksums?.macos ?? entry.checksums?.linux ?? entry.sha256)
        ? '官方已提供至少一个平台的 SHA-256，请按目标平台选择对应摘要。'
        : '官方未提供 SHA-256；下载内容需要通过官网签名或其他官方渠道核对。',
    },
    platforms,
    ...(variants.length > 0 ? { variants } : {}),
    versionEvidence,
    endpoints: {
      download: `${origin}/download/${slug}`,
      metadata: `${origin}/api/software/${slug}`,
      versions: `${origin}/api/catalog/${encodeURIComponent(entry.id)}/versions`,
      sources: `${origin}/api/sources/${slug}`,
      catalog: `${origin}/api/catalog`,
      feed: `${origin}/feed.xml`,
      versionEvidence: `${origin}/api/software/${slug}/version-evidence`,
    },
    generatedAt: new Date().toISOString(),
  };

  c.header('Cache-Control', CACHE_CONTROL);
  return c.json(body);
});

/**
 * GET /api/software/:id/version-evidence
 *
 * 只返回「版本是否最新」的判断依据，供 AI / 监控脚本单独查询：
 * 最近核对时间、新鲜度、上游来源地址、校验和覆盖、同步失败信息与可信度。
 */
software.get('/:id/version-evidence', async (c) => {
  const rawId = c.req.param('id').replace(/\.json$/i, '');
  const entries = await getSyncedCatalog(c.env, localCatalog as SoftwareEntry[]);
  const entry = findSoftware(entries, rawId);
  if (!entry) {
    return c.json({ error: 'not_found', message: `软件不存在: ${rawId}` }, 404);
  }

  const failures = await getSyncFailures(c.env);
  const evidence = buildVersionEvidence(entry, failures[entry.id]);
  const origin = new URL(c.req.url).origin;
  const slug = softwareSlug(entry.id);

  c.header('Cache-Control', CACHE_CONTROL);
  return c.json({
    apiVersion: 1,
    ...evidence,
    endpoints: {
      metadata: `${origin}/api/software/${slug}`,
      download: `${origin}/download/${slug}`,
      versions: `${origin}/api/catalog/${encodeURIComponent(entry.id)}/versions`,
    },
  });
});

export default software;
