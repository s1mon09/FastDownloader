/**
 * 搜索增强工具模块
 *
 * 提供客户端模糊匹配、搜索建议、搜索历史与高亮功能。
 * 搜索策略：先走后端 API 搜索，同时对全量数据做客户端 fuzzy 匹配，
 * 两者的结果取并集去重，确保不遗漏任何匹配项。
 */

import type { SoftwareEntry } from './types';
import { scoreEntry } from '../../shared/search';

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

/**
 * 将文本中匹配 query 的部分用 <mark> 包裹（用于高亮显示）。
 * 返回 HTML 字符串，调用方需通过 dangerouslySetInnerHTML 使用。
 */
export function highlight(text: string, query: string): string {
  if (!query.trim()) return escapeHtml(text);

  const q = query.trim();
  const lowerText = text.toLowerCase();
  const lowerQ = q.toLowerCase();

  // 尝试精确子串高亮
  const idx = lowerText.indexOf(lowerQ);
  if (idx >= 0) {
    const before = escapeHtml(text.slice(0, idx));
    const match = escapeHtml(text.slice(idx, idx + q.length));
    const after = escapeHtml(text.slice(idx + q.length));
    return `${before}<mark class="hl">${match}</mark>${after}`;
  }

  // 子序列高亮：逐字符匹配并包裹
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
