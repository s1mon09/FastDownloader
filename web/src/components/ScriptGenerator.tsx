import { useEffect, useMemo, useRef, useState } from 'react';
import type { GuideEntry, GuideListItem, MirrorOption, Platform } from '../types';
import { getGuide } from '../api';
import CopyButton from './CopyButton';
import { SectionExplainer } from './Explainer';

/**
 * 一键换源脚本生成器
 *
 * 把「换源指南」里逐个复制的命令，合成为一份可直接执行的脚本：
 * 选好包管理器与镜像偏好 → 生成脚本 → 一键复制 / 下载。
 * 脚本只修改各包管理器的配置文件，末尾附带回滚命令（注释形式），可随时还原。
 *
 * 说明：脚本命令与指南页完全一致（同一份 guides.json 数据），因此不会出现
 * 「指南里能跑、脚本里报错」的偏差。个别包管理器（如 Maven）的换源命令是
 * Bash heredoc 语法，在 Windows PowerShell 下无法直接执行，脚本中会以注释提示。
 */

/** 镜像偏好选项：auto 表示各管理器使用其列表里的首选镜像 */
const PROVIDER_OPTIONS: { key: string; label: string }[] = [
  { key: 'auto', label: '跟随推荐' },
  { key: '华为云', label: '优先华为云' },
  { key: '阿里云', label: '优先阿里云' },
  { key: '清华大学', label: '优先清华' },
  { key: '中国科技大学', label: '优先中科大' },
];

/** 命令是否包含 heredoc（Bash 专有语法，PowerShell 下不可直接执行） */
function isHeredoc(cmd: string): boolean {
  return cmd.includes('<<');
}

/** 取出某个管理器的镜像列表（无 mirrors 时回退到默认字段） */
function mirrorsOf(guide: GuideEntry): MirrorOption[] {
  if (guide.mirrors && guide.mirrors.length > 0) return guide.mirrors;
  return [
    {
      name: '默认',
      url: guide.mirror,
      commands: guide.commands,
      configFile: guide.configFile,
    },
  ];
}

/** 按偏好挑选镜像；未命中偏好时回退到列表首个（推荐项） */
function pickMirror(guide: GuideEntry, preference: string): MirrorOption {
  const mirrors = mirrorsOf(guide);
  if (preference !== 'auto') {
    const hit = mirrors.find((m) => m.name.includes(preference));
    if (hit) return hit;
  }
  return mirrors[0];
}

interface ScriptGeneratorProps {
  /** 包管理器列表（来自 /api/guides） */
  managers: GuideListItem[];
  /** 当前目标平台（与指南页共享，用于决定脚本语法与后缀） */
  platform: Platform;
  onPlatformChange: (p: Platform) => void;
}

const PLATFORM_TABS: { key: Platform; label: string }[] = [
  { key: 'windows', label: 'Windows (PowerShell)' },
  { key: 'macos', label: 'macOS (Bash)' },
  { key: 'linux', label: 'Linux (Bash)' },
];

