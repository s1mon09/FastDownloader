/**
 * 搜索增强工具模块
 *
 * 提供客户端模糊匹配、搜索建议、搜索历史与高亮功能。
 * 搜索策略：先走后端 API 搜索，同时对全量数据做客户端 fuzzy 匹配，
 * 两者的结果取并集去重，确保不遗漏任何匹配项。
 */

import type { SoftwareEntry } from './types';
import { isCategoryLabel, keywordScore, parseKeywords, scoreEntry } from '../../shared/search';
import { SEARCH_ALIASES } from '../../shared/constants';

/** 平台词：parseKeywords 已把「电脑 / 苹果电脑 / mac 版」归一成这些值 */
const PLATFORM_KEYWORDS = new Set(['windows', 'macos', 'linux']);

/** 搜索历史存储 key */
const HISTORY_KEY = 'mirror_station_search_history';
const MAX_HISTORY = 8;

/**
 * 对软件列表进行客户端搜索，返回按匹配度排序的结果。
 * 支持空格分隔多关键词（AND 语义，如 "python windows"），
 * 整体别名（如 "vs code"）优先于分词，与后端搜索行为一致。
 */
export function clientSearch(
  items: SoftwareEntry[],
  query: string,
): SoftwareEntry[] {
  if (!query.trim()) return items;

  // 打分统一交给 shared/search：字段权重（name > id > 类别 > vendor > 平台 > description）
  // 与后端 /api/catalog?q= 完全一致，避免两端排序结果互相打架。
  const results = items
    .map((item) => ({ item, score: scoreEntry(item, query) }))
    .filter((r): r is { item: SoftwareEntry; score: number } => r.score >= 0)
    .sort((a, b) => a.score - b.score);

  // 搜索引擎式容错：完全没有命中时，按拼写相似度返回候选，
  // 让「pythn」「gti」这类漏字/错拼也能直接出结果，而不是给一个空页面。
  if (results.length === 0) return findSimilarSoftware(items, query, 8);

  // 多词查询的 AND 语义会把「pdf 编辑器」压成 1 条结果：SumatraPDF 只因为
  // 描述里没有「编辑器」就被排除。严格结果不足 3 条时，把「命中了其中几个词」
  // 的条目补在后面——严格命中的永远在前，用户仍能先看到完全匹配的。
  const keywords = parseKeywords(query);
  const categoryWords = new Set(keywords.filter(isCategoryLabel));
  if (results.length < 3 && keywords.length > 1 && categoryWords.size < keywords.length) {
    const strictIds = new Set(results.map((r) => r.item.id));
    // 平台是硬约束：宽松补足不能把「电脑 视频剪辑」补成 macOS 软件
    const platformWords = keywords.filter((keyword) => PLATFORM_KEYWORDS.has(keyword));
    const partial: Array<{ item: SoftwareEntry; hits: number; sum: number }> = [];
    for (const item of items) {
      if (strictIds.has(item.id)) continue;
      if (platformWords.some((keyword) => keywordScore(item, keyword) < 0)) continue;
      let hits = 0;
      let sum = 0;
      // 「命中了类别词」是弱信号：搜「pdf 编辑器」时，任何编辑器都会命中
      // 「编辑器」，但它们与 pdf 无关，不能算部分匹配。
      let contentHits = 0;
      for (const keyword of keywords) {
        const score = keywordScore(item, keyword);
        if (score >= 0) {
          hits++;
          sum += score;
          if (!categoryWords.has(keyword)) contentHits++;
        }
      }
      if (contentHits > 0) partial.push({ item, hits, sum });
    }
    partial.sort((a, b) => (b.hits - a.hits) || (a.sum - b.sum));
    return [...results.map((r) => r.item), ...partial.slice(0, 8).map((p) => p.item)];
  }

  return results.map((r) => r.item);
}

/**
 * 生成搜索建议（基于全量数据，最多返回 6 条）。
 */
export function getSuggestions(
  items: SoftwareEntry[],
  query: string,
  limit = 6,
): SoftwareEntry[] {
  if (!query.trim()) return [];
  return clientSearch(items, query).slice(0, limit);
}

/** 有界编辑距离：超过 max 直接视为 max+1，避免长名称带来的无意义计算 */
function boundedEditDistance(a: string, b: string, max = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr.push(value);
      if (value < rowMin) rowMin = value;
    }
    // 整行都超过上限时提前结束，结果必然大于 max
    if (rowMin > max) return max + 1;
    prev = curr;
  }
  return Math.min(prev[b.length], max + 1);
}

/**
 * 搜索无结果时的「相近软件」推荐。
 *
 * 先按子串/前缀命中，再回退到有界编辑距离（容忍「pythn」「gti」这类
 * 漏字、错拼查询），只返回距离在阈值内的条目，避免给出完全无关的软件。
 */
