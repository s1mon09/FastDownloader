import { useState, useMemo } from 'react';
import type { Platform, SoftwareEntry } from '../types';
import {
  getInstallCommands,
  INSTALL_PLATFORM_ORDER,
  INSTALL_PLATFORM_LABELS,
} from '../installCommands';
import type { InstallCommand } from '../installCommands';
import { getSupportedPlatforms, resolveInitialPlatform } from '../platform';
import CopyButton from './CopyButton';
import CodeText from './CodeText';

/**
 * 详情页「一条命令安装」板块
 *
 * 针对已识别的操作系统，给出对应包管理器（winget / scoop / choco / brew / apt / snap）
 * 的一行安装命令，用户复制即可执行。命令按平台分组，页面打开时默认选中本机系统。
 *
 * 数据由 installCommands.ts 维护，仅覆盖「包名稳定、社区长期维护」的软件；
 * 未收录的软件不渲染该板块，避免给出错误的安装命令。
 */
export default function OneLineInstall({ software }: { software: SoftwareEntry }) {
  const commands = useMemo(() => getInstallCommands(software), [software]);

  // 可用平台：软件支持的平台 ∩ 提供安装命令的平台，并保持固定展示顺序
  const platforms = useMemo(() => {
    const withCommands = new Set(commands.map((c) => c.platform));
    const supported = new Set(getSupportedPlatforms(software));
    const list = INSTALL_PLATFORM_ORDER.filter((p) => withCommands.has(p));
    // 优先只展示「软件宣称支持」的平台；若全都不支持（数据不一致）则回退展示全部有命令的平台
    const supportedOnly = list.filter((p) => supported.has(p));
    return supportedOnly.length > 0 ? supportedOnly : list;
  }, [commands, software]);

  // 默认选中：本机系统若在可用平台中，否则选首个提供命令的平台
  const [activePlatform, setActivePlatform] = useState<Platform>(() => {
    const detected = resolveInitialPlatform(getSupportedPlatforms(software));
    const withCommands = new Set(commands.map((c) => c.platform));
    if (withCommands.has(detected)) return detected;
    return INSTALL_PLATFORM_ORDER.find((p) => withCommands.has(p)) ?? 'windows';
  });

  // 跨平台命令：npm / pipx / cargo / go / Docker，与当前操作系统无关
  const crossPlatformCommands = useMemo(
    () => commands.filter((cmd) => cmd.platform === 'any'),
    [commands],
  );

  const renderCommandRow = (cmd: InstallCommand) => (
    <div className="oneline-cmd-row" key={cmd.manager}>
      <span className="oneline-cmd-label">{cmd.label}</span>
      <div className="swap-flat-cmd">
        <CodeText text={cmd.command} />
      </div>
      <CopyButton text={cmd.command} label="复制" copiedLabel="已复制" />
    </div>
  );

  if (commands.length === 0 || (platforms.length === 0 && crossPlatformCommands.length === 0)) {
    return null;
  }

  const platformCommands = commands.filter((c) => c.platform === activePlatform);

  return (
    <article className="content-card oneline-install">
      {/* 面向普通用户默认收起：终端命令对多数访客是干扰，需要的人点开即可 */}
      <details className="fold-panel">
        <summary className="fold-summary">
          <span className="fold-summary-main">
            <h2 className="content-card-title">
              <span className="cc-icon">{'\u2325'}</span>
              一条命令安装
              <span className="fold-tag">适合熟悉命令行的用户</span>
            </h2>
            <span className="fold-sub">
              用包管理器一行命令安装，自动跟随系统；普通用户直接用页面上的下载按钮即可。
            </span>
          </span>
          <span className="fold-toggle" aria-hidden="true">{'\u25be'}</span>
        </summary>
        <div className="content-card-body">
        {platforms.length > 1 && (
          <div className="swap-pf-tabs" role="tablist" aria-label="选择操作系统">
            {platforms.map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={activePlatform === p}
                className={`swap-pf-tab ${activePlatform === p ? 'active' : ''}`}
                onClick={() => setActivePlatform(p)}
              >
                {INSTALL_PLATFORM_LABELS[p]}
              </button>
            ))}
          </div>
        )}

        {platformCommands.length > 0 && (
          <div className="oneline-cmd-list">
            {platformCommands.map(renderCommandRow)}
          </div>
        )}

        {crossPlatformCommands.length > 0 && (
          <div className="oneline-any">
            <p className="oneline-any-title">跨平台安装（任何系统可用）</p>
            <div className="oneline-cmd-list">
              {crossPlatformCommands.map(renderCommandRow)}
            </div>
            <p className="oneline-hint">
              npm / pipx / cargo / go / Docker 命令与操作系统无关，需先安装对应工具链；
              适合开发者用统一方式管理版本。
            </p>
          </div>
        )}

        {platformCommands.length > 0 && (
          <p className="oneline-hint">
            {activePlatform === 'windows'
              ? 'winget 为 Windows 10/11 内置；scoop 与 choco 需先安装对应包管理器。'
              : activePlatform === 'macos'
                ? 'Homebrew 需先按 brew.sh 指引安装，再执行上面的命令。'
                : 'apt 适用于 Debian / Ubuntu 系；snap 需系统已启用 snapd。'}
          </p>
        )}
        </div>
      </details>
    </article>
  );
}