export default function ScriptGenerator({ managers, platform, onPlatformChange }: ScriptGeneratorProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [preference, setPreference] = useState('auto');
  const [generating, setGenerating] = useState(false);
  const [script, setScript] = useState('');
  const [summary, setSummary] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  // managers 异步加载完成后首次默认全选（只执行一次，之后不覆盖用户的手动选择）
  const initialized = useRef(false);
  useEffect(() => {
    if (!initialized.current && managers.length > 0) {
      initialized.current = true;
      setSelected(new Set(managers.map((m) => m.manager)));
    }
  }, [managers]);

  const allSelected = useMemo(
    () => managers.length > 0 && managers.every((m) => selected.has(m.manager)),
    [managers, selected],
  );

  const toggle = (manager: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(manager)) next.delete(manager);
      else next.add(manager);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected(allSelected ? new Set() : new Set(managers.map((m) => m.manager)));
  };

  const generate = async () => {
    const picked = managers.filter((m) => selected.has(m.manager));
    if (picked.length === 0) {
      setError('请至少选择一个包管理器');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      // 逐个拉取详情（getGuide 已在别处按 manager 命中，数据量小）
      const details = await Promise.all(picked.map((m) => getGuide(m.manager).catch(() => null)));
      const guides = details.filter((g): g is GuideEntry => g !== null);
      if (guides.length === 0) {
        setError('获取换源配置失败，请稍后重试');
        return;
      }
      const isWindows = platform === 'windows';
      const stamp = new Date().toLocaleString('zh-CN', { hour12: false });
      const lines: string[] = [];

      if (isWindows) {
        lines.push('# 一键换源脚本（Windows / PowerShell）');
        lines.push(`# 生成时间：${stamp} | 来源：镜像下载加速平台 /guides`);
        lines.push('# 说明：依次切换下列包管理器到国内镜像源，仅修改配置文件，可随时回滚。');
        lines.push("# 若提示脚本被禁用，可在当前窗口临时放行：Set-ExecutionPolicy -Scope Process Bypass");
        lines.push('');
      } else {
        lines.push('#!/usr/bin/env bash');
        lines.push('# 一键换源脚本（macOS / Linux）');
        lines.push(`# 生成时间：${stamp} | 来源：镜像下载加速平台 /guides`);
        lines.push('# 说明：依次切换下列包管理器到国内镜像源，仅修改配置文件，可随时回滚。');
        lines.push('set -u');
        lines.push('');
      }

      const rollbacks: string[] = [];
      const usedSummary: string[] = [];
      const skipped: string[] = [];

      for (const g of guides) {
        const mirror = pickMirror(g, preference);
        usedSummary.push(`${g.displayName} → ${mirror.name}`);
        if (isWindows) {
          lines.push(`Write-Host "==> ${g.displayName} | ${mirror.name}" -ForegroundColor Cyan`);
        } else {
          lines.push(`echo "==> ${g.displayName} | ${mirror.name}"`);
        }
        for (const cmd of mirror.commands) {
          if (isWindows && isHeredoc(cmd)) {
            lines.push(`# [需手动] ${g.displayName} 的换源命令为 Bash heredoc 语法，请在 WSL / Git Bash 中执行，或按指南「配置文件」区块手动编辑。`);
            skipped.push(g.displayName);
            continue;
          }
          lines.push(cmd);
        }
        lines.push('');
        if (g.rollback) rollbacks.push(g.rollback);
      }

      if (rollbacks.length > 0) {
        lines.push('# ---------------- 回滚（如需恢复官方源，取消注释后执行） ----------------');
        for (const rb of rollbacks) lines.push(`# ${rb}`);
        lines.push('');
      }

      setScript(lines.join('\n'));
      setSummary(usedSummary);
      setError(skipped.length > 0 ? `以下条目需手动处理：${skipped.join('、')}` : null);
    } catch {
      setError('生成脚本失败，请稍后重试');
    } finally {
      setGenerating(false);
    }
  };

  const download = () => {
    const filename = platform === 'windows' ? 'switch-mirror.ps1' : platform === 'macos' ? 'switch-mirror-macos.sh' : 'switch-mirror-linux.sh';
    const blob = new Blob([script], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="section reveal" style={{ marginBottom: 20 }}>
      <div className="section-title">
        🧩 一键换源脚本生成器
      </div>
      <SectionExplainer>
        <b>做什么？</b>勾选要换源的包管理器 → 生成一份脚本 → 复制或下载后<b>一次性执行</b>，
        免去逐个复制命令。脚本只改配置文件，末尾附回滚命令，不卸载任何软件。
      </SectionExplainer>

      {/* 目标平台 */}
      <div className="path-tabs" role="tablist" aria-label="脚本目标平台">
        {PLATFORM_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={platform === t.key}
            className={`path-tab ${platform === t.key ? 'active' : ''}`}
            onClick={() => onPlatformChange(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 包管理器多选 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '12px 0 6px' }}>
        <span className="tool-label" style={{ margin: 0 }}>
          选择包管理器（已选 {selected.size}/{managers.length}）
        </span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={toggleAll} disabled={managers.length === 0}>
          {allSelected ? '清空' : '全选'}
        </button>
      </div>
      <div className="mirror-mgr-list">
        {managers.map((m) => (
          <button
            key={m.manager}
            type="button"
            className={`mirror-mgr-chip ${selected.has(m.manager) ? 'active' : ''}`}
            onClick={() => toggle(m.manager)}
            aria-pressed={selected.has(m.manager)}
          >
            {m.displayName || m.manager}
          </button>
        ))}
      </div>

      {/* 镜像偏好 + 生成 */}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', margin: '14px 0 10px' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="tool-label" style={{ margin: 0 }}>镜像偏好</span>
          <select value={preference} onChange={(e) => setPreference(e.target.value)} disabled={generating}>
            {PROVIDER_OPTIONS.map((o) => (
              <option key={o.key} value={o.key}>{o.label}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn btn-cyan btn-sm"
          onClick={generate}
          disabled={generating || managers.length === 0 || selected.size === 0}
        >
          {generating ? '生成中...' : '⚙ 生成脚本'}
        </button>
      </div>

      {error && (
        <div className="env-hint" style={{ borderColor: 'var(--neon-yellow)' }}>
          <span className="prompt">{'!'}</span> {error}
        </div>
      )}

      {script && (
        <>
          {summary.length > 0 && (
            <div className="env-hint">
              <span className="prompt">{'>'}</span>
              已为 {summary.length} 个包管理器生成脚本：{summary.join('；')}
            </div>
          )}
          <div className="code-block" style={{ marginTop: 12 }}>
            <div className="code-head">
              <span className="fname">
                {platform === 'windows' ? 'switch-mirror.ps1' : platform === 'macos' ? 'switch-mirror-macos.sh' : 'switch-mirror-linux.sh'}
              </span>
              <span style={{ display: 'flex', gap: 8 }}>
                <CopyButton text={script} label="复制脚本" />
                <button type="button" className="btn btn-ghost btn-sm" onClick={download}>
                  ⬇ 下载
                </button>
              </span>
            </div>
            <pre className="code-body" style={{ maxHeight: 340, overflow: 'auto' }}>{script}</pre>
          </div>
        </>
      )}
    </div>
  );
}