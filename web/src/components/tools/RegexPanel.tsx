import { useMemo, useState } from 'react';
import CopyButton from '../CopyButton';
import { testRegex } from '../../tools/dev';

const FLAGS = [
  { id: 'i', label: '忽略大小写' },
  { id: 'm', label: '多行模式' },
  { id: 's', label: '点号匹配换行' },
  { id: 'u', label: 'Unicode' },
] as const;

const MAX_HIGHLIGHT = 500;

/** 正则表达式在线测试与高亮 */
export default function RegexPanel() {
  const [pattern, setPattern] = useState('');
  const [text, setText] = useState('');
  const [flags, setFlags] = useState<string[]>(['i']);

  const result = useMemo(() => {
    if (!pattern) return { matches: [], error: null as string | null };
    try {
      return { matches: testRegex(pattern, flags.join(''), text), error: null as string | null };
    } catch (err) {
      return { matches: [], error: err instanceof Error ? err.message : String(err) };
    }
  }, [pattern, flags, text]);

  const highlighted = useMemo(() => {
    if (!text || result.matches.length === 0) return [{ text, mark: false }];
    const segments: Array<{ text: string; mark: boolean }> = [];
    let cursor = 0;
    for (const match of result.matches.slice(0, MAX_HIGHLIGHT)) {
      if (match.index > cursor) segments.push({ text: text.slice(cursor, match.index), mark: false });
      if (match.value) segments.push({ text: match.value, mark: true });
      cursor = Math.max(cursor, match.index + match.value.length);
    }
    if (cursor < text.length) segments.push({ text: text.slice(cursor), mark: false });
    return segments;
  }, [text, result.matches]);

  const toggleFlag = (flag: string) => {
    setFlags((current) =>
      current.includes(flag) ? current.filter((item) => item !== flag) : [...current, flag],
    );
  };

  return (
    <div className="tool-panel">
      <label className="tool-label" htmlFor="regex-pattern">正则表达式</label>
      <input
        id="regex-pattern"
        className="tool-input tool-textarea-mono"
        value={pattern}
        onChange={(event) => setPattern(event.target.value)}
        placeholder="例如 \\b[a-z]+@[a-z]+\\.com\\b"
        spellCheck={false}
      />

      <div className="tool-checks tool-checks-inline">
        {FLAGS.map((flag) => (
          <label className="tool-check" key={flag.id}>
            <input
              type="checkbox"
              checked={flags.includes(flag.id)}
              onChange={() => toggleFlag(flag.id)}
            />
            <span>{flag.id} · {flag.label}</span>
          </label>
        ))}
        <span className="tool-note">全局匹配 g 已自动启用</span>
      </div>

      <label className="tool-label" htmlFor="regex-text">测试文本</label>
      <textarea
        id="regex-text"
        className="tool-textarea tool-textarea-mono"
        rows={8}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="粘贴需要匹配的文本…"
        spellCheck={false}
      />

      {result.error && <p className="tool-error" role="alert">{result.error}</p>}

      {pattern && !result.error && (
        <>
          <div className="tool-result-head">
            <span>匹配到 {result.matches.length} 处</span>
            {result.matches.length > 0 && (
              <CopyButton text={result.matches.map((match) => match.value).join('\n')} label="复制全部匹配" />
            )}
          </div>
          <pre className="tool-regex-preview">
            {highlighted.map((segment, index) =>
              segment.mark ? (
                <mark key={index}>{segment.text}</mark>
              ) : (
                <span key={index}>{segment.text}</span>
              ),
            )}
          </pre>

          {result.matches.length > 0 && (
            <ul className="tool-match-list">
              {result.matches.slice(0, 200).map((match, index) => (
                <li key={`${match.index}-${index}`}>
                  <span className="tool-match-index">#{index + 1} @{match.index}</span>
                  <code>{match.value || '(空匹配)'}</code>
                  {match.groups.length > 0 && (
                    <span className="tool-match-groups">分组：{match.groups.join(' | ') || '(空)'}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {result.matches.length > 200 && (
            <p className="tool-note">仅展示前 200 条匹配。</p>
          )}
        </>
      )}
    </div>
  );
}
