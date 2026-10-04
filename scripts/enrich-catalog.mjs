/**
 * 为 catalog.json 批量补充 platformUrls 与 versionSync 配置
 *
 * 运行：node scripts/enrich-catalog.mjs
 */
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// 后端运行时使用的目录数据
const catalogPath = join(__dirname, '..', 'workers', 'src', 'data', 'catalog.json');
// 字段结构参考副本：需与后端数据保持一致，避免两处漂移
const sharedCatalogPath = join(__dirname, '..', 'shared', 'catalog.json');

/** 每个软件的多平台 URL 模板与版本同步配置 */
const ENRICHMENTS = {
  'python-3.14.6': {
    platformUrls: {
      windows: 'https://www.python.org/ftp/python/{version}/python-{version}-amd64.exe',
      macos: 'https://www.python.org/ftp/python/{version}/python-{version}-macos11.pkg',
      linux: 'https://www.python.org/ftp/python/{version}/Python-{version}.tgz',
    },
    versionSync: {
      type: 'json-api',
      url: 'https://www.python.org/api/v2/downloads/release/?is_published=true',
      // python.org 该接口返回全量列表（约 500 条）且顺序按发布日期升序、
      // ordering 参数无效；version 字段只是主版本号（数字，如 3），
      // 故改为：按 is_latest 挑出最新稳定版，再用正则从 name（"Python 3.14.8"）
      // 中提取版本号。where 里的 '^Python 3\\.' 用于排除
      // "Python 2.7.18" 与 "Python install manager"。
      pick: {
        where: { is_latest: true, name: '^Python 3\\.' },
        extract: '([\\d.]+)$',
      },
      jsonPath: { version: 'name' },
    },
  },
  'node-v24.18.0': {
    platformUrls: {
      windows: 'https://nodejs.org/dist/{version_v}/node-{version_v}-x64.msi',
      macos: 'https://nodejs.org/dist/{version_v}/node-{version_v}.pkg',
      linux: 'https://nodejs.org/dist/{version_v}/node-{version_v}-linux-x64.tar.xz',
    },
    versionSync: {
      type: 'json-api',
      url: 'https://nodejs.org/dist/index.json',
      // index[0] 是最新的 Current 版（如 v26.10.0，非 LTS），而本条目定位为
      // LTS；lts 字段为 false 或 LTS 代号（如 "Krypton"），故用 '^.' 匹配
      // 任意非空字符串筛掉非 LTS 项，取列表中第一个（即最新）LTS 版本。
      pick: { where: { lts: '^.' } },
      jsonPath: { version: 'version' },
      // 官方校验和汇总文件（多行「<hash>  <filename>」）；fileMatch 按文件名挑行。
      // 注意：{version_v} 由同步器替换，切勿转义花括号，否则会破坏替换结果。
      checksum: {
        url: 'https://nodejs.org/dist/{version_v}/SHASUMS256.txt',
        fileMatch: {
          windows: 'node-{version_v}-x64\\.msi',
          macos: 'node-{version_v}\\.pkg',
          linux: 'node-{version_v}-linux-x64\\.tar\\.xz',
        },
      },
    },
    // 冷启动校验和（同步器每日自动刷新）
    checksums: {
      windows: 'e30cd4ca15529583afe0efc978f1ae3ab3a93c2400c222d0752d17900552ebb3',
      macos: 'e5a6701100066156d69da48878e4b95986733b0688e0b83afbe1093778e3fffd',
      linux: '55aa7153f9d88f28d765fcdad5ae6945b5c0f98a36881703817e4c450fa76742',
    },
  },
  'go-1.24.4': {
    platformUrls: {
      windows: 'https://go.dev/dl/{version}.windows-amd64.msi',
      macos: 'https://go.dev/dl/{version}.darwin-amd64.pkg',
      linux: 'https://go.dev/dl/{version}.linux-amd64.tar.gz',
    },
    versionSync: {
      type: 'json-api',
      url: 'https://go.dev/dl/?mode=json',
      jsonPath: { version: '0.version' },
      // Go 的 JSON 在文件列表内联了 sha256：0.files[].{filename,sha256}
      checksumJson: {
        array: '0.files',
        filenameField: 'filename',
        hashField: 'sha256',
        match: {
          windows: '^go[\\d.]+\\.windows-amd64\\.msi$',
          macos: '^go[\\d.]+\\.darwin-amd64\\.pkg$',
          linux: '^go[\\d.]+\\.linux-amd64\\.tar\\.gz$',
        },
      },
    },
  },
  'rust-latest': {
    platformUrls: {
      windows: 'https://static.rust-lang.org/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe',
      macos: 'https://static.rust-lang.org/rustup/dist/x86_64-apple-darwin/rustup-init',
      linux: 'https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init',
    },
    versionSync: { type: 'static' },
  },
  'openjdk-25.0.3': {
    // Temurin 的下载文件名带下划线形式的版本（25.0.4.1_1），无法由 tag
    // （jdk-25.0.4.1+1）直接模板化，故平台 URL 直接写死为已验证的最新构建；
    // 版本漂移由下面的 github-releases + assetMatch 在同步时自愈。
    platformUrls: {
      windows: 'https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.4.1%2B1/OpenJDK25U-jdk_x64_windows_hotspot_25.0.4.1_1.zip',
      macos: 'https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.4.1%2B1/OpenJDK25U-jdk_x64_mac_hotspot_25.0.4.1_1.tar.gz',
      linux: 'https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.4.1%2B1/OpenJDK25U-jdk_x64_linux_hotspot_25.0.4.1_1.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'adoptium/temurin25-binaries',
      assetMatch: {
        windows: '^OpenJDK25U-jdk_x64_windows_hotspot_.*\\.zip$',
        macos: '^OpenJDK25U-jdk_x64_mac_hotspot_.*\\.tar\\.gz$',
        linux: '^OpenJDK25U-jdk_x64_linux_hotspot_.*\\.tar\\.gz$',
      },
      // Temurin 为每个安装包附带同名 .sha256.txt，直接下载解析即可
      checksumMatch: {
        windows: '^OpenJDK25U-jdk_x64_windows_hotspot_.*\\.zip\\.sha256\\.txt$',
        macos: '^OpenJDK25U-jdk_x64_mac_hotspot_.*\\.tar\\.gz\\.sha256\\.txt$',
        linux: '^OpenJDK25U-jdk_x64_linux_hotspot_.*\\.tar\\.gz\\.sha256\\.txt$',
      },
    },
  },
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
  '7zip-26.02': {
    platformUrls: {
      windows: 'https://github.com/ip7z/7zip/releases/download/{version}/7z{version_no_v_dot}-x64.exe',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'ip7z/7zip',
    },
  },
  'redis-7.2.3': {
    // Windows 无官方构建，采用社区维护的 redis-windows（跟随上游版本，当前 8.x）；
    // macOS/Linux 走 redis.io 官方源码包。两者版本号同源，故可共用一个 version。
    platformUrls: {
      windows: 'https://github.com/redis-windows/redis-windows/releases/download/{version}/Redis-{version}-Windows-x64-msys2-with-Service.zip',
      macos: 'https://download.redis.io/releases/redis-{version_no_v}.tar.gz',
      linux: 'https://download.redis.io/releases/redis-{version_no_v}.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'redis-windows/redis-windows',
      // 发行版资产名随版本变化，用正则自愈，避免模板拼错
      assetMatch: {
        windows: '^Redis-[\\d.]+-Windows-x64-msys2-with-Service\\.zip$',
      },
    },
  },
  'mysql-8.2.0': {
    // MySQL 8.2 属 innovation release，归档目录为 MySQL-8.2（非 MySQL-8.0）。
    // 直连官方 CDN（cdn.mysql.com）而非 dev.mysql.com/get 跳转器：
    // 后者对数据中心 IP 有反爬限制，Worker 侧会稳定失败。
    platformUrls: {
      windows: 'https://cdn.mysql.com/Downloads/MySQL-8.2/mysql-{version}-winx64.msi',
      macos: 'https://cdn.mysql.com/Downloads/MySQL-8.2/mysql-{version}-macos13-arm64.dmg',
      linux: 'https://cdn.mysql.com/Downloads/MySQL-8.2/mysql-{version}-linux-glibc2.17-x86_64.tar.xz',
    },
    versionSync: { type: 'static' },
  },
  'postgresql-16.1': {
    // Windows/macOS 用 EDB 官方安装包；EDB 不提供 Linux 安装包
    // （其 linux 路径恒定 403），故 Linux 改指 postgresql.org 官方源码包。
    platformUrls: {
      windows: 'https://get.enterprisedb.com/postgresql/postgresql-{version}-1-windows-x64.exe',
      macos: 'https://get.enterprisedb.com/postgresql/postgresql-{version}-1-osx.dmg',
      linux: 'https://ftp.postgresql.org/pub/source/v{version}/postgresql-{version}.tar.gz',
    },
    versionSync: { type: 'static' },
  },
  'mongodb-7.0.4': {
    platformUrls: {
      windows: 'https://fastdl.mongodb.com/windows/mongodb-windows-x86_64-{version}.zip',
      macos: 'https://fastdl.mongodb.com/osx/mongodb-macos-x86_64-{version}.tgz',
      linux: 'https://fastdl.mongodb.com/linux/mongodb-linux-x86_64-ubuntu2204-{version}.tgz',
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
  'miniconda-23.1.0': {
    platformUrls: {
      windows: 'https://repo.anaconda.com/miniconda/Miniconda3-py310_{version}-1-Windows-x86_64.exe',
      macos: 'https://repo.anaconda.com/miniconda/Miniconda3-py310_{version}-1-MacOSX-x86_64.pkg',
      linux: 'https://repo.anaconda.com/miniconda/Miniconda3-py310_{version}-1-Linux-x86_64.sh',
    },
    versionSync: { type: 'static' },
  },
  'bun-1.0.20': {
    // bun 的 release tag 形如 bun-v1.4.2，故模板需补 bun-v 前缀；
    // 早期版本（1.0.x）未提供 Windows 资产，故版本已随上游推进。
    platformUrls: {
      windows: 'https://github.com/oven-sh/bun/releases/download/bun-v{version_no_v}/bun-windows-x64.zip',
      macos: 'https://github.com/oven-sh/bun/releases/download/bun-v{version_no_v}/bun-darwin-x64.zip',
      linux: 'https://github.com/oven-sh/bun/releases/download/bun-v{version_no_v}/bun-linux-x64.zip',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'oven-sh/bun',
      // 资产名稳定，用正则自愈（避免 -baseline / -profile 变体误匹配）
      assetMatch: {
        windows: '^bun-windows-x64\\.zip$',
        macos: '^bun-darwin-x64\\.zip$',
        linux: '^bun-linux-x64\\.zip$',
      },
      checksum: {
        // 同步后 newVersion 已归一化为纯版本号（1.4.2），无法再拼出 bun-v1.4.2 的 tag；
        // 改用 GitHub 的 /releases/latest/download/<asset> 恒指向最新 release 资产，
        // 与 tag 命名解耦。
        url: 'https://github.com/oven-sh/bun/releases/latest/download/SHASUMS256.txt',
        fileMatch: {
          windows: 'bun-windows-x64\\.zip$',
          macos: 'bun-darwin-x64\\.zip$',
          linux: 'bun-linux-x64\\.zip$',
        },
      },
    },
  },
  'deno-1.39.0': {
    // deno 的 tag 形如 v1.39.0，模板需补 v 前缀
    platformUrls: {
      windows: 'https://github.com/denoland/deno/releases/download/v{version_no_v}/deno-x86_64-pc-windows-msvc.zip',
      macos: 'https://github.com/denoland/deno/releases/download/v{version_no_v}/deno-x86_64-apple-darwin.zip',
      linux: 'https://github.com/denoland/deno/releases/download/v{version_no_v}/deno-x86_64-unknown-linux-gnu.zip',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'denoland/deno',
      assetMatch: {
        windows: '^deno-x86_64-pc-windows-msvc\\.zip$',
        macos: '^deno-x86_64-apple-darwin\\.zip$',
        linux: '^deno-x86_64-unknown-linux-gnu\\.zip$',
      },
      // 每个 zip 旁附 .sha256sum（PowerShell Get-FileHash 风格，含 64 位 hex）
      checksumMatch: {
        windows: '^deno-x86_64-pc-windows-msvc\\.zip\\.sha256sum$',
        macos: '^deno-x86_64-apple-darwin\\.zip\\.sha256sum$',
        linux: '^deno-x86_64-unknown-linux-gnu\\.zip\\.sha256sum$',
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
  'windsurf-1.0.0': {
    platformUrls: {
      windows: 'https://windsurf.com/editor/windsurf-windows-x64.exe',
      macos: 'https://windsurf.com/editor/windsurf-macos.dmg',
      linux: 'https://windsurf.com/editor/windsurf-linux-x64.tar.gz',
    },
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
    versionSync: { type: 'static' },
  },
  'sublime-text-4.4169': {
    // Sublime 下载文件名用 build 号（4169），与展示版本（4.4169）不同，
    // 且 mac 包为 .zip，故此处直接写死各平台 URL（该条目为 static，无需模板变量）。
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
  'jq-1.8.2': {
    platformUrls: {
      windows: 'https://github.com/jqlang/jq/releases/download/jq-{version}/jq-windows-amd64.exe',
      macos: 'https://github.com/jqlang/jq/releases/download/jq-{version}/jq-macos-amd64',
      linux: 'https://github.com/jqlang/jq/releases/download/jq-{version}/jq-linux-amd64',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'jqlang/jq',
      // jq 的 tag 形如 jq-1.8.2，但资产名本身不含版本段；同步器已把
      // 版本归一化为纯数字（1.8.2），故模板中补回 jq- 前缀。
      assetMatch: {
        windows: '^jq-windows-amd64.exe$',
        macos: '^jq-macos-amd64$',
        linux: '^jq-linux-amd64$',
      },
      // 官方 sha256sum.txt 汇总文件（多行「<hash>  <filename>」）
      checksum: {
        url: 'https://github.com/jqlang/jq/releases/download/jq-{version}/sha256sum.txt',
        fileMatch: {
          windows: 'jq-windows-amd64\\.exe$',
          macos: 'jq-macos-amd64$',
          linux: 'jq-linux-amd64$',
        },
      },
    },
    // 冷启动校验和（同步器每日自动刷新）
    checksums: {
      windows: 'a6fc67fedaf9128a3309a1e2ebb8b986aeccf70122ee46d2cb4849e423f0c627',
      macos: 'e94b266e3c26690550006abe63152b782280f4e14374accdf04cbde844f00bc0',
      linux: 'b1c22172dd303f3be49e935aa56aa48a8b7a46e0bc838b4997d3bb451495870f',
    },
  },
  'fzf-0.74.4': {
    platformUrls: {
      windows: 'https://github.com/junegunn/fzf/releases/download/v{version}/fzf-{version}-windows_amd64.zip',
      macos: 'https://github.com/junegunn/fzf/releases/download/v{version}/fzf-{version}-darwin_amd64.tar.gz',
      linux: 'https://github.com/junegunn/fzf/releases/download/v{version}/fzf-{version}-linux_amd64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'junegunn/fzf',
      assetMatch: {
        windows: '^fzf-[0-9.]+-windows_amd64.zip$',
        macos: '^fzf-[0-9.]+-darwin_amd64.tar.gz$',
        linux: '^fzf-[0-9.]+-linux_amd64.tar.gz$',
      },
      // 官方 fzf_<version>_checksums.txt 汇总文件
      checksum: {
        url: 'https://github.com/junegunn/fzf/releases/download/v{version}/fzf_{version}_checksums.txt',
        fileMatch: {
          windows: 'fzf-{version}-windows_amd64\\.zip$',
          macos: 'fzf-{version}-darwin_amd64\\.tar\\.gz$',
          linux: 'fzf-{version}-linux_amd64\\.tar\\.gz$',
        },
      },
    },
    // 冷启动校验和（同步器每日自动刷新）
    checksums: {
      windows: '5e63c0e798406fcb9c51a9fed4988398e25fdabf8c670e32c16caf7b4a7ed02d',
      macos: '2d392b50be66e2ab104ccd52a6072df692b1f9b9c5b449a9c098de885f32c4c5',
      linux: '05e6813a337cc722c3ed07e54a764b75cc5d671e2e60459db0ba696ee5fa7504',
    },
  },
  'bat-0.26.1': {
    platformUrls: {
      windows: 'https://github.com/sharkdp/bat/releases/download/v{version}/bat-v{version}-x86_64-pc-windows-msvc.zip',
      macos: 'https://github.com/sharkdp/bat/releases/download/v{version}/bat-v{version}-x86_64-apple-darwin.tar.gz',
      linux: 'https://github.com/sharkdp/bat/releases/download/v{version}/bat-v{version}-x86_64-unknown-linux-gnu.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'sharkdp/bat',
      assetMatch: {
        windows: '^bat-v[0-9.]+-x86_64-pc-windows-msvc.zip$',
        macos: '^bat-v[0-9.]+-x86_64-apple-darwin.tar.gz$',
        linux: '^bat-v[0-9.]+-x86_64-unknown-linux-gnu.tar.gz$',
      },
    },
  },
  'fd-10.5.0': {
    platformUrls: {
      windows: 'https://github.com/sharkdp/fd/releases/download/v{version}/fd-v{version}-x86_64-pc-windows-msvc.zip',
      macos: 'https://github.com/sharkdp/fd/releases/download/v{version}/fd-v{version}-x86_64-apple-darwin.tar.gz',
      linux: 'https://github.com/sharkdp/fd/releases/download/v{version}/fd-v{version}-x86_64-unknown-linux-gnu.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'sharkdp/fd',
      assetMatch: {
        windows: '^fd-v[0-9.]+-x86_64-pc-windows-msvc.zip$',
        macos: '^fd-v[0-9.]+-x86_64-apple-darwin.tar.gz$',
        linux: '^fd-v[0-9.]+-x86_64-unknown-linux-gnu.tar.gz$',
      },
    },
  },
  'neovim-0.12.5': {
    platformUrls: {
      windows: 'https://github.com/neovim/neovim/releases/download/v{version}/nvim-win64.zip',
      macos: 'https://github.com/neovim/neovim/releases/download/v{version}/nvim-macos-x86_64.tar.gz',
      linux: 'https://github.com/neovim/neovim/releases/download/v{version}/nvim-linux-x86_64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'neovim/neovim',
      assetMatch: {
        windows: '^nvim-win64.zip$',
        macos: '^nvim-macos-x86_64.tar.gz$',
        linux: '^nvim-linux-x86_64.tar.gz$',
      },
    },
  },
  'lazygit-0.65.1': {
    platformUrls: {
      windows: 'https://github.com/jesseduffield/lazygit/releases/download/v{version}/lazygit_{version}_windows_x86_64.zip',
      macos: 'https://github.com/jesseduffield/lazygit/releases/download/v{version}/lazygit_{version}_darwin_x86_64.tar.gz',
      linux: 'https://github.com/jesseduffield/lazygit/releases/download/v{version}/lazygit_{version}_linux_x86_64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'jesseduffield/lazygit',
      assetMatch: {
        windows: '^lazygit_[0-9.]+_windows_x86_64.zip$',
        macos: '^lazygit_[0-9.]+_darwin_x86_64.tar.gz$',
        linux: '^lazygit_[0-9.]+_linux_x86_64.tar.gz$',
      },
      // 官方 checksums.txt 汇总文件
      checksum: {
        url: 'https://github.com/jesseduffield/lazygit/releases/download/v{version}/checksums.txt',
        fileMatch: {
          windows: 'lazygit_{version}_windows_x86_64\\.zip$',
          macos: 'lazygit_{version}_darwin_x86_64\\.tar\\.gz$',
          linux: 'lazygit_{version}_linux_x86_64\\.tar\\.gz$',
        },
      },
    },
    // 冷启动校验和（同步器每日自动刷新）
    checksums: {
      windows: 'bed669be29204932560836a58dc6519ba43c10ea7dc7df63af8a1d96424e191d',
      macos: 'fde13daf583511aa24c42ca154911643231a5af784c7cdd8117264b2fc035b33',
      linux: '02beacbcda0fa342e50ae3480ba8147307353af3fb28e1d5f790e02329c201a6',
    },
  },
  'delta-0.19.2': {
    platformUrls: {
      // delta 的 tag 无 v 前缀（0.19.2），归一化后版本即纯数字。
      windows: 'https://github.com/dandavison/delta/releases/download/{version}/delta-{version}-x86_64-pc-windows-msvc.zip',
      // delta 0.19.x 起 macOS 仅发布 Apple Silicon（aarch64）包，无 x86_64。
      macos: 'https://github.com/dandavison/delta/releases/download/{version}/delta-{version}-aarch64-apple-darwin.tar.gz',
      linux: 'https://github.com/dandavison/delta/releases/download/{version}/delta-{version}-x86_64-unknown-linux-gnu.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'dandavison/delta',
      assetMatch: {
        windows: '^delta-[0-9.]+-x86_64-pc-windows-msvc.zip$',
        macos: '^delta-[0-9.]+-aarch64-apple-darwin.tar.gz$',
        linux: '^delta-[0-9.]+-x86_64-unknown-linux-gnu.tar.gz$',
      },
    },
  },
  'duckdb-1.5.6': {
    platformUrls: {
      windows: 'https://github.com/duckdb/duckdb/releases/download/v{version}/duckdb_cli-windows-amd64.zip',
      macos: 'https://github.com/duckdb/duckdb/releases/download/v{version}/duckdb_cli-osx-amd64.zip',
      linux: 'https://github.com/duckdb/duckdb/releases/download/v{version}/duckdb_cli-linux-amd64.zip',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'duckdb/duckdb',
      assetMatch: {
        windows: '^duckdb_cli-windows-amd64.zip$',
        macos: '^duckdb_cli-osx-amd64.zip$',
        linux: '^duckdb_cli-linux-amd64.zip$',
      },
    },
  },
  'powershell-7.6.6': {
    platformUrls: {
      // 注意资产名大小写：Windows 为 PowerShell-，macOS/Linux 为 powershell-。
      windows: 'https://github.com/PowerShell/PowerShell/releases/download/v{version}/PowerShell-{version}-win-x64.msi',
      macos: 'https://github.com/PowerShell/PowerShell/releases/download/v{version}/powershell-{version}-osx-x64.pkg',
      linux: 'https://github.com/PowerShell/PowerShell/releases/download/v{version}/powershell-{version}-linux-x64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'PowerShell/PowerShell',
      assetMatch: {
        windows: '^PowerShell-[0-9.]+-win-x64.msi$',
        macos: '^powershell-[0-9.]+-osx-x64.pkg$',
        linux: '^powershell-[0-9.]+-linux-x64.tar.gz$',
      },
    },
  },
  'ollama-0.35.0': {
    platformUrls: {
      windows: 'https://github.com/ollama/ollama/releases/download/v{version}/OllamaSetup.exe',
      macos: 'https://github.com/ollama/ollama/releases/download/v{version}/Ollama-darwin.zip',
      linux: 'https://github.com/ollama/ollama/releases/download/v{version}/ollama-linux-amd64.tar.zst',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'ollama/ollama',
      assetMatch: {
        windows: '^OllamaSetup.exe$',
        macos: '^Ollama-darwin.zip$',
        linux: '^ollama-linux-amd64.tar.zst$',
      },
      // 官方 sha256sum.txt 汇总文件（行内文件名带 ./ 前缀，正则用 $ 锚定即可）
      checksum: {
        url: 'https://github.com/ollama/ollama/releases/download/v{version}/sha256sum.txt',
        fileMatch: {
          windows: 'OllamaSetup\\.exe$',
          macos: 'Ollama-darwin\\.zip$',
          linux: 'ollama-linux-amd64\\.tar\\.zst$',
        },
      },
    },
    // 冷启动校验和（同步器每日自动刷新）
    checksums: {
      windows: '92e45c3518daf7d4ea60480896ee7bdb1bed71381593cfc9f2d7c1ceb941efde',
      macos: '3458972dfca5b3f8a4297a8d7ff503da3e180ec9452ba8de82c69c5ba3aacdd9',
      linux: '1c114a6b220c5efca2ef2b1e5f01d1e535e26f6cd6d1678c8489325d2835e525',
    },
  },
  'uv-0.10.0': {
    platformUrls: {
      windows: 'https://github.com/astral-sh/uv/releases/download/{version_no_v}/uv-x86_64-pc-windows-msvc.zip',
      macos: 'https://github.com/astral-sh/uv/releases/download/{version_no_v}/uv-x86_64-apple-darwin.tar.gz',
      linux: 'https://github.com/astral-sh/uv/releases/download/{version_no_v}/uv-x86_64-unknown-linux-gnu.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'astral-sh/uv',
      assetMatch: {
        windows: '^uv-x86_64-pc-windows-msvc\\.zip$',
        macos: '^uv-x86_64-apple-darwin\\.tar\\.gz$',
        linux: '^uv-x86_64-unknown-linux-gnu\\.tar\\.gz$',
      },
      // 每个安装包旁附同名 .sha256 文件（Windows 内容带 * 二进制标记）
      checksumMatch: {
        windows: '^uv-x86_64-pc-windows-msvc\\.zip\\.sha256$',
        macos: '^uv-x86_64-apple-darwin\\.tar\\.gz\\.sha256$',
        linux: '^uv-x86_64-unknown-linux-gnu\\.tar\\.gz\\.sha256$',
      },
    },
    // 冷启动校验和（同步器每日自动刷新）
    checksums: {
      windows: '4037b444541f695cd2eb93188a9346de3e334af562381411deade0a31c7bf898',
      macos: '664aed584c276f8d79cdc3b7685cd48f5d64657bd6840b06b4b2b0db731b9c99',
      linux: '230e328948c92dd1ebad83949c4d56e83813dfe9c6362a4c519e6a227973f1ae',
    },
  },
  'gh-2.81.0': {
    platformUrls: {
      windows: 'https://github.com/cli/cli/releases/download/v{version_no_v}/gh_{version_no_v}_windows_amd64.zip',
      macos: 'https://github.com/cli/cli/releases/download/v{version_no_v}/gh_{version_no_v}_macOS_amd64.zip',
      linux: 'https://github.com/cli/cli/releases/download/v{version_no_v}/gh_{version_no_v}_linux_amd64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'cli/cli',
      assetMatch: {
        windows: '^gh_[\\d.]+_windows_amd64\\.zip$',
        macos: '^gh_[\\d.]+_macOS_amd64\\.zip$',
        linux: '^gh_[\\d.]+_linux_amd64\\.tar\\.gz$',
      },
      // 官方 gh_<version>_checksums.txt 汇总文件
      checksum: {
        url: 'https://github.com/cli/cli/releases/download/v{version_no_v}/gh_{version_no_v}_checksums.txt',
        fileMatch: {
          windows: 'gh_{version_no_v}_windows_amd64\\.zip$',
          macos: 'gh_{version_no_v}_macOS_amd64\\.zip$',
          linux: 'gh_{version_no_v}_linux_amd64\\.tar\\.gz$',
        },
      },
    },
    // 冷启动校验和（同步器每日自动刷新）
    checksums: {
      windows: '8f5a19ee2271d20477c5c8d8204b65cd0ff6d73279417f5cdab49135516ca1b5',
      macos: 'c93bc9adbaf768a2789b60360069be8a623bef94df60ae5344f2b57ad8ae024f',
      linux: 'd507c82e3ae47af875b93472f39e01cbf9f85808ec0a69751e0932a43514d7ff',
    },
  },
  'k9s-0.51.0': {
    platformUrls: {
      // 注意：k9s 的 Windows 资产名为 k9s_Windows_amd64.zip（非 x86_64）。
      windows: 'https://github.com/derailed/k9s/releases/download/v{version_no_v}/k9s_Windows_amd64.zip',
      macos: 'https://github.com/derailed/k9s/releases/download/v{version_no_v}/k9s_Darwin_amd64.tar.gz',
      linux: 'https://github.com/derailed/k9s/releases/download/v{version_no_v}/k9s_Linux_amd64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'derailed/k9s',
      assetMatch: {
        windows: '^k9s_Windows_amd64\\.zip$',
        macos: '^k9s_Darwin_amd64\\.tar\\.gz$',
        linux: '^k9s_Linux_amd64\\.tar\\.gz$',
      },
      // 官方 checksums.sha256 汇总文件（含 .sbom.json 行，用 $ 锚定排除）
      checksum: {
        url: 'https://github.com/derailed/k9s/releases/download/v{version_no_v}/checksums.sha256',
        fileMatch: {
          windows: 'k9s_Windows_amd64\\.zip$',
          macos: 'k9s_Darwin_amd64\\.tar\\.gz$',
          linux: 'k9s_Linux_amd64\\.tar\\.gz$',
        },
      },
    },
    // 冷启动校验和（同步器每日自动刷新）
    checksums: {
      windows: 'bba299f1877913979831543a008f2e104995d2ea4ac8f23d7f49c0444857d973',
      macos: '7e8802c57c45a0cd389e8fc38472243fe4cf48d8ad5957e189ce370e19e5eda0',
      linux: 'c3752ad51a5a4015a113819c4eeb6e55a4d0e4b8e652494797532f6fc8161dd7',
    },
  },
  'terraform-1.14.0': {
    platformUrls: {
      windows: 'https://github.com/hashicorp/terraform/releases/download/v{version_no_v}/terraform_{version_no_v}_windows_amd64.zip',
      macos: 'https://github.com/hashicorp/terraform/releases/download/v{version_no_v}/terraform_{version_no_v}_darwin_amd64.zip',
      linux: 'https://github.com/hashicorp/terraform/releases/download/v{version_no_v}/terraform_{version_no_v}_linux_amd64.zip',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'hashicorp/terraform',
      assetMatch: {
        windows: '^terraform_[\\d.]+_windows_amd64\\.zip$',
        macos: '^terraform_[\\d.]+_darwin_amd64\\.zip$',
        linux: '^terraform_[\\d.]+_linux_amd64\\.zip$',
      },
      // HashiCorp 官方 SHA256SUMS 汇总文件（托管于 releases.hashicorp.com，格式「<hash>  <file>」，实测 200 text/plain）
      checksum: {
        url: 'https://releases.hashicorp.com/terraform/{version_no_v}/terraform_{version_no_v}_SHA256SUMS',
        fileMatch: {
          windows: 'terraform_{version_no_v}_windows_amd64\\.zip$',
          macos: 'terraform_{version_no_v}_darwin_amd64\\.zip$',
          linux: 'terraform_{version_no_v}_linux_amd64\\.zip$',
        },
      },
    },
    // 冷启动校验和（取自 1.14.0 官方 SHA256SUMS，实测校验；同步器每日自动刷新）
    checksums: {
      windows: '6fb3806d0bb4682d8226997b24a1cfdfdc864113013342fcb22f681cdaaea4b2',
      macos: 'bcb92ac63ab038ed633fe99a86553a9f4595d078dd607ad0b0145d7e65d153d1',
      linux: '33ac217458ba8b44ce2813553083bc132c9a07e41a79c2e3627977682d283093',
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
  'rclone-1.75.1': {
    platformUrls: {
      windows: 'https://github.com/rclone/rclone/releases/download/v{version}/rclone-v{version}-windows-amd64.zip',
      macos: 'https://github.com/rclone/rclone/releases/download/v{version}/rclone-v{version}-osx-amd64.zip',
      linux: 'https://github.com/rclone/rclone/releases/download/v{version}/rclone-v{version}-linux-amd64.zip',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'rclone/rclone',
      assetMatch: {
        windows: '^rclone-v[\\d.]+-windows-amd64\\.zip$',
        macos: '^rclone-v[\\d.]+-osx-amd64\\.zip$',
        linux: '^rclone-v[\\d.]+-linux-amd64\\.zip$',
      },
      checksum: {
        url: 'https://github.com/rclone/rclone/releases/download/v{version}/SHA256SUMS',
        fileMatch: {
          windows: 'rclone-v{version}-windows-amd64\\.zip$',
          macos: 'rclone-v{version}-osx-amd64\\.zip$',
          linux: 'rclone-v{version}-linux-amd64\\.zip$',
        },
      },
    },
  },
  'aria2-1.37.0': {
    platformUrls: {
      windows: 'https://github.com/aria2/aria2/releases/download/release-{version}/aria2-{version}-win-64bit-build1.zip',
      linux: 'https://github.com/aria2/aria2/releases/download/release-{version}/aria2-{version}.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'aria2/aria2',
      assetMatch: {
        windows: '^aria2-[\\d.]+-win-64bit-build1\\.zip$',
        linux: '^aria2-[\\d.]+\\.tar\\.gz$',
      },
    },
  },
  'yq-4.54.1': {
    platformUrls: {
      windows: 'https://github.com/mikefarah/yq/releases/download/v{version}/yq_windows_amd64.exe',
      macos: 'https://github.com/mikefarah/yq/releases/download/v{version}/yq_darwin_amd64.tar.gz',
      linux: 'https://github.com/mikefarah/yq/releases/download/v{version}/yq_linux_amd64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'mikefarah/yq',
      assetMatch: {
        windows: '^yq_windows_amd64\\.exe$',
        macos: '^yq_darwin_amd64\\.tar\\.gz$',
        linux: '^yq_linux_amd64\\.tar\\.gz$',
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
  'cloudflared-2026.9.3': {
    platformUrls: {
      windows: 'https://github.com/cloudflare/cloudflared/releases/download/{version}/cloudflared-windows-amd64.exe',
      macos: 'https://github.com/cloudflare/cloudflared/releases/download/{version}/cloudflared-darwin-amd64.tgz',
      linux: 'https://github.com/cloudflare/cloudflared/releases/download/{version}/cloudflared-linux-amd64',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'cloudflare/cloudflared',
      assetMatch: {
        windows: '^cloudflared-windows-amd64\\.exe$',
        macos: '^cloudflared-darwin-amd64\\.tgz$',
        linux: '^cloudflared-linux-amd64$',
      },
    },
  },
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
  'obs-studio-32.0.1': {
    platformUrls: {
      windows: 'https://github.com/obsproject/obs-studio/releases/download/{version}/OBS-Studio-{version}-Windows-x64-Installer.exe',
      macos: 'https://github.com/obsproject/obs-studio/releases/download/{version}/OBS-Studio-{version}-macOS-Apple.dmg',
      linux: 'https://github.com/obsproject/obs-studio/releases/download/{version}/OBS-Studio-{version}-Ubuntu-24.04-x86_64.deb',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'obsproject/obs-studio',
      assetMatch: {
        windows: '^OBS-Studio-[\\d.]+-Windows-x64-Installer\\.exe$',
        macos: '^OBS-Studio-[\\d.]+-macOS-Apple\\.dmg$',
        linux: '^OBS-Studio-[\\d.]+-Ubuntu-24\\.04-x86_64\\.deb$',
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
  'handbrake-1.11.2': {
    platformUrls: {
      windows: 'https://github.com/HandBrake/HandBrake/releases/download/{version}/HandBrake-{version}-x86_64-Win_GUI.exe',
      macos: 'https://github.com/HandBrake/HandBrake/releases/download/{version}/HandBrake-{version}.dmg',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'HandBrake/HandBrake',
      assetMatch: {
        windows: '^HandBrake-[\\d.]+-x86_64-Win_GUI\\.exe$',
        macos: '^HandBrake-[\\d.]+\\.dmg$',
      },
    },
  },
  // ===== 隐私与安全 =====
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
  // ===== 创意与媒体 =====
  vlc: {
    platformUrls: {
      // get.videolan.org 为跳转器，对非浏览器客户端易返回 HTML；改用下载镜像直链
      windows: 'https://download.videolan.org/vlc/{version}/win64/vlc-{version}-win64.exe',
      macos: 'https://download.videolan.org/vlc/{version}/macosx/vlc-{version}-arm64.dmg',
    },
    versionSync: { type: 'static' },
  },
  gimp: {
    // 路径中的 v3.2 为大版本目录（无法由 {version} 推导），GIMP 3.4 发布后需手动更新
    platformUrls: {
      windows: 'https://download.gimp.org/gimp/v3.2/windows/gimp-{version}-setup.exe',
      macos: 'https://download.gimp.org/gimp/v3.2/macos/gimp-{version}-x86_64.dmg',
      linux: 'https://download.gimp.org/gimp/v3.2/linux/GIMP-{version}-x86_64.AppImage',
    },
    versionSync: {
      type: 'json-api',
      url: 'https://www.gimp.org/gimp_versions.json',
      jsonPath: { version: 'STABLE.0.version' },
    },
  },
  krita: {
    platformUrls: {
      windows: 'https://download.kde.org/stable/krita/{version}/krita-x64-{version}-setup.exe',
      macos: 'https://download.kde.org/stable/krita/{version}/krita-{version}-signed.dmg',
      linux: 'https://download.kde.org/stable/krita/{version}/krita-{version}-x86_64.AppImage',
    },
    versionSync: { type: 'static' },
  },
  audacity: {
    platformUrls: {
      windows:
        'https://github.com/audacity/audacity/releases/download/Audacity-{version}/audacity-win-{version}-x86_64.msi',
      macos:
        'https://github.com/audacity/audacity/releases/download/Audacity-{version}/audacity-macOS-{version}-universal.dmg',
      linux:
        'https://github.com/audacity/audacity/releases/download/Audacity-{version}/audacity-linux-{version}-x86_64.AppImage',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'audacity/audacity',
      assetMatch: {
        windows: '^audacity-win-[\\d.]+-x86_64\\.msi$',
        macos: '^audacity-macOS-[\\d.]+-universal\\.dmg$',
        linux: '^audacity-linux-[\\d.]+-x86_64\\.AppImage$',
      },
    },
  },
  blender: {
    // 路径中的 Blender5.2 为大版本目录，Blender 大版本升级后需手动更新
    platformUrls: {
      windows: 'https://download.blender.org/release/Blender5.2/blender-{version}-windows-x64.zip',
      macos: 'https://download.blender.org/release/Blender5.2/blender-{version}-macos-arm64.dmg',
      linux: 'https://download.blender.org/release/Blender5.2/blender-{version}-linux-x64.tar.xz',
    },
    versionSync: { type: 'static' },
  },
  shotcut: {
    platformUrls: {
      windows:
        'https://github.com/mltframework/shotcut/releases/download/v{version}/shotcut-win64-{version}.exe',
      macos:
        'https://github.com/mltframework/shotcut/releases/download/v{version}/shotcut-macos-{version}.dmg',
      linux:
        'https://github.com/mltframework/shotcut/releases/download/v{version}/shotcut-linux-x86_64-{version}.AppImage',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'mltframework/shotcut',
      assetMatch: {
        windows: '^shotcut-win64-[\\d.]+\\.exe$',
        macos: '^shotcut-macos-[\\d.]+\\.dmg$',
        linux: '^shotcut-linux-x86_64-[\\d.]+\\.AppImage$',
      },
      // 官方 sha256sums.txt 为多行「<hash>  <filename>」，用 fileMatch 挑出各平台行
      checksum: {
        url: 'https://github.com/mltframework/shotcut/releases/download/v{version}/sha256sums.txt',
        fileMatch: {
          windows: 'shotcut-win64-{version}\\.exe',
          macos: 'shotcut-macos-{version}\\.dmg',
          linux: 'shotcut-linux-x86_64-{version}\\.AppImage',
        },
      },
    },
  },
  inkscape: {
    // 官网 gallery 链接带随机后缀（_xMx7DJV）且 item id 每次发版都变化，无法用模板表达。
    // 且 inkscape.org 主站对数据中心/非浏览器请求返回 403，改用其官方 CDN（media.inkscape.org，
    // 同样由 Fastly 分发）直链，Cloudflare Workers 出口可正常拉取。
    platformUrls: {
      windows:
        'https://media.inkscape.org/media/resources/file/inkscape-1.4.4_2026-05-05_dcaf3e7-x64.signed.msi',
      macos: 'https://media.inkscape.org/media/resources/file/Inkscape-1.4.4_arm64.dmg',
      linux: 'https://media.inkscape.org/media/resources/file/Inkscape-1.4.4.AppImage',
    },
    versionSync: { type: 'static' },
  },
  // ===== 系统与效率工具 =====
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
    versionSync: { type: 'static' },
  },
  everything: {
    platformUrls: {
      windows: 'https://www.voidtools.com/Everything-{version}.x64-Setup.exe',
    },
    versionSync: { type: 'static' },
  },
  wireshark: {
    platformUrls: {
      windows: 'https://www.wireshark.org/download/win64/Wireshark-{version}-x64.exe',
      // 4.6.x 的 macOS 包为通用版，文件名不带 Arm/Intel 后缀
      macos: 'https://www.wireshark.org/download/osx/Wireshark%20{version}.dmg',
    },
    versionSync: { type: 'static' },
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

  // ============================== 新增：开发工具 ==============================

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
    versionSync: { type: 'static' },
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
  'dotnet-sdk': {
    platformUrls: {
      windows:
        'https://builds.dotnet.microsoft.com/dotnet/Sdk/{version}/dotnet-sdk-{version}-win-x64.exe',
      macos:
        'https://builds.dotnet.microsoft.com/dotnet/Sdk/{version}/dotnet-sdk-{version}-osx-x64.pkg',
      linux:
        'https://builds.dotnet.microsoft.com/dotnet/Sdk/{version}/dotnet-sdk-{version}-linux-x64.tar.gz',
    },
    versionSync: {
      type: 'json-api',
      url: 'https://dotnetcli.blob.core.windows.net/dotnet/release-metadata/releases-index.json',
      // releases-index[0] 是最高 channel（可能是 go-live 的 RC，非稳定版），
      // 故按 support-phase=active 严格筛选当前稳定 channel，再取其 latest-sdk。
      pick: { where: { 'support-phase': 'active' } },
      jsonPath: { version: 'latest-sdk' },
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

  // ============================== 新增：影音图像 ==============================

  kdenlive: {
    platformUrls: {
      // Windows 目录只提供 26.08 系列（26.08.0），且文件名用下划线 _standalone
      windows:
        'https://download.kde.org/stable/kdenlive/26.08/windows/kdenlive-26.08.0_standalone.exe',
    },
    versionSync: { type: 'static' },
  },
  ffmpeg: {
    platformUrls: {
      // BtbN/FFmpeg-Builds 的 release tag 固定为 latest（滚动覆盖），
      // 版本号不体现在文件名中，故整串写死，不用 {version} 模板。
      windows:
        'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip',
      linux:
        'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linux64-gpl.tar.xz',
    },
    versionSync: { type: 'static' },
  },
  potplayer: {
    platformUrls: {
      windows:
        'https://t1.daumcdn.net/potplayer/PotPlayer/Version/Latest/PotPlayerSetup64.exe',
    },
    versionSync: { type: 'static' },
  },
  xnviewmp: {
    platformUrls: {
      windows: 'https://download.xnview.com/XnViewMP-win-x64.exe',
      macos: 'https://download.xnview.com/XnViewMP-mac.dmg',
      linux: 'https://download.xnview.com/XnViewMP-linux-x64.tgz',
    },
    versionSync: { type: 'static' },
  },
  faststone: {
    platformUrls: {
      windows: 'https://www.faststone.org/DN/FSViewerSetup.exe',
    },
    versionSync: { type: 'static' },
  },
  openshot: {
    platformUrls: {
      windows:
        'https://github.com/OpenShot/openshot-qt/releases/download/v{version}/OpenShot-v{version}-x86_64.exe',
      macos:
        'https://github.com/OpenShot/openshot-qt/releases/download/v{version}/OpenShot-v{version}-x86_64.dmg',
      linux:
        'https://github.com/OpenShot/openshot-qt/releases/download/v{version}/OpenShot-v{version}-x86_64.AppImage',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'OpenShot/openshot-qt',
      assetMatch: {
        windows: '^OpenShot-v[\\d.]+-x86_64\\.exe$',
        macos: '^OpenShot-v[\\d.]+-x86_64\\.dmg$',
        linux: '^OpenShot-v[\\d.]+-x86_64\\.AppImage$',
      },
    },
  },
  'mpc-be': {
    platformUrls: {
      // tag 无 v 前缀（如 1.9.1），资产名固定为 MPC-BE.{version}.x64-installer.zip
      windows:
        'https://github.com/Aleksoid1978/MPC-BE/releases/download/{version}/MPC-BE.{version}.x64-installer.zip',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'Aleksoid1978/MPC-BE',
      // 资产名带固定产品前缀，用宽松版本段匹配 x64 安装包（zip 内含安装器）
      assetMatch: {
        windows: '^MPC-BE\\.[\\d.]+\\.x64-installer\\.zip$',
      },
    },
  },
  'paint-net': {
    platformUrls: {
      // tag 带 v 前缀（如 v5.1.12），故用 {version_v}；资产名固定为 paint.net.{version}.winmsi.x64.zip
      windows:
        'https://github.com/paintdotnet/release/releases/download/{version_v}/paint.net.{version}.winmsi.x64.zip',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'paintdotnet/release',
      // Paint.NET 官方只发布 zip 容器，x64 安装器在 winmsi.x64.zip 内
      assetMatch: {
        windows: '^paint\\.net\\.[\\d.]+\\.winmsi\\.x64\\.zip$',
      },
    },
  },

  // ============================== 新增：效率与远程 ==============================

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
  'lm-studio': {
    platformUrls: {
      // LM Studio 的下载路径版本号带构建后缀（如 0.4.25-1），域名是 installers.lmstudio.ai
      windows:
        'https://installers.lmstudio.ai/win32/x64/{version}/LM-Studio-{version}-x64.exe',
      macos:
        'https://installers.lmstudio.ai/darwin/arm64/{version}/LM-Studio-{version}-arm64.dmg',
      linux:
        'https://installers.lmstudio.ai/linux/x64/{version}/LM-Studio-{version}-x64.AppImage',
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

  // ============================== 新增：安全与网络 ==============================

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
  sysinternals: {
    platformUrls: {
      // 微软官方固定直链，无版本号，始终指向最新工具合集
      windows: 'https://download.sysinternals.com/files/SysinternalsSuite.zip',
    },
    versionSync: { type: 'static' },
  },
};

const PLATFORMS = ['windows', 'macos', 'linux'];

/**
 * 静态校验 ENRICHMENTS 配置，避免脏配置写进 catalog.json。
 *
 * 同步器直到每日 cron 才会真正解析这些配置，一旦写错（repo 少了 owner、
 * 正则写坏、某平台既没有 assetMatch 也没有 platformUrls），错误链接可能
 * 直接落到线上目录。这里在写文件前一次性校验，发现非法立即退出。
 */
function validateEnrichments(catalog) {
  const errors = [];
  const entryById = new Map(catalog.map((e) => [e.id, e]));

  /** 断言正则字符串可编译 */
  const checkRegex = (label, value) => {
    if (value === undefined) return;
    if (typeof value !== 'string' || !value) {
      errors.push(`${label}: 必须是非空字符串`);
      return;
    }
    try {
      new RegExp(value);
    } catch (e) {
      errors.push(`${label}: 正则非法（${e.message}）`);
    }
  };

  for (const [id, config] of Object.entries(ENRICHMENTS)) {
    const entry = entryById.get(id);
    if (!entry) {
      errors.push(`${id}: ENRICHMENTS 中的 id 在 catalog 中不存在`);
      continue;
    }
    const vs = config.versionSync ?? {};
    const { platformUrls } = config;

    if (!config.versionSync) {
      errors.push(`${id}: 缺少 versionSync`);
      continue;
    }

    if (vs.type === 'github-releases') {
      if (typeof vs.repo !== 'string' || !/^[^/\s]+\/[^/\s]+$/.test(vs.repo)) {
        errors.push(`${id}: repo 必须为 OWNER/REPO 形式，实际为「${vs.repo}」`);
      }
    } else if (vs.type === 'json-api') {
      if (typeof vs.url !== 'string' || !/^https:\/\//.test(vs.url)) {
        errors.push(`${id}: json-api 需要合法的 https url`);
      }
      if (typeof vs.jsonPath?.version !== 'string' || !vs.jsonPath.version) {
        errors.push(`${id}: json-api 需要 jsonPath.version`);
      }
    } else if (vs.type !== 'static') {
      errors.push(`${id}: 未知 versionSync.type「${vs.type}」`);
    }

    // 每个「声明支持」的平台都必须有 URL 来源（assetMatch 命中或 platformUrls 模板）
    for (const plat of entry.platforms ?? []) {
      const hasTemplate = Boolean(platformUrls?.[plat]);
      const hasAsset = Boolean(vs.assetMatch?.[plat]);
      if (!hasTemplate && !hasAsset) {
        errors.push(`${id}: 平台 ${plat} 既无 platformUrls 也无 assetMatch，无法生成下载链接`);
      }
    }

    // 所有正则字段的可编译性
    for (const plat of PLATFORMS) {
      checkRegex(`${id}.assetMatch.${plat}`, vs.assetMatch?.[plat]);
      checkRegex(`${id}.checksumMatch.${plat}`, vs.checksumMatch?.[plat]);
      checkRegex(`${id}.checksum.fileMatch.${plat}`, vs.checksum?.fileMatch?.[plat]);
      checkRegex(`${id}.checksumJson.match.${plat}`, vs.checksumJson?.match?.[plat]);
    }
    checkRegex(`${id}.pick.extract`, vs.pick?.extract);
    for (const [key, value] of Object.entries(vs.pick?.where ?? {})) {
      // 仅以 ^ 开头的字符串会按正则解析，其余为严格相等
      if (typeof value === 'string' && value.startsWith('^')) {
        checkRegex(`${id}.pick.where.${key}`, value);
      }
    }
  }

  if (errors.length > 0) {
    console.error(`✗ 目录配置校验失败（共 ${errors.length} 处）：`);
    for (const msg of errors) console.error(`  - ${msg}`);
    process.exit(1);
  }
}

function enrichCatalog(filePath) {
  const catalog = JSON.parse(readFileSync(filePath, 'utf-8'));
  // 写文件前先校验配置，避免非法配置进入 catalog.json
  validateEnrichments(catalog);
  let enriched = 0;
  for (const entry of catalog) {
    const config = ENRICHMENTS[entry.id];
    if (config) {
      entry.platformUrls = config.platformUrls;
      entry.versionSync = config.versionSync;
      // 初始校验和（同步器每日会用官方校验和文件刷新；此处提供冷启动值）
      if (config.checksums) {
        entry.checksums = config.checksums;
        // 向后兼容：sha256 等价于 windows 平台
        entry.sha256 = config.checksums.windows ?? '';
      }
      enriched++;
    }
  }
  writeFileSync(filePath, JSON.stringify(catalog, null, 2) + '\n', 'utf-8');
  console.log(`✓ ${filePath.split(/[\\/]/).pop()} enriched: ${enriched}/${catalog.length}`);
}

/**
 * 将后端数据文件整文件复制到 shared/ 参考副本。
 *
 * shared/ 不参与运行时，只是字段结构的参考，因此直接整文件复制即可保证两边一致。
 * 早期按字段合并的写法会让副本逐渐落后（曾落后后端约两年），故改为强制镜像。
 */
function mirrorToShared(sourcePath, targetPath) {
  copyFileSync(sourcePath, targetPath);
  console.log(`✓ mirrored -> ${targetPath}`);
}

enrichCatalog(catalogPath);
mirrorToShared(catalogPath, sharedCatalogPath);
mirrorToShared(
  join(__dirname, '..', 'workers', 'src', 'data', 'guides.json'),
  join(__dirname, '..', 'shared', 'guides.json'),
);
console.log('Done.');
