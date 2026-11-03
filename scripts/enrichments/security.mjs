/**
 * security 类软件的 platformUrls / versionSync 配置
 *
 * 新增软件：在此对象内追加一条 `'<id>': { platformUrls?, versionSync, checksums? }`。
 * id 必须与 workers/src/data/catalog.json 中的条目 id 一致。
 */
export default {
  'tor-browser': {
    // dist.torproject.org 每次发新版都会下线旧版本目录（15.0.26 在 16.0 发布后即 404），
    // 因此改用官方归档站：目录只增不减，旧版本的直链长期可用。
    // 版本源同用归档站目录列表；Tor 的大版本号是两段（如 16.0），故正则可选第三段。
    platformUrls: {
      windows:
        'https://archive.torproject.org/tor-package-archive/torbrowser/{version}/tor-browser-windows-x86_64-portable-{version}.exe',
      macos:
        'https://archive.torproject.org/tor-package-archive/torbrowser/{version}/tor-browser-macos-{version}.dmg',
      linux:
        'https://archive.torproject.org/tor-package-archive/torbrowser/{version}/tor-browser-linux-x86_64-{version}.tar.xz',
    },
    versionSync: {
      type: 'text',
      url: 'https://archive.torproject.org/tor-package-archive/torbrowser/',
      regex: 'href="(?:[^"]*/)?(\\d+\\.\\d+(?:\\.\\d+)?)/"',
      highest: true,
    },
  },
  keepassxc: {
    platformUrls: {
      windows:
        'https://github.com/keepassxreboot/keepassxc/releases/download/{version}/KeePassXC-{version}-Win64.msi',
      macos:
        'https://github.com/keepassxreboot/keepassxc/releases/download/{version}/KeePassXC-{version}-x86_64.dmg',
      linux:
        'https://github.com/keepassxreboot/keepassxc/releases/download/{version}/KeePassXC-{version}-x86_64.AppImage',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'keepassxreboot/keepassxc',
      assetMatch: {
        windows: '^KeePassXC-[\\d.]+-Win64\\.msi$',
        macos: '^KeePassXC-[\\d.]+-x86_64\\.dmg$',
        linux: '^KeePassXC-[\\d.]+-x86_64\\.AppImage$',
      },
    },
  },
  veracrypt: {
    // release tag 形如 VeraCrypt_1.26.29，normalizeVersion 已能剥离下划线产品名前缀（→1.26.29）。
    // platformUrls 仅作同步失败时的兜底，实际链接由 assetMatch 从 release.assets 精确解析。
    platformUrls: {
      windows:
        'https://github.com/veracrypt/VeraCrypt/releases/download/VeraCrypt_1.26.29/VeraCrypt_Setup_x64_1.26.29.msi',
      macos:
        'https://github.com/veracrypt/VeraCrypt/releases/download/VeraCrypt_1.26.29/VeraCrypt_1.26.29.dmg',
      linux:
        'https://github.com/veracrypt/VeraCrypt/releases/download/VeraCrypt_1.26.29/veracrypt-1.26.29-Ubuntu-24.04-amd64.deb',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'veracrypt/VeraCrypt',
      assetMatch: {
        windows: '^VeraCrypt_Setup_x64_[\\d.]+\\.msi$',
        macos: '^VeraCrypt_[\\d.]+\\.dmg$',
        linux: '^veracrypt-[\\d.]+-Ubuntu-[\\d.]+-amd64\\.deb$',
      },
    },
  },
  cryptomator: {
    platformUrls: {
      windows:
        'https://github.com/cryptomator/cryptomator/releases/download/{version}/Cryptomator-{version}-x64.msi',
      macos:
        'https://github.com/cryptomator/cryptomator/releases/download/{version}/Cryptomator-{version}-arm64.dmg',
      linux:
        'https://github.com/cryptomator/cryptomator/releases/download/{version}/cryptomator-{version}-x86_64.AppImage',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'cryptomator/cryptomator',
      assetMatch: {
        windows: '^Cryptomator-[\\d.]+-x64\\.msi$',
        macos: '^Cryptomator-[\\d.]+-arm64\\.dmg$',
        linux: '^cryptomator-[\\d.]+-x86_64\\.AppImage$',
      },
    },
  },
  'signal-desktop': {
    // Signal 的 GitHub Release 只提供 tag、没有可下载资产（assets=0），
    // 故仅借 tag 取版本号，实际链接由 updates.signal.org 的模板生成。
    platformUrls: {
      windows: 'https://updates.signal.org/desktop/signal-desktop-win-{version}.exe',
      macos: 'https://updates.signal.org/desktop/signal-desktop-mac-universal-{version}.dmg',
      linux:
        'https://updates.signal.org/desktop/apt/pool/main/s/signal-desktop/signal-desktop_{version}_amd64.deb',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'signalapp/Signal-Desktop',
    },
  },
  'element-desktop': {
    platformUrls: {
      windows:
        'https://packages.element.io/desktop/install/win32/x64/Element%20Setup%20{version}.exe',
      macos: 'https://packages.element.io/desktop/install/macos/Element-{version}-universal.dmg',
    },
    versionSync: {
      type: 'json-api',
      url: 'https://packages.element.io/desktop/update/macos/releases.json',
      jsonPath: { version: 'currentRelease' },
    },
  },
  thunderbird: {
    platformUrls: {
      windows: 'https://download.mozilla.org/?product=thunderbird-{version}&os=win64&lang=en-US',
      macos: 'https://download.mozilla.org/?product=thunderbird-{version}&os=osx&lang=en-US',
      linux: 'https://download.mozilla.org/?product=thunderbird-{version}&os=linux64&lang=en-US',
    },
    versionSync: {
      type: 'json-api',
      url: 'https://product-details.mozilla.org/1.0/thunderbird_versions.json',
      jsonPath: { version: 'LATEST_THUNDERBIRD_VERSION' },
    },
  },
  nmap: {
    platformUrls: {
      windows: 'https://nmap.org/dist/nmap-{version}-setup.exe',
      macos: 'https://nmap.org/dist/nmap-{version}.dmg',
      linux: 'https://nmap.org/dist/nmap-{version}.tar.bz2',
    },
    versionSync: {
      type: 'text',
      // dist/ 目录页正文中的 "The latest Nmap release is version x.y.z."。
      // 句子以句点结尾，故用 (\\d+(?:\\.\\d+)+) 而非 ([\\d.]+)，避免把句末点号并入版本号。
      url: 'https://nmap.org/dist/',
      regex: 'latest Nmap release is version (\\d+(?:\\.\\d+)+)',
    },
  },
  openvpn: {
    platformUrls: {
      // 安装器文件名含构建号（-I001），会随版本变化，故整串写死
      windows:
        'https://swupdate.openvpn.org/community/releases/OpenVPN-2.7.7-I001-amd64.msi',
    },
    // 文件名含构建后缀（-I001），版本号无法重建该段，且官方目录列表抓取失败，故保留静态。
    versionSync: { type: 'static' },
  },
  wireguard: {
    platformUrls: {
      windows: 'https://download.wireguard.com/windows-client/wireguard-installer.exe',
    },
    versionSync: {
      type: 'text',
      // wireguard-windows 仓库 tag 列表（gitweb），首个 wireguard-windows-x.y.tar.xz 即最新 tag。
      // 下载链接为固定 latest 直链，此处只用于展示版本。
      url: 'https://git.zx2c4.com/wireguard-windows/refs/tags',
      regex: 'wireguard-windows-([\\d.]+)\\.tar\\.xz',
    },
  },
  gpg4win: {
    platformUrls: {
      windows: 'https://files.gpg4win.org/gpg4win-{version}.exe',
    },
    versionSync: {
      type: 'text',
      // 官网下载页正文中的 "Gpg4win x.y.z (Released..."。
      // 不用 files.gpg4win.org/ 目录（其索引曾出现陈旧版本）。
      url: 'https://www.gpg4win.org/download.html',
      regex: 'Gpg4win\\s+([\\d.]+)\\s*\\(Released',
    },
  },
  'sandboxie-plus': {
    platformUrls: {
      windows:
        'https://github.com/sandboxie-plus/Sandboxie/releases/download/v{version}/Sandboxie-Plus-x64-v{version}.exe',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'sandboxie-plus/Sandboxie',
      assetMatch: {
        windows: '^Sandboxie-Plus-x64-v[\\d.]+\\.exe$',
      },
    },
  },
};
