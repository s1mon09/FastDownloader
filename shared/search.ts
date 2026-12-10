/**
 * 前后端共享的搜索相关度模型（单一真相来源）
 *
 * Web (`web/src/search.ts`) 与 Workers (`workers/src/routes/catalog.ts`)
 * 均引用本文件，避免「字段权重」这套排序规则在两处各写一份而逐渐漂移。
 * 仅包含纯函数，不依赖 DOM 或 Workers Runtime。
 *
 * 核心思路：排序的主导因素是「命中哪个字段」，而不是「匹配得多精细」。
 * 命中 name 的条目必须永远排在仅命中 description 的条目之前，
 * 因此字段权重乘以一个远大于匹配质量量级的系数。
 */

import { SEARCH_ALIASES, CATEGORY_SEARCH_LABELS } from './constants';

/** 参与搜索的条目最小结构；两端完整的 SoftwareEntry 均满足此结构 */
export interface SearchableEntry {
  name: string;
  id: string;
  description?: string;
  vendor?: string;
  category?: string;
  platforms?: string[];
}

/**
 * 字段权重（越小越权威，0 为最高）。
 * 乘数 FIELD_SCALE 远大于匹配质量的最大值，保证字段优先级压过匹配细节。
 */
const FIELD_SCALE = 1000;

/** 匹配质量上限（含子序列间隙惩罚），确保不会溢入下一档字段权重 */
const TIER_MAX = FIELD_SCALE - 1;

/**
 * 单字段匹配质量：精确(0) > 前缀(1) > 词首(2) > 词中(3) > 子序列(4+间隙)。
 * 返回 -1 表示不匹配。
 */
export function matchQuality(text: string, term: string): number {
  if (!text || !term) return -1;
  const t = text.toLowerCase();
  const q = term.toLowerCase();

  if (t === q) return 0;
  if (t.startsWith(q)) return 1;

  const idx = t.indexOf(q);
  if (idx > 0) {
    // 词首匹配（前一个字符是分隔符）优于词中匹配：
    // 查 "code" 时 name "Visual Studio Code" 应胜过 id 里的 "unicode"
    if (/[\s\-_./]/.test(t[idx - 1])) return 2;
    // 3 字符以内的英文词必须落在词首：iso 不应命中 Bandisoft / dandavison 这类偶然子串
    if (/^[a-z0-9]+$/i.test(q) && q.length <= 3) return -1;
    return 3;
  }

  // 短词（1~3 字符）不做子序列匹配：间隔太小，容易把 iso 匹配到 insomnia、
  // 把 aio 匹配到任意含这三个字母的长名称，噪声远大于收益。错拼由相似度回退兜底。
  if (q.length < 4) return -1;

  // 子序列匹配：逐字符命中，按累计间隔惩罚
  let qi = 0;
  let gaps = 0;
  let lastPos = -1;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      if (lastPos >= 0) gaps += ti - lastPos - 1;
      lastPos = ti;
      qi++;
    }
  }
  if (qi === q.length) return Math.min(4 + gaps, TIER_MAX);

  return -1;
}

/**
 * 关键词恰好是某个类别的名字（「浏览器」「数据库」「编辑器」）时，
 * 该类目条目在同等匹配质量下优先。搜「浏览器」时用户要的是浏览器，
 * 不是「浏览器驱动」——后者类别是 tool，只能靠描述命中。
 */
const CATEGORY_INTENT_BONUS = 300;

/**
 * 名称里带这些词说明它是配件 / 附属工具。查询没命中名称时降权：
 * ChromeDriver 不该在「浏览器」搜索里盖过 Chrome 本身，
 * 但直接搜 chromedriver 时名称命中，不受影响。
 */
const ACCESSORY_NAME = /(driver|sdk|plugin|extension|addon|theme|language[- ]pack)/i;
// 配件降权要跨过「品类词 → 具体产品」的别名命中：
// 搜「浏览器」时 ChromeDriver 借别名 chrome 落进名称档，只降一档仍会排在
// Firefox / Edge 前面，因此直接压到所有正常命中之后。
const ACCESSORY_PENALTY = 2000;

