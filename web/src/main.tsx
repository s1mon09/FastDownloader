import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
// 必须在 React 首次渲染前导入：读取预渲染注入的详情页数据（render 会清空 #root 内静态正文）
import './prerender';
import { initRum } from './rum';
import { initInstallPrompt } from './pwa-install';
import './styles.css';

// 尽早捕获 PWA 安装事件（beforeinstallprompt 每次加载只触发一次，
// 需在 React 挂载前注册监听，否则可能错过导致安装入口不出现）
initInstallPrompt();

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
//
// registerType: 'autoUpdate' 已由 vite-plugin-pwa 负责「检测更新 → skipWaiting 激活 →
// 接管页面 → 刷新」的完整流程。此前额外挂载的 onNeedRefresh 重载与 controllerchange
// 重载属于重复路径：在页面加载过程中触发 window.location.reload() 会中断正在进行的
// 文档导航，导致控制台出现 net::ERR_ABORTED（针对当前页面 URL）。
// 这里只做注册，把更新时机交还给插件，避免重复刷新。
registerSW();

// 启动前端 RUM：采集 Core Web Vitals 并在页面隐藏时匿名上报（仅生产构建生效）
initRum();
