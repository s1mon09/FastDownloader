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
// autoUpdate 模式：新 SW 自动 skipWaiting + clientsClaim 接管
// onNeedRefresh 回调在新 SW 就绪时触发，自动刷新加载最新资源
// 避免用户看到旧的预缓存资源
registerSW({
  onNeedRefresh() {
    window.location.reload();
  },
  onOfflineReady() {
    // SW 已就绪
  },
});
