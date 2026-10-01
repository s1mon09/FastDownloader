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
      url: 'https://www.python.org/api/v2/downloads/release/?is_published=true&ordering=-release_date',
      jsonPath: { version: '0.version' },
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
      jsonPath: { version: '0.version' },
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
    platformUrls: {
      windows: 'https://github.com/adoptium/temurin25-binaries/releases/download/{version}/OpenJDK25U-jdk_x64_windows_hotspot_{version_no_v}.zip',
      macos: 'https://github.com/adoptium/temurin25-binaries/releases/download/{version}/OpenJDK25U-jdk_x64_mac_hotspot_{version_no_v}.tar.gz',
      linux: 'https://github.com/adoptium/temurin25-binaries/releases/download/{version}/OpenJDK25U-jdk_x64_linux_hotspot_{version_no_v}.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'adoptium/temurin25-binaries',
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
      linux: 'https://download-installer.cdn.mozilla.net/pub/firefox/releases/{version}/linux-x86_64/zh-CN/firefox-{version}.tar.bz2',
    },
    versionSync: {
      type: 'json-api',
      url: 'https://product-details.mozilla.org/1.0/firefox_versions.json',
      jsonPath: { version: 'LATEST_FIREFOX_VERSION' },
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
      jsonPath: { version: 'TBA.0.version' },
    },
  },
  'git-2.54.0': {
    platformUrls: {
      windows: 'https://github.com/git-for-windows/git/releases/download/{version}/Git-{version_no_v}-64-bit.exe',
      macos: 'https://sourceware.org/pub/git/git-{version_no_v}.tar.gz',
      linux: 'https://www.kernel.org/pub/software/scm/git/git-{version_no_v}.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'git-for-windows/git',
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
    platformUrls: {
      windows: 'https://github.com/tporadowski/redis/releases/download/{version}/Redis-x64-{version_no_v}.msi',
      macos: 'https://download.redis.io/redis-{version_no_v}.tar.gz',
      linux: 'https://download.redis.io/redis-{version_no_v}.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'tporadowski/redis',
    },
  },
  'mysql-8.2.0': {
    platformUrls: {
      windows: 'https://dev.mysql.com/get/Downloads/MySQL-8.0/mysql-{version}-winx64.msi',
      macos: 'https://dev.mysql.com/get/Downloads/MySQL-8.0/mysql-{version}-macos13-arm64.dmg',
      linux: 'https://dev.mysql.com/get/Downloads/MySQL-8.0/mysql-{version}-linux-glibc2.17-x86_64.tar.xz',
    },
    versionSync: { type: 'static' },
  },
  'postgresql-16.1': {
    platformUrls: {
      windows: 'https://get.enterprisedb.com/postgresql/postgresql-{version}-1-windows-x64.exe',
      macos: 'https://get.enterprisedb.com/postgresql/postgresql-{version}-1-osx.dmg',
      linux: 'https://get.enterprisedb.com/postgresql/postgresql-{version}-1-linux-x64.run',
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
    platformUrls: {
      windows: 'https://download.redis.io/redisinsight/RedisInsight-v2-windows-installer.exe',
      macos: 'https://download.redis.io/redisinsight/RedisInsight-v2-macos.dmg',
      linux: 'https://download.redis.io/redisinsight/RedisInsight-v2-linux.AppImage',
    },
    versionSync: { type: 'static' },
  },
  'miniconda-23.1.0': {
    platformUrls: {
      windows: 'https://repo.anaconda.com/miniconda/Miniconda3-py310-{version}-Windows-x86_64.exe',
      macos: 'https://repo.anaconda.com/miniconda/Miniconda3-py310-{version}-MacOSX-x86_64.pkg',
      linux: 'https://repo.anaconda.com/miniconda/Miniconda3-py310-{version}-Linux-x86_64.sh',
    },
    versionSync: { type: 'static' },
  },
  'bun-1.0.20': {
    platformUrls: {
      windows: 'https://github.com/oven-sh/bun/releases/download/{version}/bun-windows-x64.zip',
      macos: 'https://github.com/oven-sh/bun/releases/download/{version}/bun-darwin-x64.zip',
      linux: 'https://github.com/oven-sh/bun/releases/download/{version}/bun-linux-x64.zip',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'oven-sh/bun',
    },
  },
  'deno-1.39.0': {
    platformUrls: {
      windows: 'https://github.com/denoland/deno/releases/download/{version}/deno-x86_64-pc-windows-msvc.zip',
      macos: 'https://github.com/denoland/deno/releases/download/{version}/deno-x86_64-apple-darwin.zip',
      linux: 'https://github.com/denoland/deno/releases/download/{version}/deno-x86_64-unknown-linux-gnu.zip',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'denoland/deno',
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
    platformUrls: {
      windows: 'https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/MicrosoftEdge_X64_{version}.exe',
      macos: 'https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/MicrosoftEdge_{version}.dmg',
      linux: 'https://packages.microsoft.com/repos/edge/pool/main/m/microsoft-edge-stable/microsoft-edge-stable_{version}-1_amd64.deb',
    },
    versionSync: { type: 'static' },
  },
  'opera-106.0.4998.19': {
    platformUrls: {
      windows: 'https://download3.operacdn.com/pub/opera/desktop/{version}/win/Opera_{version}_Setup_x64.exe',
      macos: 'https://download3.operacdn.com/pub/opera/desktop/{version}/mac/Opera_{version}_Setup.dmg',
      linux: 'https://download3.operacdn.com/pub/opera/desktop/{version}/linux/Opera_{version}_Setup_amd64.deb',
    },
    versionSync: { type: 'static' },
  },
  'brave-1.61.101': {
    platformUrls: {
      windows: 'https://github.com/brave/brave-browser/releases/download/{version}/BraveBrowserStandaloneSilentSetup.exe',
      macos: 'https://github.com/brave/brave-browser/releases/download/{version}/Brave-Browser-universal.dmg',
      linux: 'https://github.com/brave/brave-browser/releases/download/{version}/brave-browser-{version_no_v}-linux-x64.rpm',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'brave/brave-browser',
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
    platformUrls: {
      windows: 'https://download.todesktop.com/230313mzcz4yj4u/Cursor%20Setup%20{version}%20-%20Build%20240128cl9x1p0f1.exe',
      macos: 'https://download.todesktop.com/230313mzcz4yj4u/Cursor-darwin-x64.dmg',
      linux: 'https://download.todesktop.com/230313mzcz4yj4u/Cursor-{version}.AppImage',
    },
    versionSync: { type: 'static' },
  },
  'sublime-text-4.4169': {
    platformUrls: {
      windows: 'https://download.sublimetext.com/sublime_text_build_{version_no_v}_x64_setup.exe',
      macos: 'https://download.sublimetext.com/sublime_text_build_{version_no_v}_mac.dmg',
      linux: 'https://download.sublimetext.com/sublime_text_build_{version_no_v}_x64.tar.xz',
    },
    versionSync: { type: 'static' },
  },
  'vim-9.0': {
    platformUrls: {
      windows: 'https://github.com/vim/vim-win32-installer/releases/download/{version}/gvim_{version_no_v}_x64.exe',
      macos: 'https://github.com/vim/vim-win32-installer/releases/download/{version}/vim-{version_no_v}_macos.tar.gz',
      linux: 'https://github.com/vim/vim-win32-installer/releases/download/{version}/vim-{version_no_v}_linux.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'vim/vim-win32-installer',
    },
  },
};

function enrichCatalog(filePath) {
  const catalog = JSON.parse(readFileSync(filePath, 'utf-8'));
  let enriched = 0;
  for (const entry of catalog) {
    const config = ENRICHMENTS[entry.id];
    if (config) {
      entry.platformUrls = config.platformUrls;
      entry.versionSync = config.versionSync;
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
