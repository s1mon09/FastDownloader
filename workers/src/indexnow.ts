/**
 * 搜索引擎主动提交
 *
 * 当软件版本同步后内容发生变化时，主动把对应详情页推送给搜索引擎，加快收录速度。
 * 当前仅使用 IndexNow（Bing / Yandex / Naver 等共享的即时收录协议）。
 * 百度公开的普通收录示例仅提供 HTTP 查询参数 token 接口，不能安全传递密钥，
 * 因此在供应商提供可验证的 HTTPS 凭据传输方案前保持禁用。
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
 * 百度普通收录已安全禁用。
 *
 * 百度官方文档当前展示的 API 使用 HTTP 且把 token 放在查询参数中。该传输方式会
 * 泄露密钥给网络路径和日志，故绝不在 Worker 中发送 BAIDU_TOKEN。保留函数签名以免
 * 破坏同步调用方；如未来有经验证的 HTTPS API，应另行实现并先轮换旧 token。
 */
export async function submitToBaidu(_urls: string[], token?: string): Promise<boolean> {
  if (token) {
    console.warn('[baidu] submission disabled: the documented endpoint is HTTP-only and would expose BAIDU_TOKEN');
  }
  return false;
}

/**
 * 同步结果中挑出版本真正发生变化的软件，连同首页一起提交到各搜索引擎。
 * 页面 URL 不变但内容已更新，正是主动提交适合的场景。
 *
 * @returns 实际提交的 URL 数量（无变化时为 0）
 */
export async function submitChangedSoftware(results: SyncResult[], _env: Env): Promise<number> {
  const changed = results
    .filter((r) => r.ok && r.newVersion && r.newVersion !== r.oldVersion)
    .map((r) => softwareUrl(r.id));

  if (changed.length === 0) return 0;

  const urls = [`${SITE_ORIGIN}/`, ...changed];
  await submitUrls(urls);
  return urls.length;
}
