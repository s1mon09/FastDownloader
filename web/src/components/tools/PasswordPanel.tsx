import { useState } from 'react';
import CopyButton from '../CopyButton';
import { generatePassword, passwordEntropy, type PasswordOptions } from '../../tools/text';

const DEFAULT_OPTIONS: PasswordOptions = {
  length: 20,
  uppercase: true,
  lowercase: true,
  digits: true,
  symbols: true,
  excludeAmbiguous: false,
};

function strengthLabel(entropy: number): string {
  if (entropy >= 100) return '很强';
  if (entropy >= 70) return '强';
  if (entropy >= 50) return '中等';
  return '偏弱';
}

/** 随机密码生成器（crypto.getRandomValues + 拒绝采样） */
export default function PasswordPanel() {
  const [options, setOptions] = useState<PasswordOptions>(DEFAULT_OPTIONS);
  const [result, setResult] = useState('');
  const [error, setError] = useState<string | null>(null);

  const setOption = <K extends keyof PasswordOptions>(key: K, value: PasswordOptions[K]) => {
    setOptions((current) => ({ ...current, [key]: value }));
  };

  const generate = () => {
    setError(null);
    try {
      setResult(generatePassword(options));
    } catch (err) {
      setResult('');
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const entropy = result ? passwordEntropy(result) : 0;

  return (
    <div className="tool-panel">
      <label className="tool-label" htmlFor="password-length">
        长度：{options.length} 位
      </label>
      <input
        id="password-length"
        className="tool-range"
        type="range"
        min={6}
        max={64}
        value={options.length}
        onChange={(event) => setOption('length', Number(event.target.value))}
      />

      <div className="tool-checks">
        {(
          [
            ['uppercase', '大写字母 A-Z'],
            ['lowercase', '小写字母 a-z'],
            ['digits', '数字 0-9'],
            ['symbols', '符号 !@#$%'],
            ['excludeAmbiguous', '排除易混淆字符（0/O、1/l/I 等）'],
          ] as Array<['uppercase' | 'lowercase' | 'digits' | 'symbols' | 'excludeAmbiguous', string]>
        ).map(([key, label]) => (
          <label className="tool-check" key={key}>
            <input
              type="checkbox"
              checked={options[key]}
              onChange={(event) => setOption(key, event.target.checked)}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>

      <div className="tool-actions">
        <button type="button" className="btn btn-primary" onClick={generate}>
          生成密码
        </button>
        {result && <CopyButton text={result} label="复制密码" />}
      </div>

      {error && <p className="tool-error" role="alert">{error}</p>}

      {result && (
        <>
          <code className="tool-password">{result}</code>
          <p className="tool-note">
            强度：{strengthLabel(entropy)}（约 {entropy} bit 熵）
          </p>
        </>
      )}
    </div>
  );
}
