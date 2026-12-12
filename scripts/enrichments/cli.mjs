/**
 * cli 类软件的 platformUrls / versionSync 配置
 *
 * 新增软件：在此对象内追加一条 `'<id>': { platformUrls?, versionSync, checksums? }`。
 * id 必须与 workers/src/data/catalog.json 中的条目 id 一致。
 */
export default {
  'aws-cli': {
    platformUrls: {
      windows: 'https://awscli.amazonaws.com/AWSCLIV2.msi',
      macos: 'https://awscli.amazonaws.com/AWSCLIV2.pkg',
      linux: 'https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip',
    },
    versionSync: {
      type: 'text',
      url: 'https://raw.githubusercontent.com/aws/aws-cli/v2/CHANGELOG.rst',
      // 变更日志按正式版本标题倒序列出，取首个 X.Y.Z + reStructuredText 下划线标题。
      regex: '([0-9]+\\.[0-9]+\\.[0-9]+)\\n=+',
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
      // 资产名用连字符，且 macOS/Linux 只有 .tar.gz（曾写成下划线与 .zip，三个平台全 404）
      windows: 'https://github.com/duckdb/duckdb/releases/download/v{version}/duckdb-cli-windows-amd64.zip',
      macos: 'https://github.com/duckdb/duckdb/releases/download/v{version}/duckdb-cli-osx-amd64.tar.gz',
      linux: 'https://github.com/duckdb/duckdb/releases/download/v{version}/duckdb-cli-linux-amd64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'duckdb/duckdb',
      assetMatch: {
        windows: '^duckdb-cli-windows-amd64\\.zip$',
        macos: '^duckdb-cli-osx-amd64\\.tar\\.gz$',
        linux: '^duckdb-cli-linux-amd64\\.tar\\.gz$',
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
  starship: {
    platformUrls: {
      windows:
        'https://github.com/starship/starship/releases/download/v{version}/starship-x86_64-pc-windows-msvc.msi',
      macos:
        'https://github.com/starship/starship/releases/download/v{version}/starship-x86_64-apple-darwin.tar.gz',
      linux:
        'https://github.com/starship/starship/releases/download/v{version}/starship-x86_64-unknown-linux-musl.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'starship/starship',
      assetMatch: {
        windows: '^starship-x86_64-pc-windows-msvc\\.msi$',
        macos: '^starship-x86_64-apple-darwin\\.tar\\.gz$',
        linux: '^starship-x86_64-unknown-linux-musl\\.tar\\.gz$',
      },
      // 每个安装包都附带同名 .sha256 校验文件
      checksumMatch: {
        windows: 'starship-x86_64-pc-windows-msvc\\.msi\\.sha256$',
        macos: 'starship-x86_64-apple-darwin\\.tar\\.gz\\.sha256$',
        linux: 'starship-x86_64-unknown-linux-musl\\.tar\\.gz\\.sha256$',
      },
    },
    // 冷启动校验和（取自 1.27.0 官方 .sha256 文件；同步器每日自动刷新）
    checksums: {
      windows: 'b3b2e17e318d2d96f62d2213830d42587b6c4d35933a8e506b6e83a52151937e',
      macos: '344e4d38787e0aa86dd522ae5462e6fb6da1227691f81a79ffed480a4563ccb3',
      linux: '10c8eb4cb3b761d9bf59ea828444c2dab36c900b7d69a69e08814b286969df89',
    },
  },
  zoxide: {
    platformUrls: {
      windows:
        'https://github.com/ajeetdsouza/zoxide/releases/download/v{version}/zoxide-{version}-x86_64-pc-windows-msvc.zip',
      macos:
        'https://github.com/ajeetdsouza/zoxide/releases/download/v{version}/zoxide-{version}-x86_64-apple-darwin.tar.gz',
      linux:
        'https://github.com/ajeetdsouza/zoxide/releases/download/v{version}/zoxide-{version}-x86_64-unknown-linux-musl.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'ajeetdsouza/zoxide',
      assetMatch: {
        windows: '^zoxide-[\\d.]+-x86_64-pc-windows-msvc\\.zip$',
        macos: '^zoxide-[\\d.]+-x86_64-apple-darwin\\.tar\\.gz$',
        linux: '^zoxide-[\\d.]+-x86_64-unknown-linux-musl\\.tar\\.gz$',
      },
    },
  },
  hyperfine: {
    platformUrls: {
      windows:
        'https://github.com/sharkdp/hyperfine/releases/download/v{version}/hyperfine-v{version}-x86_64-pc-windows-msvc.zip',
      macos:
        'https://github.com/sharkdp/hyperfine/releases/download/v{version}/hyperfine-v{version}-x86_64-apple-darwin.tar.gz',
      linux:
        'https://github.com/sharkdp/hyperfine/releases/download/v{version}/hyperfine-v{version}-x86_64-unknown-linux-gnu.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'sharkdp/hyperfine',
      assetMatch: {
        windows: '^hyperfine-v[\\d.]+-x86_64-pc-windows-msvc\\.zip$',
        macos: '^hyperfine-v[\\d.]+-x86_64-apple-darwin\\.tar\\.gz$',
        linux: '^hyperfine-v[\\d.]+-x86_64-unknown-linux-gnu\\.tar\\.gz$',
      },
    },
  },
  gitui: {
    platformUrls: {
      // 仓库已迁移到 gitui-org/gitui，下载域名同步使用新组织名
      windows: 'https://github.com/gitui-org/gitui/releases/download/v{version}/gitui-win.msi',
      macos: 'https://github.com/gitui-org/gitui/releases/download/v{version}/gitui-mac-x86.tar.gz',
      linux: 'https://github.com/gitui-org/gitui/releases/download/v{version}/gitui-linux-x86_64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'gitui-org/gitui',
      assetMatch: {
        windows: '^gitui-win\\.msi$',
        macos: '^gitui-mac-x86\\.tar\\.gz$',
        linux: '^gitui-linux-x86_64\\.tar\\.gz$',
      },
    },
  },
};
