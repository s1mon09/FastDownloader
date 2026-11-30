#!/usr/bin/env node
/**
 * 搜索引擎主动提交脚本
 *
 * 把各站点的 URL 提交给搜索引擎，加快收录。覆盖两条互不兼容的通道：
 *
 * 1) IndexNow —— Bing / Yandex / Naver / Seznam 共享的即时收录协议。
 *    要求「一个请求只能提交同一个 host 的 URL」，且该 host 根目录下需能访问
 *    校验文件 https://<host>/<key>.txt，因此脚本按 host 分组提交。
 *
 * 2) 百度普通收录 —— 官方公开示例仅提供 HTTP 查询参数 token 接口。为避免令牌
 *    泄露，本站已禁用该通道；请改用站长平台手动提交或 sitemap，直至供应商提供
 *    可验证的 HTTPS 凭据传输方案。
 *
 * 用法:
 *   node scripts/indexnow.mjs                # 提交全部 IndexNow 站点
 *   node scripts/indexnow.mjs kodao.site     # 只提交指定 host（可多个）
 *   node scripts/indexnow.mjs --dry-run      # 只打印将提交的 URL，不发请求
 *   node scripts/indexnow.mjs --no-verify    # 跳过校验文件可用性检查
 *   node scripts/indexnow.mjs --no-baidu     # 兼容旧调用；百度提交已默认禁用
 *
 * 环境变量:
 *   INDEXNOW_ENDPOINT  自定义提交端点，默认 https://api.indexnow.org/indexnow
 *                      （Bing 专用端点：https://www.bing.com/indexnow）
 *
 * 返回码含义（IndexNow）: 200/202 成功；400 请求格式错误；403 校验文件无效；
 *             422 URL 与 host 不匹配；429 提交过于频繁。
 */

const INDEXNOW_KEY = '37c9e89f3018e29485ad41828ffdfc70';
const ENDPOINT = process.env.INDEXNOW_ENDPOINT || 'https://api.indexnow.org/indexnow';
const CATALOG_API = 'https://api.kodao.site/api/catalog';
const parsedTimeout = Number.parseInt(process.env.INDEXNOW_TIMEOUT_MS ?? '', 10);
const REQUEST_TIMEOUT_MS = Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 15000;

const BAIDU_SITE = 'https://kodao.site';

/** 下载站固定页面（目录页在 Pages 上以尾斜杠形式提供，避免 308 跳转） */
const STATION_PATHS = ['/', '/github/', '/status/', '/updates/', '/tools/'];

/** GSC 多语言变体 */
const GSC_LANGS = ['en', 'zh', 'ja', 'ko', 'es', 'fr', 'de', 'ru'];

function withHardTimeout(promise, ms, message) {
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms);
        timer.unref?.();
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function fetchTextWithTimeout(url, init = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const request = (async () => {
        const res = await fetch(url, { ...init, signal: controller.signal });
        const text = await res.text();
        return { res, text };
    })();
    try {
        return await withHardTimeout(request, REQUEST_TIMEOUT_MS + 1000, `请求超时：${url}`);
    } finally {
        clearTimeout(timer);
    }
}

/**
 * 从后端目录 API 拉取全部软件 id 与分类，用于生成 /software/<id> 详情页
 * 与 /category/<key>/ 分类落地页 URL。失败时降级为只提交固定页面。
 */
