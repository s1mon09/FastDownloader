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
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const catalogPath = join(root, 'workers', 'src', 'data', 'catalog.json');
const distDir = join(root, 'web', 'dist');
const templatePath = join(distDir, 'index.html');

/** 站点规范域名（与 robots.txt / sitemap / IndexNow 保持一致） */
const SITE = 'https://kodao.site';
/** 后端 API 域名：真实下载入口在此（kodao.site/download/* 无对应页面，会落到 SPA 404） */
const API = 'https://api.kodao.site';

const catalog = JSON.parse(readFileSync(catalogPath, 'utf-8'));
const template = readFileSync(templatePath, 'utf-8');

const PLATFORM_LABELS = { windows: 'Windows', macos: 'macOS', linux: 'Linux' };

// ---------- 教程数据（供 HowTo / FAQPage 结构化数据） ----------
// 教程以 TS 模块维护在 web/src/tutorials/*.ts，Node 24 可直接 import（类型剥离）。
// index.ts（Vite glob 聚合入口，Node 无法执行）与 types.ts（纯类型）跳过。
const tutorialsDir = join(root, 'web', 'src', 'tutorials');
const TUTORIALS = {};
for (const f of readdirSync(tutorialsDir)) {
  if (!f.endsWith('.ts') || f === 'index.ts' || f === 'types.ts') continue;
  const mod = await import(pathToFileURL(join(tutorialsDir, f)).href);
  Object.assign(TUTORIALS, mod.default ?? {});
}

// 版本无关 slug 生成：直接复用 shared/constants.ts 的 softwareSlug，保证与 Worker / 前端单一可信源
const { softwareSlug } = await import(pathToFileURL(join(root, 'shared', 'constants.ts')).href);

/** 由教程数据生成 HowTo 与 FAQPage 结构化数据；无教程时返回空数组 */
function tutorialJsonLd(entry) {
  const t = TUTORIALS[entry.id];
  const nodes = [];
  const steps = t?.installSteps ?? [];
  if (steps.length) {
    nodes.push({
      '@type': 'HowTo',
      name: `如何安装 ${entry.name}`,
      totalTime: 'PT10M',
      step: steps.map((s) => ({
        '@type': 'HowToStep',
        name: s.title,
        text: s.command ? `${s.desc}（命令：${s.command}）` : s.desc,
      })),
    });
  }
  const faq = [];
  if (entry.sha256) {
    faq.push({
      q: `如何校验 ${entry.name} 下载文件的完整性？`,
      a: `本站提供官方 SHA-256 校验值：${entry.sha256}。Windows 可用 certutil -hashfile 文件名 SHA256，Linux / macOS 用 shasum -a 256 文件名，将输出与本值比对即可。`,
    });
  }
  faq.push({
    q: `在国内下载 ${entry.name} 慢或失败怎么办？`,
    a: `本站已将官方安装包接入国内镜像，可直接下载；下载中断可断点续传重试，如需加速包管理工具可使用页面内的换源命令。`,
  });
  // 教程 tips 中形如「标题：说明」的条目可自然拆为问答
  for (const tip of t?.tips ?? []) {
    const m = String(tip).match(/^(.{2,40}?)[：:]\s*(.+)$/);
    if (m) faq.push({ q: m[1], a: m[2] });
  }
  if (faq.length) {
    nodes.push({
      '@type': 'FAQPage',
      mainEntity: faq.slice(0, 6).map(({ q, a }) => ({
        '@type': 'Question',
        name: q,
        acceptedAnswer: { '@type': 'Answer', text: a },
      })),
    });
  }
  return nodes;
}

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

/** 匹配「含 ItemList 的那个」结构化数据脚本块（用负向断言避免吞掉前一个脚本块） */
const ITEMLIST_SCRIPT_RE =
  /<script type="application\/ld\+json">(?:(?!<\/script>)[\s\S])*?"ItemList"(?:(?!<\/script>)[\s\S])*?<\/script>/;

/**
 * 基于首页模板渲染一份带专属 head 的页面。
 * 首页模板的 head 结构固定，替换失败时会静默保留原值（不写坏 HTML）。
 */
function renderPage({ title, description, canonical, jsonLd, seoType, bodyHtml }) {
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
  // 首屏可见正文：写入 #root，供不执行 JS 的爬虫读取；React 挂载后会用同内容的交互版本替换。
  if (bodyHtml) {
    html = html.replace('<div id="root"></div>', `<div id="root">\n${bodyHtml}\n</div>`);
  }
  return html;
}

