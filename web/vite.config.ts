import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.svg'],
      manifest: {
        name: '镜像下载加速平台',
        short_name: 'MIRROR_STATION',
        description: '汇集主流编程语言、浏览器、编辑器与开发工具的国内加速镜像下载与换源指南',
        theme_color: '#131a25',
        background_color: '#131a25',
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
})
