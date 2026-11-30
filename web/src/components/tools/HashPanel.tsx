import { useState } from 'react';
import CopyButton from '../CopyButton';
import { hashBytes, hashText } from '../../tools/crypto';
import { formatBytes, readFileBuffer } from '../../tools/file';

type Algorithm = 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512';
type Mode = 'text' | 'file';

const ALGORITHMS: Algorithm[] = ['SHA-256', 'SHA-1', 'SHA-384', 'SHA-512'];
/** 浏览器需要把整个文件读入内存，超过该体积时给出提醒 */
const LARGE_FILE_BYTES = 256 * 1024 * 1024;

/** 文本 / 文件摘要计算（SHA 系列） */
export default function HashPanel() {
  const [mode, setMode] = useState<Mode>('text');
  const [algorithm, setAlgorithm] = useState<Algorithm>('SHA-256');
  const [input, setInput] = useState('');
  const [result, setResult] = useState('');
  const [fileInfo, setFileInfo] = useState<{ name: string; size: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const runText = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await hashText(algorithm, input));
    } catch (err) {
      setResult('');
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const runFile = async (file: File) => {
    setBusy(true);
    setError(null);
    setResult('');
    setFileInfo({ name: file.name, size: file.size });
    try {
      if (file.size > LARGE_FILE_BYTES) {
        throw new Error(`文件超过 ${formatBytes(LARGE_FILE_BYTES)}，浏览器内存可能不足`);
      }
      const buffer = await readFileBuffer(file);
      setResult(await hashBytes(algorithm, buffer));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tool-panel">
      <div className="tool-mode" role="group" aria-label="哈希计算对象">
        <button type="button" className={`tool-mode-btn${mode === 'text' ? ' active' : ''}`} onClick={() => setMode('text')}>
          文本
        </button>
        <button type="button" className={`tool-mode-btn${mode === 'file' ? ' active' : ''}`} onClick={() => setMode('file')}>
          文件
        </button>
      </div>

      <label className="tool-label" htmlFor="hash-algorithm">
        摘要算法
      </label>
      <select
        id="hash-algorithm"
        className="tool-input"
        value={algorithm}
        onChange={(event) => setAlgorithm(event.target.value as Algorithm)}
      >
        {ALGORITHMS.map((item) => (
          <option key={item} value={item}>{item}</option>
        ))}
      </select>

      {mode === 'text' ? (
        <>
          <label className="tool-label" htmlFor="hash-input">文本内容</label>
          <textarea
            id="hash-input"
            className="tool-textarea"
            rows={6}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="输入需要计算摘要的文本…"
          />
          <div className="tool-actions">
            <button type="button" className="btn btn-primary" onClick={runText} disabled={busy || !input}>
              {busy ? '计算中…' : '计算摘要'}
            </button>
          </div>
        </>
      ) : (
        <>
          <label className="tool-label" htmlFor="hash-file">选择文件</label>
          <input
            id="hash-file"
            className="tool-input"
            type="file"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void runFile(file);
            }}
          />
          {fileInfo && (
            <p className="tool-note">
              {fileInfo.name} · {formatBytes(fileInfo.size)}
            </p>
          )}
          <p className="tool-note">文件在本地读取并计算，不会上传服务器；大文件会短时间占用较多内存。</p>
        </>
      )}

      {error && <p className="tool-error" role="alert">{error}</p>}

      {result && (
        <>
          <div className="tool-result-head">
            <span>{algorithm} 摘要</span>
            <CopyButton text={result} />
          </div>
          <code className="tool-hash">{result}</code>
        </>
      )}
    </div>
  );
}
