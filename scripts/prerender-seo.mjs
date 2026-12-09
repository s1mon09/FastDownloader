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
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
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
/** 构建日期：作为缺少发布时间的条目的 lastmod / dateModified 兜底 */
const BUILD_DATE = new Date().toISOString().slice(0, 10);

const catalog = JSON.parse(readFileSync(catalogPath, 'utf-8'));
const template = readFileSync(templatePath, 'utf-8');

const PLATFORM_LABELS = { windows: 'Windows', macos: 'macOS', linux: 'Linux' };

/** category → schema.org applicationCategory，避免所有软件都被标成 DeveloperApplication */
const SCHEMA_CATEGORY = {
  language: 'DeveloperApplication',
  browser: 'BrowserApplication',
  editor: 'DeveloperApplication',
  database: 'DeveloperApplication',
  runtime: 'DeveloperApplication',
  cli: 'DeveloperApplication',
  devops: 'DeveloperApplication',
  ai: 'UtilitiesApplication',
  network: 'UtilitiesApplication',
  system: 'UtilitiesApplication',
  tool: 'UtilitiesApplication',
  office: 'BusinessApplication',
  media: 'MultimediaApplication',
  security: 'SecurityApplication',
  web: 'UtilitiesApplication',
};

/** 按条目实际支持的平台生成 operatingSystem，避免仅 Windows 的软件标成三平台 */
function formatOperatingSystems(platforms) {
  const labels = (platforms ?? []).map((p) => PLATFORM_LABELS[p]).filter(Boolean);
  return labels.length > 0 ? labels.join(', ') : 'Windows, macOS, Linux';
}

// 版本无关 slug 生成：直接复用 shared/constants.ts 的 softwareSlug，保证与 Worker / 前端单一可信源
// 分类元信息同样复用，避免分类落地页与前端侧边栏/筛选出现两套名称
const { softwareSlug, CATEGORY_META } = await import(
  pathToFileURL(join(root, 'shared', 'constants.ts')).href
);

/** 下载相关的 FAQPage 结构化数据（校验与下载失败处理） */
function downloadFaqJsonLd(entry) {
  const faq = [];
  if (entry.sha256) {
    faq.push({
      q: `如何校验 ${entry.name} 下载文件的完整性？`,
      a: `本站提供官方 SHA-256 校验值：${entry.sha256}。Windows 可用 certutil -hashfile 文件名 SHA256，Linux / macOS 用 shasum -a 256 文件名，将输出与本值比对即可。`,
    });
  }
  faq.push({
    q: `在国内下载 ${entry.name} 慢或失败怎么办？`,
    a: `本站已将官方安装包接入国内镜像，可直接下载；下载中断可断点续传重试，也可以在下载弹窗中切换镜像源或使用官方直链。`,
  });
  return [
    {
      '@type': 'FAQPage',
      mainEntity: faq.map(({ q, a }) => ({
        '@type': 'Question',
        name: q,
        acceptedAnswer: { '@type': 'Answer', text: a },
      })),
    },
  ];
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
function renderPage({ title, description, canonical, jsonLd, seoType, bodyHtml, noindex = false }) {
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
  if (noindex) {
    // 个人数据页（下载记录）无检索价值，也不应进入索引；
    // 模板自带 index,follow，必须替换而不是追加，避免出现两个冲突的 robots 声明
    if (/<meta name="robots" content="[^"]*" \/>/.test(html)) {
      html = html.replace(
        /<meta name="robots" content="[^"]*" \/>/,
        '<meta name="robots" content="noindex,follow" />',
      );
    } else {
      html = html.replace('</head>', '  <meta name="robots" content="noindex,follow" />\n</head>');
    }
  }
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
  return `本站把 ${name} 的官方安装包接入国内镜像，缓解直连官方源缓慢或超时的问题。下载后建议先校验文件完整性，再完成安装；大文件可优先尝试官方直链。`;
}

