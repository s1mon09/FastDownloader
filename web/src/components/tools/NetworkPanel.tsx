import { useMemo, useState } from 'react';
import CopyButton from '../CopyButton';
import { parseCidr, parseUrlInfo } from '../../tools/data';

/** URL 解析与 IPv4/CIDR 子网计算 */
export default function NetworkPanel() {
  const [urlInput, setUrlInput] = useState('https://api.kodao.site/api/catalog?q=python&platform=windows#usage');
  const [cidrInput, setCidrInput] = useState('192.168.1.10/24');

  const urlResult = useMemo(() => {
    try {
      return { value: parseUrlInfo(urlInput), error: null as string | null };
    } catch (err) {
      return { value: null, error: err instanceof Error ? err.message : String(err) };
    }
  }, [urlInput]);

  const cidrResult = useMemo(() => {
    try {
      return { value: parseCidr(cidrInput), error: null as string | null };
    } catch (err) {
      return { value: null, error: err instanceof Error ? err.message : String(err) };
    }
  }, [cidrInput]);

  const urlRows = urlResult.value
    ? [
        { label: '协议', value: urlResult.value.protocol },
        { label: '主机', value: urlResult.value.host },
        { label: '域名', value: urlResult.value.hostname },
        { label: '端口', value: urlResult.value.port || '默认' },
        { label: '路径', value: urlResult.value.pathname },
        { label: '查询串', value: urlResult.value.search || '无' },
        { label: 'Hash', value: urlResult.value.hash || '无' },
        { label: 'Origin', value: urlResult.value.origin },
      ]
    : [];

  const cidrRows = cidrResult.value
    ? [
        { label: '网络地址', value: cidrResult.value.network },
        { label: '广播地址', value: cidrResult.value.broadcast },
        { label: '子网掩码', value: cidrResult.value.netmask },
        { label: '通配符', value: cidrResult.value.wildcard },
        { label: '可用范围', value: `${cidrResult.value.firstHost} - ${cidrResult.value.lastHost}` },
        { label: '可用主机数', value: String(cidrResult.value.hostCount) },
      ]
    : [];

  return (
    <div className="tool-panel">
      <section className="tool-subsection">
        <h3>URL 解析</h3>
        <label className="tool-label" htmlFor="url-input">URL</label>
        <input
          id="url-input"
          className="tool-input tool-textarea-mono"
          value={urlInput}
          onChange={(event) => setUrlInput(event.target.value)}
          placeholder="https://example.com/path?id=1"
          spellCheck={false}
        />
        {urlResult.error && <p className="tool-error" role="alert">{urlResult.error}</p>}
        {urlResult.value && (
          <>
            <dl className="tool-kv">
              {urlRows.map((row) => (
                <div className="tool-kv-row" key={row.label}>
                  <dt>{row.label}</dt>
                  <dd><code>{row.value}</code><CopyButton text={row.value} /></dd>
                </div>
              ))}
            </dl>
            {urlResult.value.params.length > 0 && (
              <>
                <div className="tool-result-head">
                  <span>查询参数（{urlResult.value.params.length}）</span>
                  <CopyButton text={JSON.stringify(Object.fromEntries(urlResult.value.params.map((item) => [item.key, item.value])), null, 2)} />
                </div>
                <ul className="tool-match-list">
                  {urlResult.value.params.map((item, index) => (
                    <li key={`${item.key}-${index}`}>
                      <span className="tool-match-index">{item.key}</span>
                      <code>{item.value || '(空)'}</code>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </section>

      <section className="tool-subsection">
        <h3>IPv4 / CIDR 子网计算</h3>
        <label className="tool-label" htmlFor="cidr-input">地址 / 前缀</label>
        <input
          id="cidr-input"
          className="tool-input tool-textarea-mono"
          value={cidrInput}
          onChange={(event) => setCidrInput(event.target.value)}
          placeholder="192.168.1.10/24"
          spellCheck={false}
        />
        {cidrResult.error && <p className="tool-error" role="alert">{cidrResult.error}</p>}
        {cidrResult.value && (
          <dl className="tool-kv">
            {cidrRows.map((row) => (
              <div className="tool-kv-row" key={row.label}>
                <dt>{row.label}</dt>
                <dd><code>{row.value}</code><CopyButton text={row.value} /></dd>
              </div>
            ))}
          </dl>
        )}
        <p className="tool-note">仅支持 IPv4；不填写前缀时按 /32 处理。</p>
      </section>
    </div>
  );
}
