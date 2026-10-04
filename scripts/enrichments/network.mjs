/**
 * network 类软件的 platformUrls / versionSync 配置
 *
 * 新增软件：在此对象内追加一条 `'<id>': { platformUrls?, versionSync, checksums? }`。
 * id 必须与 workers/src/data/catalog.json 中的条目 id 一致。
 */
export default {
  'frp-0.71.0': {
    platformUrls: {
      windows: 'https://github.com/fatedier/frp/releases/download/v{version}/frp_{version}_windows_amd64.tar.gz',
      macos: 'https://github.com/fatedier/frp/releases/download/v{version}/frp_{version}_darwin_amd64.tar.gz',
      linux: 'https://github.com/fatedier/frp/releases/download/v{version}/frp_{version}_linux_amd64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'fatedier/frp',
      assetMatch: {
        windows: '^frp_[\\d.]+_windows_amd64\\.tar\\.gz$',
        macos: '^frp_[\\d.]+_darwin_amd64\\.tar\\.gz$',
        linux: '^frp_[\\d.]+_linux_amd64\\.tar\\.gz$',
      },
    },
  },
  'sing-box-1.14.2': {
    platformUrls: {
      windows: 'https://github.com/SagerNet/sing-box/releases/download/v{version}/sing-box-{version}-windows-amd64.zip',
      macos: 'https://github.com/SagerNet/sing-box/releases/download/v{version}/sing-box-{version}-darwin-amd64.tar.gz',
      linux: 'https://github.com/SagerNet/sing-box/releases/download/v{version}/sing-box-{version}-linux-amd64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'SagerNet/sing-box',
      assetMatch: {
        windows: '^sing-box-[\\d.]+-windows-amd64\\.zip$',
        macos: '^sing-box-[\\d.]+-darwin-amd64\\.tar\\.gz$',
        linux: '^sing-box-[\\d.]+-linux-amd64\\.tar\\.gz$',
      },
    },
  },
  'clash-verge-rev-2.5.7': {
    platformUrls: {
      windows: 'https://github.com/clash-verge-rev/clash-verge-rev/releases/download/v{version}/Clash.Verge_{version}_x64-setup.exe',
      macos: 'https://github.com/clash-verge-rev/clash-verge-rev/releases/download/v{version}/Clash.Verge_{version}_x64.dmg',
      linux: 'https://github.com/clash-verge-rev/clash-verge-rev/releases/download/v{version}/Clash.Verge_{version}_amd64.deb',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'clash-verge-rev/clash-verge-rev',
      assetMatch: {
        windows: '^Clash\\.Verge_[\\d.]+_x64-setup\\.exe$',
        macos: '^Clash\\.Verge_[\\d.]+_x64\\.dmg$',
        linux: '^Clash\\.Verge_[\\d.]+_amd64\\.deb$',
      },
    },
  },
  qbittorrent: {
    // macOS 资产只在 SourceForge 发布（GitHub 无 mac 资产），且 mac 构建滞后于
    // Windows/Linux，故写死当前最新的 5.2.3 固定地址。
    platformUrls: {
      windows:
        'https://github.com/qbittorrent/qBittorrent/releases/download/release-{version}/qbittorrent_{version}_x64_setup.exe',
      linux:
        'https://github.com/qbittorrent/qBittorrent/releases/download/release-{version}/qbittorrent-{version}_x86_64.AppImage',
      macos:
        'https://sourceforge.net/projects/qbittorrent/files/qbittorrent-mac/qbittorrent-5.2.3/qbittorrent-5.2.3.dmg/download',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'qbittorrent/qBittorrent',
      assetMatch: {
        windows: '^qbittorrent_[\\d.]+_x64_setup\\.exe$',
        linux: '^qbittorrent-[\\d.]+_x86_64\\.AppImage$',
      },
    },
  },
  transmission: {
    platformUrls: {
      windows:
        'https://github.com/transmission/transmission/releases/download/{version}/transmission-{version}-x64.msi',
      macos:
        'https://github.com/transmission/transmission/releases/download/{version}/Transmission-{version}.dmg',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'transmission/transmission',
      assetMatch: {
        windows: '^transmission-[\\d.]+-x64\\.msi$',
        macos: '^Transmission-[\\d.]+\\.dmg$',
      },
    },
  },
  wireshark: {
    platformUrls: {
      windows: 'https://www.wireshark.org/download/win64/Wireshark-{version}-x64.exe',
      // 4.6.x 的 macOS 包为通用版，文件名不带 Arm/Intel 后缀
      macos: 'https://www.wireshark.org/download/osx/Wireshark%20{version}.dmg',
    },
    versionSync: { type: 'static' },
  },
  winscp: {
    platformUrls: {
      // 官方直链（末尾 /download 为必须，否则 302 到 HTML 说明页）。
      // 注意：winscp.net 与 SourceForge 均部署在 Cloudflare 且开启机器人防护，
      // Cloudflare Workers 出口访问会被拒绝（代理下载返回 502），
      // 因此该条目下载按钮不可用，仅作为「官方来源指引」展示。
      windows: 'https://winscp.net/download/WinSCP-{version}-Setup.exe/download',
    },
    versionSync: { type: 'static' },
  },
  putty: {
    platformUrls: {
      windows:
        'https://the.earth.li/~sgtatham/putty/{version}/w64/putty-64bit-{version}-installer.msi',
    },
    versionSync: { type: 'static' },
  },
  anydesk: {
    platformUrls: {
      windows: 'https://download.anydesk.com/AnyDesk.exe',
    },
    versionSync: { type: 'static' },
  },
  mobaxterm: {
    platformUrls: {
      // 下载路径是内部构建号（2652026082870834），无法由版本号推导，故整串写死
      windows:
        'https://download.mobatek.net/2652026082870834/MobaXterm_Installer_v26.5.zip',
    },
    versionSync: { type: 'static' },
  },
  filezilla: {
    platformUrls: {
      windows:
        'https://download.filezilla-project.org/client/FileZilla_{version}_win64-setup.exe',
      macos:
        'https://download.filezilla-project.org/client/FileZilla_{version}_macos-x86.app.tar.bz2',
      linux:
        'https://download.filezilla-project.org/client/FileZilla_{version}_x86_64-linux-gnu.tar.bz2',
    },
    versionSync: { type: 'static' },
  },
};