/** 在线工具说明（需与 web/src/pages/SoftwareDetailPage.tsx 的 webToolIntro 保持一致） */
function webToolIntro(name) {
  return `${name} 是浏览器内直接使用的在线工具，无需下载安装。打开官方网站即可使用；上传文件前请确认该站点的隐私政策，敏感资料建议改用本地软件处理。`;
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
  const isWeb = Boolean(entry.webTool);
  // 防止描述中出现 </script> 导致数据脚本被提前闭合
  const dataJson = JSON.stringify(entry).replace(/<\//g, '<\\/');
  return [
    '<main class="seo-prerender" style="max-width:920px;margin:0 auto;padding:24px 16px;line-height:1.7">',
    `  <p style="font-size:13px;color:#6b6b6b"><a href="/">首页</a> / ${esc(entry.name)}</p>`,
    isWeb
      ? `  <h1 style="font-size:26px;margin:12px 0 8px">${esc(entry.name)} · 在线使用</h1>`
      : `  <h1 style="font-size:26px;margin:12px 0 8px">${esc(entry.name)} ${esc(entry.version)} 下载</h1>`,
    isWeb
      ? `  <p>${esc(entry.name)} 在线工具 · 浏览器打开即用 · 免安装、免费。</p>`
      : `  <p>${esc(entry.name)} ${esc(entry.version)} 官方原版 · 支持 ${esc(platforms) || '多平台'} · ${esc(formatSize(entry.size))} · 国内镜像加速，免费下载。</p>`,
    isWeb
      ? `  <p><a href="${esc(entry.homepage)}">打开 ${esc(entry.name)}</a></p>`
      : `  <p><a href="${downloadUrl}">立即下载 ${esc(entry.name)}</a></p>`,
    `  <h2 style="font-size:18px;margin:20px 0 8px">关于 ${esc(entry.name)}</h2>`,
    `  <p>${esc(entry.description ?? '')}</p>`,
    isWeb
      ? '  <h2 style="font-size:18px;margin:20px 0 8px">使用提示</h2>'
      : '  <h2 style="font-size:18px;margin:20px 0 8px">为什么用国内镜像下载</h2>',
    `  <p>${esc(isWeb ? webToolIntro(entry.name) : mirrorIntro(entry.name))}</p>`,
    '</main>',
    `<script id="prerender-data" type="application/json">${dataJson}</script>`,
  ].join('\n');
}

/** 分类落地页首屏正文：标题 + 分类说明 + 全部软件链接，供不执行 JS 的爬虫抓取 */
function categoryBodyHtml(meta, entries) {
  const isWeb = meta.key === 'web';
  const items = entries
    .map(
      (entry) =>
        `    <li><a href="/software/${entry.id}/">${esc(entry.name)}${isWeb ? '' : ` ${esc(entry.version)}`}</a> —— ${esc(entry.description ?? '')}</li>`,
    )
    .join('\n');
  return [
    '<main class="seo-prerender" style="max-width:920px;margin:0 auto;padding:24px 16px;line-height:1.7">',
    `  <p style="font-size:13px;color:#6b6b6b"><a href="/">首页</a> / ${esc(meta.label)}</p>`,
    `  <h1 style="font-size:26px;margin:12px 0 8px">${esc(meta.label)}${isWeb ? '' : '下载'}</h1>`,
    isWeb
      ? `  <p>${esc(meta.desc)}。共收录 ${entries.length} 款在线工具，免费、免登录，打开网站即可使用。</p>`
      : `  <p>${esc(meta.desc)}。共收录 ${entries.length} 款软件，均提供官方原版与国内镜像加速下载。</p>`,
    '  <ul>',
    items,
    '  </ul>',
    '</main>',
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
  const isWeb = Boolean(entry.webTool);
  const title = isWeb
    ? `${entry.name} · 免安装网页工具 | MIRROR_STATION`
    : `${entry.name} ${entry.version} 下载 · 国内镜像加速 | MIRROR_STATION`;
  // 只对确有校验值的条目承诺 SHA-256，避免搜索结果里给出无法兑现的信息
  const hasChecksum =
    Boolean(entry.sha256) || Object.values(entry.checksums ?? {}).some(Boolean);
  const integrityNote = hasChecksum ? '提供官方 SHA-256 校验值与官方直链' : '提供官方直链与版本信息';
  // 描述长度控制在 150-160 字符：Bing 站点扫描会把更短的描述标记为「过短」而降低收录质量评分
  const description = isWeb
    ? `${entry.name}：浏览器打开即用的在线工具，无需下载安装。${entry.description}`
    : `${entry.name} ${entry.version} 官方原版安装包国内加速下载。支持 ${
      platforms || '多平台'
    } 平台，文件大小约 ${formatSize(
      entry.size,
    )}，${integrityNote}，并接入多个国内镜像可自动测速择优，缓解官方源下载缓慢、超时、断流问题；免费、免登录、无捆绑插件，下载支持断点续传与多源重试，并提供历史版本切换，适合开发者快速搭建本地环境。`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': isWeb ? 'WebApplication' : 'SoftwareApplication',
        name: entry.name,
        ...(isWeb ? {} : { softwareVersion: entry.version }),
        operatingSystem: formatOperatingSystems(entry.platforms),
        applicationCategory: SCHEMA_CATEGORY[entry.category] ?? 'UtilitiesApplication',
        description: entry.description,
        inLanguage: 'zh-CN',
        url: canonical,
        downloadUrl: isWeb ? entry.homepage : `${API}/download/${entry.id}`,
        // 版本/同步时间作为内容更新时间，向搜索引擎提供比「构建时间」更真实的信号
        dateModified: entry.releaseDate ?? entry.lastSyncedAt ?? BUILD_DATE,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'CNY' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: '首页', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: entry.name, item: canonical },
        ],
      },
      ...(isWeb ? [] : downloadFaqJsonLd(entry)),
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
// 站内卡片等链接 /software/<slug>（如 /software/chrome）。站点已配置自定义 404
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

