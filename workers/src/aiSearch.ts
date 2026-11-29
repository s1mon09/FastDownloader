/**
 * 自然语言检索核心
 *
 * 把「用户/AI 说的一整句话」拆成可解释的检索条件：关键词、平台、类别、意图，
 * 再复用 shared/search 打分排序。`/api/ai/search` 与 MCP 的 search_software
 * 工具共用这一份实现，避免两套排序慢慢漂移。
 *
 * 纯逻辑，不依赖 Hono 或网络；目录由调用方传入。
 */
import type { Platform, SoftwareEntry } from './types';
import { CATEGORY_META, CATEGORY_SEARCH_LABELS, softwareSlug } from '../../shared/constants';
import { parseKeywords, scoreEntry, explainEntryMatch } from '../../shared/search';

/** 平台识别：中英文与常见发行版名 */
export function detectPlatform(query: string): Platform | null {
  const s = query.toLowerCase();
  if (
    /(^|[^a-z])(windows|win10|win11|win32|win64|win)([^a-z]|$)/.test(s)
    || /微软|电脑版|windows版/.test(query)
  ) {
    return 'windows';
  }
  if (/(^|[^a-z])(macos|mac|osx|os x|apple)([^a-z]|$)/.test(s) || /苹果|mac版|macos版/.test(query)) {
    return 'macos';
  }
  if (
    /(^|[^a-z])(linux|ubuntu|debian|centos|fedora|arch)([^a-z]|$)/.test(s)
    || /麒麟|统信|国产系统/.test(query)
  ) {
    return 'linux';
  }
  return null;
}

/**
 * 类别同义词：补充 catalog 里没有、但用户常用来指代某类的说法。
 * 只做软偏好——名称命中的条目仍优先，避免「vscode 工具」被误判成工具类。
 */
const EXTRA_CATEGORY_WORDS: Record<string, string[]> = {
  language: ['编程语言', '编译器', '解释器'],
  runtime: ['运行时', '运行环境', 'jdk', 'jre'],
  editor: ['编辑器', '代码编辑', 'ide', '写代码', '编程', '敲代码'],
  cli: ['命令行', '终端', 'shell', 'cli'],
  tool: ['开发工具', '构建工具', '调试'],
  office: ['办公', '文档', '表格', '演示', 'pdf', '笔记', '流程图', '图表', '思维导图'],
  devops: ['运维', '容器', 'docker', 'kubernetes', '部署'],
  database: ['数据库', 'mysql', 'redis', 'mongodb', 'postgres'],
  browser: ['浏览器'],
  network: ['网络', '抓包', '代理', '远程', '传输', 'vpn', 'ftp', 'ssh'],
  system: ['系统工具', '磁盘', '清理', '卸载', '截图', '解压', '压缩', '解压缩', '压缩包'],
  security: ['安全', '隐私', '加密', '密码', '杀毒', '防火墙'],
  media: ['视频', '音频', '图像', '图片', '剪辑', '播放器', '录屏', '转码', '字幕'],
  ai: ['人工智能', '大模型', '机器学习', 'llm'],
};

const CATEGORY_WORDS: Array<{ key: string; words: string[] }> = CATEGORY_META
  .filter((meta) => Boolean(meta.key))
  .map((meta) => ({
    key: meta.key,
    words: [
      meta.label,
      ...(CATEGORY_SEARCH_LABELS[meta.key] ?? '').split(/\s+/),
      ...(EXTRA_CATEGORY_WORDS[meta.key] ?? []),
    ]
      .map((word) => word.trim().toLowerCase())
      .filter(Boolean),
  }));