export function findSimilarSoftware(
  items: SoftwareEntry[],
  query: string,
  limit = 5,
): SoftwareEntry[] {
  const tokens = parseKeywords(query);
  if (tokens.length === 0) return [];

  const scored: Array<{ item: SoftwareEntry; score: number }> = [];
  const aliasEntries = Object.entries(SEARCH_ALIASES);
  // 只接受「子串命中 / 前缀命中 / 编辑距离 ≤ 2」的候选，避免推荐完全无关的软件
  const MAX_DISTANCE = 2;
  for (const item of items) {
    const idLower = item.id.toLowerCase();
    const nameLower = item.name.toLowerCase();
    // 别名表是「别名 → 正式名称」，这里反向挑出属于该软件的别名，让「jdk」「nodejs」也能被推荐
    const aliases = aliasEntries
      .filter(([, canonical]) => canonical === nameLower || canonical === idLower || nameLower.includes(canonical))
      .map(([alias]) => alias);
    const names = [nameLower, idLower, ...aliases];
    let best = Number.POSITIVE_INFINITY;
    for (const token of tokens) {
      // 编辑距离只用于英文/数字的漏字错拼（pythn、gti）；
      // 中文查询若走编辑距离，2 个汉字很容易和 go/uv 这类短名称「相似」，
      // 从而在完全无匹配时返回毫不相关的结果。
      const asciiToken = /^[a-z0-9._+-]+$/i.test(token);
      // 前缀兜底只对英文/数字生效：中文按前两个字做前缀会把「磁盘分区」凑到
      // 「磁盘空间」类别名上，给出毫不相关的结果；中文宁可空结果让用户申请收录。
      const allowPrefix = asciiToken && token.length >= 2;
      const allowEditDistance = asciiToken && token.length >= 3;
      for (const hay of names) {
        if (hay.includes(token)) {
          best = 0;
          break;
        }
        if (allowPrefix) {
          const head = token.slice(0, Math.max(2, Math.ceil(token.length / 2)));
          if (hay.includes(head)) {
            best = Math.min(best, 1);
          }
        }
        if (allowEditDistance) {
          best = Math.min(best, boundedEditDistance(token, hay, MAX_DISTANCE));
        }
      }
      if (best === 0) break;
    }
    if (best <= MAX_DISTANCE) scored.push({ item, score: best });
  }

  return scored
    .sort((a, b) => a.score - b.score || a.item.name.length - b.item.name.length)
    .slice(0, limit)
    .map((s) => s.item);
}

/**
 * 将文本中匹配 query 的部分用 <mark> 包裹（用于高亮显示）。
 * 返回 HTML 字符串，调用方需通过 dangerouslySetInnerHTML 使用。
 *
 * 高亮规则与搜索完全对齐（shared/search.parseKeywords）：
 * - 先剔除「下载 / 官网 / 中文版」等意图词，再逐个关键词高亮，
 *   因此「python 下载」会正常高亮 Python，而不是整串匹配失败后什么也不标；
 * - 关键词有别名时（vscode → visual studio code）别名文本同样高亮；
 * - 多关键词命中的区间会合并，避免嵌套 <mark>。
 */
export function highlight(text: string, query: string): string {
  const keywords = parseKeywords(query);
  if (keywords.length === 0) return escapeHtml(text);

  // 关键词 + 其别名（与 keywordScore 的匹配口径一致）
  const terms = new Set<string>();
  for (const k of keywords) {
    terms.add(k);
    const alias = SEARCH_ALIASES[k];
    if (alias) terms.add(alias);
  }

  const lowerText = text.toLowerCase();
  const ranges: Array<[number, number]> = [];
  for (const term of terms) {
    if (!term) continue;
    let from = 0;
    while (from <= lowerText.length - term.length) {
      const idx = lowerText.indexOf(term, from);
      if (idx < 0) break;
      ranges.push([idx, idx + term.length]);
      from = idx + term.length;
    }
  }

  // 子串未命中时回退到子序列高亮（与客户端模糊匹配的行为保持一致）
  if (ranges.length === 0) {
    return subsequenceHighlight(text, keywords.join(''));
  }

  // 合并重叠/相邻区间，保证输出结构简单
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const [start, end] of ranges) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }

  let result = '';
  let pos = 0;
  for (const [start, end] of merged) {
    result += escapeHtml(text.slice(pos, start));
    result += `<mark class="hl">${escapeHtml(text.slice(start, end))}</mark>`;
    pos = end;
  }
  result += escapeHtml(text.slice(pos));
  return result;
}

/** 子序列高亮：逐字符匹配并包裹（用于子串未命中的模糊匹配） */
function subsequenceHighlight(text: string, query: string): string {
  const q = query.trim();
  if (!q) return escapeHtml(text);

  let result = '';
  let qi = 0;
  let currentMatch = '';
  for (let ti = 0; ti < text.length; ti++) {
    if (qi < q.length && text[ti].toLowerCase() === q[qi].toLowerCase()) {
      currentMatch += text[ti];
      qi++;
    } else {
      if (currentMatch) {
        result += `<mark class="hl">${escapeHtml(currentMatch)}</mark>`;
        currentMatch = '';
      }
      result += escapeHtml(text[ti]);
    }
  }
  if (currentMatch) {
    result += `<mark class="hl">${escapeHtml(currentMatch)}</mark>`;
  }

  return result;
}

/** HTML 转义 */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ===== 搜索历史 =====

/**
 * 获取搜索历史列表。
 */
export function getSearchHistory(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((s) => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * 添加一条搜索历史（去重，最多保留 MAX_HISTORY 条）。
 */
export function addSearchHistory(query: string): void {
  const q = query.trim();
  if (!q) return;
  try {
    let history = getSearchHistory();
    history = history.filter((h) => h !== q);
    history.unshift(q);
    history = history.slice(0, MAX_HISTORY);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch {
    /* localStorage 不可用时静默降级 */
  }
}

/**
 * 清空搜索历史。
 */
export function clearSearchHistory(): void {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    /* ignore */
  }
}
