import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import type { DragEvent, ChangeEvent } from 'react';
import CopyButton from './CopyButton';
import PlatformAutoHint from './PlatformAutoHint';
import Explainer, { SectionExplainer } from './Explainer';
import { getCatalog } from '../api';
import { readCachedCatalog } from '../catalogCache';
import type { SoftwareEntry, Platform } from '../types';
import { detectPlatform, PLATFORM_LABELS_FULL } from '../platform';

/** 平台展示顺序 */
const PLATFORM_ORDER: Platform[] = ['windows', 'macos', 'linux'];

/** 超过该大小改用命令行校验：浏览器需把整个文件读进内存，大文件易造成卡顿或内存不足 */
const LARGE_FILE_BYTES = 512 * 1024 * 1024; // 512 MB

/** 校验状态机 */
type Status = 'idle' | 'hashing' | 'done' | 'error' | 'too-large';

/** 读取文件并用 Web Crypto 计算 SHA256（小写十六进制） */
async function sha256OfFile(file: File): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('当前环境不支持浏览器端计算（需 HTTPS 或 localhost），请改用下方命令行方式');
  }
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** 人类可读文件大小 */
function formatSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

function quotePosix(value: string): string {
  return "'" + value.replace(/'/g, "'\\''") + "'";
}

/** 规范化校验和：去掉可选前缀、空白与大小写差异，便于直接比对 */
function normalizeHash(raw: string): string {
  return raw
    .trim()
    .replace(/^sha-?256\s*[:：]?\s*/i, '')
    .replace(/[^0-9a-fA-F]/g, '')
    .toLowerCase();
}

/**
 * 文件 SHA256 校验工具
 *
 * 用途：下载完成后一键核对文件是否完整、未被篡改。
 * 流程：选择软件（自动带出官方校验和）→ 选择本地文件 → 浏览器内计算 SHA256 → 自动比对。
 *
 * 说明：
 * - 计算在本地完成，文件不会上传到任何服务器。
 * - 大于 512 MB 的文件不自动读入内存，改用下方命令行方式，避免浏览器卡顿或内存不足。
 */
export default function ChecksumVerifier() {
  const [catalog, setCatalog] = useState<SoftwareEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [selectedId, setSelectedId] = useState(
    () => new URLSearchParams(window.location.search).get('software') ?? '',
  );
  const [platform, setPlatform] = useState<Platform>(() => {
    const requested = new URLSearchParams(window.location.search).get('platform');
    return PLATFORM_ORDER.includes(requested as Platform)
      ? requested as Platform
      : detectPlatform().platform;
  });
  const [expected, setExpected] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [computed, setComputed] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // 加载软件目录；失败时静默降级为「手动粘贴校验和」
  useEffect(() => {
    // 复用首页写入的会话缓存，避免重复请求 /api/catalog
    const cached = readCachedCatalog();
    if (cached && cached.length > 0) {
      setCatalog(cached);
      setLoading(false);
      return;
    }
    let cancelled = false;
    getCatalog()
      .then((data) => {
        if (!cancelled) setCatalog(data);
      })
      .catch(() => {
        /* 目录不可用时仍可手动粘贴校验和 */
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = useMemo(
    () => catalog.find((e) => e.id === selectedId) ?? null,
    [catalog, selectedId],
  );

  // 未选软件时展示全部平台，选中后只展示该软件支持的平台
  const platformOptions = selected?.platforms?.length ? selected.platforms : PLATFORM_ORDER;

  // 切换软件时把平台对齐到该软件支持的平台，避免停留在不支持的平台上
  useEffect(() => {
    if (selected && selected.platforms.length > 0 && !selected.platforms.includes(platform)) {
      setPlatform(selected.platforms[0]);
    }
  }, [selected, platform]);

  // 依据所选软件 + 平台自动填充官方校验和（sha256 字段等价于 windows）
  useEffect(() => {
    if (!selected) return;
    const fromMap = selected.checksums?.[platform];
    const fallback = platform === 'windows' ? selected.sha256 : '';
    setExpected(fromMap || fallback || '');
  }, [selected, platform]);

  // 关键词过滤后的软件列表（按名称排序）
  const filteredCatalog = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = q
      ? catalog.filter(
          (e) => e.name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q),
        )
      : catalog;
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [catalog, filter]);

  const expectedNorm = normalizeHash(expected);
  const computedNorm = normalizeHash(computed);
  const verdict: 'match' | 'mismatch' | null =
    status === 'done' && computedNorm
      ? expectedNorm
        ? computedNorm === expectedNorm
          ? 'match'
          : 'mismatch'
        : null
      : null;

  const runHash = useCallback(async (f: File) => {
    setStatus('hashing');
    setErrorMsg('');
    setComputed('');
    try {
      setComputed(await sha256OfFile(f));
      setStatus('done');
    } catch (e) {
      setStatus('error');
      setErrorMsg(e instanceof Error ? e.message : '计算失败，请重试');
    }
  }, []);

  const acceptFile = useCallback(
    (f: File | null | undefined) => {
      if (!f) return;
      setFile(f);
      setComputed('');
      setErrorMsg('');
      if (f.size > LARGE_FILE_BYTES) {
        setStatus('too-large');
        return;
      }
      void runHash(f);
    },
    [runHash],
  );

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    acceptFile(e.dataTransfer.files?.[0]);
  };

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    acceptFile(e.target.files?.[0]);
    // 允许重复选择同一文件
    e.target.value = '';
  };

  const cliFileName = file?.name || '文件名';
  const powerShellPath = `.\\${cliFileName.replace(/'/g, "''")}`;
  const powerShellCommand = `Get-FileHash '${powerShellPath}' -Algorithm SHA256`;
  const cmdCommand = `certutil -hashfile "${cliFileName}" SHA256`;
  const posixCommand = `shasum -a 256 ${quotePosix(`./${cliFileName}`)}`;

  return (
    <>
      <Explainer variant="info" title="这是什么？怎么用？" noMargin>
        下载完成后核对 <b>SHA256 校验和</b>，即可确认文件完整、未被篡改或损坏。
        选择软件会自动带出官方校验和，再选中你下载的文件，<b>浏览器本地计算</b>并自动比对——
        <b>文件不会上传</b>，全程在本机完成。
      </Explainer>

      {/* 01. 选择软件（可选） */}
      <div className="tool-section">
        <div className="tool-label">01. 选择软件（可选，用于自动填充官方校验和）</div>
        <SectionExplainer>
          不知道文件对不对应哪个软件？跳过此步，直接在下方<b>手动粘贴</b>官方校验和即可。
        </SectionExplainer>
        {loading ? (
          <div className="verify-hint">目录加载中...</div>
        ) : catalog.length === 0 ? (
          <div className="verify-hint">目录暂不可用，可直接在下方手动粘贴校验和完成校验。</div>
        ) : (
          <>
            <div className="cmd-input-row">
              <span className="cmd-prefix">?</span>
              <input
                className="cmd-input"
                type="text"
                aria-label="筛选软件"
                placeholder="输入软件名筛选，例如 python / node / firefox"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                autoComplete="off"
              />
            </div>
            <select
              className="verify-select"
              aria-label="选择软件"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              <option value="">— 不指定软件 —</option>
              {filteredCatalog.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} · {e.version}
                </option>
              ))}
            </select>
          </>
        )}
      </div>

      {/* 02. 选择平台 */}
      <div className="tool-section">
        <div className="tool-label">02. 选择平台</div>
        <SectionExplainer>
          不同平台的安装包校验和不同，请选择与所下载文件一致的平台。
        </SectionExplainer>
        <div className="platform-toggle">
          {platformOptions.map((pf) => (
            <button
              key={pf}
              className={`platform-btn ${platform === pf ? 'active' : ''}`}
              onClick={() => setPlatform(pf)}
            >
              {PLATFORM_LABELS_FULL[pf]}
            </button>
          ))}
        </div>
        <PlatformAutoHint />
      </div>

      {/* 03. 期望校验和 */}
      <div className="tool-section">
        <div className="tool-label">03. 官方校验和（自动填充，可手动粘贴）</div>
        <SectionExplainer>
          粘贴软件官网或详情页给出的 SHA256。可带 <code>SHA256:</code> 前缀，大小写与空格会被自动忽略。
        </SectionExplainer>
        <div className="cmd-input-row">
          <span className="cmd-prefix">#</span>
          <input
            className="cmd-input verify-hash-input"
            type="text"
            aria-label="官方 SHA256 校验和"
            placeholder="例如：e30cd4ca15529583afe0efc978f1ae3ab3a93c2400c222d0752d17900552ebb3"
            value={expected}
            onChange={(e) => setExpected(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        {selected && !expected && (
          <div className="verify-hint">
            该软件当前平台暂未收录官方校验和，可从官网核对后手动粘贴。
          </div>
        )}
      </div>

      {/* 04. 选择文件 */}
      <div className="tool-section">
        <div className="tool-label">04. 选择已下载的文件</div>
        <SectionExplainer>
          把文件拖到这里，或点击选择。计算过程在本机完成，<b>不会上传</b>。
        </SectionExplainer>
        <div
          className={`verify-drop ${dragging ? 'dragover' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <span className="verify-drop-icon" aria-hidden="true">{'\u2191'}</span>
          {file ? (
            <>
              <span className="verify-drop-name">{file.name}</span>
              <span className="verify-drop-meta">{formatSize(file.size)}</span>
            </>
          ) : (
            <>
              <span className="verify-drop-name">拖入文件或点击选择</span>
              <span className="verify-drop-meta">支持任意文件；大于 512 MB 自动改用命令行校验</span>
            </>
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          className="verify-file-input"
          onChange={onPick}
          aria-label="选择要校验的文件"
        />
      </div>

      {/* 05. 校验结果 */}
      <div className="tool-section">
        <div className="tool-label">05. 校验结果</div>
        {status === 'hashing' && (
          <div className="verify-hint">正在计算 SHA256，请稍候...</div>
        )}
        {status === 'error' && (
          <div className="verify-verdict fail">
            <span className="verify-verdict-badge">计算失败</span>
            <span className="verify-verdict-text">{errorMsg}</span>
          </div>
        )}
        {status === 'too-large' && (
          <div className="verify-hint" role="note">
            文件超过 512 MB，已跳过浏览器端计算以避免内存不足。请使用下方命令行校验，并在命令中替换为实际文件名。
          </div>
        )}
        {status === 'done' && (
          <>
            {verdict && (
              <div className={`verify-verdict ${verdict === 'match' ? 'ok' : 'fail'}`}>
                <span className="verify-verdict-badge">
                  {verdict === 'match' ? '\u2713 校验通过' : '\u2717 校验不通过'}
                </span>
                <span className="verify-verdict-text">
                  {verdict === 'match'
                    ? '文件与官方校验和一致，可放心使用。'
                    : '与官方校验和不一致，文件可能损坏或被篡改，建议重新下载。'}
                </span>
              </div>
            )}
            <div className="cmd-output">
              <code className="cmd-text verify-hash-value">{computed}</code>
              <CopyButton text={computed} />
            </div>
            {!expectedNorm && (
              <div className="verify-hint">
                尚未提供官方校验和，已为你算出实际值；与官网数值比对即可。
              </div>
            )}
            <div className="verify-actions">
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => file && void runHash(file)}
              >
                重新计算
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setFile(null);
                  setComputed('');
                  setStatus('idle');
                  setErrorMsg('');
                }}
              >
                清空
              </button>
            </div>
          </>
        )}
        {status === 'idle' && (
          <div className="verify-hint">选择文件后会自动计算并比对结果。</div>
        )}
      </div>

      {/* 命令行替代方案 */}
      <div className="tool-section">
        <div className="tool-label">附：命令行校验方式（大文件推荐）</div>
        <div className="env-commands">
          <div className="cmd-output">
            <code className="cmd-text cmd-comment"># Windows PowerShell</code>
          </div>
          <div className="cmd-output">
            <code className="cmd-text">{powerShellCommand}</code>
            <CopyButton text={powerShellCommand} />
          </div>
          <div className="cmd-output">
            <code className="cmd-text cmd-comment"># Windows CMD</code>
          </div>
          <div className="cmd-output">
            <code className="cmd-text">{cmdCommand}</code>
            <CopyButton text={cmdCommand} />
          </div>
          <div className="cmd-output">
            <code className="cmd-text cmd-comment"># macOS / Linux</code>
          </div>
          <div className="cmd-output">
            <code className="cmd-text">{posixCommand}</code>
            <CopyButton text={posixCommand} />
          </div>
        </div>
      </div>
    </>
  );
}
