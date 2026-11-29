import { Suspense, lazy } from 'react';
import { Routes, Route, Link } from 'react-router-dom';
import Layout from './components/Layout';
import HomePage from './pages/HomePage';

/* 路由级懒加载：减小首屏 bundle 体积 */
const SoftwareDetailPage = lazy(() => import('./pages/SoftwareDetailPage'));
const CategoryPage = lazy(() => import('./pages/CategoryPage'));
const GithubPage = lazy(() => import('./pages/GithubPage'));
const MirrorStatusPage = lazy(() => import('./pages/MirrorStatusPage'));
const UpdatesPage = lazy(() => import('./pages/UpdatesPage'));
const DownloadHistoryPage = lazy(() => import('./pages/DownloadHistoryPage'));
const PrivacyCheckPage = lazy(() => import('./pages/PrivacyCheckPage'));

/** 懒加载回退：紧凑型骨架屏 */
function PageSkeleton() {
  return (
    <div className="page-head">
      <div className="page-eyebrow">LOADING...</div>
      <h1 className="page-title">
        加载中<span className="accent">...</span>
        <span className="cursor" aria-hidden="true" />
      </h1>
    </div>
  );
}

/** 404 页面 */
function NotFound() {
  return (
    <div className="state">
      <div className="empty-mark">[404]</div>
      <h3>页面不存在</h3>
      <p>您访问的页面不存在或已被移除。</p>
      <Link to="/" className="btn btn-cyan" style={{ marginTop: 18 }}>
        <span className="arrow">{'>'}</span> 返回首页
      </Link>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        <Route
          path="/software/:id"
          element={
            <Suspense fallback={<PageSkeleton />}>
              <SoftwareDetailPage />
            </Suspense>
          }
        />
        <Route
          path="/category/:key"
          element={
            <Suspense fallback={<PageSkeleton />}>
              <CategoryPage />
            </Suspense>
          }
        />
        <Route
          path="/updates"
          element={
            <Suspense fallback={<PageSkeleton />}>
              <UpdatesPage />
            </Suspense>
          }
        />
        <Route
          path="/downloads"
          element={
            <Suspense fallback={<PageSkeleton />}>
              <DownloadHistoryPage />
            </Suspense>
          }
        />
        <Route
          path="/github"
          element={
            <Suspense fallback={<PageSkeleton />}>
              <GithubPage />
            </Suspense>
          }
        />
        <Route
          path="/status"
          element={
            <Suspense fallback={<PageSkeleton />}>
              <MirrorStatusPage />
            </Suspense>
          }
        />
        <Route
          path="/privacy-check"
          element={
            <Suspense fallback={<PageSkeleton />}>
              <PrivacyCheckPage />
            </Suspense>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