// ---------- 1c. 分类落地页 ----------
// 用户常按「浏览器下载」「办公软件下载」这类类别词搜索；为每个有内容的分类生成
// /category/<key>/ 静态页，正文直接列出所属软件，向搜索引擎提供可抓取的分类入口。
let categoryCount = 0;
const categoryPages = [];
for (const meta of CATEGORY_META) {
  if (!meta.key) continue;
  const entries = catalog.filter((entry) => entry.category === meta.key);
  if (entries.length === 0) continue;
  const canonical = `${SITE}/category/${meta.key}/`;
  const isWeb = meta.key === 'web';
  const title = isWeb
    ? `${meta.label} · 免安装在线使用 | MIRROR_STATION`
    : `${meta.label}下载 · 国内镜像加速 | MIRROR_STATION`;
  const description = isWeb
    ? `${meta.desc}。共收录 ${entries.length} 款在线工具，免费、免登录，打开网站即可使用。`
    : `${meta.desc}。共收录 ${entries.length} 款${meta.label}软件，提供官方原版安装包与国内镜像加速下载，免费、免登录，支持断点续传与历史版本切换，缓解官方源下载缓慢、超时与断流问题。`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: title,
        description,
        url: canonical,
        inLanguage: 'zh-CN',
      },
      {
        '@type': 'ItemList',
        numberOfItems: entries.length,
        itemListElement: entries.map((entry, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: entry.webTool ? entry.name : `${entry.name} ${entry.version}`,
          url: `${SITE}/software/${entry.id}/`,
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: '首页', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: meta.label, item: canonical },
        ],
      },
    ],
  };
  writeDist(
    join('category', meta.key, 'index.html'),
    renderPage({
      title,
      description,
      canonical,
      jsonLd,
      seoType: 'category',
      bodyHtml: categoryBodyHtml(meta, entries),
    }),
  );
  // 分类页 lastmod 取该分类内最新版本时间，向搜索引擎提供真实的内容新鲜度信号
  const lastmod =
    entries
      .map((entry) => entry.releaseDate ?? entry.lastSyncedAt)
      .filter(Boolean)
      .sort()
      .at(-1) ?? BUILD_DATE;
  categoryPages.push({ loc: canonical, lastmod, changefreq: 'weekly', priority: '0.8' });
  categoryCount++;
}

// ---------- 2. 静态路由页（各自拥有正确的 canonical，避免被判为首页重复） ----------

