/**
 * browser 类软件的 platformUrls / versionSync 配置
 *
 * 新增软件：在此对象内追加一条 `'<id>': { platformUrls?, versionSync, checksums? }`。
 * id 必须与 workers/src/data/catalog.json 中的条目 id 一致。
 */
export default {
  'chrome-150.0.7871.124': {
    platformUrls: {
      windows: 'https://dl.google.com/dl/chrome/install/googlechromestandaloneenterprise64.msi',
      macos: 'https://dl.google.com/chrome/mac/universal/stable/GGRO/googlechrome.dmg',
      linux: 'https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb',
    },
    versionSync: { type: 'static' },
  },
  'firefox-150.0.3': {
    platformUrls: {
      windows: 'https://download-installer.cdn.mozilla.net/pub/firefox/releases/{version}/win64/zh-CN/Firefox%20Setup%20{version}.exe',
      macos: 'https://download-installer.cdn.mozilla.net/pub/firefox/releases/{version}/mac/zh-CN/Firefox%20{version}.dmg',
      linux: 'https://download-installer.cdn.mozilla.net/pub/firefox/releases/{version}/linux-x86_64/zh-CN/firefox-{version}.tar.xz',
    },
    versionSync: {
      type: 'json-api',
      url: 'https://product-details.mozilla.org/1.0/firefox_versions.json',
      jsonPath: { version: 'LATEST_FIREFOX_VERSION' },
      // 官方 SHA256SUMS：单文件汇总所有平台的「<hash>  <相对路径>」，按相对路径挑行。
      // 注意：{version} 由同步器替换，切勿转义花括号。
      checksum: {
        url: 'https://download-installer.cdn.mozilla.net/pub/firefox/releases/{version}/SHA256SUMS',
        fileMatch: {
          windows: 'win64/zh-CN/Firefox Setup {version}\\.exe$',
          macos: 'mac/zh-CN/Firefox {version}\\.dmg$',
          linux: 'linux-x86_64/zh-CN/firefox-{version}\\.tar\\.xz$',
        },
      },
    },
    // 冷启动校验和（对应下方 platformUrls 的 150.0.3；同步器每日刷新）
    checksums: {
      windows: 'd0403cc6e9c8dca4be14e8ac605b3386b7a4d8ef9ff89c35916025eff2b8cc04',
      macos: '9d87f092b3763947aa2a3ac5921742c8f4fd1e20eda9a297b15593142a7c815c',
      linux: '6a9bd9c8c197826c1fccc8a5823ca6f81c04eb685d07fc65d3e494dad773d7bd',
    },
  },
  'edge-120.0.2210.91': {
    // fwlink 恒指向最新 Edge 稳定版（自适应架构），无需版本模板；
    // macOS/Linux 暂无稳定可验证的直链，故只保留 Windows，避免给出失效链接。
    platformUrls: {
      windows: 'https://go.microsoft.com/fwlink/?linkid=2093437',
    },
    versionSync: { type: 'static' },
  },
  'opera-106.0.4998.19': {
    platformUrls: {
      windows: 'https://download3.operacdn.com/pub/opera/desktop/{version}/win/Opera_{version}_Setup_x64.exe',
      macos: 'https://download3.operacdn.com/pub/opera/desktop/{version}/mac/Opera_{version}_Setup.dmg',
      linux: 'https://download3.operacdn.com/pub/opera/desktop/{version}/linux/opera-stable_{version}_amd64.deb',
    },
    versionSync: { type: 'static' },
  },
  'brave-1.61.101': {
    // brave-browser 的 release tag 带 v 前缀（如 v1.96.60），故模板统一用
    // v{version_no_v}；资产名无版本段，用 assetMatch 从 release.assets 精确解析，
    // 并对每个安装包附带的 .sha256 文件解析校验和。
    platformUrls: {
      windows: 'https://github.com/brave/brave-browser/releases/download/v{version_no_v}/BraveBrowserStandaloneSilentSetup.exe',
      macos: 'https://github.com/brave/brave-browser/releases/download/v{version_no_v}/Brave-Browser-universal.dmg',
      linux: 'https://github.com/brave/brave-browser/releases/download/v{version_no_v}/brave-browser_{version_no_v}_amd64.deb',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'brave/brave-browser',
      assetMatch: {
        windows: '^BraveBrowserStandaloneSilentSetup\\.exe$',
        macos: '^Brave-Browser-universal\\.dmg$',
        linux: '^brave-browser_[\\d.]+_amd64\\.deb$',
      },
      checksumMatch: {
        windows: '^BraveBrowserStandaloneSilentSetup\\.exe\\.sha256$',
        macos: '^Brave-Browser-universal\\.dmg\\.sha256$',
        linux: '^brave-browser_[\\d.]+_amd64\\.deb\\.sha256$',
      },
    },
  },
};
