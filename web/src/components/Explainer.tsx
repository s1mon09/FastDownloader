/**
 * 知情权说明组件
 *
 * 用于在每个区块/操作前向用户解释：
 * - 这是什么（what）
 * - 为什么这么做（why）
 * - 怎么操作（how）
 * - 影响范围/注意事项（impact）
 *
 * 通过统一的视觉语言（左侧色条 + 图标 + 标题 + 正文）让用户一眼明白操作含义。
 */

import type { ReactNode } from 'react';

type Variant = 'info' | 'warn' | 'danger';

const ICON_MAP: Record<Variant, string> = {
  info: 'i',
  warn: '!',
  danger: '!',
};

export interface ExplainerProps {
  /** 主题色：info 蓝 / warn 黄 / danger 粉 */
  variant?: Variant;
  /** 标题（粗体，主旨） */
  title?: ReactNode;
  /** 正文说明，支持 <b> 加亮关键词 */
  children: ReactNode;
  /** 自定义图标字符（默认按 variant） */
  icon?: string;
  /** 是否去除底部 margin（用于紧贴下方内容） */
  noMargin?: boolean;
}

export default function Explainer({
  variant = 'info',
  title,
  children,
  icon,
  noMargin = false,
}: ExplainerProps) {
  const cls = `info-banner ${variant === 'info' ? '' : variant}${noMargin ? ' no-margin' : ''}`;
  return (
    <div className={cls}>
      <span className="info-banner-icon" aria-hidden="true">
        {icon ?? ICON_MAP[variant]}
      </span>
      <div className="info-banner-body">
        {title && <span className="info-banner-title">{title}</span>}
        <span className="info-banner-text">{children}</span>
      </div>
    </div>
  );
}

/** 步骤指引条 — 在区块顶部显示完整操作流：1→2→3→4 */
export function StepsStrip({
  steps,
}: {
  steps: { n: number; label: ReactNode }[];
}) {
  return (
    <div className="steps-strip" role="navigation" aria-label="操作步骤">
      {steps.map((s, i) => (
        <span key={i} className="step-item">
          <span className="step-num">{s.n}</span>
          <span>{s.label}</span>
          {i < steps.length - 1 && (
            <span className="step-arrow" aria-hidden="true">
              {'\u2192'}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

/** 区块小标题说明 — 紧贴 section-title 下方，解释该区块用途 */
export function SectionExplainer({ children }: { children: ReactNode }) {
  return <div className="section-explainer">{children}</div>;
}

/** 单条命令解释 — 显示在 cmd-block 下方 */
export function CmdExplain({ children }: { children: ReactNode }) {
  return <div className="cmd-explain">{children}</div>;
}