const STATIC_ROUTES = [
  {
    path: '/github/',
    title: 'GitHub 加速下载 · Release 资产国内加速 | MIRROR_STATION',
    description:
      '通过 GitHub 加速页面可以把任意 Releases 资产链接转换为国内加速直链，自动识别 releases/latest 与指定 tag，支持多镜像自动测速择优，缓解直连 GitHub 下载缓慢、超时与中断问题，免费、免登录、开箱即用，适合开发者快速获取开源软件的安装包、压缩包与校验文件，下载失败可随时切换镜像重试。',
    heading: 'GitHub 加速下载',
    topics: ['GitHub Releases 资产直链加速', '缓解直连超时与缓慢', '支持 releases/latest 与指定 tag'],
  },
  {
    path: '/kits/',
    title: '装机清单 · 前端开发 / Python / Windows 必备一次装齐 | MIRROR_STATION',
    description:
      '装机清单按使用场景打包常用软件：前端开发起步、Python 与 AI、Windows 新机必备、设计与音视频、终端工具箱，以及你收藏过的软件。每套清单列出软件、版本与合计体积，一键排进批量下载队列，逐个点击即可完成下载，省去逐个搜索与比对版本的反复往返；所有安装包均为官方原版，支持国内镜像加速、断点续传与 SHA256 校验。',
    heading: '装机清单',
    topics: [
      '按场景打包的软件组合',
      '标注合计体积与平台适配',
      '一键排进批量下载队列',
      '收藏过的软件换机一键取回',
    ],
  },
  {
    path: '/updates/',
    title: '最近更新 · 全站软件版本动态流 | MIRROR_STATION',
    description:
      '最近更新页面按上游官方发行时间倒序汇总全站软件的版本动态，实时展示编程语言、浏览器、编辑器与开发工具的最新版本号、发布时间与同步状态，支持按类别筛选并一键直达对应软件详情页与国内加速下载入口，帮助你第一时间发现新版本、了解更新节奏，避免错过重要的安全修复与功能升级，并标注数据来源与同步时间便于判断新鲜度。',
    heading: '最近更新',
    topics: ['按发行时间倒序的版本动态流', '标注官方发行时间与同步时间', '按类别筛选最新版本', '一键直达软件下载页'],
  },
  {
    path: '/status/',
    title: '镜像站状态监控 · 实时可用性 | MIRROR_STATION',
    description:
      '镜像站状态监控页面实时展示各国内镜像站的可用性、响应延迟与下载速度，按软件与镜像源分组呈现健康状态和最近探测结果，自动标记失效节点并推荐当前最快的下载源，帮助你避开故障镜像、选择最优线路，获得更稳定流畅的国内加速下载体验，下载失败时也能快速定位问题来源并给出切换镜像的建议，所有探测数据按固定周期自动刷新。',
    heading: '镜像站状态监控',
    topics: ['各国内镜像站实时可用性', '下载速度监控', '帮助选择最快的下载源'],
  },
  {
    path: '/tools/',
    title: '在线工具箱 · 加密解密 / 编码 / 二维码 / 音乐解锁 | MIRROR_STATION',
    description:
      '在线工具箱提供 AES 文本与文件加解密、Base64 / URL / Hex 编码转换、SHA 哈希与文件校验、JSON 与 CSV 互转、文本统计与命名转换、文本对比、时间戳与日期计算、随机密码生成、JWT 解码、正则测试、UUID / ULID、颜色与进制转换、URL 解析与 IPv4/CIDR 子网计算、单位换算、二维码生成与识别、图片压缩、NCM / QMC 音乐解密，以及随机决定与番茄钟；全部在浏览器本地运行，不上传文件、无需登录，断网也能使用已缓存的功能。',
    heading: '在线工具箱',
    topics: [
      'AES-256 文本与文件加解密',
      '编码转换与哈希校验',
      'JSON / CSV 与文本处理',
      'JWT、正则、URL 与 CIDR',
      '颜色 / 进制 / UUID 生成',
      '日期计算与单位换算',
      '图片压缩与二维码',
      'NCM / QMC 音乐本地解锁',
    ],
  },
  {
    // 个人下载记录（数据存于浏览器本地），需要预渲染入口页，否则会被自定义 404 拦截
    path: '/downloads/',
    title: '下载记录 · 本机下载历史 | MIRROR_STATION',
    description:
      '下载记录页面汇总本机通过本站发起的软件下载历史，展示软件名称、版本、下载时间与来源镜像，支持快速重新下载已保存的文件，或跳转到对应软件详情页获取最新版本与官方直链；所有记录仅保存在本地浏览器，不会上传服务器，清理浏览器数据前请留意记录会一并删除。',
    heading: '下载记录',
    topics: ['记录本机下载的软件与版本', '快速重新下载', '发现已下载软件的新版本'],
    noindex: true,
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
    name: entry.webTool ? entry.name : `${entry.name} ${entry.version}`,
    url: `${SITE}/software/${entry.id}/`,
  })),
};
const homepage = template.replace(
  ITEMLIST_SCRIPT_RE,
  `<script type="application/ld+json">\n${JSON.stringify(itemList, null, 2)}\n    </script>`,
);
writeFileSync(templatePath, homepage, 'utf-8');

