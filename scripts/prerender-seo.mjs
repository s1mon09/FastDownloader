/**
 * 构建后 SEO 预渲染（Prerender）
 *
 * React SPA 构建出的 dist/index.html 只是一个空壳（<div id="root">），
 * 搜索引擎（尤其 Bing / 百度）不会执行 JS，抓不到任何详情页的标题、描述与
 * 结构化数据，导致用户搜「python 国内镜像下载」时搜不到对应页面。本脚本在
 * `vite build` 之后运行，基于 catalog 为每个软件详情页生成一份带专属 <head> 的
 * 静态 HTML：dist/software/<id>/index.html。
 *
 * Cloudflare Pages 会优先命中该静态文件（而非 SPA 回退到 index.html），
 * 于是爬虫能直接读到该软件的标题、描述、canonical 与结构化数据；
 * 而页面内的 JS bundle 路径是绝对的，React 仍会正常挂载并接管交互。
 *
 * 同时：
 *   - 重写首页 ItemList 结构化数据，纳入全部软件（原为手写，新增软件易遗漏）；
 *   - 由 catalog 生成 dist/sitemap.xml，避免手工维护与实际不一致。
 *
 * 运行：node scripts/prerender-seo.mjs（已挂在 web 的 build 脚本末尾）
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const catalogPath = join(root, 'workers', 'src', 'data', 'catalog.json');
const distDir = join(root, 'web', 'dist');
const templatePath = join(distDir, 'index.html');

/** 站点规范域名（与 robots.txt / sitemap / IndexNow 保持一致） */
const SITE = 'https://kodao.site';

const catalog = JSON.parse(readFileSync(catalogPath, 'utf-8'));
const template = readFileSync(templatePath, 'utf-8');

const PLATFORM_LABELS = { windows: 'Windows', macos: 'macOS', linux: 'Linux' };

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatSize(bytes) {
  if (!bytes || bytes <= 0) return '未知大小';
  const mb = bytes / 1024 / 1024;
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

/** 与 shared/constants.ts 的 softwareSlug 保持一致的「版本无关」别名 */
function slugOf(id) {
  return id.replace(/-v?\d[\w.]*$/, '') || id;
}

/** 匹配「含 ItemList 的那个」结构化数据脚本块（用负向断言避免吞掉前一个脚本块） */
const ITEMLIST_SCRIPT_RE =
  /<script type="application\/ld\+json">(?:(?!<\/script>)[\s\S])*?"ItemList"(?:(?!<\/script>)[\s\S])*?<\/script>/;

/**
 * 基于首页模板渲染一份带专属 head 的页面。
 * 首页模板的 head 结构固定，替换失败时会静默保留原值（不写坏 HTML）。
 */
function renderPage({ title, description, canonical, jsonLd, seoType }) {
  let html = template;
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);
  html = html.replace(
    /<meta name="description" content="[^"]*" \/>/,
    `<meta name="description" content="${esc(description)}" />`,
  );
  html = html.replace(
    /<link rel="canonical" href="[^"]*" \/>/,
    `<link rel="canonical" href="${canonical}" />`,
  );
  html = html.replace(
    /<meta property="og:title" content="[^"]*" \/>/,
    `<meta property="og:title" content="${esc(title)}" />`,
  );
  html = html.replace(
    /<meta property="og:description" content="[^"]*" \/>/,
    `<meta property="og:description" content="${esc(description)}" />`,
  );
  html = html.replace(
    /<meta property="og:url" content="[^"]*" \/>/,
    `<meta property="og:url" content="${canonical}" />`,
  );
  html = html.replace(
    /<meta name="twitter:title" content="[^"]*" \/>/,
    `<meta name="twitter:title" content="${esc(title)}" />`,
  );
  html = html.replace(
    /<meta name="twitter:description" content="[^"]*" \/>/,
    `<meta name="twitter:description" content="${esc(description)}" />`,
  );
  // 详情页不应携带首页的 ItemList，替换为本页的结构化数据
  html = html.replace(ITEMLIST_SCRIPT_RE, '');
  html = html.replace(
    '</head>',
    `  <script type="application/ld+json" data-prerendered-seo="${seoType}">\n${JSON.stringify(jsonLd, null, 2)}\n    </script>\n  </head>`,
  );
  return html;
}

/** 写入 dist 下的相对路径文件（自动建目录） */
function writeDist(relPath, content) {
  const full = join(distDir, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, 'utf-8');
}

// ---------- 1. 软件详情页 ----------

