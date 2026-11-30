import { useState } from 'react';
import CopyButton from '../CopyButton';
import {
  base64ToText,
  decodeUrlComponent,
  encodeUrlComponent,
  hexToText,
  textToBase64,
  textToHex,
} from '../../tools/encoding';

type Action = 'base64-encode' | 'base64-decode' | 'url-encode' | 'url-decode' | 'hex-encode' | 'hex-decode';

const ACTIONS: Array<{ id: Action; label: string }> = [
  { id: 'base64-encode', label: 'Base64 编码' },
  { id: 'base64-decode', label: 'Base64 解码' },
  { id: 'url-encode', label: 'URL 编码' },
  { id: 'url-decode', label: 'URL 解码' },
  { id: 'hex-encode', label: 'Hex 编码' },
  { id: 'hex-decode', label: 'Hex 解码' },
];

/** Base64 / URL / Hex 编解码（UTF-8 安全） */
export default function EncodingPanel() {
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState<Action | null>(null);

  const run = (action: Action) => {
    setLastAction(action);
    setError(null);
    try {
      const handlers: Record<Action, () => string> = {
        'base64-encode': () => textToBase64(input),
        'base64-decode': () => base64ToText(input),
        'url-encode': () => encodeUrlComponent(input),
        'url-decode': () => decodeUrlComponent(input),
        'hex-encode': () => textToHex(input),
        'hex-decode': () => hexToText(input),
      };
      setOutput(handlers[action]());
    } catch (err) {
      setOutput('');
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="tool-panel">
      <label className="tool-label" htmlFor="encoding-input">
        输入内容（按 UTF-8 处理，支持中文）
      </label>
      <textarea
        id="encoding-input"
        className="tool-textarea"
        rows={7}
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder="输入文本或需要解码的字符串…"
      />

      <div className="tool-actions tool-actions-wrap">
        {ACTIONS.map((action) => (
          <button
            key={action.id}
            type="button"
            className={`btn${lastAction === action.id ? ' btn-primary' : ''}`}
            onClick={() => run(action.id)}
            disabled={!input}
          >
            {action.label}
          </button>
        ))}
      </div>

      {error && <p className="tool-error" role="alert">{error}</p>}

      <div className="tool-result-head">
        <span>结果</span>
        {output && <CopyButton text={output} />}
      </div>
      <textarea className="tool-textarea" rows={7} value={output} readOnly placeholder="结果会显示在这里" />

      <div className="tool-actions">
        <button
          type="button"
          className="btn"
          disabled={!output}
          onClick={() => {
            setInput(output);
            setOutput('');
            setError(null);
            setLastAction(null);
          }}
        >
          结果转为输入
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setInput('');
            setOutput('');
            setError(null);
            setLastAction(null);
          }}
        >
          清空
        </button>
      </div>
    </div>
  );
}
