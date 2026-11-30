import { useState } from 'react';
import CopyButton from '../CopyButton';
import { generateShortId, generateUlid, generateUuidV4 } from '../../tools/dev';

type Kind = 'uuid' | 'ulid' | 'short';

const KINDS: Array<{ id: Kind; label: string; hint: string }> = [
  { id: 'uuid', label: 'UUID v4', hint: '标准 36 位通用唯一标识' },
  { id: 'ulid', label: 'ULID', hint: '按时间排序的 26 位 ID' },
  { id: 'short', label: '短 ID', hint: '适合邀请码 / 短链接' },
];

function createBatch(kind: Kind, count: number, shortLength: number): string[] {
  return Array.from({ length: count }, () => {
    if (kind === 'ulid') return generateUlid();
    if (kind === 'short') return generateShortId(shortLength);
    return generateUuidV4();
  });
}

/** UUID / ULID / 短 ID 批量生成 */
export default function UuidPanel() {
  const [kind, setKind] = useState<Kind>('uuid');
  const [count, setCount] = useState(5);
  const [shortLength, setShortLength] = useState(12);
  const [list, setList] = useState<string[]>(() => createBatch('uuid', 5, 12));

  const generate = () => setList(createBatch(kind, count, shortLength));

  return (
    <div className="tool-panel">
      <div className="tool-mode" role="group" aria-label="ID 类型">
        {KINDS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`tool-mode-btn${kind === item.id ? ' active' : ''}`}
            onClick={() => setKind(item.id)}
            title={item.hint}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="tool-actions">
        <label className="tool-inline-label">
          数量
          <input
            className="tool-input tool-input-inline"
            type="number"
            min={1}
            max={100}
            value={count}
            onChange={(event) => setCount(Math.max(1, Math.min(100, Number(event.target.value) || 1)))}
          />
        </label>
        {kind === 'short' && (
          <label className="tool-inline-label">
            长度
            <input
              className="tool-input tool-input-inline"
              type="number"
              min={6}
              max={32}
              value={shortLength}
              onChange={(event) => setShortLength(Math.max(6, Math.min(32, Number(event.target.value) || 12)))}
            />
          </label>
        )}
        <button type="button" className="btn btn-primary" onClick={generate}>重新生成</button>
        <CopyButton text={list.join('\n')} label="复制全部" />
      </div>

      <ol className="tool-id-list">
        {list.map((id, index) => (
          <li key={`${id}-${index}`}>
            <code>{id}</code>
            <CopyButton text={id} label="复制" showToast={false} />
          </li>
        ))}
      </ol>

      <p className="tool-note">全部使用 crypto.getRandomValues 生成，在本地完成，不会上传。</p>
    </div>
  );
}
