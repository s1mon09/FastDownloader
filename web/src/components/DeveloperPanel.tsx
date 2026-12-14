import CopyButton from './CopyButton';
import CodeText from './CodeText';
import { API_BASE } from '../api';
import { softwareSlug } from '../../../shared/constants';
import type { SoftwareEntry } from '../types';

/**
 * 详情页「开发者」板块
 *
 * 面向脚本与 CI 场景，公开两件事：
 * 1. 机器可读元数据端点（版本、各平台地址、SHA256、相关端点），字段对外稳定；
 * 2. 全站更新订阅（RSS / JSON Feed），可用于自动检查新版本。
 *
 * 仅展示链接与示例命令，不涉及教程内容。
 *
 * 元数据地址常驻可见（它是这个板块唯一的核心信息），
 * curl 示例、接口索引与字段说明收进折叠区：一个下载页对多数访客来说
 * 不需要 8 个接口入口和 4 行字段解释，展开一次的成本远小于每次滚动经过。
 */
export default function DeveloperPanel({ software }: { software: SoftwareEntry }) {
  const slug = softwareSlug(software.id);
  const metadataUrl = `${API_BASE}/api/software/${slug}`;
  const curlExample = `curl -s ${metadataUrl} | jq '.version, .platforms'`;
  const commandExample = `curl -s ${metadataUrl} | jq -r '.platforms.linux.commands.curl'`;

  const links = [
    { href: metadataUrl, label: '查看 JSON' },
    { href: `${API_BASE}/api/software/${slug}/version-evidence`, label: '版本依据' },
    { href: `${API_BASE}/api/ai/search?q=${encodeURIComponent(software.name)}`, label: 'AI 搜索' },
    { href: `${API_BASE}/mcp`, label: 'MCP 服务' },
    { href: `${API_BASE}/llms.txt`, label: 'llms.txt' },
    { href: `${API_BASE}/feed.xml`, label: 'RSS 订阅' },
    { href: `${API_BASE}/feed.json`, label: 'JSON Feed' },
    { href: `${API_BASE}/openapi.json`, label: 'OpenAPI 规范' },
  ];

  return (
    <article className="content-card dev-panel">
      {/* 脚本 / CI 场景才用得到，默认收起，避免普通用户在一堆接口地址前发懵 */}
      <details className="fold-panel">
        <summary className="fold-summary">
          <span className="fold-summary-main">
            <h2 className="content-card-title">
              <span className="cc-icon">{'\u003C\u002F\u003E'}</span>
              开发者接口
              <span className="fold-tag">脚本 / 自动化</span>
            </h2>
            <span className="fold-sub">
              用脚本获取版本与各平台下载地址、订阅更新；普通用户无需查看。
            </span>
          </span>
          <span className="fold-toggle" aria-hidden="true">{'\u25be'}</span>
        </summary>
        <div className="content-card-body">
        <div className="oneline-cmd-row">
          <span className="oneline-cmd-label">元数据 API</span>
          <div className="swap-flat-cmd">
            <CodeText text={metadataUrl} />
          </div>
          <CopyButton text={metadataUrl} label="复制" copiedLabel="已复制" />
        </div>

        <details className="dev-more">
          <summary className="dev-more-summary">
            curl 示例、接口索引与字段说明
            <span className="dev-more-state">{links.length} 个入口</span>
          </summary>
          <div className="dev-more-body">
            <div className="oneline-cmd-row">
              <span className="oneline-cmd-label">curl 示例</span>
              <div className="swap-flat-cmd">
                <CodeText text={curlExample} />
              </div>
              <CopyButton text={curlExample} label="复制" copiedLabel="已复制" />
            </div>

            <div className="oneline-cmd-row">
              <span className="oneline-cmd-label">下载命令</span>
              <div className="swap-flat-cmd">
                <CodeText text={commandExample} />
              </div>
              <CopyButton text={commandExample} label="复制" copiedLabel="已复制" />
            </div>

            <div className="dev-panel-links">
              {links.map((link) => (
                <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">
                  {link.label}
                </a>
              ))}
            </div>

            <p className="oneline-hint">
              元数据包含版本、各平台成品下载地址、按架构拆分链接、下载/校验命令、SHA256 与相关端点；
              「版本依据」返回最近核对时间、上游来源与可信度，可直接判断是否最新。
              AI 搜索支持自然语言（如“免费的视频剪辑软件 windows”），MCP 服务可供 Claude/Cursor 等客户端直接调用；
              OpenAPI 规范可直接用于生成 SDK 或导入接口工具。
            </p>
          </div>
        </details>
        </div>
      </details>
    </article>
  );
}
