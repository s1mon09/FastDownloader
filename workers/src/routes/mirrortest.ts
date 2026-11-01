import { Hono } from 'hono';
import type { Env, GuideEntry } from '../types';
import guidesData from '../data/guides.json';

/**
 * 镜像清单路由
 *
 * 挂载于 `/api/mirror-test`：`GET /` 返回所有可测镜像源（按包管理器分组）。
 *
 * 用途：镜像可用性看板 /status 需要一份「所有指南中出现过的镜像源」清单，
 * 由后端一次性汇总，避免前端逐个请求各包管理器指南（N+1）。
 *
 * 说明：延迟探测在「用户浏览器」侧完成（见 web/src/api.ts 的 testMirrorLatency）。
 * 不在此处做服务端探测，因为 Cloudflare 出口到国内镜像（清华 TUNA / 南大等）
 * 常被限流或不可达，服务端结果与用户实际体验不符，易造成误判。
 */
const mirrorTest = new Hono<{ Bindings: Env }>();

const guides = guidesData as GuideEntry[];

/** 按包管理器分组的可测镜像 */
interface MirrorTargetGroup {
  manager: string;
  displayName: string;
  mirrors: { name: string; url: string; provider?: string }[];
}

/** 汇总所有可测镜像清单（按包管理器分组，组内按 URL 去重） */
export function buildMirrorTargets(): MirrorTargetGroup[] {
  return guides.map((g) => {
    const seen = new Set<string>();
    const mirrors: MirrorTargetGroup['mirrors'] = [];
    for (const m of g.mirrors ?? []) {
      if (seen.has(m.url)) continue;
      seen.add(m.url);
      mirrors.push({ name: m.name, url: m.url, provider: m.provider });
    }
    // 回退：无 mirrors 数组时使用默认镜像
    if (mirrors.length === 0 && g.mirror) {
      mirrors.push({ name: g.displayName, url: g.mirror });
    }
    return { manager: g.manager, displayName: g.displayName, mirrors };
  });
}

/** GET /  — 返回可测镜像清单（按包管理器分组） */
mirrorTest.get('/', (c) => {
  // 清单完全来自打包的 guides.json，随部署变化，可放心交给边缘缓存，
  // 避免每次打开状态页都回源执行 Worker。
  c.header('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
  return c.json({ data: buildMirrorTargets() });
});

export default mirrorTest;
