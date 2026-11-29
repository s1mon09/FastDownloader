import CopyButton from './CopyButton';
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
 */
export default function DeveloperPanel({ software }: { software: SoftwareEntry }) {
  const slug = softwareSlug(software.id);
  const metadataUrl = `${API_BASE}/api/software/${slug}`;
  const curlExample = `curl -s ${metadataUrl} | jq '.version, .platforms'`;
  const commandExample = `curl -s ${metadataUrl} | jq -r '.platforms.linux.commands.curl'`;

  return (
    <article className="content-card dev-panel">
      <header className="content-card-head">
        <h2 className="content-card-title">
          <span className="cc-icon">{'\u003C\u002F\u003E'}</span>
          开发者接口
        </h2>
        <p className="content-card-sub">
          用脚本获取本软件的版本、各平台下载地址、下载命令与校验状态，或订阅更新自动发现新版本。
        </p>
      </header>
      <div className="content-card-body">
        <div className="oneline-cmd-row">
          <span className="oneline-cmd-label">元数据 API</span>
          <div className="swap-flat-cmd">
            <code>{metadataUrl}</code>
            <CopyButton text={metadataUrl} label="复制" copiedLabel="已复制" />
          </div>
        </div>

        <div className="oneline-cmd-row">
          <span className="oneline-cmd-label">curl 示例</span>
          <div className="swap-flat-cmd">
            <code>{curlExample}</code>
            <CopyButton text={curlExample} label="复制" copiedLabel="已复制" />
          </div>
        </div>

        <div className="oneline-cmd-row">
          <span className="oneline-cmd-label">下载命令</span>
          <div className="swap-flat-cmd">
            <code>{commandExample}</code>
            <CopyButton text={commandExample} label="复制" copiedLabel="已复制" />
          </div>
        </div>

        <div className="dev-panel-links">
          <a href={metadataUrl} target="_blank" rel="noopener noreferrer">
            查看 JSON
          </a>
          <a href={`${API_BASE}/api/software/${slug}/version-evidence`} target="_blank" rel="noopener noreferrer">
            版本依据
          </a>
          <a href={`${API_BASE}/api/ai/search?q=${encodeURIComponent(software.name)}`} target="_blank" rel="noopener noreferrer">
            AI 搜索
          </a>
          <a href={`${API_BASE}/mcp`} target="_blank" rel="noopener noreferrer">
            MCP 服务
          </a>
          <a href={`${API_BASE}/llms.txt`} target="_blank" rel="noopener noreferrer">
            llms.txt
          </a>
          <a href={`${API_BASE}/feed.xml`} target="_blank" rel="noopener noreferrer">
            RSS 订阅
          </a>
          <a href={`${API_BASE}/feed.json`} target="_blank" rel="noopener noreferrer">
            JSON Feed
          </a>
          <a href={`${API_BASE}/openapi.json`} target="_blank" rel="noopener noreferrer">
            OpenAPI 规范
          </a>
        </div>

        <p className="oneline-hint">
          元数据包含版本、各平台成品下载地址、按架构拆分链接、下载/校验命令、SHA256 与相关端点；
          「版本依据」返回最近核对时间、上游来源与可信度，可直接判断是否最新。
          AI 搜索支持自然语言（如“免费的视频剪辑软件 windows”），MCP 服务可供 Claude/Cursor 等客户端直接调用；
          OpenAPI 规范可直接用于生成 SDK 或导入接口工具。
        </p>
      </div>
    </article>
  );
}
