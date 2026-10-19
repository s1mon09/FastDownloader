import { useState, useMemo } from 'react';
import type { Platform, SoftwareEntry } from '../types';
import {
  getInstallCommands,
  INSTALL_PLATFORM_ORDER,
  INSTALL_PLATFORM_LABELS,
} from '../installCommands';
import { getSupportedPlatforms, resolveInitialPlatform } from '../platform';
import CopyButton from './CopyButton';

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

  // 默认选中：本机系统若在可用平台中，否则选首个
  const [activePlatform, setActivePlatform] = useState<Platform>(() => {
    const detected = resolveInitialPlatform(getSupportedPlatforms(software));
    const withCommands = new Set(commands.map((c) => c.platform));
    return withCommands.has(detected) ? detected : commands[0]?.platform ?? 'windows';
  });

  if (commands.length === 0 || platforms.length === 0) return null;

  const platformCommands = commands.filter((c) => c.platform === activePlatform);

  return (
    <article className="content-card oneline-install">
      <header className="content-card-head">
        <h2 className="content-card-title">
          <span className="cc-icon">{'\u2325'}</span>
          一条命令安装
        </h2>
        <p className="content-card-sub">
          已按你的系统预选包管理器，复制下面任意一条命令粘贴到终端执行即可安装。
          包管理器中的版本由社区仓库维护，可能与官网最新版略有差异。
        </p>
      </header>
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

        <div className="oneline-cmd-list">
          {platformCommands.map((cmd) => (
            <div className="oneline-cmd-row" key={cmd.manager}>
              <span className="oneline-cmd-label">{cmd.label}</span>
              <div className="swap-flat-cmd">
                <code>{cmd.command}</code>
                <CopyButton text={cmd.command} label="复制" copiedLabel="已复制" />
              </div>
            </div>
          ))}
        </div>

        <p className="oneline-hint">
          {activePlatform === 'windows'
            ? 'winget 为 Windows 10/11 内置；scoop 与 choco 需先安装对应包管理器。'
            : activePlatform === 'macos'
              ? 'Homebrew 需先按 brew.sh 指引安装，再执行上面的命令。'
              : 'apt 适用于 Debian / Ubuntu 系；snap 需系统已启用 snapd。'}
        </p>
      </div>
    </article>
  );
}
