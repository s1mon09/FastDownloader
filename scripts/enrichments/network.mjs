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
  bitcomet: {
    // BitComet 的 Windows 安装包只在官网以「一次性签名的 CloudFront 链接」分发
    // （每次请求 token 都不同，形如 https://d1vnov0b4l0has.cloudfront.net/<rand>.exe），
    // 无法作为稳定直链；/archive/、/achive/ 下的 .exe 也会 302 到 not_available。
    // 因此仅收录实测可用的 macOS / Linux 官方直链，Windows 引导用户走官网。
    platformUrls: {
      macos: 'https://download.bitcomet.com/mac/BitComet_{version}.dmg',
      linux: 'https://download.bitcomet.com/linux/x86_64/BitComet-{version}-x86_64.deb',
    },
    // 官网无版本 JSON API、GitHub 无仓库。首页 <body> 的 data-version 即当前
    // Windows 正式版（如 data-version="2.22"）。注意下载页 /en/download 已 404，
    // 必须用首页 /en；且 mac/linux 版本可能分叉（各自 data-mac-version /
    // data-linux-version），本处只用 Windows 版做展示与模板基准。
    versionSync: {
      type: 'text',
      url: 'https://www.bitcomet.com/en',
      regex: 'data-version="([\\d.]+)"',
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
    versionSync: {
      type: 'text',
      // 官网下载页正文中的 "Stable Release: x.y.z"（GitLab API 抓取不稳定，不用）。
      url: 'https://www.wireshark.org/download.html',
      regex: 'Stable Release:\\s*([\\d.]+)',
    },
  },
  winscp: {
    platformUrls: {
      // 官方直链（末尾 /download 为必须，否则 302 到 HTML 说明页）。
      // 注意：winscp.net 与 SourceForge 均部署在 Cloudflare 且开启机器人防护，
      // Cloudflare Workers 出口访问会被拒绝（代理下载返回 502），
      // 因此该条目下载按钮不可用，仅作为「官方来源指引」展示。
      windows: 'https://winscp.net/download/WinSCP-{version}-Setup.exe/download',
    },
    // 下载页中当前版的安装包文件名 "WinSCP-x.y.z-Setup.exe"。
    // 因该站有 Cloudflare 防护，Worker 出口可能抓取失败，失败时同步器保持原值
    // （不写入错误版本），故无害。
    versionSync: {
      type: 'text',
      url: 'https://winscp.net/eng/downloads.php',
      regex: 'WinSCP-([\\d.]+)-Setup\\.exe',
    },
  },
  putty: {
    platformUrls: {
      windows:
        'https://the.earth.li/~sgtatham/putty/{version}/w64/putty-64bit-{version}-installer.msi',
    },
    versionSync: {
      type: 'text',
      // latest/ 目录 listing 中的 putty-x.y.tar.gz 即当前稳定版。
      url: 'https://the.earth.li/~sgtatham/putty/latest/',
      regex: 'putty-([\\d.]+)\\.tar\\.gz',
    },
  },
  anydesk: {
    platformUrls: {
      windows: 'https://download.anydesk.com/AnyDesk.exe',
    },
    versionSync: {
      type: 'text',
      // 官方 changelog.txt 首行（"<日期> - x.y.z (Windows)"）即最新 Windows 版。
      // 下载链接为固定 latest 直链，此处只用于展示版本。
      url: 'https://download.anydesk.com/changelog.txt',
      regex: '- ([\\d.]+) \\(Windows\\)',
    },
  },
  mobaxterm: {
    platformUrls: {
      // 下载路径是内部构建号（2652026082870834），无法由版本号推导，故整串写死
      windows:
        'https://download.mobatek.net/2652026082870834/MobaXterm_Installer_v26.5.zip',
    },
    // MobaXterm 下载路径含内部构建号，无法由版本号重建，且无版本接口，故保留静态。
    versionSync: { type: 'static' },
  },
  // LocalSend：开源局域网互传工具，GitHub Releases 提供三平台桌面安装包
  localsend: {
    platformUrls: {
      windows:
        'https://github.com/localsend/localsend/releases/download/v{version}/LocalSend-{version}-windows-x86-64.exe',
      macos:
        'https://github.com/localsend/localsend/releases/download/v{version}/LocalSend-{version}.dmg',
      linux:
        'https://github.com/localsend/localsend/releases/download/v{version}/LocalSend-{version}-linux-x86-64.AppImage',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'localsend/localsend',
      assetMatch: {
        // 锚定 $ 排除同版本的 -unsigned.exe 变体
        windows: '^LocalSend-[\\d.]+-windows-x86-64\\.exe$',
        macos: '^LocalSend-[\\d.]+\\.dmg$',
        linux: '^LocalSend-[\\d.]+-linux-x86-64\\.AppImage$',
      },
    },
  },
  filezilla: {
    platformUrls: {
      windows:
        'https://download.filezilla-project.org/client/FileZilla_{version}_win64_sponsored2-setup.exe',
      macos:
        'https://download.filezilla-project.org/client/FileZilla_{version}_macos-x86.app.tar.bz2',
      linux:
        'https://download.filezilla-project.org/client/FileZilla_{version}_x86_64-linux-gnu.tar.bz2',
    },
    versionSync: {
      // 官网下载页已改为 JS 前端渲染（且对非 curl UA 返回 403），
      // 改用官方 Atom 新闻订阅：标题稳定包含「FileZilla Client x.y.z released」。
      // newsfeed.php 同样拦截自定义 UA，故显式使用 curl UA。
      type: 'text',
      url: 'https://filezilla-project.org/newsfeed.php',
      regex: '<title>FileZilla Client ([0-9]+(?:\\.[0-9]+)+) released</title>',
      highest: true,
      userAgent: 'curl/8.0',
    },
  },
  // Syncthing：去中心化点对点文件同步
  syncthing: {
    platformUrls: {
      windows: 'https://github.com/syncthing/syncthing/releases/download/v{version}/syncthing-windows-amd64-v{version}.zip',
      macos: 'https://github.com/syncthing/syncthing/releases/download/v{version}/syncthing-macos-universal-v{version}.zip',
      linux: 'https://github.com/syncthing/syncthing/releases/download/v{version}/syncthing-linux-amd64-v{version}.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'syncthing/syncthing',
      assetMatch: {
        windows: '^syncthing-windows-amd64-v[\\d.]+\\.zip$',
        macos: '^syncthing-macos-universal-v[\\d.]+\\.zip$',
        linux: '^syncthing-linux-amd64-v[\\d.]+\\.tar\\.gz$',
      },
    },
  },
  // RustDesk：开源自托管远程桌面
  rustdesk: {
    platformUrls: {
      windows: 'https://github.com/rustdesk/rustdesk/releases/download/{version}/rustdesk-{version}-x86_64.exe',
      macos: 'https://github.com/rustdesk/rustdesk/releases/download/{version}/rustdesk-{version}-x86_64.dmg',
      linux: 'https://github.com/rustdesk/rustdesk/releases/download/{version}/rustdesk-{version}-x86_64.AppImage',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'rustdesk/rustdesk',
      assetMatch: {
        windows: '^rustdesk-[\\d.]+-x86_64\\.exe$',
        macos: '^rustdesk-[\\d.]+-x86_64\\.dmg$',
        linux: '^rustdesk-[\\d.]+-x86_64\\.AppImage$',
      },
    },
  },
};