let detailCount = 0;
for (const entry of catalog) {
  const canonical = `${SITE}/software/${entry.id}/`;
  const platforms = (entry.platforms ?? [])
    .map((p) => PLATFORM_LABELS[p] ?? p)
    .join('/');
  const title = `${entry.name} ${entry.version} 下载 · 国内镜像加速 · 换源命令 | MIRROR_STATION`;
  const description = `${entry.name} ${entry.version} 国内加速镜像下载，支持 ${platforms} 平台，文件大小约 ${formatSize(
    entry.size,
  )}，附官方校验与换源命令、安装指南。`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: entry.name,
        softwareVersion: entry.version,
        operatingSystem: 'Windows, macOS, Linux',
        applicationCategory: 'DeveloperApplication',
        description: entry.description,
        url: canonical,
        downloadUrl: `${SITE}/download/${slugOf(entry.id)}`,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'CNY' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: '首页', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: entry.name, item: canonical },
        ],
      },
    ],
  };
  writeDist(
    join('software', entry.id, 'index.html'),
    renderPage({ title, description, canonical, jsonLd, seoType: 'software' }),
  );
  detailCount++;
}

// ---------- 2. 静态路由页（各自拥有正确的 canonical，避免被判为首页重复） ----------

const STATIC_ROUTES = [
  {
    path: '/quickstart/',
    title: '快速上手 · 下载 / 校验 / 换源 新手一条龙 | MIRROR_STATION',
    description: '新手快速上手：四步完成一次安全下载，教你识别盗版与捆绑安装包，安装后一键换源加速，下载慢或失败时的排查与兜底方法，并直达热门软件安装指南。',
  },
  {
    path: '/guides/',
    title: '换源指南 · pip / npm / apt / docker 国内镜像一键换源 | MIRROR_STATION',
    description: 'pip、npm、apt、docker、maven、gradle 等主流工具的国内镜像换源命令与恢复方法，复制即用。',
  },
  {
    path: '/tools/',
    title: '开发者工具导航 · 国内加速镜像下载 | MIRROR_STATION',
    description: '命令行、DevOps、编辑器等开发者工具的国内加速镜像下载入口与校验信息。',
  },
  {
    path: '/docs/',
    title: '使用文档 · 镜像下载加速平台 | MIRROR_STATION',
    description: '镜像下载加速平台的使用说明：如何选择平台、校验文件完整性、遇到 502 / 断点续传问题如何处理。',
  },
  {
    path: '/github/',
    title: 'GitHub 加速下载 · Release 资产国内加速 | MIRROR_STATION',
    description: 'GitHub Releases 资产国内加速下载，缓解直连超时与缓慢问题。',
  },
  {
    path: '/status/',
    title: '镜像站状态监控 · 实时可用性 | MIRROR_STATION',
    description: '各国内镜像站的实时可用性与速度监控，帮助选择最快的下载源。',
  },
];

for (const route of STATIC_ROUTES) {
  const canonical = `${SITE}${route.path}`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: route.title,
    description: route.description,
    url: canonical,
    inLanguage: 'zh-CN',
  };
  writeDist(
    join(route.path.slice(1), 'index.html'),
    renderPage({ ...route, canonical, jsonLd, seoType: 'page' }),
  );
}

// ---------- 3. 首页 ItemList 更新为全量软件 ----------

const itemList = {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: '国内加速镜像软件列表',
  numberOfItems: catalog.length,
  itemListElement: catalog.map((entry, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: `${entry.name} ${entry.version}`,
    url: `${SITE}/software/${entry.id}/`,
  })),
};
const homepage = template.replace(
  ITEMLIST_SCRIPT_RE,
  `<script type="application/ld+json">\n${JSON.stringify(itemList, null, 2)}\n    </script>`,
);
writeFileSync(templatePath, homepage, 'utf-8');

// ---------- 4. 由 catalog 生成 sitemap.xml ----------

const urlEntries = [
  { loc: `${SITE}/`, changefreq: 'daily', priority: '1.0' },
  ...STATIC_ROUTES.map((r) => ({ loc: `${SITE}${r.path}`, changefreq: 'weekly', priority: '0.7' })),
  ...catalog.map((entry) => ({
    loc: `${SITE}/software/${entry.id}/`,
    changefreq: 'weekly',
    priority: '0.9',
  })),
];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlEntries
  .map(
    (u) =>
      `  <url>\n    <loc>${u.loc}</loc>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`,
  )
  .join('\n')}
</urlset>
`;
writeDist('sitemap.xml', sitemap);

console.log(
  `✓ prerender-seo: ${detailCount} 个详情页 + ${STATIC_ROUTES.length} 个静态页 + sitemap(${urlEntries.length} 条) + 首页 ItemList(${catalog.length} 项)`,
);