/** 写入 dist 下的相对路径文件（自动建目录） */
function writeDist(relPath, content) {
  const full = join(distDir, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, 'utf-8');
}

/** 「为什么用国内镜像下载」文案（需与 web/src/pages/SoftwareDetailPage.tsx 的同名段落保持一致） */
function mirrorIntro(name) {
  return `本站把 ${name} 的官方安装包接入国内镜像，缓解直连官方源缓慢或超时的问题。下载后建议先校验文件完整性，再按安装指引完成安装；如需加速包管理工具，可使用页面内的换源命令。`;
}

/**
 * 详情页首屏静态正文。
 * 不执行 JS 的爬虫此前只能看到空 <body>，这里写入可见的标题、描述、下载入口与说明文字，
 * 让静态 HTML 本身即可被索引；同时用 <script id="prerender-data"> 把条目数据交给前端做首屏直出，
 * 使有 JS 的访客也不会先看到骨架屏（React 会用同内容的交互版本接管 #root）。
 */
function detailBodyHtml(entry) {
  const platforms = (entry.platforms ?? []).map((p) => PLATFORM_LABELS[p] ?? p).join(' / ');
  const downloadUrl = `${API}/download/${entry.id}`;
  // 防止描述中出现 </script> 导致数据脚本被提前闭合
  const dataJson = JSON.stringify(entry).replace(/<\//g, '<\\/');
  return [
    '<main class="seo-prerender" style="max-width:920px;margin:0 auto;padding:24px 16px;line-height:1.7">',
    `  <p style="font-size:13px;color:#6b6b6b"><a href="/">首页</a> / ${esc(entry.name)}</p>`,
    `  <h1 style="font-size:26px;margin:12px 0 8px">${esc(entry.name)} ${esc(entry.version)} 下载</h1>`,
    `  <p>${esc(entry.name)} ${esc(entry.version)} 官方原版 · 支持 ${esc(platforms) || '多平台'} · ${esc(formatSize(entry.size))} · 国内镜像加速，免费下载。</p>`,
    `  <p><a href="${downloadUrl}">立即下载 ${esc(entry.name)}</a></p>`,
    `  <h2 style="font-size:18px;margin:20px 0 8px">关于 ${esc(entry.name)}</h2>`,
    `  <p>${esc(entry.description ?? '')}</p>`,
    '  <h2 style="font-size:18px;margin:20px 0 8px">为什么用国内镜像下载</h2>',
    `  <p>${esc(mirrorIntro(entry.name))}</p>`,
    '</main>',
    `<script id="prerender-data" type="application/json">${dataJson}</script>`,
  ].join('\n');
}

/**
 * 静态路由页首屏正文：与详情页同理，为不执行 JS 的爬虫提供可见的标题与要点，
 * 避免这些页面只有 <head> 而没有正文。
 */
function staticBodyHtml(route) {
  const topics = (route.topics ?? []).map((t) => `    <li>${esc(t)}</li>`).join('\n');
  return [
    '<main class="seo-prerender" style="max-width:920px;margin:0 auto;padding:24px 16px;line-height:1.7">',
    `  <p style="font-size:13px;color:#6b6b6b"><a href="/">首页</a> / ${esc(route.heading)}</p>`,
    `  <h1 style="font-size:26px;margin:12px 0 8px">${esc(route.heading)}</h1>`,
    `  <p>${esc(route.description)}</p>`,
    topics ? `  <ul>\n${topics}\n  </ul>` : '',
    '</main>',
  ].filter(Boolean).join('\n');
}

// ---------- 1. 软件详情页 ----------

/**
 * 由条目生成一张详情页 HTML。
 * canonical 可指向版本化正式地址；别名页（版本无关 slug）也复用它，从而保持内容与结构化数据一致。
 */
function buildDetailPage(entry, canonical) {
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
        downloadUrl: `${API}/download/${entry.id}`,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'CNY' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: '首页', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: entry.name, item: canonical },
        ],
      },
      ...tutorialJsonLd(entry),
    ],
  };
  return renderPage({
    title,
    description,
    canonical,
    jsonLd,
    seoType: 'software',
    bodyHtml: detailBodyHtml(entry),
  });
}

let detailCount = 0;
for (const entry of catalog) {
  writeDist(
    join('software', entry.id, 'index.html'),
    buildDetailPage(entry, `${SITE}/software/${entry.id}/`),
  );
  detailCount++;
}

