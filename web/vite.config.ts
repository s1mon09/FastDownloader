import { defineConfig, loadEnv, type Plugin } from 'vite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// 收集换源指南中各镜像站的源（origin）。
// 镜像测速由前端直接 fetch 各镜像站，这些源必须出现在 CSP connect-src 中，
// 否则会被 CSP 拦截导致「测速全部报错」。此处从数据源自动派生，新增镜像无需手改 CSP。
function mirrorOrigins(): string[] {
  try {
    const path = fileURLToPath(new URL('../workers/src/data/guides.json', import.meta.url))
    const guides = JSON.parse(readFileSync(path, 'utf8')) as Array<{
      mirror?: string
      mirrors?: Array<{ url?: string }>
    }>
    const origins = new Set<string>()
    for (const guide of guides) {
      const urls = [guide.mirror, ...(guide.mirrors ?? []).map((m) => m.url)]
      for (const url of urls) {
        if (!url) continue
        try {
          origins.add(new URL(url).origin)
        } catch {
          // 忽略非法地址
        }
      }
    }
    return [...origins]
  } catch {
    return []
  }
}

// 将 VITE_API_BASE 与各镜像站的源注入 index.html 的 CSP connect-src，
// 否则本地开发（localhost:8787）的接口请求与镜像测速会被硬编码白名单拦截。
function cspConnectSrc(origins: string[]): Plugin {
  return {
    name: 'csp-connect-src',
    transformIndexHtml(html) {
      // 仅匹配「指令边界处」的 connect-src（前导 ; 或字符串开头）。
      // 不可用裸 /connect-src([^;]*);/：HTML 注释里出现 connect-src 字样时会被误匹配，
      // 导致镜像源被错误追加到注释后的第一条指令（如 default-src）上。
      return html.replace(/(;\s*|^)connect-src([^;]*);/, (match, lead: string, sources: string) => {
        const additions = origins.filter((origin) => origin && !sources.includes(origin))
        return additions.length ? `${lead}connect-src${sources} ${additions.join(' ')};` : match
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiBase = env.VITE_API_BASE || 'http://localhost:8787'
  let apiOrigin = 'http://localhost:8787'
  try {
    apiOrigin = new URL(apiBase).origin
  } catch {
    // 保留默认本地源
  }
  return {
  plugins: [
    cspConnectSrc([apiOrigin, ...mirrorOrigins()]),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.svg'],
      manifest: {
        name: '镜像下载加速平台',
        short_name: 'MIRROR_STATION',
        description: '汇集主流编程语言、浏览器、编辑器与开发工具的国内加速镜像下载与换源指南',
        theme_color: '#f6f4ee',
        background_color: '#f6f4ee',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        lang: 'zh-CN',
        icons: [
          {
            src: '/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // 预缓存应用 shell
        navigateFallback: '/index.html',
        // 新版本 SW 立即激活并接管所有已打开页面（配合 main.tsx 的
        // controllerchange 重载，确保发版后用户秒级看到新版本，
        // 而不是停留在旧预缓存 shell 直到手动刷新/重开）
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // 运行时缓存 API 请求
        runtimeCaching: [
          {
            urlPattern: /\/api\/catalog/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'api-catalog',
              expiration: {
                maxAgeSeconds: 300, // 5 分钟
                maxEntries: 10,
              },
            },
          },
          {
            urlPattern: /\/api\/guides/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'api-guides',
              expiration: {
                maxAgeSeconds: 600, // 10 分钟
                maxEntries: 20,
              },
            },
          },
          {
            urlPattern: /\/api\/stats/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'api-stats',
              expiration: {
                maxAgeSeconds: 60, // 1 分钟
                maxEntries: 5,
              },
            },
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    // 开发环境下将 /api 与 /download 代理到后端，避免跨域问题
    proxy: {
      '/api': {
        target: 'http://localhost:8787',
        changeOrigin: true,
      },
      '/download': {
        target: 'http://localhost:8787',
        changeOrigin: true,
      },
    },
  },
  }
})
