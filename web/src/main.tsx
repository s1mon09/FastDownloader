import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import './styles.css';

// 挂载 React 应用，启用 BrowserRouter 以支持客户端路由
// ErrorBoundary 捕获子组件树错误，防止白屏
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </BrowserRouter>
  </StrictMode>,
);

// 注册 PWA Service Worker
// autoUpdate + workbox(skipWaiting/clientsClaim)：新 SW 安装后立即激活并接管本页
// controllerchange 触发时重载一次，加载新版预缓存资源（防重入标志避免刷新循环）
registerSW({
  onNeedRefresh() {
    window.location.reload();
  },
  onOfflineReady() {
    // SW 已就绪
  },
});

// 新 SW 接管（controllerchange）时自动重载一次，确保当前会话立即用上新版本
let refreshingAfterTakeover = false;
navigator.serviceWorker?.addEventListener('controllerchange', () => {
  if (refreshingAfterTakeover) return;
  refreshingAfterTakeover = true;
  window.location.reload();
});
