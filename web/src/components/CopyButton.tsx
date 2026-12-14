import { useState, useCallback, useRef, useEffect } from 'react';

/**
 * 复制按钮组件
 *
 * 点击后将指定文本写入剪贴板，并短暂显示"已复制"反馈。
 * 在不支持 Clipboard API 的环境下回退到 execCommand。
 *
 * 改进：
 * - 成功后有勾选动画
 * - 全局 toast 提示
 * - 支持多行文本
 */
interface CopyButtonProps {
  /** 需要复制的文本内容 */
  text: string;
  /** 按钮文字（默认"复制"） */
  label?: string;
  /** 额外类名 */
  className?: string;
  /** 复制成功后显示的文字（默认"已复制"） */
  copiedLabel?: string;
  /** 是否显示 toast（默认 true） */
  showToast?: boolean;
}

/** 全局 toast 管理器：同一时间只显示一个 toast */
let toastEl: HTMLDivElement | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let toastRemoveTimer: ReturnType<typeof setTimeout> | null = null;

function showToast(message: string) {
  if (toastTimer) clearTimeout(toastTimer);
  if (toastRemoveTimer) clearTimeout(toastRemoveTimer);
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'copy-toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = message;
  // 先让浏览器以隐藏态完成一次布局，再加 show，滑入过渡才会真正播放
  if (!toastEl.classList.contains('show')) {
    void toastEl.offsetWidth;
    toastEl.classList.add('show');
  }
  toastTimer = setTimeout(() => {
    if (toastEl) toastEl.classList.remove('show');
    // 隐藏动画完成后从 DOM 移除，避免常驻
    toastRemoveTimer = setTimeout(() => {
      if (toastEl) {
        toastEl.remove();
        toastEl = null;
      }
    }, 300);
  }, 2000);
}

export default function CopyButton({
  text,
  label = '复制',
  className = '',
  copiedLabel = '已复制',
  showToast: enableToast = true,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const handleCopy = useCallback(async () => {
    const showCopied = () => {
      setCopied(true);
      if (enableToast) showToast(`已复制到剪贴板`);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
    };

    // 优先使用 Clipboard API
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        showCopied();
        return;
      }
    } catch {
      /* 回退到下方 execCommand 方案 */
    }

    // 回退方案：临时 textarea + execCommand
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (ok) {
        showCopied();
      } else {
        if (enableToast) showToast('复制失败，请手动复制');
      }
    } catch {
      if (enableToast) showToast('复制失败，请手动复制');
    }
  }, [text, enableToast]);

  return (
    <button
      type="button"
      className={`copy-btn ${copied ? 'copied' : ''} ${className}`}
      onClick={handleCopy}
      title={copied ? copiedLabel : label}
      aria-label={copied ? copiedLabel : label}
    >
      <span className="ic" aria-hidden="true">{copied ? '\u2713' : '\u2398'}</span>
      {copied ? copiedLabel : label}
    </button>
  );
}
