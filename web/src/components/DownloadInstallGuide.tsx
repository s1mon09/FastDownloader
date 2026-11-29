import { useMemo, useState } from 'react';
import type { Platform, SoftwareEntry } from '../types';
import { getInstallCommands } from '../installCommands';
import { fileNameFromUrl } from '../utils';
import CopyButton from './CopyButton';

interface DownloadInstallGuideProps {
  software: SoftwareEntry;
  platform: Platform;
  downloadUrl: string | null;
}

interface InstallGuide {
  steps: string;
  command?: string;
}

function buildInstallGuide(platform: Platform, downloadUrl: string | null): InstallGuide {
  const fileName = fileNameFromUrl(downloadUrl) || '安装包';
  const lowerName = fileName.toLowerCase();

  if (platform === 'windows') {
    if (lowerName.endsWith('.msi')) {
      return {
        steps: '双击 MSI 安装包按向导完成安装；若 Windows SmartScreen 提示风险，请先核对 SHA-256，再选择“更多信息 → 仍要运行”。',
        command: `msiexec /i "${fileName}"`,
      };
    }
    if (lowerName.endsWith('.zip')) {
      return { steps: '先解压 ZIP，再运行其中的安装程序；不要把压缩包本身当作安装程序。' };
    }
    return {
      steps: '双击下载的 EXE 安装程序，按向导完成安装；若 SmartScreen 提示风险，请先核对 SHA-256，再选择“更多信息 → 仍要运行”。',
    };
  }

  if (platform === 'macos') {
    if (lowerName.endsWith('.dmg')) {
      return {
        steps: '双击 DMG，将应用拖入“应用程序”。首次打开若被 Gatekeeper 拦截，请先核对 SHA-256，再到“系统设置 → 隐私与安全性”中允许运行。',
      };
    }
    if (lowerName.endsWith('.pkg')) {
      return {
        steps: '双击 PKG 安装包，按安装向导完成。若系统提示无法验证开发者，请先核对 SHA-256，再决定是否继续安装。',
      };
    }
    if (lowerName.endsWith('.zip')) {
      return { steps: '解压 ZIP 后，把其中的 .app 应用拖入“应用程序”即可。' };
    }
    return { steps: '下载完成后打开安装包，按系统提示完成安装；若被 Gatekeeper 拦截，请先核对 SHA-256。' };
  }

  if (lowerName.endsWith('.deb')) {
    return {
      steps: 'Debian / Ubuntu 系可在文件所在目录打开终端，执行右侧命令安装；执行前请核对 SHA-256。',
      command: `sudo apt install "./${fileName}"`,
    };
  }
  if (lowerName.endsWith('.rpm')) {
    return {
      steps: 'Fedora / RHEL 系可在文件所在目录执行右侧命令；openSUSE 可将 dnf 替换为 zypper。执行前请核对 SHA-256。',
      command: `sudo dnf install "./${fileName}"`,
    };
  }
  if (lowerName.endsWith('.appimage')) {
    return {
      steps: 'AppImage 无需安装到系统。先核对 SHA-256，再在文件所在目录执行右侧命令赋予运行权限并启动。',
      command: `chmod +x "./${fileName}" && "./${fileName}"`,
    };
  }
  if (lowerName.endsWith('.sh')) {
    return {
      steps: '这是安装脚本。请先核对 SHA-256 并确认来源可信，再在文件所在目录执行右侧命令。',
      command: `chmod +x "./${fileName}" && "./${fileName}"`,
    };
  }
  if (/\.(?:tar\.gz|tgz|tar\.xz|txz)$/.test(lowerName)) {
    return { steps: '这是源码或绿色软件压缩包。先解压，再按目录内 README 或 install 脚本操作，不要直接运行压缩包。' };
  }
  return { steps: '下载完成后按文件类型操作：DEB/RPM 用系统包管理器安装，AppImage 赋予运行权限，压缩包先解压再查看说明。' };
}

export default function DownloadInstallGuide({ software, platform, downloadUrl }: DownloadInstallGuideProps) {
  const [open, setOpen] = useState(false);
  const guide = useMemo(() => buildInstallGuide(platform, downloadUrl), [platform, downloadUrl]);
  const packageCommand = useMemo(
    () => getInstallCommands(software).find((command) => command.platform === platform),
    [software, platform],
  );

  return (
    <div className="dl-advanced">
      <button
        type="button"
        className="dl-advanced-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className={`dl-advanced-caret${open ? ' open' : ''}`} aria-hidden="true">▸</span>
        下载后怎么安装
        {packageCommand && <span className="dl-advanced-count">命令</span>}
      </button>
      {open && (
        <>
          <div className="dl-installer-notice" role="note">
            <span className="dl-installer-notice-icon" aria-hidden="true">i</span>
            <div className="dl-installer-notice-body">
              <span className="dl-installer-notice-title">安装步骤</span>
              <span className="dl-installer-notice-text">{guide.steps}</span>
            </div>
          </div>
          {guide.command && (
            <div className="dl-version-bar">
              <span className="dl-version-label">终端安装</span>
              <code className="dl-sha-value">{guide.command}</code>
              <CopyButton
                text={guide.command}
                label="复制安装命令"
                copiedLabel="已复制命令"
                className="dl-sha-copy"
              />
            </div>
          )}
          {packageCommand && (
            <div className="dl-version-bar">
              <span className="dl-version-label">{packageCommand.label}</span>
              <code className="dl-sha-value">{packageCommand.command}</code>
              <CopyButton
                text={packageCommand.command}
                label={`复制 ${packageCommand.label} 安装命令`}
                copiedLabel="已复制命令"
                className="dl-sha-copy"
              />
              <span className="dl-primary-tools-hint">社区版本可能与官网略有差异</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
