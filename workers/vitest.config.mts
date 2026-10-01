import { defineConfig } from 'vitest/config';

/**
 * 单元测试配置
 *
 * 路由测试直接在 Node 环境运行：通过 `worker.fetch(request, env, ctx)` 驱动
 * Hono 应用，KV / 限流等绑定用内存 mock 提供，因此无需启动 wrangler dev
 * 或 workerd，可在 CI 中快速执行。
 *
 * 使用 .mts 扩展名以强制 ESM 解析（workers/package.json 未声明 "type": "module"）。
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.spec.ts'],
  },
});