/** 该关键词是否是任意一个类别的名字（「浏览器」「数据库」「编辑器」） */
export function isCategoryLabel(keyword: string): boolean {
  const k = keyword.toLowerCase();
  return Object.values(CATEGORY_SEARCH_LABELS).some((labels) =>
    labels.split(/\s+/).some((label) => label.toLowerCase() === k),
  );
}

/** 该关键词是否就是条目所属类别的名字 */
function matchesCategoryName(category: string | undefined, keyword: string): boolean {
  if (!category) return false;
  const labels = (CATEGORY_SEARCH_LABELS[category] ?? '').split(/\s+/).filter(Boolean);
  return labels.some((label) => label.toLowerCase() === keyword.toLowerCase());
}

/**
 * 单个关键词对单个条目的最佳得分；-1 表示未命中任何字段。
 *
 * 字段权重：name(0) > id(1) > 类别标签(2) > vendor(3) > platforms(4) > description(5)。
 * 关键词有别名时（如 vscode → visual studio code），别名文本在所有字段上同样参与匹配。
 */
export function keywordScore(entry: SearchableEntry, keyword: string): number {
  const alias = SEARCH_ALIASES[keyword];
  const terms = alias ? [keyword, alias] : [keyword];

  const fields: Array<[weight: number, text: string]> = [
    [0, entry.name],
    [1, entry.id],
    [2, CATEGORY_SEARCH_LABELS[entry.category ?? ''] ?? entry.category ?? ''],
    [3, entry.vendor ?? ''],
    [4, (entry.platforms ?? []).join(' ')],
    [5, entry.description ?? ''],
  ];

  let best = -1;
  for (const [weight, text] of fields) {
    if (!text) continue;
    for (const term of terms) {
      const quality = matchQuality(text, term);
      if (quality < 0) continue;
      const score = weight * FIELD_SCALE + quality;
      if (best < 0 || score < best) best = score;
    }
  }

  if (best >= 0) {
    if (matchesCategoryName(entry.category, keyword)) {
      // 只降一档内的分数，不会让描述命中越过名称命中
      best = Math.max(0, best - CATEGORY_INTENT_BONUS);
    }
    // 用原始关键词判断：别名（浏览器 → chrome）只用于「把品类词指向主产品」，
    // 不能顺带把 ChromeDriver 也算成名称命中。
    if (matchQuality(entry.name, keyword) < 0 && ACCESSORY_NAME.test(entry.name)) {
      best += ACCESSORY_PENALTY;
    }
  }
  return best;
}

/** 参与匹配的字段（顺序与 keywordScore 的权重一致，0 为最高） */
export type MatchField = 'name' | 'id' | 'category' | 'vendor' | 'platform' | 'description';

const FIELD_ORDER: MatchField[] = ['name', 'id', 'category', 'vendor', 'platform', 'description'];

const FIELD_LABELS: Record<MatchField, string> = {
  name: '名称',
  id: '标识',
  category: '类别',
  vendor: '厂商',
  platform: '平台',
  description: '描述',
};

/** 单个关键词的命中解释：命中了哪个字段、匹配质量、实际参与匹配的词 */
export interface MatchExplanation {
  field: MatchField;
  quality: number;
  term: string;
  label: string;
}

/**
 * 解释单个关键词对条目的最佳命中位置，供 AI 搜索给出「为什么是它」。
 * 与 keywordScore 使用完全相同的字段权重与别名规则，结论可直接对照排序结果。
 */
