import { useState } from 'react';
import { decryptBytes, encryptBytes } from '../../tools/crypto';
import { downloadBlob, fileBaseName, formatBytes, readFileBuffer } from '../../tools/file';

type Mode = 'encrypt' | 'decrypt';

/** 本地文件 AES-256-GCM 加解密，密文扩展名为 .fdenc */
export default function FileCryptoPanel() {
  const [mode, setMode] = useState<Mode>('encrypt');
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string } | null>(null);

  const clearResult = () => setResult(null);

  const run = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    clearResult();
    try {
      const buffer = await readFileBuffer(file);
      const { base } = fileBaseName(file.name);
      if (mode === 'encrypt') {
        const encrypted = await encryptBytes(new Uint8Array(buffer), password);
        setResult({
          blob: new Blob([new Uint8Array(encrypted)], { type: 'application/octet-stream' }),
          name: `${base}.fdenc`,
        });
      } else {
        const decrypted = await decryptBytes(new Uint8Array(buffer), password);
        const targetName = file.name.toLowerCase().endsWith('.fdenc') ? base : `${base}.decrypted`;
        setResult({
          blob: new Blob([new Uint8Array(decrypted)], { type: 'application/octet-stream' }),
          name: targetName,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tool-panel">
      <div className="tool-mode" role="group" aria-label="文件加解密模式">
        <button type="button" className={`tool-mode-btn${mode === 'encrypt' ? ' active' : ''}`} onClick={() => setMode('encrypt')}>
          加密文件
        </button>
        <button type="button" className={`tool-mode-btn${mode === 'decrypt' ? ' active' : ''}`} onClick={() => setMode('decrypt')}>
          解密文件
        </button>
      </div>

      <label className="tool-label" htmlFor="file-crypto-input">
        {mode === 'encrypt' ? '选择要加密的文件' : '选择本站加密的 .fdenc 文件'}
      </label>
      <input
        id="file-crypto-input"
        className="tool-input"
        type="file"
        accept={mode === 'decrypt' ? '.fdenc' : undefined}
        disabled={busy}
        onChange={(event) => {
          setFile(event.target.files?.[0] ?? null);
          clearResult();
        }}
      />
      {file && <p className="tool-note">{file.name} · {formatBytes(file.size)}</p>}

      <label className="tool-label" htmlFor="file-crypto-password">密码</label>
      <input
        id="file-crypto-password"
        className="tool-input"
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder="请设置或输入文件密码"
        autoComplete="off"
      />

      <div className="tool-actions">
        <button type="button" className="btn btn-primary" onClick={run} disabled={busy || !file || !password}>
          {busy ? '处理中…' : mode === 'encrypt' ? '加密并准备下载' : '解密并准备下载'}
        </button>
        {result && (
          <button type="button" className="btn" onClick={() => downloadBlob(result.blob, result.name)}>
            下载 {result.name}
          </button>
        )}
      </div>

      {error && <p className="tool-error" role="alert">{error}</p>}

      {result && (
        <p className="tool-note">
          已完成，输出约 {formatBytes(result.blob.size)}。文件只在本地处理，不会上传服务器。
        </p>
      )}

      <p className="tool-note">
        采用 AES-256-GCM 认证加密（PBKDF2 派生密钥），密码错误或文件被篡改会直接解密失败。
        密码一旦丢失无法找回。
      </p>
    </div>
  );
}