// ---------- 1b. 版本无关 slug 别名页 ----------
// QuickStart 等页面链接 /software/<slug>（如 /software/chrome）。站点已配置自定义 404
// （见 web/public/404.html），未预渲染的路径会返回 404；故为每个 slug 生成一张别名页，
// 其 canonical 指向版本化正式地址，使 /software/<slug>/ 仍返回 200 且不与正式页重复收录。
let aliasCount = 0;
const aliasWritten = new Set();
for (const entry of catalog) {
  const slug = softwareSlug(entry.id);
  const canonical = `${SITE}/software/${entry.id}/`;
  if (slug === entry.id || aliasWritten.has(slug)) continue;
  aliasWritten.add(slug);
  writeDist(join('software', slug, 'index.html'), buildDetailPage(entry, canonical));
  aliasCount++;
}

// ---------- 2. 静态路由页（各自拥有正确的 canonical，避免被判为首页重复） ----------

const STATIC_ROUTES = [
  {
    path: '/quickstart/',
    title: '快速上手 · 下载 / 校验 / 换源 新手一条龙 | MIRROR_STATION',
    description: '新手快速上手：四步完成一次安全下载，教你识别盗版与捆绑安装包，安装后一键换源加速，下载慢或失败时的排查与兜底方法，并直达热门软件安装指南。',
    heading: '快速上手',
    topics: ['四步完成一次安全下载', '识别盗版与捆绑安装包', '安装后一键换源加速', '下载慢或失败的排查与兜底方法'],
  },
  {
    path: '/guides/',
    title: '换源指南 · pip / npm / apt / docker 国内镜像一键换源 | MIRROR_STATION',
    description: 'pip、npm、apt、docker、maven、gradle 等主流工具的国内镜像换源命令与恢复方法，复制即用。',
    heading: '换源指南',
    topics: ['pip 永久 / 临时换源', 'npm、yarn、pnpm 换源', 'apt、maven、gradle 换源', '恢复官方源的命令'],
  },
  {
    path: '/tools/',
    title: '开发者工具导航 · 国内加速镜像下载 | MIRROR_STATION',
    description: '命令行、DevOps、编辑器等开发者工具的国内加速镜像下载入口与校验信息。',
    heading: '开发者工具导航',
    topics: ['命令行工具', 'DevOps 工具', '编辑器与 IDE', '均附校验信息与下载入口'],
  },
  {
    path: '/docs/',
    title: '使用文档 · 镜像下载加速平台 | MIRROR_STATION',
    description: '镜像下载加速平台的使用说明：如何选择平台、校验文件完整性、遇到 502 / 断点续传问题如何处理。',
    heading: '使用文档',
    topics: ['如何选择下载平台', '校验文件完整性', '502 错误的处理', '断点续传与下载失败排查'],
  },
  {
    path: '/github/',
    title: 'GitHub 加速下载 · Release 资产国内加速 | MIRROR_STATION',
    description: 'GitHub Releases 资产国内加速下载，缓解直连超时与缓慢问题。',
    heading: 'GitHub 加速下载',
    topics: ['GitHub Releases 资产直链加速', '缓解直连超时与缓慢', '支持 releases/latest 与指定 tag'],
  },
  {
    path: '/updates/',
    title: '最近更新 · 全站软件版本动态流 | MIRROR_STATION',
    description: '按上游发行时间倒序汇总全站软件的版本更新动态，实时掌握各软件最新版本与发布时间，一键直达下载。',
    heading: '最近更新',
    topics: ['按发行时间倒序的版本动态流', '标注官方发行时间与同步时间', '按类别筛选最新版本', '一键直达软件下载页'],
  },
  {
    path: '/status/',
    title: '镜像站状态监控 · 实时可用性 | MIRROR_STATION',
    description: '各国内镜像站的实时可用性与速度监控，帮助选择最快的下载源。',
    heading: '镜像站状态监控',
    topics: ['各国内镜像站实时可用性', '下载速度监控', '帮助选择最快的下载源'],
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
    renderPage({ ...route, canonical, jsonLd, seoType: 'page', bodyHtml: staticBodyHtml(route) }),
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
// lastmod 用构建日期：内容随每日版本同步更新，向爬虫提供明确的「新鲜度」信号
const LAST_MOD = new Date().toISOString().slice(0, 10);
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlEntries
  .map(
    (u) =>
      `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${LAST_MOD}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`,
  )
  .join('\n')}
</urlset>
`;
writeDist('sitemap.xml', sitemap);

console.log(
  `✓ prerender-seo: ${detailCount} 个详情页 + ${aliasCount} 个 slug 别名页 + ${STATIC_ROUTES.length} 个静态页 + sitemap(${urlEntries.length} 条) + 首页 ItemList(${catalog.length} 项)`,
);