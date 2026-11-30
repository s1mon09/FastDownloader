import { useMemo, useState } from 'react';
import CopyButton from '../CopyButton';
import { decodeJwt } from '../../tools/dev';

function formatClaim(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const date = new Date(value * 1000);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.toLocaleString('zh-CN', { hour12: false })}（${date.toISOString()}）`;
}

/** JWT 解码（仅展示 header / payload，不校验签名） */
export default function JwtPanel() {
  const [token, setToken] = useState('');

  const parsed = useMemo(() => {
    if (!token.trim()) return { value: null, error: null as string | null };
    try {
      return { value: decodeJwt(token), error: null as string | null };
    } catch (err) {
      return { value: null, error: err instanceof Error ? err.message : String(err) };
    }
  }, [token]);

  const header = parsed.value ? JSON.stringify(parsed.value.header, null, 2) : '';
  const payload = parsed.value ? JSON.stringify(parsed.value.payload, null, 2) : '';
  const claims = parsed.value
    ? (['iat', 'nbf', 'exp'] as const)
        .map((key) => ({ key, value: formatClaim(parsed.value?.payload[key]) }))
        .filter((item) => item.value !== null) as Array<{ key: string; value: string }>
    : [];
  const expired =
    parsed.value && typeof parsed.value.payload.exp === 'number'
      ? parsed.value.payload.exp * 1000 < Date.now()
      : null;

  return (
    <div className="tool-panel">
      <label className="tool-label" htmlFor="jwt-input">JWT Token</label>
      <textarea
        id="jwt-input"
        className="tool-textarea tool-textarea-mono"
        rows={5}
        value={token}
        onChange={(event) => setToken(event.target.value)}
        placeholder="粘贴 eyJhbGciOi… 开头的 token"
        spellCheck={false}
      />

      {parsed.error && <p className="tool-error" role="alert">{parsed.error}</p>}
      {expired !== null && (
        <p className={`tool-note ${expired ? 'tool-warn' : ''}`}>
          {expired ? '该 token 已过期' : '该 token 尚未过期'}（仅比较 exp，不代表签名有效）
        </p>
      )}

      {parsed.value && (
        <>
          <div className="tool-output-grid">
            <div>
              <div className="tool-result-head">
                <span>Header</span>
                <CopyButton text={header} />
              </div>
              <pre className="tool-code">{header}</pre>
            </div>
            <div>
              <div className="tool-result-head">
                <span>Payload</span>
                <CopyButton text={payload} />
              </div>
              <pre className="tool-code">{payload}</pre>
            </div>
          </div>

          {claims.length > 0 && (
            <dl className="tool-kv">
              {claims.map((claim) => (
                <div className="tool-kv-row" key={claim.key}>
                  <dt>{claim.key}</dt>
                  <dd><code>{claim.value}</code></dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}

      <p className="tool-note">
        解码在本地完成，token 不会上传。签名校验需要服务端密钥，本站不提供，请勿把此工具当作鉴权结果。
      </p>
    </div>
  );
}
