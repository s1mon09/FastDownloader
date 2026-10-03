/**
 * 搜索引擎主动提交
 *
 * 当软件版本同步后内容发生变化时，主动把对应详情页推送给搜索引擎，加快收录速度。
 * 目前覆盖两类互不兼容的通道：
 * - IndexNow（Bing / Yandex / Naver 等共享的即时收录协议）
 * - 百度普通收录（百度不支持 IndexNow，需用独立 API 单独推送）
 *
 * IndexNow 约束（协议要求）：
 * - 一次请求的 urlList 必须全部属于同一个 host；
 * - 该 host 根目录下需能访问校验文件 https://<host>/<key>.txt。
 */

import type { Env } from './types';
import type { SyncResult } from './sync';

/** IndexNow 校验密钥（与站点根目录下的 <key>.txt 内容一致） */
const INDEXNOW_KEY = '37c9e89f3018e29485ad41828ffdfc70';

/** 站点规范域名 */
const SITE_ORIGIN = 'https://kodao.site';

/** IndexNow 共享端点，会自动分发给各参与搜索引擎 */
const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';

/** 百度普通收录推送端点（该接口仅提供 HTTP：证书只覆盖 *.baidu.com 一级，HTTPS 会域名不匹配） */
const BAIDU_ENDPOINT = 'http://data.zz.baidu.com/urls';

/** 单次请求 URL 上限（协议上限 10000） */
const MAX_URLS_PER_REQUEST = 10000;

/** 由软件 id 生成详情页 URL（Pages 会为目录 index.html 补尾斜杠，故此处保持一致） */
export function softwareUrl(id: string): string {
  return `${SITE_ORIGIN}/software/${encodeURIComponent(id)}/`;
}

/**
 * 提交同一 host 的一批 URL。
 * 失败不抛出异常（搜索引擎提交不应影响同步主流程），返回是否成功。
 */
export async function submitUrls(urls: string[]): Promise<boolean> {
  if (urls.length === 0) return true;
  try {
    const res = await fetch(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: new URL(SITE_ORIGIN).host,
        key: INDEXNOW_KEY,
        keyLocation: `${SITE_ORIGIN}/${INDEXNOW_KEY}.txt`,
        urlList: urls.slice(0, MAX_URLS_PER_REQUEST),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * 推送到百度普通收录。
 *
 * 百度不支持 IndexNow，必须用独立 API 推送；配额按天计算且未备案站点极低，
 * 因此这里只推「版本有变化」的少量 URL，超额由百度侧拒绝，不影响同步主流程。
 * token 通过 Worker secret `BAIDU_TOKEN` 注入，未配置时直接跳过。
 */
export async function submitToBaidu(urls: string[], token?: string): Promise<boolean> {
  if (!token || urls.length === 0) return false;
  try {
    const res = await fetch(
      // site 必须原样传递：百度不解析百分号编码，编码后会返回 {"error":400,"message":"site init fail"}
      `${BAIDU_ENDPOINT}?site=${SITE_ORIGIN}&token=${encodeURIComponent(token)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: urls.join('\n'),
      },
    );
    const body = (await res.text()).trim();
    if (res.ok) {
      console.log(`[baidu] submitted ${urls.length} urls: ${body.slice(0, 160)}`);
      return true;
    }
    console.warn(`[baidu] rejected: HTTP ${res.status} ${body.slice(0, 160)}`);
    return false;
  } catch (err) {
    console.warn(`[baidu] submit failed: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

/**
 * 同步结果中挑出版本真正发生变化的软件，连同首页一起提交到各搜索引擎。
 * 页面 URL 不变但内容已更新，正是主动提交适合的场景。
 *
 * @returns 实际提交的 URL 数量（无变化时为 0）
 */
export async function submitChangedSoftware(results: SyncResult[], env: Env): Promise<number> {
  const changed = results
    .filter((r) => r.ok && r.newVersion && r.newVersion !== r.oldVersion)
    .map((r) => softwareUrl(r.id));

  if (changed.length === 0) return 0;

  const urls = [`${SITE_ORIGIN}/`, ...changed];
  await submitUrls(urls);
  await submitToBaidu(urls, env.BAIDU_TOKEN);
  return urls.length;
}