export function explainEntryMatch(
  entry: SearchableEntry,
  keyword: string,
): MatchExplanation | null {
  const alias = SEARCH_ALIASES[keyword];
  const terms = alias ? [keyword, alias] : [keyword];

  const fields: string[] = [
    entry.name,
    entry.id,
    CATEGORY_SEARCH_LABELS[entry.category ?? ''] ?? entry.category ?? '',
    entry.vendor ?? '',
    (entry.platforms ?? []).join(' '),
    entry.description ?? '',
  ];

  let bestScore = -1;
  let best: MatchExplanation | null = null;

  for (let i = 0; i < fields.length; i++) {
    const text = fields[i];
    if (!text) continue;
    for (const term of terms) {
      const quality = matchQuality(text, term);
      if (quality < 0) continue;
      const score = i * FIELD_SCALE + quality;
      if (bestScore < 0 || score < bestScore) {
        bestScore = score;
        const field = FIELD_ORDER[i];
        best = { field, quality, term, label: FIELD_LABELS[field] };
      }
    }
  }

  return best;
}

/**
 * 搜索意图词：用户常跟在软件名后的修饰词（下载 / 安装 / 官网 …）。
 * 它们本身不区分软件，参与匹配只会把「python下载」这类查询判成无结果。
 * 中文词常与软件名粘连（python下载），需在整串上剔除；
 * 英文词是独立 token（python download），在分词后过滤。
 */
const INTENT_WORDS_ZH = /(我想|想找|找个|一个|用来|用什么|怎么用|怎么|如何|需要|可以|帮我|帮忙|请|下载|安装包|安装|官网|官方|免费|加速|镜像|中文版|中文|最新版|最新|客户端|软件)/g;
const INTENT_WORDS_EN = new Set([
  'download', 'downloads', 'install', 'installer', 'setup',
  'free', 'official', 'latest', 'mirror',
]);

/**
 * 把查询串解析为关键词数组：整体别名优先，否则剔除意图词后按空格分词。
 * 两端共用，保证 "vs code" 被当作整体别名而非拆成 vs / code 两词，
 * 同时让「python下载」「python download」「下载 python」都能命中 Python。
 */
/**
 * 中文平台口语归一化
 *
 * 用户常用「电脑 / 苹果电脑 / mac 版」而不是 windows / macos。
 * 统一替换成条目 platforms 字段里的英文值，关键词才能与平台字段匹配；
 * 「苹果电脑」必须先于「电脑」处理，避免被误判成 Windows。
 */
function normalizePlatformWords(text: string): string {
  return text
    .replace(/苹果电脑|苹果|macos版|mac版/g, ' macos ')
    .replace(/电脑版|电脑|windows版|win版|微软/g, ' windows ')
    .replace(/乌班图|优麒麟|麒麟|统信|linux版/g, ' linux ');
}

export function parseKeywords(query: string): string[] {
  // 全角空格 / 不换行空格按普通空格处理（中文输入法下常见）
  // 「镜像制作」是具体工具需求，需在剔除「镜像」意图词之前先归一为 ISO，
  // 否则会被切成「制作」而误命中 GIF 制作类软件。
  const raw = normalizePlatformWords(query.replace(/[\u3000\u00a0]/g, ' ').trim().toLowerCase())
    .replace(/镜像制作/g, ' iso ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return [];
  if (SEARCH_ALIASES[raw]) return [raw];

  const cleaned = raw.replace(INTENT_WORDS_ZH, ' ').replace(/\s+/g, ' ').trim();
  // 整串都是意图词（如仅输入「下载」）时不剔除，回退原始分词，避免检索为空
  if (!cleaned) return raw.split(/\s+/).filter(Boolean);
  if (SEARCH_ALIASES[cleaned]) return [cleaned];

  const tokens = cleaned.split(/\s+/).filter((t) => t && !INTENT_WORDS_EN.has(t));
  return tokens.length > 0 ? tokens : cleaned.split(/\s+/).filter(Boolean);
}

/**
 * 条目对整串查询的相关度：AND 语义（任一关键词不命中即返回 -1），
 * 排序分取「最差」关键词的分（短板效应），避免用多个强匹配掩盖一个弱匹配。
 */
export function scoreEntry(entry: SearchableEntry, query: string): number {
  const keywords = parseKeywords(query);
  if (keywords.length === 0) return -1;
  let worst = -1;
  for (const k of keywords) {
    const s = keywordScore(entry, k);
    if (s < 0) return -1;
    if (s > worst) worst = s;
  }
  return worst;
}