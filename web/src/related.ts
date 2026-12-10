/**
 * 「相关软件」推荐
 *
 * 旧逻辑是「同分类 + 按目录数组顺序取前 6 个」。目录顺序描述的是收录/同步顺序，
 * 与语义无关：打开 Docker Desktop 会看到 ChromeDriver、GPU-Z、Rufus，
 * 打开 7-Zip 会看到 GPU-Z、Ventoy —— 这些卡片占了详情页底部最值钱的位置，
 * 却几乎不可能被点。
 *
 * 这里改为内容相似度：
 * 1. 把名称 / 厂商 / 类别 / 描述切成关键词（中文取二字词，英文取单词），
 *    用整份目录的 IDF 压掉「软件」「工具」这类到处都有的词；
 * 2. 按字段权重（名称 3 : 厂商 2 : 类别 1.5 : 描述 1）算加权余弦；
 * 3. 同分类、同厂商、同一套装机清单里的软件再加成——它们是「会一起被用」的信号；
 * 4. 设相似度下限，宁缺毋滥：找不到相关的就少给几张，不用无关条目凑满 6 格。
 *
 * 纯函数，不依赖 DOM；索引按目录数组引用缓存，详情页切换软件时无需重算。
 */

import type { SoftwareEntry } from './types';
import { SEARCH_ALIASES } from '../../shared/constants';

/** 参与推荐的最小条目结构，便于测试时构造轻量对象 */
export type RelatedEntry = Pick<SoftwareEntry, 'id' | 'name'> & Partial<SoftwareEntry>;

export interface RelatedOptions {
  /** 最多返回多少条，默认 6 */
  limit?: number;
  /** 放宽相似度门槛，返回同类别兜底候选（仅在「相关软件」不够时内部使用） */
  relaxed?: boolean;
  /** 需要排除的 id（如家族条目的其他成员） */
  excludeIds?: Iterable<string>;
  /** 装机清单（软件名数组），用于「常一起安装」加成 */
  kits?: string[][];
}

/**
 * 内容相似度下限。同分类内的候选门槛低一些（至少共享用途词），
 * 跨分类必须明显更像才收——否则「同为微软出品」就会把 Edge 推给 VS Code。
 */
const MIN_SIMILARITY_SAME_CATEGORY = 0.045;
/** 跨类、但候选明确提到当前产品：门槛与同类一致 */
const MIN_SIMILARITY_MENTIONS = 0.045;
/** 跨类、只是碰巧共享几个词：必须是「明显像」才收 */
const MIN_SIMILARITY_CROSS_CATEGORY = 0.2;

/** 配件类后缀：驱动 / SDK / 插件本身是合法软件，但不该占据主产品的推荐位 */
const ACCESSORY_WORDS = /(driver|sdk|plugin|extension|addon|add-on|language pack|theme|driver)/i;

/** 同分类 / 同厂商 / 同清单的加成，用于在「都相关」的候选之间排序 */
const BONUS_SAME_CATEGORY = 0.15;
const BONUS_SAME_VENDOR_SAME_CATEGORY = 0.18;
const BONUS_SAME_VENDOR_CROSS_CATEGORY = 0.04;
const BONUS_SHARED_KIT = 0.08;
/** 候选明确提到当前产品（Miniconda 之于 Python）：比「只是同类」更具体 */
const BONUS_MENTIONS = 0.12;

/** 相似度在总分中的倍数：内容相似必须压过各类加成，否则「同厂商」会盖掉真相关 */
const SIMILARITY_SCALE = 4;

/** 字段权重：名称最强，描述最弱。厂商名只作弱信号——公司相同不等于用途相同 */
const FIELD_WEIGHT = {
  name: 3,
  vendor: 1,
  category: 1.4,
  description: 1,
} as const;

/** 高频但无区分度的英文词 */
const STOP_EN = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'your', 'you', 'this', 'that',
  'app', 'apps', 'application', 'software', 'tool', 'tools', 'utility', 'utilities',
  'open', 'source', 'free', 'download', 'windows', 'macos', 'linux', 'platform',
  'version', 'support', 'supports', 'based', 'using', 'use', 'can', 'all',
]);

