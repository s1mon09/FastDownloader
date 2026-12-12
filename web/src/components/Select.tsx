import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';

export type SelectOptionTone = 'accent' | 'success' | 'muted';

export interface SelectOption {
  value: string;
  label: string;
  /** 右侧次要信息，如发布日期；等宽数字，窄屏自动隐藏 */
  note?: string;
  /** 紧随标签的小徽标，如「最新」「下载过」 */
  badge?: string;
  badgeTone?: SelectOptionTone;
  disabled?: boolean;
}

interface SelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  /** 触发按钮的无障碍名称；也可改用 ariaLabelledBy 关联页面上的可见标题 */
  ariaLabel?: string;
  ariaLabelledBy?: string;
  /** field：表单字段（44px 高、带边框）；inline：工具条里的轻量下拉 */
  variant?: 'field' | 'inline';
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  /** 浮层最小宽度，默认 200；版本列表这类长文案可调大 */
  minPopupWidth?: number;
  /** grid：短标签（版本号）两列排布，11 个版本从 7 行缩到 6 行，少一次滚动 */
  layout?: 'list' | 'grid';
  id?: string;
}

const TYPEAHEAD_RESET_MS = 700;

/**
 * 统一下拉选择控件。
 *
 * 原生 <select> 的弹层由系统绘制：字号、行高、选中标记都无法控制，在 Windows 上
 * 会和站点其他控件明显割裂；版本列表还需要展示发布日期与「最新 / 下载过」标记，
 * 原生 option 只能塞纯文本。这里用 button + listbox 自绘，保留键盘操作与读屏语义。
 */
