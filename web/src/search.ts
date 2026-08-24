/**
 * 搜索增强工具模块
 *
 * 提供客户端模糊匹配、搜索建议、搜索历史与高亮功能。
 * 搜索策略：先走后端 API 搜索，同时对全量数据做客户端 fuzzy 匹配，
 * 两者的结果取并集去重，确保不遗漏任何匹配项。
 */

import type { SoftwareEntry } from './types';

/** 搜索历史存储 key */
const HISTORY_KEY = 'mirror_station_search_history';
const MAX_HISTORY = 8;

/**
 * 搜索别名表：常见缩写/俗称 → catalog 中的规范名称片段。
 * 与 workers/src/routes/catalog.ts 中的 SEARCH_ALIASES 保持同步。
 */
const SEARCH_ALIASES: Record<string, string> = {
  vscode: 'visual studio code',
  'vs code': 'visual studio code',
  'vs-code': 'visual studio code',
  java: 'openjdk',
  jdk: 'openjdk',
  '7z': '7-zip',
  nodejs: 'node.js',
  postgres: 'postgresql',
  psql: 'postgresql',
  mongo: 'mongodb',
  chrome: 'google chrome',
  ff: 'firefox',
  ie: 'microsoft edge',
  tb: 'jetbrains toolbox',
  intellij: 'jetbrains toolbox',
  pycharm: 'jetbrains toolbox',
};

/** 类别 key → 中文标签（让中文关键词可按类别命中，如搜"浏览器"） */
const CATEGORY_LABELS: Record<string, string> = {
  language: '编程语言 语言',
  browser: '浏览器',
  editor: '编辑器 代码',
  tool: '开发工具 工具',
  runtime: '运行时',
  database: '数据库',
  devops: '运维 部署 容器',
  ai: '人工智能 AI',
};

/**
 * 简单的 fuzzy match：判断 query 是否以（大小写不敏感的）子序列形式出现在 text 中。
 * 返回 -1 表示不匹配，否则返回匹配度分数（越小越好）。
 */
export function fuzzyScore(text: string, query: string): number {
  if (!query) return 0;
  const t = text.toLowerCase();
  const q = query.toLowerCase();

  // 精确包含 → 最高优先
  const idx = t.indexOf(q);
  if (idx === 0) return 0;        // 前缀匹配，最佳
  if (idx > 0) return 1;          // 子串匹配

  // 子序列匹配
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
  if (qi === q.length) return 2 + gaps; // 子序列匹配，按间隔排序

  return -1; // 不匹配
}

/**
 * 单关键词对单个条目的最佳匹配分。
 * 在 name / id / description / vendor / category（含中文类别标签）上 fuzzy 匹配；
 * 关键词有别名时（如 vscode → visual studio code），别名文本同样参与匹配。
 * 返回 -1 表示不匹配。
 */
function keywordScore(item: SoftwareEntry, keyword: string): number {
  const alias = SEARCH_ALIASES[keyword];
  const fields = [
    item.name,
    item.id,
    item.description,
    item.vendor,
    item.category,
    CATEGORY_LABELS[item.category] ?? '',
    (item.platforms ?? []).join(' '),
  ];

  let best = -1;
  for (const field of fields) {
    for (const term of alias ? [keyword, alias] : [keyword]) {
      const s = fuzzyScore(field, term);
      if (s >= 0 && (best < 0 || s < best)) best = s;
    }
  }
  return best;
}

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

  const raw = query.trim().toLowerCase();
  const keywords = SEARCH_ALIASES[raw]
    ? [raw]
    : raw.split(/\s+/).filter(Boolean);

  const results = items
    .map((item) => {
      // AND 语义：任一关键词不匹配即排除；排序分取最差关键词的分
      const scores = keywords.map((k) => keywordScore(item, k));
      if (scores.some((s) => s < 0)) return null;
      return { item, score: Math.max(...scores) };
    })
    .filter((r): r is { item: SoftwareEntry; score: number } => r !== null)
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
