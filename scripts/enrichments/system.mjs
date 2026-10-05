/**
 * system 类软件的 platformUrls / versionSync 配置
 *
 * 新增软件：在此对象内追加一条 `'<id>': { platformUrls?, versionSync, checksums? }`。
 * id 必须与 workers/src/data/catalog.json 中的条目 id 一致。
 */
export default {
  '7zip-26.02': {
    platformUrls: {
      windows: 'https://github.com/ip7z/7zip/releases/download/{version}/7z{version_no_v_dot}-x64.exe',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'ip7z/7zip',
    },
  },
  'rufus-4.15': {
    platformUrls: {
      windows: 'https://github.com/pbatard/rufus/releases/download/v{version}/rufus-{version}.exe',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'pbatard/rufus',
      assetMatch: {
        windows: '^rufus-[\\d.]+\\.exe$',
      },
    },
  },
  'ventoy-1.1.17': {
    platformUrls: {
      windows: 'https://github.com/ventoy/Ventoy/releases/download/v{version}/ventoy-{version}-windows.zip',
      linux: 'https://github.com/ventoy/Ventoy/releases/download/v{version}/ventoy-{version}-linux.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'ventoy/Ventoy',
      assetMatch: {
        windows: '^ventoy-[\\d.]+-windows\\.zip$',
        linux: '^ventoy-[\\d.]+-linux\\.tar\\.gz$',
      },
    },
  },
  sharex: {
    platformUrls: {
      windows:
        'https://github.com/ShareX/ShareX/releases/download/v{version}/ShareX-{version}-setup-x64.exe',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'ShareX/ShareX',
      assetMatch: {
        windows: '^ShareX-[\\d.]+-setup-x64\\.exe$',
      },
    },
  },
  sumatrapdf: {
    platformUrls: {
      windows:
        'https://www.sumatrapdfreader.org/dl/rel/{version}/SumatraPDF-{version}-64-install.exe',
    },
    versionSync: {
      type: 'text',
      // 官网首页标题中的 "SumatraPDF X.Y.Z" 即当前版本（GitHub tag 形如 3.6.1rel 且无资产，不用）。
      url: 'https://www.sumatrapdfreader.org/download-free-pdf-viewer',
      regex: 'SumatraPDF\\s+([0-9.]+)',
    },
  },
  everything: {
    platformUrls: {
      windows: 'https://www.voidtools.com/Everything-{version}.x64-Setup.exe',
    },
    versionSync: {
      type: 'text',
      // 官网下载页正文中的正式版安装包名（正则锚定 .x64-Setup.exe，避开页面同时列出的 Beta 版）。
      url: 'https://www.voidtools.com/downloads/',
      regex: 'Everything-([0-9.]+)\\.x64-Setup\\.exe',
    },
  },
  virtualbox: {
    // VirtualBox 路径含递增的 build 号（如 175154），无法由版本号推导，
    // 故整组静态写死；升级时需同时更新 version 与三条链接。
    platformUrls: {
      windows:
        'https://download.virtualbox.org/virtualbox/7.2.20/VirtualBox-7.2.20-175154-Win.exe',
      macos:
        'https://download.virtualbox.org/virtualbox/7.2.20/VirtualBox-7.2.20-175154-OSX.dmg',
      linux:
        'https://download.virtualbox.org/virtualbox/7.2.20/VirtualBox-7.2.20-175154-Linux_amd64.run',
    },
    // 下载路径同时含版本与递增 build 号（175154），且 LATEST.TXT 与官网显示的轨道不一致，
    // 单版本号无法重建链接，故保留静态。
    versionSync: { type: 'static' },
  },
  powertoys: {
    platformUrls: {
      windows:
        'https://github.com/microsoft/PowerToys/releases/download/v{version}/PowerToysUserSetup-{version}-x64.exe',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'microsoft/PowerToys',
      // 仅提供用户级安装包（无需管理员），避免与机器级 PowerToysSetup-* 混淆
      assetMatch: {
        windows: '^PowerToysUserSetup-[\\d.]+-x64\\.exe$',
      },
    },
  },
  sysinternals: {
    platformUrls: {
      // 微软官方固定直链，无版本号，始终指向最新工具合集
      windows: 'https://download.sysinternals.com/files/SysinternalsSuite.zip',
    },
    // 微软未提供任何版本号/manifest 端点，无法获取当前版本，故保留静态。
    versionSync: { type: 'static' },
  },
};
