import { useMemo, useState } from 'react';
import CopyButton from '../CopyButton';
import {
  bigIntToRadix,
  hexToRgb,
  normalizeHex,
  parseBigIntRadix,
  rgbToHsl,
} from '../../tools/dev';

/** 颜色格式与任意进制转换 */
export default function ConvertPanel() {
  const [hexInput, setHexInput] = useState('#4f46e5');

  const color = useMemo(() => {
    try {
      const hex = normalizeHex(hexInput);
      const rgb = hexToRgb(hex);
      return { hex, rgb, hsl: rgbToHsl(rgb), error: null as string | null };
    } catch (err) {
      return { hex: null, rgb: null, hsl: null, error: err instanceof Error ? err.message : String(err) };
    }
  }, [hexInput]);

  const hexValue = color.hex ?? '#4f46e5';
  const rgbText = color.rgb ? `rgb(${color.rgb.r}, ${color.rgb.g}, ${color.rgb.b})` : '';
  const hslText = color.hsl ? `hsl(${color.hsl.h}, ${color.hsl.s}%, ${color.hsl.l}%)` : '';

  const [value, setValue] = useState('255');
  const [fromBase, setFromBase] = useState(10);
  const [toBase, setToBase] = useState(16);

  const radix = useMemo(() => {
    try {
      const parsed = parseBigIntRadix(value, fromBase);
      return { result: bigIntToRadix(parsed, toBase), error: null as string | null };
    } catch (err) {
      return { result: '', error: err instanceof Error ? err.message : String(err) };
    }
  }, [value, fromBase, toBase]);

  const bases = [2, 8, 10, 16, 32, 36];

  return (
    <div className="tool-panel">
      <section className="tool-subsection">
        <h3>颜色转换</h3>
        <div className="tool-color-row">
          <input
            className="tool-color-picker"
            type="color"
            value={hexValue}
            onChange={(event) => setHexInput(event.target.value)}
            aria-label="选择颜色"
          />
          <input
            className="tool-input tool-textarea-mono"
            value={hexInput}
            onChange={(event) => setHexInput(event.target.value)}
            placeholder="#4f46e5"
            spellCheck={false}
            aria-label="十六进制颜色"
          />
          <span className="tool-color-swatch" style={{ background: hexValue }} aria-hidden="true" />
        </div>

        {color.error && <p className="tool-error" role="alert">{color.error}</p>}

        {color.rgb && color.hsl && (
          <dl className="tool-kv">
            <div className="tool-kv-row">
              <dt>HEX</dt>
              <dd><code>{color.hex}</code><CopyButton text={color.hex ?? ''} /></dd>
            </div>
            <div className="tool-kv-row">
              <dt>RGB</dt>
              <dd><code>{rgbText}</code><CopyButton text={rgbText} /></dd>
            </div>
            <div className="tool-kv-row">
              <dt>HSL</dt>
              <dd><code>{hslText}</code><CopyButton text={hslText} /></dd>
            </div>
          </dl>
        )}

        <p className="tool-note">也可以直接在 RGB 与 HSL 之间换算：修改 HEX 后即可得到对应值。</p>
      </section>

      <section className="tool-subsection">
        <h3>进制转换</h3>
        <div className="tool-inline-fields">
          <input
            className="tool-input tool-textarea-mono"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="输入数字，如 255"
            spellCheck={false}
            aria-label="待转换数字"
          />
          <label className="tool-inline-label">
            从
            <select className="tool-input tool-input-inline" value={fromBase} onChange={(event) => setFromBase(Number(event.target.value))}>
              {bases.map((base) => <option key={base} value={base}>{base} 进制</option>)}
            </select>
          </label>
          <label className="tool-inline-label">
            到
            <select className="tool-input tool-input-inline" value={toBase} onChange={(event) => setToBase(Number(event.target.value))}>
              {bases.map((base) => <option key={base} value={base}>{base} 进制</option>)}
            </select>
          </label>
        </div>

        {radix.error && <p className="tool-error" role="alert">{radix.error}</p>}

        {radix.result && (
          <>
            <div className="tool-result-head">
              <span>{toBase} 进制结果</span>
              <CopyButton text={radix.result} />
            </div>
            <code className="tool-hash">{radix.result}</code>
          </>
        )}
        <p className="tool-note">使用 BigInt 计算，支持超长整数；进制范围 2-36。</p>
      </section>
    </div>
  );
}
