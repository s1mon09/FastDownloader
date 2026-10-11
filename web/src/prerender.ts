import type { SoftwareEntry } from './types';

/**
 * 预渲染注入的详情页数据（仅「硬加载」详情页时存在于 #root 内）。
 *
 * 关键：必须在 React 首次渲染前读取——`createRoot().render()` 会清空 #root 内
 * 预渲染的静态正文，而详情页是懒加载分包（模块求值晚于首次渲染），若在组件内读取
 * 就为时已晚。故本模块在入口（main.tsx）导入时即刻读取并缓存，供详情页组件消费。
 *
 * 客户端路由跳转时不存在该脚本，返回 null（走骨架屏）。
 */
let cachedEntry: SoftwareEntry | null = null;

(function readPrerenderEntry() {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('prerender-data');
  if (!el) return;
  try {
    cachedEntry = JSON.parse(el.textContent ?? '') as SoftwareEntry;
  } catch {
    cachedEntry = null;
  }
  el.remove();
})();

/** 获取预渲染条目数据（不存在或解析失败时返回 null） */
export function getPrerenderEntry(): SoftwareEntry | null {
  return cachedEntry;
}