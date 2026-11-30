import { useMemo, useState } from 'react';
import CopyButton from '../CopyButton';
import { parseTimestamp } from '../../tools/text';
import { addDays, dateDifference } from '../../tools/data';

function toLocalInput(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 时间戳 / 日期互转与日期计算 */
export default function TimestampPanel() {
  const [input, setInput] = useState(() => String(Date.now()));
  const [from, setFrom] = useState(() => toLocalInput(new Date()));
  const [to, setTo] = useState(() => toLocalInput(new Date(Date.now() + 7 * 86400000)));
  const [base, setBase] = useState(() => toLocalInput(new Date()));
  const [deltaDays, setDeltaDays] = useState(7);

  const parsed = useMemo(() => {
    try {
      return { value: parseTimestamp(input), error: null as string | null };
    } catch (err) {
      return { value: null, error: err instanceof Error ? err.message : String(err) };
    }
  }, [input]);

  const difference = useMemo(() => {
    try {
      return { value: dateDifference(from, to), error: null as string | null };
    } catch (err) {
      return { value: null, error: err instanceof Error ? err.message : String(err) };
    }
  }, [from, to]);

  const added = useMemo(() => {
    try {
      return { value: addDays(base, deltaDays), error: null as string | null };
    } catch (err) {
      return { value: null, error: err instanceof Error ? err.message : String(err) };
    }
  }, [base, deltaDays]);

  const rows = parsed.value
    ? [
        { label: '秒（Unix）', value: String(parsed.value.seconds) },
        { label: '毫秒（Unix）', value: String(parsed.value.milliseconds) },
        { label: '本地时间', value: parsed.value.local },
        { label: 'UTC 时间', value: parsed.value.utc },
        { label: 'ISO 8601', value: parsed.value.iso },
      ]
    : [];

  return (
    <div className="tool-panel">
      <label className="tool-label" htmlFor="timestamp-input">
        时间戳或日期（10 位按秒、13 位按毫秒；也支持 2026-01-01 12:00:00）
      </label>
      <input
        id="timestamp-input"
        className="tool-input"
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder="1767225600000 或 2026-01-01 12:00:00"
      />

      <div className="tool-actions">
        <button type="button" className="btn btn-primary" onClick={() => setInput(String(Date.now()))}>
          当前毫秒
        </button>
        <button type="button" className="btn" onClick={() => setInput(String(Math.floor(Date.now() / 1000)))}>
          当前秒
        </button>
      </div>

      {parsed.error && <p className="tool-error" role="alert">{parsed.error}</p>}

      {rows.length > 0 && (
        <dl className="tool-kv">
          {rows.map((row) => (
            <div className="tool-kv-row" key={row.label}>
              <dt>{row.label}</dt>
              <dd>
                <code>{row.value}</code>
                <CopyButton text={row.value} label="复制" />
              </dd>
            </div>
          ))}
        </dl>
      )}

      <section className="tool-subsection">
        <h3>日期差计算</h3>
        <div className="tool-inline-fields">
          <label className="tool-inline-label">
            开始
            <input className="tool-input" type="datetime-local" value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label className="tool-inline-label">
            结束
            <input className="tool-input" type="datetime-local" value={to} onChange={(event) => setTo(event.target.value)} />
          </label>
        </div>
        {difference.error && <p className="tool-error" role="alert">{difference.error}</p>}
        {difference.value && (
          <>
            <div className="tool-result-head">
              <span>时间差</span>
              <CopyButton text={difference.value.human} />
            </div>
            <code className="tool-hash">{difference.value.human}</code>
          </>
        )}
      </section>

      <section className="tool-subsection">
        <h3>日期加减</h3>
        <div className="tool-inline-fields">
          <label className="tool-inline-label">
            基准时间
            <input className="tool-input" type="datetime-local" value={base} onChange={(event) => setBase(event.target.value)} />
          </label>
          <label className="tool-inline-label">
            天数（可负数）
            <input
              className="tool-input tool-input-inline"
              type="number"
              value={deltaDays}
              onChange={(event) => setDeltaDays(Number(event.target.value))}
            />
          </label>
        </div>
        {added.error && <p className="tool-error" role="alert">{added.error}</p>}
        {added.value && (
          <>
            <div className="tool-result-head">
              <span>结果时间</span>
              <CopyButton text={added.value.local} />
            </div>
            <code className="tool-hash">{added.value.local}（{added.value.iso}）</code>
          </>
        )}
      </section>
    </div>
  );
}
