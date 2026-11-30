import { useMemo, useState } from 'react';
import CopyButton from '../CopyButton';
import {
  convertCase,
  convertNaming,
  NAME_STYLES,
  textStats,
  type CaseMode,
  type NameStyle,
} from '../../tools/textinsight';

const CASE_MODES: Array<{ id: CaseMode; label: string }> = [
  { id: 'upper', label: '全部大写' },
  { id: 'lower', label: '全部小写' },
  { id: 'title', label: '单词首字母大写' },
  { id: 'sentence', label: '句首大写' },
];

/** 文本统计、大小写转换与命名风格转换 */
export default function TextInsightPanel() {
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [style, setStyle] = useState<NameStyle>('camel');

  const stats = useMemo(() => textStats(input), [input]);

  const statRows = [
    { label: '字符数', value: stats.chars },
    { label: '非空白字符', value: stats.charsNoSpaces },
    { label: '中文字符', value: stats.cjk },
    { label: '英文单词', value: stats.words },
    { label: '行数', value: stats.lines },
    { label: '段落数', value: stats.paragraphs },
    { label: 'UTF-8 字节', value: stats.bytes },
    { label: '预计阅读', value: `${stats.readingMinutes} 分钟` },
  ];

  return (
    <div className="tool-panel">
      <label className="tool-label" htmlFor="text-insight-input">文本内容</label>
      <textarea
        id="text-insight-input"
        className="tool-textarea"
        rows={8}
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder="粘贴需要统计或转换的文本…"
      />

      <dl className="tool-stat-grid">
        {statRows.map((row) => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>

      <div className="tool-subsection">
        <h3>大小写转换</h3>
        <div className="tool-actions tool-actions-wrap">
          {CASE_MODES.map((mode) => (
            <button
              key={mode.id}
              type="button"
              className="btn"
              disabled={!input}
              onClick={() => setOutput(convertCase(input, mode.id))}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      <div className="tool-subsection">
        <h3>命名风格转换（camelCase / snake_case 等）</h3>
        <div className="tool-actions">
          <select
            className="tool-input tool-input-inline"
            value={style}
            onChange={(event) => setStyle(event.target.value as NameStyle)}
            aria-label="命名风格"
          >
            {NAME_STYLES.map((item) => (
              <option key={item.id} value={item.id}>{item.label} · {item.sample}</option>
            ))}
          </select>
          <button type="button" className="btn btn-primary" disabled={!input} onClick={() => setOutput(convertNaming(input, style))}>
            转换
          </button>
        </div>
      </div>

      <div className="tool-result-head">
        <span>结果</span>
        {output && <CopyButton text={output} />}
      </div>
      <textarea className="tool-textarea" rows={5} value={output} readOnly placeholder="转换结果会显示在这里" />
    </div>
  );
}
