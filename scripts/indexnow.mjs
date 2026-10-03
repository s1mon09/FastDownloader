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
 * 2) 百度普通收录 —— 百度不支持 IndexNow，需用独立 API 单独推送，且配额极低
 *    （未备案站点通常每域名每天 10 条）。脚本先推 1 条探测剩余配额，再按剩余量
 *    批量推送，并用「当日序号」对软件详情页做无状态轮转，逐日覆盖全站。
 *
 * 用法:
 *   node scripts/indexnow.mjs                # 提交全部站点（含百度）
 *   node scripts/indexnow.mjs kodao.site     # 只提交指定 host（可多个）
 *   node scripts/indexnow.mjs --dry-run      # 只打印将提交的 URL，不发请求
 *   node scripts/indexnow.mjs --no-verify    # 跳过校验文件可用性检查
 *   node scripts/indexnow.mjs --no-baidu     # 跳过百度推送
 *
 * 环境变量:
 *   INDEXNOW_ENDPOINT  自定义提交端点，默认 https://api.indexnow.org/indexnow
 *                      （Bing 专用端点：https://www.bing.com/indexnow）
 *   BAIDU_TOKEN        百度普通收录 token，未设置时自动跳过百度推送
 *
 * 返回码含义（IndexNow）: 200/202 成功；400 请求格式错误；403 校验文件无效；
 *             422 URL 与 host 不匹配；429 提交过于频繁。
 */

const INDEXNOW_KEY = '37c9e89f3018e29485ad41828ffdfc70';
const ENDPOINT = process.env.INDEXNOW_ENDPOINT || 'https://api.indexnow.org/indexnow';
const CATALOG_API = 'https://api.kodao.site/api/catalog';

/** 百度普通收录（仅 kodao.site，token 从环境变量读取，不写入仓库） */
const BAIDU_TOKEN = process.env.BAIDU_TOKEN || '';
// 百度该接口只提供 HTTP：其证书只覆盖 *.baidu.com 一级，data.zz.baidu.com 走 HTTPS 会证书不匹配
const BAIDU_ENDPOINT = 'http://data.zz.baidu.com/urls';
const BAIDU_SITE = 'https://kodao.site';

/** 百度每日配额估算值（未备案站点通常 10 条），用于轮转时分配固定页与详情页名额 */
const BAIDU_DAILY_QUOTA = 10;

/** 下载站固定页面（目录页在 Pages 上以尾斜杠形式提供，避免 308 跳转） */
const STATION_PATHS = ['/', '/guides/', '/tools/', '/docs/', '/github/', '/status/'];

/** GSC 多语言变体 */
const GSC_LANGS = ['en', 'zh', 'ja', 'ko', 'es', 'fr', 'de', 'ru'];

/**
 * 从后端目录 API 拉取全部软件 id，用于生成 /software/<id> 详情页 URL。
 * 失败时降级为只提交固定页面，不阻断整体流程。
 */