export default function Select({
  value,
  options,
  onChange,
  ariaLabel,
  ariaLabelledBy,
  variant = 'field',
  className = '',
  placeholder = '请选择',
  disabled = false,
  minPopupWidth = 200,
  layout = 'list',
  id,
}: SelectProps) {
  const autoId = useId();
  const triggerId = id ?? `select-${autoId}`;
  const listboxId = `${triggerId}-listbox`;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const typeaheadRef = useRef({ text: '', at: 0 });
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [position, setPosition] = useState<{
    left: number;
    width: number;
    maxHeight: number;
    top?: number;
    bottom?: number;
  } | null>(null);

  const selectedIndex = useMemo(() => options.findIndex((o) => o.value === value), [options, value]);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const enabledIndexes = useMemo(
    () => options.map((option, index) => (option.disabled ? -1 : index)).filter((index) => index >= 0),
    [options],
  );

  const reposition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const margin = 8;
    const width = Math.min(
      Math.max(rect.width, minPopupWidth),
      window.innerWidth - margin * 2,
    );
    // 靠近视口右缘时与触发按钮右对齐，而不是贴着屏幕边再越过按钮
    const preferLeft = rect.left + width + margin > window.innerWidth
      ? rect.right - width
      : rect.left;
    const left = Math.max(margin, Math.min(preferLeft, window.innerWidth - width - margin));
    const spaceBelow = window.innerHeight - rect.bottom - margin - 4;
    const spaceAbove = rect.top - margin - 4;
    // 预计高度：桌面每行约 40px + 容器内边距。只有下方连 3 行都放不下才向上翻，
    // 否则 3 项的小列表也会为了 4px 的差额跳到触发按钮上方，看起来像点错了。
    const rows = layout === 'grid' && window.innerWidth > 640
      ? Math.ceil(options.length / 2)
      : options.length;
    const wanted = Math.min(rows * 40 + 12, 336);
    const openUp = spaceBelow < Math.min(wanted, 160) && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(wanted, openUp ? spaceAbove : spaceBelow));
    setPosition(
      openUp
        ? { left, width, maxHeight, bottom: window.innerHeight - rect.top + 6 }
        : { left, width, maxHeight, top: rect.bottom + 6 },
    );
  }, [layout, minPopupWidth, options.length]);

  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    setActiveIndex(-1);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  const openList = useCallback(
    (direction: 1 | -1 = 1) => {
      if (disabled || options.length === 0) return;
      setOpen(true);
      const base = selectedIndex >= 0 ? selectedIndex : (direction === 1 ? enabledIndexes[0] : enabledIndexes.at(-1));
      setActiveIndex(base ?? -1);
    },
    [disabled, enabledIndexes, options.length, selectedIndex],
  );

  const commit = useCallback(
    (index: number) => {
      const option = options[index];
      if (!option || option.disabled) return;
      onChange(option.value);
      close();
    },
    [close, onChange, options],
  );

  const moveActive = useCallback(
    (step: 1 | -1) => {
      if (enabledIndexes.length === 0) return;
      const current = enabledIndexes.indexOf(activeIndex);
      const next = current === -1
        ? (step === 1 ? 0 : enabledIndexes.length - 1)
        : (current + step + enabledIndexes.length) % enabledIndexes.length;
      setActiveIndex(enabledIndexes[next]);
    },
    [activeIndex, enabledIndexes],
  );

  // 打开后先量一次位置；滚动、缩放时跟随，避免浮层与触发按钮脱节
  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    reposition();
    const handler = () => reposition();
    window.addEventListener('resize', handler);
    window.addEventListener('scroll', handler, true);
    return () => {
      window.removeEventListener('resize', handler);
      window.removeEventListener('scroll', handler, true);
    };
  }, [open, reposition]);

  // 打开时把当前项滚进可视区（长版本列表默认停在已选项附近，而不是顶部）
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const popup = popupRef.current;
    const node = popup?.querySelector<HTMLElement>(`[data-option-index="${activeIndex}"]`);
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'nearest' });
    }
  }, [open, activeIndex]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (wrapperRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      close(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [close, open]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openList(event.key === 'ArrowUp' ? -1 : 1);
      }
      return;
    }
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        moveActive(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        moveActive(-1);
        break;
      case 'Home':
        event.preventDefault();
        if (enabledIndexes.length) setActiveIndex(enabledIndexes[0]);
        break;
      case 'End':
        event.preventDefault();
        if (enabledIndexes.length) setActiveIndex(enabledIndexes.at(-1)!);
        break;
      case 'Enter':
        event.preventDefault();
        if (activeIndex >= 0) commit(activeIndex);
        break;
      case 'Escape':
        event.preventDefault();
        // 弹窗本身也用 Esc 关闭：先关下拉，别把整个弹窗一起带走
        event.stopPropagation();
        close();
        break;
      case 'Tab':
        close(false);
        break;
      default: {
        // 首字母跳转：版本号、系统名这类短列表比逐条按方向键快得多
        if (event.key.length !== 1 || event.metaKey || event.ctrlKey || event.altKey) break;
        const now = Date.now();
        const buffer = now - typeaheadRef.current.at > TYPEAHEAD_RESET_MS
          ? event.key
          : typeaheadRef.current.text + event.key;
        typeaheadRef.current = { text: buffer, at: now };
        const needle = buffer.toLowerCase();
        const index = options.findIndex(
          // 版本号标签常带 v 前缀，用户一般直接敲数字：两种写法都算命中
          (option) => !option.disabled
            && (option.label.toLowerCase().startsWith(needle)
              || option.label.toLowerCase().replace(/^v/, '').startsWith(needle)),
        );
        if (index >= 0) setActiveIndex(index);
      }
    }
  };

  const popup = open && position && typeof document !== 'undefined'
    ? createPortal(
        <div
          ref={popupRef}
          className={`ui-select-popup${layout === 'grid' ? ' is-grid' : ''}`}
          role="listbox"
          id={listboxId}
          aria-labelledby={ariaLabelledBy}
          aria-label={ariaLabel}
          style={{
            left: position.left,
            width: position.width,
            maxHeight: position.maxHeight,
            ...(position.top !== undefined ? { top: position.top } : { bottom: position.bottom }),
          }}
        >
          {options.map((option, index) => {
            const isSelected = option.value === value;
            return (
              <div
                key={option.value || `option-${index}`}
                id={`${triggerId}-option-${index}`}
                role="option"
                aria-selected={isSelected}
                aria-disabled={option.disabled || undefined}
                data-option-index={index}
                data-active={index === activeIndex || undefined}
                className="ui-select-option"
                // 阻止默认按下行为：焦点留在触发按钮上，读屏与键盘状态不会跳走
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => !option.disabled && setActiveIndex(index)}
                onClick={() => commit(index)}
              >
                <span className="ui-select-option-main">
                  <span className="ui-select-option-label">{option.label}</span>
                  {option.badge && (
                    <span className={`ui-select-badge tone-${option.badgeTone ?? 'accent'}`}>{option.badge}</span>
                  )}
                </span>
                <span className="ui-select-option-note">{option.note}</span>
                <span className="ui-select-check" aria-hidden="true">
                  {isSelected ? '\u2713' : ''}
                </span>
              </div>
            );
          })}
        </div>,
        document.body,
      )
    : null;

  return (
    <div className={`ui-select variant-${variant}${className ? ` ${className}` : ''}`} ref={wrapperRef}>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={open && activeIndex >= 0 ? `${triggerId}-option-${activeIndex}` : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        className="ui-select-trigger"
        disabled={disabled}
        onClick={() => (open ? close() : openList())}
        onKeyDown={handleKeyDown}
      >
        <span className="ui-select-value">
          <span className={`ui-select-label${selected ? '' : ' is-placeholder'}`}>
            {selected?.label ?? placeholder}
          </span>
          {selected?.badge && (
            <span className={`ui-select-badge tone-${selected.badgeTone ?? 'accent'}`}>{selected.badge}</span>
          )}
          {selected?.note && <span className="ui-select-note">{selected.note}</span>}
        </span>
        <svg
          className="ui-select-chevron"
          viewBox="0 0 12 12"
          width="12"
          height="12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m2.5 4.5 3.5 3.5 3.5-3.5" />
        </svg>
      </button>
      {popup}
    </div>
  );
}
