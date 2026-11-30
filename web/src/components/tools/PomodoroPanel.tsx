import { useEffect, useRef, useState } from 'react';

type Phase = 'work' | 'break';

function playBeep(): void {
  try {
    const AudioCtor = window.AudioContext;
    if (!AudioCtor) return;
    const context = new AudioCtor();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 880;
    oscillator.type = 'sine';
    oscillator.connect(gain);
    gain.connect(context.destination);
    gain.gain.setValueAtTime(0.18, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.7);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.7);
    oscillator.onended = () => void context.close();
  } catch {
    // 浏览器禁止自动播放时静默失败，界面提示仍然可见
  }
}

/** 番茄钟：专注 / 休息计时，本地运行 */
export default function PomodoroPanel() {
  const [workMinutes, setWorkMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [phase, setPhase] = useState<Phase>('work');
  const [remaining, setRemaining] = useState(25 * 60000);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const endAtRef = useRef(0);

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const left = Math.max(0, endAtRef.current - Date.now());
      setRemaining(left);
      if (left > 0) return;
      setRunning(false);
      playBeep();
      const nextPhase: Phase = phase === 'work' ? 'break' : 'work';
      setPhase(nextPhase);
      setRemaining((nextPhase === 'work' ? workMinutes : breakMinutes) * 60000);
      setMessage(nextPhase === 'break' ? '专注完成，休息一下' : '休息结束，继续专注');
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [running, phase, workMinutes, breakMinutes]);

  const total = (phase === 'work' ? workMinutes : breakMinutes) * 60000;
  const progress = total > 0 ? Math.min(100, Math.max(0, (1 - remaining / total) * 100)) : 0;
  const totalSeconds = Math.ceil(remaining / 1000);
  const display = `${String(Math.floor(totalSeconds / 60)).padStart(2, '0')}:${String(totalSeconds % 60).padStart(2, '0')}`;

  const toggle = () => {
    if (running) {
      setRunning(false);
      return;
    }
    if (remaining <= 0) setRemaining(total);
    endAtRef.current = Date.now() + (remaining <= 0 ? total : remaining);
    setMessage(null);
    setRunning(true);
  };

  const reset = () => {
    setRunning(false);
    setPhase('work');
    setRemaining(workMinutes * 60000);
    setMessage(null);
  };

  const changeWork = (minutes: number) => {
    setWorkMinutes(minutes);
    if (!running && phase === 'work') setRemaining(minutes * 60000);
  };

  const changeBreak = (minutes: number) => {
    setBreakMinutes(minutes);
    if (!running && phase === 'break') setRemaining(minutes * 60000);
  };

  return (
    <div className="tool-panel">
      <div className="tool-pomodoro">
        <div className="tool-pomodoro-phase">
          {phase === 'work' ? '专注' : '休息'}
          {running ? '中' : ' · 已暂停'}
        </div>
        <div className="tool-pomodoro-time" aria-live="polite">{display}</div>
        <div className="tool-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
          <span style={{ width: `${progress}%` }} />
        </div>
        {message && <p className="tool-note">{message}</p>}
      </div>

      <div className="tool-actions">
        <button type="button" className="btn btn-primary" onClick={toggle}>
          {running ? '暂停' : '开始'}
        </button>
        <button type="button" className="btn" onClick={reset}>重置</button>
      </div>

      <div className="tool-inline-fields">
        <label className="tool-inline-label">
          专注
          <select
            className="tool-input tool-input-inline"
            value={workMinutes}
            disabled={running}
            onChange={(event) => changeWork(Number(event.target.value))}
          >
            {[15, 20, 25, 30, 45, 60].map((minutes) => (
              <option key={minutes} value={minutes}>{minutes} 分钟</option>
            ))}
          </select>
        </label>
        <label className="tool-inline-label">
          休息
          <select
            className="tool-input tool-input-inline"
            value={breakMinutes}
            disabled={running}
            onChange={(event) => changeBreak(Number(event.target.value))}
          >
            {[3, 5, 10, 15].map((minutes) => (
              <option key={minutes} value={minutes}>{minutes} 分钟</option>
            ))}
          </select>
        </label>
      </div>

      <p className="tool-note">
        计时在本地运行；切换到其他标签页后仍会按真实时间校准。结束时会尝试播放提示音（受浏览器自动播放策略限制）。
      </p>
    </div>
  );
}
