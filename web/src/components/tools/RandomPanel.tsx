import { useEffect, useRef, useState } from 'react';
import { flipCoin, pickRandom, rollDie } from '../../tools/random';

type Mode = 'lottery' | 'dice' | 'coin';

const MODES: Array<{ id: Mode; label: string }> = [
  { id: 'lottery', label: '抽签' },
  { id: 'dice', label: '掷骰子' },
  { id: 'coin', label: '抛硬币' },
];

const DICE_FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

/** 随机决定：抽签 / 掷骰子 / 抛硬币 */
export default function RandomPanel() {
  const [mode, setMode] = useState<Mode>('lottery');
  const [options, setOptions] = useState('先写代码\n先摸鱼\n先喝咖啡\n先整理桌面');
  const [preview, setPreview] = useState('');
  const [result, setResult] = useState('');
  const [rolling, setRolling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const intervalRef = useRef<number | null>(null);
  const timeoutRef = useRef<number | null>(null);

  const stopTimers = () => {
    if (intervalRef.current !== null) window.clearInterval(intervalRef.current);
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    intervalRef.current = null;
    timeoutRef.current = null;
  };

  useEffect(() => stopTimers, []);

  const roll = () => {
    if (rolling) return;
    setError(null);
    setResult('');
    const pool =
      mode === 'lottery'
        ? options.split('\n').map((item) => item.trim()).filter(Boolean)
        : [];
    if (mode === 'lottery' && pool.length === 0) {
      setError('请至少输入一个选项（每行一个）');
      return;
    }
    if (mode === 'lottery' && pool.length === 1) {
      setResult(pool[0]);
      return;
    }
    const nextValue = () => {
      if (mode === 'lottery') return pickRandom(pool) ?? '';
      if (mode === 'dice') return DICE_FACES[rollDie(6) - 1];
      return flipCoin();
    };
    setRolling(true);
    setPreview(nextValue());
    intervalRef.current = window.setInterval(() => setPreview(nextValue()), 70);
    timeoutRef.current = window.setTimeout(() => {
      stopTimers();
      setResult(nextValue());
      setPreview('');
      setRolling(false);
    }, 720);
  };

  return (
    <div className="tool-panel">
      <div className="tool-mode" role="group" aria-label="随机方式">
        {MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`tool-mode-btn${mode === item.id ? ' active' : ''}`}
            onClick={() => {
              stopTimers();
              setRolling(false);
              setMode(item.id);
              setResult('');
              setPreview('');
              setError(null);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {mode === 'lottery' && (
        <>
          <label className="tool-label" htmlFor="random-options">候选选项（每行一个）</label>
          <textarea
            id="random-options"
            className="tool-textarea"
            rows={7}
            value={options}
            onChange={(event) => setOptions(event.target.value)}
            placeholder={'选项 A\n选项 B\n选项 C'}
          />
        </>
      )}

      <div className={`tool-random-stage${rolling ? ' rolling' : ''}`} aria-live="polite">
        {result || preview || (mode === 'lottery' ? '?' : mode === 'dice' ? '⚄' : '硬币')}
      </div>

      <div className="tool-actions">
        <button type="button" className="btn btn-primary" onClick={roll} disabled={rolling}>
          {rolling ? '随机中…' : mode === 'lottery' ? '抽一个' : mode === 'dice' ? '掷骰子' : '抛硬币'}
        </button>
      </div>

      {error && <p className="tool-error" role="alert">{error}</p>}
      <p className="tool-note">使用 crypto.getRandomValues 产生随机结果，不使用 Math.random。</p>
    </div>
  );
}
