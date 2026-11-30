import { useState } from 'react';
import { diffLines, diffStats, type DiffLine } from '../../tools/diff';

const MAX_RENDER_LINES = 600;

const PREFIX: Record<DiffLine['type'], string> = { same: ' ', add: '+', del: '-' };

/** 按行文本对比，显示新增 / 删除 / 未变化 */
export default function DiffPanel() {
  const [left, setLeft] = useState('');
  const [right, setRight] = useState('');
  const [lines, setLines] = useState<DiffLine[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const compare = () => {
    setError(null);
    try {
      setLines(diffLines(left, right));
    } catch (err) {
      setLines(null);
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const stats = lines ? diffStats(lines) : null;
  const visible = lines?.slice(0, MAX_RENDER_LINES) ?? [];

  return (
    <div className="tool-panel">
      <div className="tool-output-grid">
        <div>
          <label className="tool-label" htmlFor="diff-left">原文本</label>
          <textarea
            id="diff-left"
            className="tool-textarea tool-textarea-mono"
            rows={9}
            value={left}
            onChange={(event) => setLeft(event.target.value)}
            placeholder="每行一条，粘贴旧版本内容…"
            spellCheck={false}
          />
        </div>
        <div>
          <label className="tool-label" htmlFor="diff-right">新文本</label>
          <textarea
            id="diff-right"
            className="tool-textarea tool-textarea-mono"
            rows={9}
            value={right}
            onChange={(event) => setRight(event.target.value)}
            placeholder="每行一条，粘贴新版本内容…"
            spellCheck={false}
          />
        </div>
      </div>

      <div className="tool-actions">
        <button type="button" className="btn btn-primary" onClick={compare} disabled={!left && !right}>
          开始对比
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setLeft('');
            setRight('');
            setLines(null);
            setError(null);
          }}
        >
          清空
        </button>
      </div>

      {error && <p className="tool-error" role="alert">{error}</p>}

      {stats && (
        <>
          <p className="tool-note">
            新增 {stats.added} 行 · 删除 {stats.removed} 行 · 未变化 {stats.unchanged} 行
          </p>
          <pre className="tool-diff">
            {visible.map((line, index) => (
              <span key={index} className={`tool-diff-line ${line.type}`}>
                <b>{PREFIX[line.type]}</b> {line.text || '\u00a0'}
                {'\n'}
              </span>
            ))}
          </pre>
          {lines && lines.length > MAX_RENDER_LINES && (
            <p className="tool-note">结果较长，仅展示前 {MAX_RENDER_LINES} 行。</p>
          )}
        </>
      )}
    </div>
  );
}