/** 高频但无区分度的中文二字词 */
const STOP_ZH = new Set([
  '软件', '工具', '支持', '可以', '使用', '免费', '官方', '功能', '一个', '以及',
  '进行', '通过', '用于', '我们', '提供', '版本', '安装', '运行', '平台', '系统',
  '文件', '用户', '其他', '不同', '包括', '例如', '常用', '简单', '方便', '快速',
  '界面', '操作', '数据', '内容', '服务', '管理', '开发', '处理', '浏览', '编辑',
]);

/** 含虚词的二字片段没有语义，且 IDF 往往偏高，必须剔除 */
const ZH_FILLER = /[的了与和及或在是为等可会能将把对从被让使很更最也都还就又从而但若如因此其之者所个这那有没不]/;

const CJK_RUN = /[\u4e00-\u9fff]+/g;
const LATIN_RUN = /[a-z][a-z0-9.+#_-]*/g;

/**
 * 名称里「是产品都可能带」的词。它们在名称字段按描述权重计分：
 * OBS Studio 与 Android Studio 只共享 studio，不能算「相关」；
 * 真正该连起来的是 Cursor 与 VS Code 共享的「代码编辑器」。
 */
const NAME_GENERIC = new Set([
  'studio', 'desktop', 'manager', 'client', 'community', 'edition', 'terminal',
  'tools', 'tool', 'app', 'apps', 'web', 'cloud', 'server', 'service', 'driver',
  'sdk', 'runtime', 'pro', 'lite', 'plus', 'portable', 'beta', 'alpha', 'code',
  'for', 'the', 'and', 'online', 'free', 'open', 'source',
  // 品牌词：只说明「谁做的」，不说明「是什么」。Go 的描述提到 Google，
  // 不代表它与 Google Chrome 相关。
  'google', 'microsoft', 'apple', 'mozilla', 'oracle', 'adobe', 'apache',
  'amazon', 'tencent', 'alibaba', 'baidu', 'jetbrains', 'intel', 'nvidia',
]);

/**
 * 别名归一：把「vs code」「postgres」「7z」这类写法统一成正式名称。
 * 否则 VSCodium 描述里的「VS Code」和「Visual Studio Code」永远对不上，
 * 两个真正同源的编辑器反而算不出相似度。
 */
const ALIAS_KEYS = Object.keys(SEARCH_ALIASES).sort((a, b) => b.length - a.length);
const ALIAS_PATTERN = new RegExp(
  `(?<![a-z0-9])(${ALIAS_KEYS.map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![a-z0-9])`,
  'gi',
);

function normalizeAliases(text: string): string {
  return text.replace(ALIAS_PATTERN, (match) => SEARCH_ALIASES[match.toLowerCase()] ?? match);
}

/** 把一个字段切成关键词（保留重复次数作为词频） */
function tokenize(text: string, out: Map<string, number>): void {
  if (!text) return;
  const lower = normalizeAliases(text.toLowerCase());

  for (const run of lower.match(CJK_RUN) ?? []) {
    if (run.length < 2) continue;
    for (let i = 0; i + 2 <= run.length; i++) {
      const gram = run.slice(i, i + 2);
      if (STOP_ZH.has(gram) || ZH_FILLER.test(gram)) continue;
      out.set(gram, (out.get(gram) ?? 0) + 1);
    }
    // 三字以上专名整体保留：「压缩包」「编辑器」这类组合比二字片段更精确
    if (run.length >= 3 && run.length <= 6 && !STOP_ZH.has(run)) {
      out.set(run, (out.get(run) ?? 0) + 1);
    }
  }

  for (const word of lower.match(LATIN_RUN) ?? []) {
    if (word.length < 2 || STOP_EN.has(word)) continue;
    out.set(word, (out.get(word) ?? 0) + 1);
  }
}

/** 只要词集合、不需要词频时的便捷包装 */
function tokenSet(text: string): Set<string> {
  const counts = new Map<string, number>();
  tokenize(text, counts);
  return new Set(counts.keys());
}

interface IndexedEntry {
  /** 归一化后的加权向量：token → 权重 */
  vector: Map<string, number>;
  /** 名称中的专有词（去掉 studio / desktop 这类泛词），用于判断「候选是否提到了它」 */
  nameTokens: Set<string>;
  category?: string;
  vendor?: string;
  name: string;
}

interface CatalogIndex {
  entries: Map<string, IndexedEntry>;
  idf: Map<string, number>;
}

const indexCache = new WeakMap<object, CatalogIndex>();

/** 为整份目录建索引；按数组引用缓存，目录不变时复用 */
function buildIndex(catalog: RelatedEntry[]): CatalogIndex {
  const cached = indexCache.get(catalog);
  if (cached) return cached;

  const raw: Array<{ id: string; tokens: Map<string, number>; category?: string; vendor?: string; name: string }> = [];
  const df = new Map<string, number>();

  for (const entry of catalog) {
    const tokens = new Map<string, number>();
    tokenize(entry.name, tokens);
    // 完整名称本身也是一个 token：「node.js」「visual studio code」能被整体命中
    const fullName = entry.name.toLowerCase().replace(/\s+/g, ' ').trim();
    if (fullName.length >= 3) tokens.set(fullName, (tokens.get(fullName) ?? 0) + 1);
    tokenize(entry.vendor ?? '', tokens);
    tokenize(entry.description ?? '', tokens);
    if (entry.category) tokens.set(`cat:${entry.category}`, 1);

    for (const token of tokens.keys()) df.set(token, (df.get(token) ?? 0) + 1);
    raw.push({
      id: entry.id,
      tokens,
      category: entry.category,
      vendor: entry.vendor,
      name: entry.name,
    });
  }

  const total = Math.max(raw.length, 1);
  const idf = new Map<string, number>();
  for (const [token, count] of df) {
    // 平滑 IDF：只出现在少数条目里的词权重高，「软件/工具」这类近似为 1
    idf.set(token, Math.log(1 + total / count) + 0.15);
  }

  const entries = new Map<string, IndexedEntry>();
  for (const item of raw) {
    const vector = new Map<string, number>();
    const nameTokens = tokenSet(item.name);
    const vendorTokens = tokenSet(item.vendor ?? '');

    for (const [token, tf] of item.tokens) {
      let weight: number = FIELD_WEIGHT.description;
      if (token.startsWith('cat:')) weight = FIELD_WEIGHT.category;
      else if (nameTokens.has(token) && !NAME_GENERIC.has(token)) weight = FIELD_WEIGHT.name;
      else if (vendorTokens.has(token)) weight = FIELD_WEIGHT.vendor;
      // 词频开方抑制：描述里重复三次不等于相关三倍
      vector.set(token, weight * Math.sqrt(tf) * (idf.get(token) ?? 1));
    }
    const distinctiveNameTokens = new Set(
      [...nameTokens].filter((token) => token.length >= 3 && !NAME_GENERIC.has(token)),
    );
    entries.set(item.id, {
      vector,
      nameTokens: distinctiveNameTokens,
      category: item.category,
      vendor: item.vendor,
      name: item.name,
    });
  }

  const index = { entries, idf };
  indexCache.set(catalog, index);
  return index;
}

/** 加权余弦相似度 */
function cosine(a: Map<string, number>, b: Map<string, number>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [token, weight] of a) {
    normA += weight * weight;
    const other = b.get(token);
    if (other) dot += weight * other;
  }
  for (const weight of b.values()) normB += weight * weight;
  if (normA === 0 || normB === 0) return 0;
  return dot / Math.sqrt(normA * normB);
}

