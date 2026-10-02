import { useState, useEffect } from 'react';
import type { SoftwareEntry } from '../types';
import { getSoftwareVersions, getDownloadUrl } from '../api';
import type { VersionInfo, VersionsResponse } from '../api';
import { supportsVersionedDownload } from '../mirrors';
import { softwareSlug } from '../../../shared/constants';
import CopyButton from './CopyButton';
import Explainer from './Explainer';

/**
 * 历史版本展示组件
 *
 * 调用 /api/catalog/:id/versions 获取该软件的历史版本列表（最多 10 个），
 * 展示版本号、发布日期与主下载按钮（华为云镜像优先，回退官方），
 * 其他源（官方 / 南京大学）收入「其他源 ▾」折叠区。
 */
export default function VersionHistory({ software }: { software: SoftwareEntry }) {
  const [versions, setVersions] = useState<VersionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fallback, setFallback] = useState(false);
  const [homepage, setHomepage] = useState(software.homepage);
  // 展开的版本行索引集合（同時展开多行）
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setFallback(false);
    setExpanded(new Set());
    getSoftwareVersions(software.id)
      .then((data: VersionsResponse) => {
        if (cancelled) return;
        setVersions(data.versions ?? []);
        setFallback(!!data.fallback);
        if (data.homepage) setHomepage(data.homepage);
      })
      .catch(() => {
        if (cancelled) return;
        setError('暂无法获取历史版本，请稍后重试');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [software.id]);

  const toggleRow = (idx: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  if (loading) {
    return <div className="version-empty">正在加载历史版本...</div>;
  }

  if (error || (fallback && versions.length === 0)) {
    return (
      <Explainer variant="warn" noMargin>
        暂无法获取历史版本，请稍后重试。可前往官方主页查找：
        <a href={homepage} target="_blank" rel="noopener noreferrer"> {homepage}</a>
      </Explainer>
    );
  }

  if (versions.length === 0) {
    return (
      <Explainer variant="info" noMargin>
        暂无历史版本数据，请前往官方主页查找：
        <a href={homepage} target="_blank" rel="noopener noreferrer"> {homepage}</a>
      </Explainer>
    );
  }

  return (
    <>
      <div className="version-history">
        <div className="version-history-head">
          <span className="vh-count">共 {versions.length} 个版本</span>
          <span className="vh-hint">主按钮优先「本平台镜像」（服务端多源竞争，最稳）</span>
        </div>
        {versions.map((v, idx) => {
          const huawei = v.mirrorUrls?.huawei;
          const nju = v.mirrorUrls?.nju;
          const official = v.url;
          // 本平台镜像：走服务端多源竞争代理，最稳定（需该软件支持按版本重建 URL）
          const platformSupported = supportsVersionedDownload(software, 'windows', v.version);
          const platformUrl = platformSupported
            ? `${getDownloadUrl(softwareSlug(software.id))}?platform=windows&version=${encodeURIComponent(v.version)}`
            : null;
          // 主按钮：本平台镜像优先，其次华为云，最后官方
          const primaryUrl = platformUrl ?? huawei ?? official;
          const primaryLabel = platformUrl ? '本平台镜像下载' : huawei ? '华为云镜像下载' : '官方下载';
          // 次级源：官方 + 华为云 + 南京大学（去重与主按钮相同的源）
          const others: { label: string; url: string }[] = [];
          if (official && official !== primaryUrl) {
            others.push({ label: '官方下载', url: official });
          }
          if (huawei && huawei !== primaryUrl && huawei !== official) {
            others.push({ label: '华为云镜像', url: huawei });
          }
          if (nju && nju !== primaryUrl && nju !== official && nju !== huawei) {
            others.push({ label: '南京大学镜像', url: nju });
          }
          const hasOthers = others.length > 0;
          const isOpen = expanded.has(idx);

          return (
            <div className="version-row" key={`${v.version}-${v.date ?? ''}`}>
              <span className="ver-idx">{idx + 1}</span>
              <div className="ver-info">
                <span className="ver-num">v{v.version}</span>
                {v.date && <span className="ver-date">{v.date}</span>}
              </div>
              <div className="ver-actions">
                <a
                  className="btn btn-primary ver-primary-btn"
                  href={primaryUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span className="arrow" aria-hidden="true">{'\u2193'}</span> {primaryLabel}
                </a>
                {platformUrl && (
                  <CopyButton text={platformUrl} label="复制链接" copiedLabel="已复制" />
                )}
                {hasOthers && (
                  <>
                    <button
                      type="button"
                      className={`ver-other-toggle ${isOpen ? 'open' : ''}`}
                      onClick={() => toggleRow(idx)}
                      aria-expanded={isOpen}
                    >
                      其他源 {isOpen ? '▴' : '▾'}
                    </button>
                    {isOpen && (
                      <div className="ver-other-sources">
                        {others.map((o) => (
                          <a
                            key={o.label}
                            className="ver-other-link"
                            href={o.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {o.label} <span className="ol-arrow" aria-hidden="true">{'\u2197'}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="version-footer-hint">
        如需更多镜像版本，可前往
        <a href="https://mirrors.huaweicloud.com/" target="_blank" rel="noopener noreferrer"> 华为云镜像站 </a>
        对应目录查找。
      </div>
    </>
  );
}
