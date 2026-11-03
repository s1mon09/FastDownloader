/**
 * tool 类软件的 platformUrls / versionSync 配置
 *
 * 新增软件：在此对象内追加一条 `'<id>': { platformUrls?, versionSync, checksums? }`。
 * id 必须与 workers/src/data/catalog.json 中的条目 id 一致。
 */
export default {
  insomnia: {
    platformUrls: {
      windows:
        'https://github.com/Kong/insomnia/releases/download/core%40{version}/Insomnia.Core-nsis-{version}.exe',
      macos:
        'https://github.com/Kong/insomnia/releases/download/core%40{version}/Insomnia.Core-{version}.dmg',
      linux:
        'https://github.com/Kong/insomnia/releases/download/core%40{version}/Insomnia.Core-{version}.deb',
    },
    versionSync: {
      type: 'json-api',
      url: 'https://api.github.com/repos/Kong/insomnia/releases?per_page=10',
      // tag_name 带 core@ 前缀，筛掉 beta/其他频道后只提取数字版本。
      pick: {
        where: { prerelease: false, tag_name: '^core@' },
        extract: '([0-9]+\\.[0-9]+\\.[0-9]+)$',
      },
      jsonPath: { version: 'tag_name' },
    },
  },
  'git-2.54.0': {
    // git-for-windows 的 tag 形如 v2.54.0.windows.1，与 kernel.org 的
    // git 版本号体系不同。故 Windows 走 assetMatch 自愈，macOS/Linux 固定
    // 指向 kernel.org 的 2.54.0 官方源码包（不含变量，不随上游漂移）。
    platformUrls: {
      windows: 'https://github.com/git-for-windows/git/releases/download/v{version_no_v}.windows.1/Git-{version_no_v}-64-bit.exe',
      macos: 'https://www.kernel.org/pub/software/scm/git/git-2.54.0.tar.gz',
      linux: 'https://www.kernel.org/pub/software/scm/git/git-2.54.0.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'git-for-windows/git',
      assetMatch: {
        windows: '^Git-[\\d.]+-64-bit\\.exe$',
      },
    },
  },
  'docker-desktop-4.67.0': {
    platformUrls: {
      windows: 'https://desktop.docker.com/win/main/amd64/Docker%20Desktop%20Installer.exe',
      macos: 'https://desktop.docker.com/mac/main/amd64/Docker.dmg',
      linux: 'https://desktop.docker.com/linux/main/amd64/docker-desktop-amd64.deb',
    },
    // Docker Desktop 的 appcast.xml 已停更（仍停留在 2023/2024 的旧版本），
    // exe/dmg 为二进制无法取版本，无可靠的机器可读来源，故保留静态。
    versionSync: { type: 'static' },
  },
  'postman-12.18.5': {
    platformUrls: {
      windows: 'https://dl.pstmn.io/download/latest/win64',
      macos: 'https://dl.pstmn.io/download/latest/osx_64',
      linux: 'https://dl.pstmn.io/download/latest/linux_64',
    },
    versionSync: {
      type: 'json-api',
      // Postman 官方更新状态接口：返回 JSON 的 version 字段即最新稳定版。
      // 三条下载链接均为 dl.pstmn.io/latest 定值，此处只用于展示版本。
      url: 'https://dl.pstmn.io/update/status?currentVersion=12.18.5&platform=win64',
      jsonPath: { version: 'version' },
    },
  },
  'dbeaver-23.3.0': {
    // DBeaver 现资产命名已从 -x86_64-setup.exe/-macos.dmg/-linux.gtk.* 变为
    // windows-x86_64.exe / macos-x86_64.dmg / linux-x86_64.tar.gz，模板随之更新。
    platformUrls: {
      windows: 'https://dbeaver.io/files/{version}/dbeaver-ce-{version}-windows-x86_64.exe',
      macos: 'https://dbeaver.io/files/{version}/dbeaver-ce-{version}-macos-x86_64.dmg',
      linux: 'https://dbeaver.io/files/{version}/dbeaver-ce-{version}-linux-x86_64.tar.gz',
    },
    // 不能用 github-releases：dbeaver 的 /releases/latest 实测返回 2020 年的陈旧 7.2.5。
    // 改用 /releases 列表并筛掉 prerelease，取首条（=最新正式版）的 tag_name。
    versionSync: {
      type: 'json-api',
      url: 'https://api.github.com/repos/dbeaver/dbeaver/releases?per_page=10',
      pick: { where: { prerelease: false } },
      jsonPath: { version: 'tag_name' },
    },
  },
  'redis-insight-2.56.0': {
    // 旧版直链（download.redis.io/...v2...）已全 404；改用官方 GitHub Releases。
    // 资产名无版本规律可循，assetMatch 用宽松后缀匹配（win=.exe / mac=.dmg / linux=.AppImage），
    // 具体文件名由同步器从 release.assets 解析；platformUrls 仅作同步失败时的兜底模板。
    platformUrls: {
      windows: 'https://github.com/redis/RedisInsight/releases/download/{version}/Redis-Insight-win-installer.exe',
      macos: 'https://github.com/redis/RedisInsight/releases/download/{version}/Redis-Insight-mac-x64.dmg',
      linux: 'https://github.com/redis/RedisInsight/releases/download/{version}/Redis-Insight-linux-x86_64.AppImage',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'redis/RedisInsight',
      assetMatch: {
        windows: 'Redis-Insight-win.*\\.exe$',
        macos: 'Redis-Insight-mac-x64\\.dmg$',
        linux: 'Redis-Insight-linux-x86_64\\.AppImage$',
      },
    },
  },
  'gradle-8.5': {
    platformUrls: {
      windows: 'https://services.gradle.org/distributions/gradle-{version}-bin.zip',
      macos: 'https://services.gradle.org/distributions/gradle-{version}-bin.zip',
      linux: 'https://services.gradle.org/distributions/gradle-{version}-bin.zip',
    },
    versionSync: {
      type: 'json-api',
      url: 'https://services.gradle.org/versions/current',
      jsonPath: { version: 'version' },
    },
  },
  'maven-3.9.6': {
    platformUrls: {
      windows: 'https://archive.apache.org/dist/maven/maven-3/{version}/binaries/apache-maven-{version}-bin.zip',
      macos: 'https://archive.apache.org/dist/maven/maven-3/{version}/binaries/apache-maven-{version}-bin.tar.gz',
      linux: 'https://archive.apache.org/dist/maven/maven-3/{version}/binaries/apache-maven-{version}-bin.tar.gz',
    },
    versionSync: {
      type: 'text',
      // 官网下载页（download.cgi）主表格中首个 apache-maven-X-bin 链接即当前正式版
      // （实测为 3.10.0，其后的 3.9.16 是 previous 版本链接）。
      url: 'https://maven.apache.org/download.cgi',
      regex: 'apache-maven-([0-9.]+)-bin\\.zip',
    },
  },
  'yt-dlp-2026.08.19': {
    // tag 即日期版本号（如 2026.08.19），无 v 前缀，直接用 {version}
    platformUrls: {
      windows: 'https://github.com/yt-dlp/yt-dlp/releases/download/{version}/yt-dlp.exe',
      macos: 'https://github.com/yt-dlp/yt-dlp/releases/download/{version}/yt-dlp_macos',
      linux: 'https://github.com/yt-dlp/yt-dlp/releases/download/{version}/yt-dlp_linux',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'yt-dlp/yt-dlp',
      assetMatch: {
        windows: '^yt-dlp\\.exe$',
        macos: '^yt-dlp_macos$',
        linux: '^yt-dlp_linux$',
      },
      // 官方 SHA2-256SUMS 汇总文件（多行「<hash>  <filename>」）
      checksum: {
        url: 'https://github.com/yt-dlp/yt-dlp/releases/download/{version}/SHA2-256SUMS',
        fileMatch: {
          windows: 'yt-dlp\\.exe$',
          macos: 'yt-dlp_macos$',
          linux: 'yt-dlp_linux$',
        },
      },
    },
    // 冷启动校验和（同步器每日自动刷新）
    checksums: {
      windows: '66674953fe251b89f4d08c5f0e35e0728679bd67ab3d7d05c0562af101dd3e7a',
      macos: '0f192b7ec147ab6288885d6351d9ab67367640029b4377576ef46dd79cf7b202',
      linux: '58162f9bfdc27458ea47bfcb311cf47028f17d8154a8bf7d689861d46399230a',
    },
  },
  'ripgrep-15.2.0': {
    platformUrls: {
      windows: 'https://github.com/BurntSushi/ripgrep/releases/download/{version}/ripgrep-{version}-x86_64-pc-windows-msvc.zip',
      macos: 'https://github.com/BurntSushi/ripgrep/releases/download/{version}/ripgrep-{version}-x86_64-apple-darwin.tar.gz',
      linux: 'https://github.com/BurntSushi/ripgrep/releases/download/{version}/ripgrep-{version}-x86_64-unknown-linux-musl.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'BurntSushi/ripgrep',
      assetMatch: {
        windows: '^ripgrep-[\\d.]+-x86_64-pc-windows-msvc\\.zip$',
        macos: '^ripgrep-[\\d.]+-x86_64-apple-darwin\\.tar\\.gz$',
        linux: '^ripgrep-[\\d.]+-x86_64-unknown-linux-musl\\.tar\\.gz$',
      },
      // 每个安装包旁附同名 .sha256 文件（内容为「<hash>  <filename>」或
      // 「SHA256 hash of <filename>:」+ 哈希）
      checksumMatch: {
        windows: '^ripgrep-[\\d.]+-x86_64-pc-windows-msvc\\.zip\\.sha256$',
        macos: '^ripgrep-[\\d.]+-x86_64-apple-darwin\\.tar\\.gz\\.sha256$',
        linux: '^ripgrep-[\\d.]+-x86_64-unknown-linux-musl\\.tar\\.gz\\.sha256$',
      },
    },
    // 冷启动校验和（同步器每日自动刷新）
    checksums: {
      windows: '71b2fef860abe467217a538ff31de02f5258807c0129f771846f87bd029aafc5',
      macos: 'af7825fcc69a2afc7a7aea55fc9af90e26421d8f20fe59df32e233c0b8a231c1',
      linux: '33e15bcf1624b25cdd2a55813a47a2f95dbe126268203e76aa6a585d1e7b149c',
    },
  },
  'cmake-4.4.4': {
    platformUrls: {
      windows: 'https://github.com/Kitware/CMake/releases/download/v{version}/cmake-{version}-windows-x86_64.msi',
      macos: 'https://github.com/Kitware/CMake/releases/download/v{version}/cmake-{version}-macos-universal.dmg',
      linux: 'https://github.com/Kitware/CMake/releases/download/v{version}/cmake-{version}-linux-x86_64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'Kitware/CMake',
      assetMatch: {
        windows: '^cmake-[\\d.]+-windows-x86_64\\.msi$',
        macos: '^cmake-[\\d.]+-macos-universal\\.dmg$',
        linux: '^cmake-[\\d.]+-linux-x86_64\\.tar\\.gz$',
      },
      checksum: {
        url: 'https://github.com/Kitware/CMake/releases/download/v{version}/cmake-{version}-SHA-256.txt',
        fileMatch: {
          windows: 'cmake-{version}-windows-x86_64\\.msi$',
          macos: 'cmake-{version}-macos-universal\\.dmg$',
          linux: 'cmake-{version}-linux-x86_64\\.tar\\.gz$',
        },
      },
    },
  },
  'pandoc-3.12': {
    platformUrls: {
      windows: 'https://github.com/jgm/pandoc/releases/download/{version}/pandoc-{version}-windows-x86_64.msi',
      macos: 'https://github.com/jgm/pandoc/releases/download/{version}/pandoc-{version}-x86_64-macOS.pkg',
      linux: 'https://github.com/jgm/pandoc/releases/download/{version}/pandoc-{version}-linux-amd64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'jgm/pandoc',
      assetMatch: {
        windows: '^pandoc-[\\d.]+-windows-x86_64\\.msi$',
        macos: '^pandoc-[\\d.]+-x86_64-macOS\\.pkg$',
        linux: '^pandoc-[\\d.]+-linux-amd64\\.tar\\.gz$',
      },
    },
  },
  'ninja-1.13.2': {
    platformUrls: {
      windows: 'https://github.com/ninja-build/ninja/releases/download/v{version}/ninja-win.zip',
      macos: 'https://github.com/ninja-build/ninja/releases/download/v{version}/ninja-mac.zip',
      linux: 'https://github.com/ninja-build/ninja/releases/download/v{version}/ninja-linux.zip',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'ninja-build/ninja',
      assetMatch: {
        windows: '^ninja-win\\.zip$',
        macos: '^ninja-mac\\.zip$',
        linux: '^ninja-linux\\.zip$',
      },
    },
  },
  'protoc-36.2': {
    platformUrls: {
      windows: 'https://github.com/protocolbuffers/protobuf/releases/download/v{version}/protoc-{version}-win64.zip',
      macos: 'https://github.com/protocolbuffers/protobuf/releases/download/v{version}/protoc-{version}-osx-universal_binary.zip',
      linux: 'https://github.com/protocolbuffers/protobuf/releases/download/v{version}/protoc-{version}-linux-x86_64.zip',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'protocolbuffers/protobuf',
      assetMatch: {
        windows: '^protoc-[\\d.]+-win64\\.zip$',
        macos: '^protoc-[\\d.]+-osx-universal_binary\\.zip$',
        linux: '^protoc-[\\d.]+-linux-x86_64\\.zip$',
      },
    },
  },
  flutter: {
    platformUrls: {
      windows:
        'https://storage.googleapis.com/flutter_infra_release/releases/stable/windows/flutter_windows_{version}-stable.zip',
      macos:
        'https://storage.googleapis.com/flutter_infra_release/releases/stable/macos/flutter_macos_{version}-stable.zip',
      linux:
        'https://storage.googleapis.com/flutter_infra_release/releases/stable/linux/flutter_linux_{version}-stable.tar.xz',
    },
    versionSync: {
      type: 'json-api',
      url: 'https://storage.googleapis.com/flutter_infra_release/releases/releases_windows.json',
      // 响应是 { base_url, current_release, releases } 对象，列表在 releases 属性下，
      // 故需 pick.from 先定位到该数组；releases 按日期倒序混排各 channel，
      // 再按 channel=stable 严格筛选，取首个即最新稳定版。
      pick: { from: 'releases', where: { channel: 'stable' } },
      jsonPath: { version: 'version' },
    },
  },
  'github-desktop': {
    platformUrls: {
      // GitHub 官方固定 latest 直链，无版本号，始终指向最新版
      windows: 'https://central.github.com/deployments/desktop/desktop/latest/win32',
      macos: 'https://central.github.com/deployments/desktop/desktop/latest/darwin',
    },
    versionSync: {
      // tag 形如 release-3.6.6，normalizeVersion 会去掉 release- 前缀。
      // 下载链接为 central.github.com 的固定 latest 直链，此处只用于展示版本。
      type: 'github-releases',
      repo: 'desktop/desktop',
    },
  },
  tortoisegit: {
    platformUrls: {
      windows:
        'https://download.tortoisegit.org/tgit/{version}/TortoiseGit-{version}-64bit.msi',
    },
    // TortoiseGit 官网目录名（如 2.19.0.0）与目录内实际安装包版本（2.19.1.0）不一致，
    // 无稳定机器可读来源，模板代入会拼出落后一版的链接，故保留静态。
    versionSync: { type: 'static' },
  },
  'android-platform-tools': {
    platformUrls: {
      // Google 提供 latest 固定直链，无版本号；实际版本见官网 Release Notes
      windows: 'https://dl.google.com/android/repository/platform-tools-latest-windows.zip',
      macos: 'https://dl.google.com/android/repository/platform-tools-latest-darwin.zip',
      linux: 'https://dl.google.com/android/repository/platform-tools-latest-linux.zip',
    },
    versionSync: {
      // Google 的 Release Notes 页面是前端 JS 渲染的（原始 HTML 中无版本串），
      // 无可稳定抓取的机器可读来源；下载链接为固定 latest 直链，故保留静态。
      type: 'static',
    },
  },
  'telegram-desktop': {
    platformUrls: {
      windows:
        'https://github.com/telegramdesktop/tdesktop/releases/download/v{version}/td-setup-win-x64-{version}.exe',
      macos:
        'https://github.com/telegramdesktop/tdesktop/releases/download/v{version}/td-setup-mac-{version}.dmg',
      linux:
        'https://github.com/telegramdesktop/tdesktop/releases/download/v{version}/td-setup-linux-x64-{version}.tar.xz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'telegramdesktop/tdesktop',
      // 旧的 tsetup.*/tportable 命名已废弃，现为 td-setup-* 前缀
      assetMatch: {
        windows: '^td-setup-win-x64-[\\d.]+\\.exe$',
        macos: '^td-setup-mac-[\\d.]+\\.dmg$',
        linux: '^td-setup-linux-x64-[\\d.]+\\.tar\\.xz$',
      },
    },
  },
  obsidian: {
    platformUrls: {
      windows:
        'https://github.com/obsidianmd/obsidian-releases/releases/download/v{version}/Obsidian-{version}.exe',
      macos:
        'https://github.com/obsidianmd/obsidian-releases/releases/download/v{version}/Obsidian-{version}.dmg',
      linux:
        'https://github.com/obsidianmd/obsidian-releases/releases/download/v{version}/Obsidian-{version}.AppImage',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'obsidianmd/obsidian-releases',
      // 该仓库偶尔发布仅含移动端资产的版本；assetMatch 只匹配桌面资产，
      // 未命中时会回退到模板（再由同步器的可达性探测决定是否回退旧链接）。
      assetMatch: {
        windows: '^Obsidian-[\\d.]+\\.exe$',
        macos: '^Obsidian-[\\d.]+\\.dmg$',
        linux: '^Obsidian-[\\d.]+\\.AppImage$',
      },
    },
  },
  zotero: {
    platformUrls: {
      windows:
        'https://download.zotero.org/client/release/{version}/Zotero-{version}_x64_setup.exe',
      macos: 'https://download.zotero.org/client/release/{version}/Zotero-{version}.dmg',
      linux:
        'https://download.zotero.org/client/release/{version}/Zotero-{version}_linux-x86_64.tar.xz',
    },
    versionSync: {
      type: 'json-api',
      // Zotero 官方版本接口返回各平台版本号（win-x64/win32/mac/linux-x86_64 同值）。
      url: 'https://www.zotero.org/download/client/version',
      jsonPath: { version: 'win-x64' },
    },
  },
  // Bruno：离线优先的 API 调试客户端（Postman 替代品）
  bruno: {
    platformUrls: {
      windows: 'https://github.com/usebruno/bruno/releases/download/v{version}/bruno_{version}_x64_win.exe',
      macos: 'https://github.com/usebruno/bruno/releases/download/v{version}/bruno_{version}_x64_mac.dmg',
      linux:
        'https://github.com/usebruno/bruno/releases/download/v{version}/bruno_{version}_x86_64_linux.AppImage',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'usebruno/bruno',
      assetMatch: {
        windows: '^bruno_[\\d.]+_x64_win\\.exe$',
        macos: '^bruno_[\\d.]+_x64_mac\\.dmg$',
        linux: '^bruno_[\\d.]+_x86_64_linux\\.AppImage$',
      },
    },
  },
  // Podman Desktop：容器与 Kubernetes 桌面管理工具（Red Hat 官方发布）
  'podman-desktop': {
    platformUrls: {
      windows:
        'https://github.com/podman-desktop/podman-desktop/releases/download/v{version}/podman-desktop-{version}-setup-x64.exe',
      macos:
        'https://github.com/podman-desktop/podman-desktop/releases/download/v{version}/podman-desktop-{version}-universal.dmg',
      linux:
        'https://github.com/podman-desktop/podman-desktop/releases/download/v{version}/podman-desktop-{version}-x64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      // 仓库已迁移到 podman-desktop 组织
      repo: 'podman-desktop/podman-desktop',
      assetMatch: {
        // 锚定在 podman-desktop-<版本>- 前缀，排除 airgap 变体
        windows: '^podman-desktop-[\\d.]+-setup-x64\\.exe$',
        macos: '^podman-desktop-[\\d.]+-universal\\.dmg$',
        linux: '^podman-desktop-[\\d.]+-x64\\.tar\\.gz$',
      },
    },
  },
  // Joplin：开源笔记与待办应用，GitHub Releases 提供三平台安装包
  joplin: {
    platformUrls: {
      windows: 'https://github.com/laurent22/joplin/releases/download/v{version}/Joplin-Setup-{version}.exe',
      macos: 'https://github.com/laurent22/joplin/releases/download/v{version}/Joplin-{version}.dmg',
      linux: 'https://github.com/laurent22/joplin/releases/download/v{version}/Joplin-{version}.AppImage',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'laurent22/joplin',
      assetMatch: {
        // 锚定以排除 portable 版（JoplinPortable.exe）与 arm64 的 .DMG
        windows: '^Joplin-Setup-[\\d.]+\\.exe$',
        macos: '^Joplin-[\\d.]+\\.dmg$',
        linux: '^Joplin-[\\d.]+\\.AppImage$',
      },
    },
  },
  // Motrix：全能下载管理器，资产名含架构后缀
  motrix: {
    platformUrls: {
      windows: 'https://github.com/agalwood/Motrix/releases/download/v{version}/Motrix-Setup-{version}.exe',
      macos: 'https://github.com/agalwood/Motrix/releases/download/v{version}/Motrix-{version}-x64.dmg',
      linux: 'https://github.com/agalwood/Motrix/releases/download/v{version}/Motrix-{version}-x86_64.AppImage',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'agalwood/Motrix',
      assetMatch: {
        windows: '^Motrix-Setup-[\\d.]+\\.exe$',
        macos: '^Motrix-[\\d.]+-x64\\.dmg$',
        linux: '^Motrix-[\\d.]+-x86_64\\.AppImage$',
      },
    },
  },
  // Tabby：跨平台终端模拟器
  tabby: {
    platformUrls: {
      windows: 'https://github.com/Eugeny/tabby/releases/download/v{version}/tabby-{version}-setup-x64.exe',
      macos: 'https://github.com/Eugeny/tabby/releases/download/v{version}/tabby-{version}-macos-x86_64.dmg',
      linux: 'https://github.com/Eugeny/tabby/releases/download/v{version}/tabby-{version}-linux-x64.AppImage',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'Eugeny/tabby',
      assetMatch: {
        windows: '^tabby-[\\d.]+-setup-x64\\.exe$',
        macos: '^tabby-[\\d.]+-macos-x86_64\\.dmg$',
        linux: '^tabby-[\\d.]+-linux-x64\\.AppImage$',
      },
    },
  },
  // UniGetUI：图形化包管理器（仓库已迁移到 Devolutions 组织），资产名不含版本号
  unigetui: {
    platformUrls: {
      windows: 'https://github.com/Devolutions/UniGetUI/releases/download/v{version}/UniGetUI.Installer.x64.exe',
      macos: 'https://github.com/Devolutions/UniGetUI/releases/download/v{version}/UniGetUI.macos-x64.dmg',
      linux: 'https://github.com/Devolutions/UniGetUI/releases/download/v{version}/UniGetUI.linux-x64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'Devolutions/UniGetUI',
      assetMatch: {
        windows: '^UniGetUI\\.Installer\\.x64\\.exe$',
        macos: '^UniGetUI\\.macos-x64\\.dmg$',
        linux: '^UniGetUI\\.linux-x64\\.tar\\.gz$',
      },
    },
  },
  // Flow Launcher：Windows 快速启动器，资产名不含版本号
  'flow-launcher': {
    platformUrls: {
      windows: 'https://github.com/Flow-Launcher/Flow.Launcher/releases/download/v{version}/Flow-Launcher-Setup.exe',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'Flow-Launcher/Flow.Launcher',
      assetMatch: {
        windows: '^Flow-Launcher-Setup\\.exe$',
      },
    },
  },
};