/** 把装机清单展开成 name → 清单集合 */
function kitMembership(kits: string[][]): Map<string, Set<number>> {
  const map = new Map<string, Set<number>>();
  kits.forEach((kit, index) => {
    for (const name of kit) {
      const key = name.trim().toLowerCase();
      if (!key) continue;
      const set = map.get(key);
      if (set) set.add(index);
      else map.set(key, new Set([index]));
    }
  });
  return map;
}

/** 推荐结果与打分依据，便于测试与以后在界面上解释「为什么推荐它」 */
export interface RelatedMatch {
  entry: SoftwareEntry;
  /** 内容相似度（0~1） */
  similarity: number;
  /** 综合得分（相似度倍数 + 各类加成） */
  score: number;
  reasons: Array<'similar' | 'category' | 'vendor' | 'kit' | 'mentions'>;
}

/**
 * 计算相关条目与打分依据，按综合得分降序。
 *
 * 相似度不足的候选直接丢弃：详情页底部宁可只放 2 张真正相关的卡片，
 * 也不该用 4 张无关条目把版面填满——后者会让「相关软件」整块失去可信度。
 */
export function explainRelated(
  current: RelatedEntry,
  catalog: RelatedEntry[],
  options: RelatedOptions = {},
): RelatedMatch[] {
  const { excludeIds, kits, relaxed = false } = options;
  if (catalog.length === 0) return [];

  const index = buildIndex(catalog);
  const self = index.entries.get(current.id);
  if (!self) return [];

  const excluded = new Set<string>(excludeIds ?? []);
  excluded.add(current.id);

  const kitMap = kits ? kitMembership(kits) : null;
  const currentKits = kitMap?.get(current.name.trim().toLowerCase());

  const scored: RelatedMatch[] = [];
  for (const candidate of catalog) {
    if (excluded.has(candidate.id) || candidate.unavailable) continue;
    const target = index.entries.get(candidate.id);
    if (!target) continue;

    // 驱动 / SDK / 插件是主产品的配件，不是「相关软件」：Chrome 页底下
    // 第一个是 ChromeDriver 只会让人误点。当前条目本身是配件时不受此限。
    if (ACCESSORY_WORDS.test(candidate.name) && !ACCESSORY_WORDS.test(current.name)) continue;

    const similarity = cosine(self.vector, target.vector);
    const sameCategory = Boolean(target.category && target.category === self.category);
    // 候选的描述里提到当前产品（Miniconda 提到 Python、Docker Compose 提到 Docker）：
    // 这是比「同公司」强得多的关联，允许跨类进入推荐。
    const mentionsCurrent = [...self.nameTokens].some((token) => target.vector.has(token));
    // 同一套装机清单里的软件天然「会一起用」，即使描述用词不同也应放行
    let sharedKits = 0;
    if (currentKits) {
      const candidateKits = kitMap?.get(candidate.name.trim().toLowerCase());
      if (candidateKits) {
        for (const kit of currentKits) if (candidateKits.has(kit)) sharedKits++;
      }
    }

    const threshold = sameCategory
      ? MIN_SIMILARITY_SAME_CATEGORY
      : mentionsCurrent
        ? MIN_SIMILARITY_MENTIONS
        : MIN_SIMILARITY_CROSS_CATEGORY;
    if (!relaxed && similarity < threshold && sharedKits === 0) continue;

    const reasons: RelatedMatch['reasons'] = ['similar'];
    let score = similarity * SIMILARITY_SCALE;

    if (sameCategory) {
      score += BONUS_SAME_CATEGORY;
      reasons.push('category');
    }
    if (mentionsCurrent && !sameCategory) {
      score += BONUS_MENTIONS;
      reasons.push('mentions');
    }
    if (target.vendor && self.vendor && target.vendor === self.vendor) {
      // 同厂商只在同一类目里加分：Microsoft Edge 与 VS Code 同厂商，
      // 但那是「同一家公司」而不是「同一个用途」，跨类只给一点点权重。
      score += sameCategory ? BONUS_SAME_VENDOR_SAME_CATEGORY : BONUS_SAME_VENDOR_CROSS_CATEGORY;
      reasons.push('vendor');
    }

    if (sharedKits > 0) {
      score += Math.min(sharedKits, 2) * BONUS_SHARED_KIT;
      reasons.push('kit');
    }

    scored.push({ entry: candidate as SoftwareEntry, similarity, score, reasons });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.similarity !== a.similarity) return b.similarity - a.similarity;
    return a.entry.name.localeCompare(b.entry.name, 'zh-Hans-CN');
  });

  return scored;
}

/**
 * 为当前软件挑选相关条目，按相关度降序。
 *
 * 真正相关的不足 6 条时，用同类别条目补足：类别正确、只是用途不同的条目
 * 仍比空着好，也比跨类硬凑（Docker 页出现 ChromeDriver）好。
 * 相关的永远排在补足项之前，用户扫一眼就能看出哪几个是真推荐。
 */
export function pickRelated(
  current: RelatedEntry,
  catalog: RelatedEntry[],
  options: RelatedOptions = {},
): SoftwareEntry[] {
  const { limit = 6 } = options;
  const picked = explainRelated(current, catalog, options).slice(0, limit);
  if (picked.length >= limit) return picked.map((item) => item.entry);

  const chosen = new Set(picked.map((item) => item.entry.id));
  const filler = explainRelated(current, catalog, { ...options, relaxed: true })
    .filter((item) => !chosen.has(item.entry.id) && item.entry.category === current.category)
    .slice(0, limit - picked.length);

  return [...picked, ...filler].map((item) => item.entry);
}
