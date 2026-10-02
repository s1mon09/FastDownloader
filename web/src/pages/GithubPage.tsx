import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { GhParsed } from '../gh';
import { GH_PROXY_PREFIXES, parseGithubUrl, platformProxyUrl, withGhPrefix } from '../gh';
import CopyButton from '../components/CopyButton';
import Explainer, { StepsStrip } from '../components/Explainer';

/** 示例地址，点击即填入输入框 */
const EXAMPLES: { label: string; url: string }[] = [
  { label: 'Releases 资产', url: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe' },
  { label: 'raw 文件', url: 'https://raw.githubusercontent.com/521xueweihan/GitHub520/main/hosts' },
  { label: 'blob 页面', url: 'https://github.com/microsoft/vscode/blob/main/package.json' },
  { label: '源码归档', url: 'https://github.com/torvalds/linux/archive/refs/heads/master.zip' },
  { label: '代码仓库', url: 'https://github.com/microsoft/vscode' },
];

/** 一条加速线路 */
function LinkRow({
  label,
  url,
  tag,
  note,
  openable = true,
}: {
  label: string;
  url: string;
  tag?: string;
  note?: string;
  openable?: boolean;
}) {
  return (
    <div className="gh-link-row">
      <div className="gh-link-top">
        <span className="gh-link-label">{label}</span>
        {tag && <span className="gh-link-tag">{tag}</span>}
      </div>
      <code className="gh-link-url">{url}</code>
      {note && <div className="gh-link-note">{note}</div>}
      <div className="gh-link-actions">
        <CopyButton text={url} label="复制链接" copiedLabel="已复制" />
        {openable && (
          <a className="gh-open-btn" href={url} target="_blank" rel="noreferrer">
            打开
          </a>
        )}
      </div>
    </div>
  );
}

/** 一行可复制的命令 */
function CmdRow({ label, cmd, note }: { label: string; cmd: string; note?: string }) {
  return (
    <div className="gh-cmd-row">
      <div className="gh-cmd-head">
        <span className="gh-cmd-label">{label}</span>
        <CopyButton text={cmd} label="复制" copiedLabel="已复制" />
      </div>
      <code className="gh-cmd-text">{cmd}</code>
      {note && <div className="gh-link-note">{note}</div>}
    </div>
  );
}

/**
 * GitHub 加速页 /github
 *
 * 粘贴任意 GitHub 地址，自动识别类型并生成：
 * - 本平台代理直链（/api/gh，支持断点续传）
 * - 第三方公共加速前缀线路
 * - git clone 加速命令（单次 / 全局配置）
 * - jsDelivr CDN 地址（仓库内文件）
 */
export default function GithubPage() {
  const [input, setInput] = useState('');
  const [submitted, setSubmitted] = useState('');

  // SEO：动态 title 和 meta description
  useEffect(() => {
    const prevTitle = document.title;
    const prevDesc = document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '';
    const newTitle = 'GitHub 加速 · Release / raw / clone 高速下载 | MIRROR_STATION';
    const newDesc = 'GitHub 加速工具：粘贴 Release 资产、raw 源码或仓库地址，一键生成国内高速下载直链与 git clone 加速命令，支持断点续传与 jsDelivr CDN。';
    document.title = newTitle;
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) descMeta.setAttribute('content', newDesc);
    return () => {
      document.title = prevTitle;
      if (descMeta) descMeta.setAttribute('content', prevDesc);
    };
  }, []);

  const parsed: GhParsed | null = useMemo(
    () => (submitted ? parseGithubUrl(submitted) : null),
    [submitted],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(input.trim());
  };

  const useExample = (url: string) => {
    setInput(url);
    setSubmitted(url);
  };

  return (
    <>
      <div className="reveal">
        <Explainer variant="info" title="为什么要给 GitHub 加速？" noMargin>
          GitHub 的 Release 资产与 raw 文件服务器在海外，国内直连经常只有几十 KB/s 甚至超时。
          把地址交给加速线路中转后，通常能显著提速，并且支持<b>断点续传</b>。
        </Explainer>
      </div>

      <div className="page-head reveal" style={{ animationDelay: '60ms' }}>
        <div className="page-eyebrow">GITHUB // 加速</div>
        <h1 className="page-title">
          GitHub <span className="accent">加速</span>
          <span className="cursor" aria-hidden="true" />
        </h1>
        <p className="page-sub">
          粘贴任意 GitHub 地址，自动识别 Release 资产 / raw 文件 / 源码归档 / 仓库，生成国内加速直链与 git clone 命令。
        </p>
        <StepsStrip
          steps={[
            { n: 1, label: '粘贴 GitHub 地址' },
            { n: 2, label: '自动识别类型' },
            { n: 3, label: '复制加速链接' },
          ]}
        />
      </div>

      {/* 输入区 */}
      <form className="gh-input-card reveal" style={{ animationDelay: '120ms' }} onSubmit={handleSubmit}>
        <label className="gh-input-label" htmlFor="gh-url-input">
          GitHub 地址
        </label>
        <div className="gh-input-row">
          <input
            id="gh-url-input"
            className="gh-input"
            type="text"
            inputMode="url"
            spellCheck={false}
            placeholder="https://github.com/owner/repo/releases/download/v1.0.0/file.zip"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button className="gh-submit-btn" type="submit">
            生成加速链接
          </button>
        </div>
        <div className="gh-examples">
          <span className="gh-examples-label">试试示例：</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex.url}
              type="button"
              className="gh-example-chip"
              onClick={() => useExample(ex.url)}
            >
              {ex.label}
            </button>
          ))}
        </div>
      </form>

      {/* 结果区 */}
      {submitted && !parsed && (
        <Explainer variant="warn" title="无法识别该地址" noMargin>
          请确认粘贴的是 GitHub 地址（github.com / raw.githubusercontent.com / gist.github.com）。
        </Explainer>
      )}

      {parsed && (
        <div className="gh-result reveal">
          <div className="gh-result-head">
            <span className="gh-kind-tag">{parsed.kindLabel}</span>
            {parsed.filename && <span className="gh-filename">{parsed.filename}</span>}
          </div>

          {parsed.kind === 'blob' && (
            <div className="gh-normalize-hint">
              已由 blob 页面地址转换为 raw 直链：<code>{parsed.proxyUrl}</code>
            </div>
          )}

          {/* 本平台加速 */}
          {parsed.proxyable ? (
            <section className="gh-block">
              <h2 className="gh-block-title">
                <span className="gh-block-dot" /> 本平台加速
                <span className="gh-block-badge">推荐</span>
              </h2>
              <p className="gh-block-desc">
                经本站 Worker 中转，国内可达并支持断点续传；下载统计与多源回退由平台统一处理。
              </p>
              <LinkRow label="加速直链" url={platformProxyUrl(parsed.proxyUrl)} />
              <LinkRow
                label="内联引用"
                url={platformProxyUrl(parsed.proxyUrl, true)}
                tag="inline"
                note="不附带 Content-Disposition，适合 &lt;script src&gt; / &lt;link href&gt; 等需要原样内容的场景"
              />
            </section>
          ) : (
            <Explainer variant="warn" title="该地址无法直接代理下载" noMargin>
              Releases 列表页、Issue、仓库主页等页面不是文件地址，无法通过加速链路下载。
              请进入具体 Release 后复制<b>资产文件</b>的地址，或使用下方的 <b>git clone 加速</b>。
            </Explainer>
          )}

          {/* 公共加速线路 */}
          {parsed.proxyable && (
            <section className="gh-block">
              <h2 className="gh-block-title">
                <span className="gh-block-dot" /> 公共加速线路
                <span className="gh-block-badge dim">备用</span>
              </h2>
              <p className="gh-block-desc">
                社区维护的公共 gh-proxy 实例，可直接替换域名前缀使用。公共实例可用性会随时间变化，建议作为备用。
              </p>
              {GH_PROXY_PREFIXES.map((p) => (
                <LinkRow
                  key={p.id}
                  label={p.name}
                  tag="公共"
                  note={p.note}
                  url={withGhPrefix(p.prefix, parsed.proxyUrl)}
                />
              ))}
            </section>
          )}

          {/* git clone 加速 */}
          {parsed.cloneUrl && (
            <section className="gh-block">
              <h2 className="gh-block-title">
                <span className="gh-block-dot" /> git clone 加速
              </h2>
              <p className="gh-block-desc">
                仓库克隆走 Git 协议，本平台代理暂不支持；请使用下面的公共线路。全局配置只需执行一次，
                之后所有对 github.com 的克隆都会自动走加速线路。
              </p>
              <CmdRow
                label="单次克隆（推荐）"
                cmd={`git clone ${withGhPrefix(GH_PROXY_PREFIXES[0].prefix, parsed.cloneUrl)}`}
                note={`把 ${GH_PROXY_PREFIXES[0].name} 换成其他公共前缀即可切换线路`}
              />
              <CmdRow
                label="全局配置加速"
                cmd={`git config --global url."${GH_PROXY_PREFIXES[0].prefix}https://github.com/".insteadOf "https://github.com/"`}
                note="配置后可直接 git clone https://github.com/owner/repo.git，无需改命令"
              />
              <CmdRow
                label="取消全局加速"
                cmd={`git config --global --unset url."${GH_PROXY_PREFIXES[0].prefix}https://github.com/".insteadOf`}
                note={'排除某个仓库时可用：git config --global --add url."https://github.com/".insteadOf <该仓库地址>'}
              />
            </section>
          )}

          {/* jsDelivr CDN */}
          {parsed.jsdelivrUrl && (
            <section className="gh-block">
              <h2 className="gh-block-title">
                <span className="gh-block-dot" /> jsDelivr CDN
              </h2>
              <p className="gh-block-desc">
                仓库内的源码文件可改用 jsDelivr 全球 CDN，国内访问速度好且支持多节点缓存。
                注意：仅适用于仓库内文件，<b>不适用于 Release 资产</b>。
              </p>
              <LinkRow label="CDN 地址" url={parsed.jsdelivrUrl} />
            </section>
          )}

          {/* 进阶提示 */}
          <section className="gh-block">
            <h2 className="gh-block-title">
              <span className="gh-block-dot" /> 进阶：hosts 与工具
            </h2>
            <p className="gh-block-desc">
              若希望浏览器直接访问 github.com 更快，可自行维护 hosts 或使用桌面工具。以下为社区方案，
              请自行评估后使用：
            </p>
            <ul className="gh-reslist">
              <li>
                <b>GitHub520</b>：持续维护的 GitHub hosts 列表，配合 SwitchHosts 使用 ——{' '}
                <a href="https://github.com/521xueweihan/GitHub520" target="_blank" rel="noreferrer">
                  521xueweihan/GitHub520
                </a>
              </li>
              <li>
                <b>FastGithub</b>：本地 DNS 与流量转发工具，零配置加速全站 ——{' '}
                <a href="https://github.com/dotnetcore/FastGithub" target="_blank" rel="noreferrer">
                  dotnetcore/FastGithub
                </a>
              </li>
              <li>
                下载站内的带 GitHub 源的软件时，可直接使用
                <Link to="/" className="link-cyan"> 软件目录</Link>
                的下载按钮，平台已内置 GitHub 资产加速。
              </li>
            </ul>
          </section>

          <div className="gh-usage-note">
            <b>使用提示：</b>加速直链可直接用于下载器（IDM / aria2 / curl -O / wget），支持断点续传；
            因公共线路与上游策略可能变化，若某条线路失效请切换其他线路。
          </div>
        </div>
      )}
    </>
  );
}