async function fetchCatalog() {
    try {
        const { res, text } = await fetchTextWithTimeout(CATALOG_API, { headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const items = JSON.parse(text);
        return {
            ids: items.map((it) => it.id).filter(Boolean),
            categories: [...new Set(items.map((it) => it.category).filter(Boolean))],
        };
    } catch (err) {
        console.warn(`  ! 拉取软件目录失败（${err.message}），本次仅提交固定页面`);
        return { ids: [], categories: [] };
    }
}

/** 下载站 URL（kodao.site / www.kodao.site 同源同内容） */
async function stationUrls(host, catalog) {
    return [
        ...STATION_PATHS.map((p) => `https://${host}${p}`),
        ...catalog.categories.map((key) => `https://${host}/category/${key}/`),
        ...catalog.ids.map((id) => `https://${host}/software/${id}/`),
    ];
}

/** GSC URL：首页 + 各语言变体 */
async function gscUrls(host) {
    return [
        `https://${host}/`,
        ...GSC_LANGS.map((lang) => `https://${host}/?lang=${lang}`),
    ];
}

/** 临时邮箱 URL：单页应用 */
async function mailUrls(host) {
    return [`https://${host}/`];
}

const SITES = [
    { host: 'kodao.site', build: stationUrls, needsCatalog: true },
    { host: 'www.kodao.site', build: stationUrls, needsCatalog: true },
    { host: 'gsc.kodao.site', build: gscUrls },
    { host: 'mail.kodao.site', build: mailUrls },
];

/** 校验 host 根目录下的 IndexNow 校验文件是否可访问且内容正确 */
async function verifyKey(host) {
    const url = `https://${host}/${INDEXNOW_KEY}.txt`;
    try {
        const { res, text } = await fetchTextWithTimeout(url, { redirect: 'follow' });
        const body = text.trim();
        if (res.ok && body === INDEXNOW_KEY) return true;
        console.warn(`  ! 校验文件异常: ${url} -> HTTP ${res.status}`);
    } catch (err) {
        console.warn(`  ! 无法访问校验文件: ${url}（${err.message}）`);
    }
    return false;
}

/** 向 IndexNow 提交单个 host 的 URL 列表 */
async function submit(host, urlList) {
    const payload = {
        host,
        key: INDEXNOW_KEY,
        keyLocation: `https://${host}/${INDEXNOW_KEY}.txt`,
        urlList,
    };
    const { res, text } = await fetchTextWithTimeout(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(payload),
    });
    return { res, text };
}

async function main() {
    const args = process.argv.slice(2);
    const dryRun = args.includes('--dry-run');
    const skipVerify = args.includes('--no-verify');
    const skipBaidu = args.includes('--no-baidu');
    const only = args.filter((a) => !a.startsWith('--'));
    const sites = only.length ? SITES.filter((s) => only.includes(s.host)) : SITES;

    if (!sites.length) {
        console.error(`未匹配到站点，可选: ${SITES.map((s) => s.host).join(', ')}`);
        process.exit(1);
    }

    const needsCatalog = sites.some((s) => s.needsCatalog);
    const catalog = needsCatalog ? await fetchCatalog() : { ids: [], categories: [] };

    let okCount = 0;
    for (const site of sites) {
        const urls = await site.build(site.host, catalog);
        console.log(`\n[${site.host}] ${urls.length} 个 URL`);

        if (!skipVerify) {
            const valid = await verifyKey(site.host);
            if (!valid) {
                console.warn(`  ✗ 跳过 ${site.host}：校验文件不可用（域名未就绪或未部署密钥文件）`);
                continue;
            }
            console.log('  ✓ 校验文件正常');
        }

        if (dryRun) {
            console.log(`  (dry-run) 示例: ${urls.slice(0, 3).join(', ')}${urls.length > 3 ? ' ...' : ''}`);
            okCount++;
            continue;
        }

        const { res, text } = await submit(site.host, urls);
        if (res.ok) {
            console.log(`  ✓ 已提交，HTTP ${res.status}`);
            okCount++;
        } else {
            console.error(`  ✗ 提交失败，HTTP ${res.status}${text ? ' - ' + text.slice(0, 200) : ''}`);
        }
    }

    // 百度普通收录的官方公开端点是 HTTP 查询参数 token 形式，故不发送任何凭据。
    const stationHost = new URL(BAIDU_SITE).host;
    if (sites.some((s) => s.host === stationHost) && !skipBaidu) {
        console.warn('\n[百度] 普通收录已禁用：当前公开 API 仅支持 HTTP 且 token 位于 URL 查询参数中。');
    }

    console.log(`\n完成：${okCount}/${sites.length} 个站点提交成功。端点：${ENDPOINT}`);
}

main().catch((err) => {
    console.error('脚本执行出错：', err);
    process.exit(1);
});
