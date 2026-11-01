/**
 * editor 类软件的 platformUrls / versionSync 配置
 *
 * 新增软件：在此对象内追加一条 `'<id>': { platformUrls?, versionSync, checksums? }`。
 * id 必须与 workers/src/data/catalog.json 中的条目 id 一致。
 */
export default {
  zed: {
    platformUrls: {
      windows: 'https://github.com/zed-industries/zed/releases/download/v{version}/Zed-x86_64.exe',
      macos: 'https://github.com/zed-industries/zed/releases/download/v{version}/Zed-x86_64.dmg',
      linux: 'https://github.com/zed-industries/zed/releases/download/v{version}/zed-linux-x86_64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'zed-industries/zed',
      assetMatch: {
        windows: '^Zed-x86_64\\.exe$',
        macos: '^Zed-x86_64\\.dmg$',
        linux: '^zed-linux-x86_64\\.tar\\.gz$',
      },
    },
  },
  'vscode-1.127.0': {
    platformUrls: {
      windows: 'https://update.code.visualstudio.com/{version}/win32-x64-user/stable',
      macos: 'https://update.code.visualstudio.com/{version}/darwin/stable',
      linux: 'https://update.code.visualstudio.com/{version}/linux-x64/stable',
    },
    versionSync: {
      type: 'json-api',
      url: 'https://update.code.visualstudio.com/api/releases/stable',
      jsonPath: { version: '0' },
    },
  },
  'jetbrains-toolbox-3.6.1': {
    platformUrls: {
      windows: 'https://download.jetbrains.com/toolbox/jetbrains-toolbox-{version}.exe',
      macos: 'https://download.jetbrains.com/toolbox/jetbrains-toolbox-{version}.dmg',
      linux: 'https://download.jetbrains.com/toolbox/jetbrains-toolbox-{version}.tar.gz',
    },
    versionSync: {
      type: 'json-api',
      url: 'https://data.services.jetbrains.com/products/releases?code=TBA&latest=true&type=release',
      // 用 build（如 3.8.1.88030）而非 version（3.8.1）：
      // 下载文件名带 build 号（jetbrains-toolbox-3.8.1.88030.exe），仅有 version 会 404。
      jsonPath: { version: 'TBA.0.build' },
    },
  },
  'windsurf-1.0.0': {
    platformUrls: {
      windows: 'https://windsurf.com/editor/windsurf-windows-x64.exe',
      macos: 'https://windsurf.com/editor/windsurf-macos.dmg',
      linux: 'https://windsurf.com/editor/windsurf-linux-x64.tar.gz',
    },
    // Windsurf 仅 changelog 页面含版本号，无稳定的机器可读接口；下载链接为固定 latest 直链，
    // 无法据此自动更新版本展示，故保留静态。
    versionSync: { type: 'static' },
  },
  'cursor-0.42.0': {
    // Cursor 官方更新 CDN 的 URL 版本段只需主次版本（3.5），
    // 且各平台路径固定，故直接写死为已验证可用的 golden 链接。
    platformUrls: {
      windows: 'https://api2.cursor.sh/updates/download/golden/win32-x64-user/cursor/3.5',
      macos: 'https://api2.cursor.sh/updates/download/golden/darwin-universal/cursor/3.5',
      linux: 'https://api2.cursor.sh/updates/download/golden/linux-x64/cursor/3.5',
    },
    // Cursor 下载接口虽有 version 字段，但现行下载已改用 commitSha，旧 golden 模板疑似失效，
    // 无法保证同步后的链接可用，故保留静态。
    versionSync: { type: 'static' },
  },
  'sublime-text-4.4169': {
    // Sublime 官方更新检查接口返回的是 build 号（latest_version=4215，数字类型），
    // 与展示版本（4.4169）格式不一致且同步器 json-api 只接受字符串，故不用其自动同步。
    // 各平台 URL 按 build 号写死（该条目为 static，无需模板变量）。
    platformUrls: {
      windows: 'https://download.sublimetext.com/sublime_text_build_4169_x64_setup.exe',
      macos: 'https://download.sublimetext.com/sublime_text_build_4169_mac.zip',
      linux: 'https://download.sublimetext.com/sublime_text_build_4169_x64.tar.xz',
    },
    versionSync: { type: 'static' },
  },
  'vim-9.0': {
    // vim-win32-installer 的 tag 形如 v9.2.1161（与 catalog 展示的 9.0 无关），
    // 且仓库只提供 Windows 资产；macOS/Linux 改指 vim/vim 源码 tag 包。
    platformUrls: {
      windows: 'https://github.com/vim/vim-win32-installer/releases/download/v{version_no_v}/gvim_{version_no_v}_x64.exe',
      macos: 'https://github.com/vim/vim/archive/refs/tags/v{version_no_v}.tar.gz',
      linux: 'https://github.com/vim/vim/archive/refs/tags/v{version_no_v}.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'vim/vim-win32-installer',
      assetMatch: {
        windows: '^gvim_[\\d.]+_x64\\.exe$',
      },
    },
  },
  'notepad-plus-plus-8.9.8.1': {
    platformUrls: {
      windows: 'https://github.com/notepad-plus-plus/notepad-plus-plus/releases/download/v{version}/npp.{version}.Installer.x64.exe',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'notepad-plus-plus/notepad-plus-plus',
      assetMatch: {
        windows: '^npp\\.[\\d.]+\\.Installer\\.x64\\.exe$',
      },
    },
  },
  'idea-community': {
    platformUrls: {
      // 2025.3 起 JetBrains 改为统一分发命名：/idea/idea-{version}.exe，
      // 旧的 ideaIC-* 前缀已失效（旧版仍可用），故不能再用 ideaIC。
      windows: 'https://download.jetbrains.com/idea/idea-{version}.exe',
      macos: 'https://download.jetbrains.com/idea/idea-{version}.dmg',
      linux: 'https://download.jetbrains.com/idea/idea-{version}.tar.gz',
    },
    versionSync: {
      type: 'json-api',
      // 顶层为对象，唯一 key 是产品代码 IIC，值为 release 数组（最新发布在 [0]）
      url: 'https://data.services.jetbrains.com/products/releases?code=IIC&latest=true&type=release',
      jsonPath: { version: 'IIC.0.version' },
    },
  },
  'pycharm-community': {
    platformUrls: {
      // 同上：2025.3 起为 /python/pycharm-{version}.exe，旧的 pycharm-community-* 已失效
      windows: 'https://download.jetbrains.com/python/pycharm-{version}.exe',
      macos: 'https://download.jetbrains.com/python/pycharm-{version}.dmg',
      linux: 'https://download.jetbrains.com/python/pycharm-{version}.tar.gz',
    },
    versionSync: {
      type: 'json-api',
      url: 'https://data.services.jetbrains.com/products/releases?code=PCC&latest=true&type=release',
      jsonPath: { version: 'PCC.0.version' },
    },
  },
  'android-studio': {
    platformUrls: {
      // 安装包名含版本代号（rabbit1），无法用 {version} 模板重建，故整串写死；
      // 版本号即构建号（如 2026.2.1.8）。Google 无稳定 JSON 接口，新版本发布后需手动更新。
      windows:
        'https://dl.google.com/android/studio/install/2026.2.1.8/android-studio-rabbit1-windows.exe',
      macos:
        'https://dl.google.com/android/studio/install/2026.2.1.8/android-studio-rabbit1-mac.dmg',
      linux:
        'https://edgedl.me.gvt1.com/android/studio/ide-zips/2026.2.1.8/android-studio-rabbit1-linux.tar.gz',
    },
    // Android Studio 无稳定版本接口，且安装包名含版本代号（rabbit1）无法由版本号模板化，
    // 故保留静态（升级需手动更新 version 与三条链接）。
    versionSync: { type: 'static' },
  },
  // Helix：终端模态编辑器，GitHub Releases 提供 Windows zip 与 macOS/Linux tar.xz
  helix: {
    platformUrls: {
      windows: 'https://github.com/helix-editor/helix/releases/download/{version}/helix-{version}-x86_64-windows.zip',
      macos: 'https://github.com/helix-editor/helix/releases/download/{version}/helix-{version}-x86_64-macos.tar.xz',
      linux: 'https://github.com/helix-editor/helix/releases/download/{version}/helix-{version}-x86_64-linux.tar.xz',
    },
    versionSync: {
      type: 'github-releases',
      // Helix 的 tag 不带 v 前缀（如 25.07.1），模板按原样代入
      repo: 'helix-editor/helix',
      assetMatch: {
        windows: '^helix-[\\d.]+-x86_64-windows\\.zip$',
        macos: '^helix-[\\d.]+-x86_64-macos\\.tar\\.xz$',
        linux: '^helix-[\\d.]+-x86_64-linux\\.tar\\.xz$',
      },
    },
  },
};
