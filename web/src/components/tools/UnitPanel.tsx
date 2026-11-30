import { useMemo, useState } from 'react';
import CopyButton from '../CopyButton';
import { convertUnit, formatUnitResult, UNIT_GROUPS, type UnitCategory } from '../../tools/units';

const CATEGORIES = Object.keys(UNIT_GROUPS) as UnitCategory[];

/** 常用单位换算：长度 / 重量 / 数据 / 时间 / 温度 */
export default function UnitPanel() {
  const [category, setCategory] = useState<UnitCategory>('length');
  const units = UNIT_GROUPS[category].units;
  const [from, setFrom] = useState(units[0].id);
  const [to, setTo] = useState(units[1]?.id ?? units[0].id);
  const [value, setValue] = useState('1');

  const changeCategory = (next: UnitCategory) => {
    const list = UNIT_GROUPS[next].units;
    setCategory(next);
    setFrom(list[0].id);
    setTo(list[1]?.id ?? list[0].id);
  };

  const result = useMemo(() => {
    if (!value.trim()) return { text: '', error: null as string | null };
    try {
      return {
        text: formatUnitResult(convertUnit(Number(value), category, from, to)),
        error: null as string | null,
      };
    } catch (err) {
      return { text: '', error: err instanceof Error ? err.message : String(err) };
    }
  }, [value, category, from, to]);

  const fromLabel = units.find((unit) => unit.id === from)?.label ?? from;
  const toLabel = units.find((unit) => unit.id === to)?.label ?? to;

  return (
    <div className="tool-panel">
      <div className="tool-mode" role="group" aria-label="单位类别">
        {CATEGORIES.map((id) => (
          <button
            key={id}
            type="button"
            className={`tool-mode-btn${category === id ? ' active' : ''}`}
            onClick={() => changeCategory(id)}
          >
            {UNIT_GROUPS[id].label}
          </button>
        ))}
      </div>

      <label className="tool-label" htmlFor="unit-value">数值</label>
      <input
        id="unit-value"
        className="tool-input tool-textarea-mono"
        type="number"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="输入需要换算的数值"
      />

      <div className="tool-inline-fields">
        <label className="tool-inline-label">
          从
          <select className="tool-input tool-input-inline" value={from} onChange={(event) => setFrom(event.target.value)}>
            {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.label}</option>)}
          </select>
        </label>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setFrom(to);
            setTo(from);
          }}
          title="交换单位"
        >
          ⇄
        </button>
        <label className="tool-inline-label">
          到
          <select className="tool-input tool-input-inline" value={to} onChange={(event) => setTo(event.target.value)}>
            {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.label}</option>)}
          </select>
        </label>
      </div>

      {result.error && <p className="tool-error" role="alert">{result.error}</p>}

      {result.text && (
        <>
          <div className="tool-result-head">
            <span>{fromLabel} → {toLabel}</span>
            <CopyButton text={result.text} />
          </div>
          <code className="tool-hash">{value} {fromLabel} = {result.text} {toLabel}</code>
        </>
      )}

      <p className="tool-note">
        数据单位按 1024 进制（1 KB = 1024 B）；温度换算使用标准公式，结果保留最多 10 位有效数字。
      </p>
    </div>
  );
}