async function fetchCatalogIds() {
    try {
        const res = await fetch(CATALOG_API, { headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const items = await res.json();
        return items.map((it) => it.id).filter(Boolean);
    } catch (err) {
        console.warn(`  ! 拉取软件目录失败（${err.message}），本次仅提交固定页面`);
        return [];
    }
}

/** 下载站 URL（kodao.site / www.kodao.site 同源同内容） */
async function stationUrls(host, ids) {
    return [
        ...STATION_PATHS.map((p) => `https://${host}${p}`),
        ...ids.map((id) => `https://${host}/software/${id}/`),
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

/** 向百度推送一批 URL（每行一个，text/plain），返回原始响应；网络异常不抛出 */
async function baiduSubmit(urls) {
    try {
        const res = await fetch(
            // site 必须原样传递：百度不解析百分号编码，编码后会返回 {"error":400,"message":"site init fail"}
            `${BAIDU_ENDPOINT}?site=${BAIDU_SITE}&token=${encodeURIComponent(BAIDU_TOKEN)}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain' },
                body: urls.join('\n'),
            },
        );
        return { ok: res.ok, status: res.status, body: (await res.text()).trim() };
    } catch (err) {
        return { ok: false, status: 0, body: err.message };
    }
}

/**
 * 百度普通收录推送。
 *
 * 配额按天计算且极少（未备案站点约 10 条/天），因此固定页面每天必推以保持新鲜度，
 * 软件详情页按「当日序号 × 剩余名额」做无状态轮转，逐日覆盖全站。
 */
async function pushBaidu(fixed, rotating) {
    const slots = Math.max(0, BAIDU_DAILY_QUOTA - fixed.length);
    const day = Math.floor(Date.now() / 86400000);
    const start = rotating.length ? (day * slots) % rotating.length : 0;
    const picked = [
        ...fixed,
        ...Array.from({ length: slots }, (_, i) => rotating[(start + i) % rotating.length]).filter(Boolean),
    ];
    if (!picked.length) return;

    // 先推 1 条探测剩余配额，再按剩余量批量推送；否则整批会被 over quota 拒绝
    const probe = await baiduSubmit([picked[0]]);
    if (!probe.ok) {
        console.warn(`  ! 探测请求失败：HTTP ${probe.status} ${probe.body.slice(0, 120)}`);
        return;
    }
    let info = {};
    try {
        info = JSON.parse(probe.body);
    } catch {
        // 非 JSON 响应，走下面的 success 判断兜底
    }
    if (!info.success) {
        console.warn(`  ! 首条未被收录（配额可能已耗尽）：${probe.body.slice(0, 120)}`);
        return;
    }
    console.log(`  ✓ 已提交 1 条，当日剩余配额 ${info.remain}`);

    const rest = picked.slice(1, 1 + (info.remain ?? 0));
    if (!rest.length) return;
    const batch = await baiduSubmit(rest);
    if (batch.ok) {
        console.log(`  ✓ 批量提交 ${rest.length} 条：${batch.body.slice(0, 160)}`);
    } else {
        console.warn(`  ! 批量提交失败：HTTP ${batch.status} ${batch.body.slice(0, 120)}`);
    }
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
        const res = await fetch(url, { redirect: 'follow' });
        const body = (await res.text()).trim();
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
    const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(payload),
    });
    return res;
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
    const ids = needsCatalog ? await fetchCatalogIds() : [];

    let okCount = 0;
    for (const site of sites) {
        const urls = await site.build(site.host, ids);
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

        const res = await submit(site.host, urls);
        const text = (await res.text()).trim();
        if (res.ok) {
            console.log(`  ✓ 已提交，HTTP ${res.status}`);
            okCount++;
        } else {
            console.error(`  ✗ 提交失败，HTTP ${res.status}${text ? ' - ' + text.slice(0, 200) : ''}`);
        }
    }

    // 百度普通收录：IndexNow 不覆盖百度，需单独推送（仅针对 kodao.site）
    const stationHost = new URL(BAIDU_SITE).host;
    if (sites.some((s) => s.host === stationHost) && !skipBaidu) {
        console.log('\n[百度] 普通收录推送');
        if (!BAIDU_TOKEN) {
            console.log('  ! 未设置 BAIDU_TOKEN 环境变量，跳过（PowerShell: $env:BAIDU_TOKEN="xxx"）');
        } else if (dryRun) {
            console.log('  (dry-run) 跳过实际提交');
        } else {
            const fixed = STATION_PATHS.map((p) => `${BAIDU_SITE}${p}`);
            const rotating = (await stationUrls(stationHost, ids)).filter((u) => u.includes('/software/'));
            await pushBaidu(fixed, rotating);
        }
    }

    console.log(`\n完成：${okCount}/${sites.length} 个站点提交成功。端点：${ENDPOINT}`);
}

main().catch((err) => {
    console.error('脚本执行出错：', err);
    process.exit(1);
});
