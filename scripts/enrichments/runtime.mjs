/**
 * runtime 类软件的 platformUrls / versionSync 配置
 *
 * 新增软件：在此对象内追加一条 `'<id>': { platformUrls?, versionSync, checksums? }`。
 * id 必须与 workers/src/data/catalog.json 中的条目 id 一致。
 */
export default {
  'miniconda-23.1.0': {
    platformUrls: {
      windows: 'https://repo.anaconda.com/miniconda/Miniconda3-py310_{version}-1-Windows-x86_64.exe',
      macos: 'https://repo.anaconda.com/miniconda/Miniconda3-py310_{version}-1-MacOSX-x86_64.pkg',
      linux: 'https://repo.anaconda.com/miniconda/Miniconda3-py310_{version}-1-Linux-x86_64.sh',
    },
    versionSync: {
      type: 'text',
      // repo.anaconda.com/miniconda/ 目录列表按时间倒序，首个 Windows 安装包即最新版。
      // 正则锚定 Windows-x86_64.exe，避免匹配到其它平台/其它 Python 版本的包。
      url: 'https://repo.anaconda.com/miniconda/',
      regex: 'Miniconda3-py310_([0-9][0-9.]*)-1-Windows-x86_64\\.exe',
    },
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
      // 响应是 { releases-index: [...] } 对象，故需 pick.from 先定位到数组。
      pick: { from: 'releases-index', where: { 'support-phase': 'active' } },
      jsonPath: { version: 'latest-sdk' },
    },
  },
};
