import { useState } from 'react';
import CopyButton from '../CopyButton';
import { formatJson, minifyJson } from '../../tools/text';
import { csvToJson, jsonToCsv } from '../../tools/data';

/** JSON 格式化 / 压缩 / 校验，以及 CSV 与 JSON 互转 */
export default function JsonPanel() {
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [indent, setIndent] = useState(2);
  const [delimiter, setDelimiter] = useState(',');
  const [error, setError] = useState<string | null>(null);

  const run = (kind: 'format' | 'minify' | 'csv2json' | 'json2csv') => {
    setError(null);
    try {
      if (kind === 'format') setOutput(formatJson(input, indent));
      else if (kind === 'minify') setOutput(minifyJson(input));
      else if (kind === 'csv2json') setOutput(csvToJson(input, delimiter));
      else setOutput(jsonToCsv(input, delimiter));
    } catch (err) {
      setOutput('');
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="tool-panel">
      <label className="tool-label" htmlFor="json-input">JSON 内容</label>
      <textarea
        id="json-input"
        className="tool-textarea tool-textarea-mono"
        rows={9}
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder='{"hello": "world"}'
        spellCheck={false}
      />

      <div className="tool-actions">
        <select className="tool-input tool-input-inline" value={indent} onChange={(event) => setIndent(Number(event.target.value))} aria-label="缩进空格数">
          <option value={2}>2 空格缩进</option>
          <option value={4}>4 空格缩进</option>
          <option value={0}>不缩进</option>
        </select>
        <button type="button" className="btn btn-primary" onClick={() => run('format')} disabled={!input}>
          格式化
        </button>
        <button type="button" className="btn" onClick={() => run('minify')} disabled={!input}>
          压缩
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

      <div className="tool-subsection">
        <h3>CSV ↔ JSON</h3>
        <div className="tool-actions">
          <select
            className="tool-input tool-input-inline"
            value={delimiter}
            onChange={(event) => setDelimiter(event.target.value)}
            aria-label="CSV 分隔符"
          >
            <option value=",">逗号 ,</option>
            <option value=";">分号 ;</option>
            <option value={'\t'}>制表符 Tab</option>
          </select>
          <button type="button" className="btn" onClick={() => run('csv2json')} disabled={!input}>
            CSV → JSON
          </button>
          <button type="button" className="btn" onClick={() => run('json2csv')} disabled={!input}>
            JSON → CSV
          </button>
        </div>
        <p className="tool-note">
          在上面输入框粘贴 CSV（首行作为表头）或 JSON 对象数组，转换结果显示在下方。
        </p>
      </div>

      {error && <p className="tool-error" role="alert">{error}</p>}

      <div className="tool-result-head">
        <span>结果</span>
        {output && <CopyButton text={output} />}
      </div>
      <textarea
        className="tool-textarea tool-textarea-mono"
        rows={9}
        value={output}
        readOnly
        placeholder="格式化结果会显示在这里"
        spellCheck={false}
      />
    </div>
  );
}