// Workbox 在预渲染前生成 SW；首页改写后必须同步 revision，否则离线导航仍会拿到旧壳。
const serviceWorkerPath = join(distDir, 'sw.js');
if (existsSync(serviceWorkerPath)) {
  const serviceWorker = readFileSync(serviceWorkerPath, 'utf-8');
  const revision = createHash('md5').update(homepage).digest('hex');
  const entryPattern = /\{url:"index\.html",revision:"[^"]*"\}/;
  if (!entryPattern.test(serviceWorker)) {
    throw new Error('无法同步 Service Worker 首页缓存 revision');
  }
  writeFileSync(
    serviceWorkerPath,
    serviceWorker.replace(entryPattern, `{url:"index.html",revision:"${revision}"}`),
    'utf-8',
  );
}

// ---------- 4. 由 catalog 生成 sitemap.xml ----------

// 首页 lastmod 取全站最新版本时间，避免首页永远显示构建日期而弱化新鲜度
const latestCatalogDate =
  catalog
    .map((entry) => entry.releaseDate ?? entry.lastSyncedAt)
    .filter(Boolean)
    .sort()
    .at(-1) ?? BUILD_DATE;

const urlEntries = [
  { loc: `${SITE}/`, lastmod: latestCatalogDate, changefreq: 'daily', priority: '1.0' },
  ...categoryPages,
  ...STATIC_ROUTES.filter((r) => !r.noindex).map((r) => ({
    loc: `${SITE}${r.path}`,
    changefreq: 'weekly',
    priority: '0.7',
  })),
  ...catalog.map((entry) => ({
    loc: `${SITE}/software/${entry.id}/`,
    // 每条软件用自身的发布时间/同步时间，避免所有页面共用构建日期而弱化新鲜度信号
    lastmod: entry.releaseDate ?? entry.lastSyncedAt,
    changefreq: 'weekly',
    priority: '0.9',
  })),
];
// 缺少发布/同步时间的条目（静态维护、无 releaseDate）回退到构建日期
const LAST_MOD = BUILD_DATE;
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlEntries
  .map(
    (u) =>
      `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${u.lastmod ?? LAST_MOD}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`,
  )
  .join('\n')}
</urlset>
`;
writeDist('sitemap.xml', sitemap);

// ---------- Atom 更新订阅源 ----------
// 搜索引擎与用户可订阅最近版本变化；每次构建刷新，和 sitemap / IndexNow 一起构成
// 「可发现 + 有新鲜度 + 可订阅」的推送链路。
const feedEntries = catalog
  .map((entry) => ({ entry, ts: Date.parse(entry.releaseDate ?? entry.lastSyncedAt ?? '') }))
  .filter((item) => Number.isFinite(item.ts))
  .sort((a, b) => b.ts - a.ts)
  .slice(0, 40);
const feedUpdated = new Date(feedEntries[0]?.ts ?? Date.now()).toISOString();
const atomFeed = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="zh-CN">
  <title>MIRROR_STATION · 软件版本更新</title>
  <subtitle>国内镜像加速收录软件的最近版本更新</subtitle>
  <link href="${SITE}/feed.xml" rel="self" />
  <link href="${SITE}/" />
  <id>${SITE}/</id>
  <updated>${feedUpdated}</updated>
  <author><name>MIRROR_STATION</name></author>
${feedEntries
  .map(
    ({ entry, ts }) => `  <entry>
    <title>${esc(entry.name)} ${esc(entry.version)}</title>
    <link href="${SITE}/software/${entry.id}/" />
    <id>${SITE}/software/${entry.id}/</id>
    <updated>${new Date(ts).toISOString()}</updated>
    <summary>${esc(entry.description ?? '')}</summary>
  </entry>`,
  )
  .join('\n')}
</feed>
`;
writeDist('feed.xml', atomFeed);

console.log(
  `✓ prerender-seo: ${detailCount} 个详情页 + ${aliasCount} 个 slug 别名页 + ${categoryCount} 个分类页 + ${STATIC_ROUTES.length} 个静态页 + sitemap(${urlEntries.length} 条) + feed(${feedEntries.length} 条) + 首页 ItemList(${catalog.length} 项)`,
);
