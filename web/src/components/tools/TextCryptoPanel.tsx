import { useState } from 'react';
import CopyButton from '../CopyButton';
import { decryptText, encryptText } from '../../tools/crypto';

type Mode = 'encrypt' | 'decrypt';

/** AES-256-GCM 文本加解密（密码经 PBKDF2 派生，密文可跨设备粘贴） */
export default function TextCryptoPanel() {
  const [mode, setMode] = useState<Mode>('encrypt');
  const [input, setInput] = useState('');
  const [password, setPassword] = useState('');
  const [output, setOutput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result =
        mode === 'encrypt' ? await encryptText(input, password) : await decryptText(input, password);
      setOutput(result);
    } catch (err) {
      setOutput('');
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const swap = () => {
    setInput(output);
    setOutput('');
    setError(null);
    setMode((value) => (value === 'encrypt' ? 'decrypt' : 'encrypt'));
  };

  return (
    <div className="tool-panel">
      <div className="tool-mode" role="group" aria-label="加解密模式">
        <button
          type="button"
          className={`tool-mode-btn${mode === 'encrypt' ? ' active' : ''}`}
          onClick={() => setMode('encrypt')}
        >
          加密
        </button>
        <button
          type="button"
          className={`tool-mode-btn${mode === 'decrypt' ? ' active' : ''}`}
          onClick={() => setMode('decrypt')}
        >
          解密
        </button>
      </div>

      <label className="tool-label" htmlFor="crypto-input">
        {mode === 'encrypt' ? '明文内容' : '待解密的密文（Base64）'}
      </label>
      <textarea
        id="crypto-input"
        className="tool-textarea"
        rows={7}
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder={mode === 'encrypt' ? '输入需要加密的文本…' : '粘贴本站工具生成的密文…'}
      />

      <label className="tool-label" htmlFor="crypto-password">
        密码
      </label>
      <input
        id="crypto-password"
        className="tool-input"
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder="请设置或输入解密密码"
        autoComplete="off"
      />

      <div className="tool-actions">
        <button type="button" className="btn btn-primary" onClick={run} disabled={busy || !input || !password}>
          {busy ? '处理中…' : mode === 'encrypt' ? '加密文本' : '解密文本'}
        </button>
        <button type="button" className="btn" onClick={swap} disabled={!output}>
          结果转入输入
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setInput('');
            setOutput('');
            setError(null);
          }}
        >
          清空
        </button>
      </div>

      {error && <p className="tool-error" role="alert">{error}</p>}

      {output && (
        <>
          <div className="tool-result-head">
            <span>结果</span>
            <CopyButton text={output} />
          </div>
          <textarea className="tool-textarea" rows={7} value={output} readOnly />
        </>
      )}

      <p className="tool-note">
        使用 AES-256-GCM 与 PBKDF2（SHA-256，21 万次迭代）在本地浏览器加解密，内容不会上传。
        密码丢失后无法恢复，请自行妥善保存。
      </p>
    </div>
  );
}
