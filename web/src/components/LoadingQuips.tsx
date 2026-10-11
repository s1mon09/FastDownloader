import { useEffect, useState } from 'react';

/**
 * 加载中的随机吐槽文案 — 纯装饰彩蛋，给等待过程一点「人味」。
 * 抖机灵但不吵闹：每 1.6s 轮换一条，对读屏软件隐藏（aria-hidden），不干扰无障碍。
 */
const LOADING_QUIPS = [
  '正在向镜像站发起握手…',
  '正在和 CDN 边缘节点打招呼…',
  '正在计算最短的下载路径…',
  '正在把 0 和 1 排好队…',
  '正在给你的网速做个体检…',
  '正在绕过拥堵的国际出口…',
  '正在从缓存里翻找…',
  '正在等待一条空闲的连接…',
  '正在和服务器确认过眼神…',
  '马上就好，比直连官方源快多了…',
];

export default function LoadingQuips({ className = '' }: { className?: string }) {
  // 首帧随机起一条，随后按顺序轮换（避免一开始就固定为第一条）
  const [index, setIndex] = useState(() => Math.floor(Math.random() * LOADING_QUIPS.length));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setIndex((n) => (n + 1) % LOADING_QUIPS.length);
    }, 1600);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <p className={`loading-quips ${className}`.trim()} aria-hidden="true">
      <span className="lq-prompt">$</span>
      <span className="lq-text">{LOADING_QUIPS[index]}</span>
      <span className="lq-cursor" />
    </p>
  );
}