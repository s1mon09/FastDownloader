/**
 * 软件更新订阅
 *
 * 挂载于根路径：
 *   GET /feed.xml   RSS 2.0
 *   GET /feed.json  JSON Feed 1.1
 *
 * 面向开发者/自动化场景：按发行时间（缺失时回退同步时间）倒序输出最近更新的
 * 软件版本，脚本可直接订阅后做差异比对。与页面同一数据源（同步后的 KV 目录），
 * 不额外发起上游请求。
 */
import { Hono } from 'hono';
import type { Env, SoftwareEntry } from '../types';
import { softwareSlug } from '../../../shared/constants';
import localCatalog from '../data/catalog.json';
import { getSyncedCatalog } from '../sync';

const feed = new Hono<{ Bindings: Env }>();

/** 站点前端地址（订阅条目链接指向详情页） */
const SITE_ORIGIN = 'https://kodao.site';
const FEED_TITLE = 'MIRROR_STATION 软件更新';
const FEED_DESCRIPTION = '国内镜像下载站收录软件的最新版本更新，含各平台下载地址与 SHA256。';
/** 单次输出条目上限，避免订阅文件过大 */
const FEED_LIMIT = 50;
const CACHE_CONTROL = 'public, max-age=600, stale-while-revalidate=1800';

interface FeedItem {
  id: string;
  title: string;
  url: string;
  description: string;
  date: Date | null;
}

/** XML 转义：标题与描述含用户可读文本，必须避免破坏 feed 结构 */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildItems(entries: SoftwareEntry[], origin: string): FeedItem[] {
  const items: FeedItem[] = entries
    .filter((entry) => !entry.hidden)
    .map((entry) => {
      const slug = softwareSlug(entry.id);
      const dateSource = entry.releaseDate ?? entry.lastSyncedAt;
      const date = dateSource ? new Date(dateSource) : null;
      const platformText = entry.platforms.join(' / ');
      const parts = [
        `v${entry.version} · ${platformText}`,
        entry.description,
        `下载：${origin}/download/${slug}`,
      ];
      if (entry.sha256 || entry.checksums?.windows) {
        parts.push(`SHA256：${entry.checksums?.windows ?? entry.sha256}`);
      }
      return {
        id: `${entry.id}:${entry.version}`,
        title: `${entry.name} v${entry.version}`,
        url: `${SITE_ORIGIN}/software/${entry.id}/`,
        description: parts.filter(Boolean).join(' | '),
        date: date && !Number.isNaN(date.getTime()) ? date : null,
      };
    });

  items.sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0));
  return items.slice(0, FEED_LIMIT);
}

async function loadItems(env: Env, origin: string): Promise<FeedItem[]> {
  const entries = await getSyncedCatalog(env, localCatalog as SoftwareEntry[]);
  return buildItems(entries, origin);
}

feed.get('/feed.xml', async (c) => {
  const items = await loadItems(c.env, new URL(c.req.url).origin);
  const buildDate = new Date().toUTCString();
  const selfUrl = `${new URL(c.req.url).origin}/feed.xml`;

  const itemXml = items
    .map((item) => {
      const pubDate = item.date ? `<pubDate>${item.date.toUTCString()}</pubDate>` : '';
      return [
        '<item>',
        `<title>${escapeXml(item.title)}</title>`,
        `<link>${escapeXml(item.url)}</link>`,
        `<guid isPermaLink="false">${escapeXml(item.id)}</guid>`,
        pubDate,
        `<description>${escapeXml(item.description)}</description>`,
        '</item>',
      ]
        .filter(Boolean)
        .join('');
    })
    .join('');

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '<channel>',
    `<title>${escapeXml(FEED_TITLE)}</title>`,
    `<link>${SITE_ORIGIN}/</link>`,
    `<description>${escapeXml(FEED_DESCRIPTION)}</description>`,
    '<language>zh-CN</language>',
    `<lastBuildDate>${buildDate}</lastBuildDate>`,
    `<atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml"/>`,
    itemXml,
    '</channel>',
    '</rss>',
  ].join('');

  c.header('Content-Type', 'application/rss+xml; charset=utf-8');
  c.header('Cache-Control', CACHE_CONTROL);
  return c.body(xml);
});

feed.get('/feed.json', async (c) => {
  const origin = new URL(c.req.url).origin;
  const items = await loadItems(c.env, origin);

  c.header('Cache-Control', CACHE_CONTROL);
  return c.json({
    version: 'https://jsonfeed.org/version/1.1',
    title: FEED_TITLE,
    home_page_url: `${SITE_ORIGIN}/`,
    feed_url: `${origin}/feed.json`,
    description: FEED_DESCRIPTION,
    language: 'zh-CN',
    items: items.map((item) => ({
      id: item.id,
      url: item.url,
      title: item.title,
      content_text: item.description,
      ...(item.date ? { date_published: item.date.toISOString() } : {}),
    })),
  });
});

export default feed;
