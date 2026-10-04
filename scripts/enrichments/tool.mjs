/**
 * tool 类软件的 platformUrls / versionSync 配置
 *
 * 新增软件：在此对象内追加一条 `'<id>': { platformUrls?, versionSync, checksums? }`。
 * id 必须与 workers/src/data/catalog.json 中的条目 id 一致。
 */
export default {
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
    versionSync: { type: 'static' },
  },
  'postman-12.18.5': {
    platformUrls: {
      windows: 'https://dl.pstmn.io/download/latest/win64',
      macos: 'https://dl.pstmn.io/download/latest/osx_64',
      linux: 'https://dl.pstmn.io/download/latest/linux_64',
    },
    versionSync: { type: 'static' },
  },
  'dbeaver-23.3.0': {
    platformUrls: {
      windows: 'https://dbeaver.io/files/{version}/dbeaver-ce-{version}-x86_64-setup.exe',
      macos: 'https://dbeaver.io/files/{version}/dbeaver-ce-{version}-macos.dmg',
      linux: 'https://dbeaver.io/files/{version}/dbeaver-ce-{version}-linux.gtk.x86_64.tar.gz',
    },
    versionSync: { type: 'static' },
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
    versionSync: { type: 'static' },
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
      // releases 数组按日期倒序混排各 channel（首条常为 beta），
      // 故先按 channel=stable 严格筛选，取首个即最新稳定版。
      pick: { where: { channel: 'stable' } },
      jsonPath: { version: 'version' },
    },
  },
  'github-desktop': {
    platformUrls: {
      // GitHub 官方固定 latest 直链，无版本号，始终指向最新版
      windows: 'https://central.github.com/deployments/desktop/desktop/latest/win32',
      macos: 'https://central.github.com/deployments/desktop/desktop/latest/darwin',
    },
    versionSync: { type: 'static' },
  },
  tortoisegit: {
    platformUrls: {
      windows:
        'https://download.tortoisegit.org/tgit/{version}/TortoiseGit-{version}-64bit.msi',
    },
    versionSync: { type: 'static' },
  },
  'android-platform-tools': {
    platformUrls: {
      // Google 提供 latest 固定直链，无版本号；实际版本见官网 Release Notes
      windows: 'https://dl.google.com/android/repository/platform-tools-latest-windows.zip',
      macos: 'https://dl.google.com/android/repository/platform-tools-latest-darwin.zip',
      linux: 'https://dl.google.com/android/repository/platform-tools-latest-linux.zip',
    },
    versionSync: { type: 'static' },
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
    versionSync: { type: 'static' },
  },
};
