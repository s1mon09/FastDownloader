import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// 将 VITE_API_BASE 的源注入 index.html 的 CSP connect-src。
// 生产环境的 connect-src 已放行 https:（见 index.html，覆盖各镜像站与目录中任意下载源），
// 此处主要是为了本地开发：接口在 http://localhost:8787（http，不在 https: 白名单内），
// 不注入就会被 CSP 拦截。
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
    cspConnectSrc([apiOrigin]),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.svg'],
        manifest: {
          name: '镜像下载加速平台',
          short_name: 'MIRROR_STATION',
          id: '/',
          description: '汇集主流编程语言、浏览器、编辑器与开发工具的国内加速镜像下载',
        theme_color: '#f5f7fb',
        background_color: '#f5f7fb',
          display: 'standalone',
          display_override: ['window-controls-overlay', 'standalone', 'minimal-ui'],
          orientation: 'any',
          categories: ['development', 'utilities'],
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
        // 只预缓存应用自身资源。二维码解码包（130KB）只有打开二维码工具才会用到，
        // 放进预缓存等于让每次访问都多下一份；它由下方 lazy-chunks 运行时缓存兜底。
        // 文件解密 Worker 仍保留预缓存：它是工具箱默认工具，且 Worker 脚本的请求
        // 不一定经过 Service Worker，靠运行时缓存无法保证离线可用。
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        // 软件图标已有 software-icons 的 CacheFirst 运行时缓存，且只有可见卡片会用到，
        // 一次全部预缓存没有意义。
        globIgnores: ['**/jsQR-*.js', '**/software-icons/**'],
        // 新版本 SW 立即激活并接管所有已打开页面（配合 main.tsx 的
        // controllerchange 重载，确保发版后用户秒级看到新版本，
        // 而不是停留在旧预缓存 shell 直到手动刷新/重开）
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // 运行时缓存 API 请求
        runtimeCaching: [
          {
            // home 为首屏聚合接口（目录 + 统计 + 排行），status-summary 供同步告警条使用；
            // 两者都是首页渲染必需数据，离线时缺了会只剩空壳页面。
            urlPattern: /\/api\/(home|catalog|status-summary|mirror-test|mirror-health)/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'offline-data-pack',
              networkTimeoutSeconds: 4,
              expiration: {
                maxAgeSeconds: 86400, // 24 小时
                maxEntries: 40,
              },
            },
          },
          {
            urlPattern: /\/feed\.(json|xml)$/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'offline-update-feed',
              networkTimeoutSeconds: 4,
              expiration: {
                maxAgeSeconds: 86400,
                maxEntries: 4,
              },
            },
          },
          {
            urlPattern: /\/software-icons\/.*\.svg$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'software-icons',
              expiration: {
                maxAgeSeconds: 31536000, // 品牌图标基本不变，长期缓存
                maxEntries: 140,
              },
            },
          },
          {
            // 按需加载的路由/工具 chunk：首次访问后长期缓存，保证离线可用
            urlPattern: /\/assets\/.*\.js$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'lazy-chunks',
              expiration: {
                maxAgeSeconds: 2592000, // 30 天（文件名带内容哈希）
                maxEntries: 40,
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
    // 开发环境下将 /api 与 /download 代理到后端，避免跨域问题。
    // VITE_PROXY_TARGET 可以指向线上 API（如 https://api.kodao.site），
    // 这样不改任何代码就能在本地对真实数据调 UI。
    proxy: {
      '/api': {
        target: env.VITE_PROXY_TARGET || 'http://localhost:8787',
        changeOrigin: true,
      },
      '^/download(?:/|$)': {
        target: env.VITE_PROXY_TARGET || 'http://localhost:8787',
        changeOrigin: true,
      },
    },
  },
  }
})
