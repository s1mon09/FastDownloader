import { Component } from 'react';
import type { ReactNode, ErrorInfo } from 'react';

/**
 * 错误边界组件
 *
 * 捕获子组件树中的 JavaScript 错误，显示降级 UI 而非白屏。
 * 支持一键重置回到首页。
 */
interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export default class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[ErrorBoundary]', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="app-shell">
          <main className="main">
            <div className="container">
              <div className="state error" role="alert" style={{ marginTop: 60 }}>
                <div className="empty-mark">[ERR]</div>
                <h3>应用发生错误</h3>
                <p style={{ maxWidth: 520 }}>
                  {this.state.error?.message || '未知错误'}
                </p>
                <p style={{ color: 'var(--text-faint)', fontSize: 'var(--fs-sm)', marginTop: 8 }}>
                  请尝试刷新页面或清除浏览器缓存后重试。
                </p>
                <button
                  className="btn btn-cyan"
                  style={{ marginTop: 18 }}
                  onClick={this.handleReset}
                >
                  <span className="arrow">{'>'}</span> 返回首页
                </button>
              </div>
            </div>
          </main>
        </div>
      );
    }

    return this.props.children;
  }
}