/** 类别识别详情：同时返回命中的类别与触发词，便于兜底结果按触发词排序 */
export function detectCategoryDetail(query: string): { key: string; word: string } | null {
  const s = query.toLowerCase();
  let best: { key: string; word: string; length: number } | null = null;
  for (const { key, words } of CATEGORY_WORDS) {
    for (const word of words) {
      if (!word) continue;
      // 英文按词边界，中文按包含（中文没有空格分词）
      const hit = /^[a-z0-9 ]+$/.test(word)
        ? new RegExp(`(^|[^a-z])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(s)
        : s.includes(word);
      if (hit && (!best || word.length > best.length)) best = { key, word, length: word.length };
    }
  }
  return best ? { key: best.key, word: best.word } : null;
}

export function detectCategory(query: string): string | null {
  return detectCategoryDetail(query)?.key ?? null;
}

/** 意图识别：便于调用方理解用户到底想要什么 */
const INTENT_PATTERNS: Array<[RegExp, string]> = [
  [/免费|开源|白嫖/, 'free'],
  [/最新|新版|升级|更新|是不是最新/, 'latest'],
  [/轻量|小巧|便携|绿色版|免安装/, 'portable'],
  [/替代|代替|替换/, 'alternative'],
  [/推荐|好用|最好|哪个好/, 'recommend'],
  [/下载|安装/, 'download'],
];

export function detectIntents(query: string): string[] {
  const out: string[] = [];
  for (const [re, key] of INTENT_PATTERNS) {
    if (re.test(query)) out.push(key);
  }
  return out;
}

/** 一次搜索的解析结果，便于调用方复核 AI 的判断 */
export interface InterpretedQuery {
  keywords: string[];
  category: string | null;
  categorySource: 'explicit' | 'detected' | 'none';
  platform: Platform | null;
  intents: string[];
}

export interface SearchHit {
  entry: SoftwareEntry;
  score: number;
  index: number;
}

export interface AiSearchOptions {
  query: string;
  /** 显式类别（API 参数），优先级高于自动识别 */
  category?: string | null;
  /** 显式平台（API 参数），作为硬过滤 */
  platform?: string | null;
}

export interface AiSearchOutcome {
  interpreted: InterpretedQuery;
  /** 完整命中顺序（未截断） */
  hits: SearchHit[];
  /** 命中总数（未截断） */
  total: number;
  /** 空结果时推荐的同类条目 */
  suggestions: Array<{ id: string; slug: string; name: string; category: string }>;
}

const MAX_LIMIT = 30;
const DEFAULT_LIMIT = 10;

function clampLimit(raw: number | string | undefined | null): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.floor(n));
}

function resolvePlatformParam(explicit: string | null | undefined, detected: Platform | null) {
  const value = (explicit ?? '').trim().toLowerCase();
  if (value === 'windows' || value === 'macos' || value === 'linux') {
    return { platform: value as Platform, strict: true };
  }
  return { platform: detected, strict: false };
}

/**
 * 在目录中检索。
 *
 * 排序规则：先按 shared/search 的字段权重打分；若没有名称/标识级别的强命中，
 * 再把自动识别出的类别作为软过滤（保留同类结果），避免「视频剪辑」这类
 * 只命中描述或类别的查询被无关条目淹没。
 */
export function searchCatalog(entries: SoftwareEntry[], options: AiSearchOptions): AiSearchOutcome {
  const rawQuery = (options.query ?? '').trim();
  const visible = entries.filter((entry) => !entry.hidden);

  const detectedPlatform = detectPlatform(rawQuery);
  const { platform, strict } = resolvePlatformParam(options.platform, detectedPlatform);
  const detectedCategoryDetail = detectCategoryDetail(rawQuery);
  const detectedCategory = detectedCategoryDetail?.key ?? null;
  const explicitCategory = (options.category ?? '').trim() || null;
  const category = explicitCategory ?? detectedCategory;

  const interpreted: InterpretedQuery = {
    keywords: parseKeywords(rawQuery),
    category,
    categorySource: explicitCategory ? 'explicit' : detectedCategory ? 'detected' : 'none',
    platform,
    intents: detectIntents(rawQuery),
  };

  const scored: SearchHit[] = [];
  for (let i = 0; i < visible.length; i++) {
    const entry = visible[i];
    // 空查询视为浏览：全部条目等权，保持目录原序
    const score = interpreted.keywords.length === 0 ? 0 : scoreEntry(entry, rawQuery);
    if (score < 0) continue;
    scored.push({ entry, score, index: i });
  }

  // 名称(权重 0) / 标识(权重 1) 命中视为强命中，此时不做类别限制
  const hasStrongHit = scored.some((hit) => hit.score < 2000);
  let hits = scored;
  if (!hasStrongHit && category) {
    const inCategory = scored.filter((hit) => hit.entry.category === category);
    if (inCategory.length > 0) hits = inCategory;
  }

  // 一个都没命中、但识别出了类别（如「杀毒」→ 安全）：退回该类别的条目，
  // 让「AI 理解为某方向」有实际结果可给，而不是把用户直接丢进空白页。
  // 若触发词（如「解压」）能在该类目里命中部分条目，则只返回这部分，
  // 避免把同类里完全无关的工具排在后面稀释结果。
  if (hits.length === 0 && category) {
    const trigger = detectedCategoryDetail?.word ?? '';
    const inCategory = visible.filter((entry) => entry.category === category);
    const textOf = (entry: (typeof inCategory)[number]) =>
      `${entry.name} ${entry.id} ${entry.description ?? ''}`.toLowerCase();
    const matched = trigger ? inCategory.filter((entry) => textOf(entry).includes(trigger)) : [];
    const pool = matched.length > 0 ? matched : inCategory;
    hits = pool.map((entry, index) => ({ entry, score: 9000, index }));
  }

  // 平台过滤：显式参数为硬过滤；自然语言识别出的平台在无结果时放宽
  if (platform) {
    const filtered = hits.filter((hit) => (hit.entry.platforms ?? []).includes(platform));
    if (filtered.length > 0 || strict) hits = filtered;
  }

  hits.sort((a, b) => a.score - b.score || a.index - b.index);

  let suggestions: AiSearchOutcome['suggestions'] = [];
  if (hits.length === 0) {
    const pool = category ? visible.filter((entry) => entry.category === category) : visible;
    suggestions = pool.slice(0, 6).map((entry) => ({
      id: entry.id,
      slug: softwareSlug(entry.id),
      name: entry.name,
      category: entry.category,
    }));
  }

  return { interpreted, hits, total: hits.length, suggestions };
}

/** 供结果截断使用；与 searchCatalog 的默认值保持一致 */
export function normalizeLimit(limit: number | string | undefined | null): number {
  return clampLimit(limit);
}

/** 把命中原因转成一句人话，供 AI / 界面直接引用 */
export function explainHit(entry: SoftwareEntry, keywords: string[]): string {
  const reasons: string[] = [];
  for (const keyword of keywords) {
    const explanation = explainEntryMatch(entry, keyword);
    if (explanation) {
      reasons.push(`${explanation.label}命中「${explanation.term}」`);
    }
  }
  // 关键词没有命中、靠类别兜底时明确说明，避免用户误以为命中了名称
  if (reasons.length === 0) reasons.push('按类别推荐');
  if (entry.platforms?.length) {
    reasons.push(`支持 ${entry.platforms.join(' / ')}`);
  }
  return reasons.join('；');
}
