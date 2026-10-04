/**
 * security 类软件的 platformUrls / versionSync 配置
 *
 * 新增软件：在此对象内追加一条 `'<id>': { platformUrls?, versionSync, checksums? }`。
 * id 必须与 workers/src/data/catalog.json 中的条目 id 一致。
 */
export default {
  'tor-browser': {
    // Tor 官方 downloads.json 长期不稳定（多次超时），改用静态配置；
    // 版本号嵌在路径中，升级时需同时更新 version 与这三条链接。
    platformUrls: {
      windows:
        'https://dist.torproject.org/torbrowser/{version}/tor-browser-windows-x86_64-portable-{version}.exe',
      macos: 'https://dist.torproject.org/torbrowser/{version}/tor-browser-macos-{version}.dmg',
      linux: 'https://dist.torproject.org/torbrowser/{version}/tor-browser-linux-x86_64-{version}.tar.xz',
    },
    versionSync: { type: 'static' },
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
    // VeraCrypt 的 release tag 形如 `VeraCrypt_1.26.29`，normalizeVersion 只剥离
    // 「字母 + 连字符」前缀（如 Audacity-），下划线前缀无法剥离，同步后版本号会
    // 变成 vVeraCrypt_1.26.29，故改用静态配置，避免版本号被污染。
    platformUrls: {
      windows:
        'https://github.com/veracrypt/VeraCrypt/releases/download/VeraCrypt_1.26.29/VeraCrypt_Setup_x64_1.26.29.msi',
      macos:
        'https://github.com/veracrypt/VeraCrypt/releases/download/VeraCrypt_1.26.29/VeraCrypt_1.26.29.dmg',
      linux:
        'https://github.com/veracrypt/VeraCrypt/releases/download/VeraCrypt_1.26.29/veracrypt-1.26.29-Ubuntu-24.04-amd64.deb',
    },
    versionSync: { type: 'static' },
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
    versionSync: { type: 'static' },
  },
  openvpn: {
    platformUrls: {
      // 安装器文件名含构建号（-I001），会随版本变化，故整串写死
      windows:
        'https://swupdate.openvpn.org/community/releases/OpenVPN-2.7.7-I001-amd64.msi',
    },
    versionSync: { type: 'static' },
  },
  wireguard: {
    platformUrls: {
      windows: 'https://download.wireguard.com/windows-client/wireguard-installer.exe',
    },
    versionSync: { type: 'static' },
  },
  gpg4win: {
    platformUrls: {
      windows: 'https://files.gpg4win.org/gpg4win-{version}.exe',
    },
    versionSync: { type: 'static' },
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
