/**
 * language 类软件的 platformUrls / versionSync 配置
 *
 * 新增软件：在此对象内追加一条 `'<id>': { platformUrls?, versionSync, checksums? }`。
 * id 必须与 workers/src/data/catalog.json 中的条目 id 一致。
 */
export default {
  'kotlin-compiler': {
    platformUrls: {
      windows: 'https://github.com/JetBrains/kotlin/releases/download/v{version}/kotlin-compiler-{version}.zip',
      macos: 'https://github.com/JetBrains/kotlin/releases/download/v{version}/kotlin-compiler-{version}.zip',
      linux: 'https://github.com/JetBrains/kotlin/releases/download/v{version}/kotlin-compiler-{version}.zip',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'JetBrains/kotlin',
      assetMatch: {
        windows: '^kotlin-compiler-[0-9]+\\.[0-9]+\\.[0-9]+\\.zip$',
        macos: '^kotlin-compiler-[0-9]+\\.[0-9]+\\.[0-9]+\\.zip$',
        linux: '^kotlin-compiler-[0-9]+\\.[0-9]+\\.[0-9]+\\.zip$',
      },
    },
  },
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
      // "Python 2.7.18" 与 "Python install manager"；
      // pre_release: false 额外排除预发布版（如 3.15 目前仅有 alpha，
      // 一旦其被标为 is_latest 也不会被取作「最新稳定版」）。
      pick: {
        where: { is_latest: true, pre_release: false, name: '^Python 3\\.' },
        extract: '([\\d.]+)$',
      },
      jsonPath: { version: 'name' },
      // python.org 不发校验和清单，但每个安装包都有 <url>.sigstore 侧车，
      // 其中 messageDigest 即 SHA-256，同步器据此生成 checksums。
      checksumSidecar: true,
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
    versionSync: {
      type: 'text',
      // Rust 稳定通道清单（TOML）：[pkg.rust] 段的 version 字段即当前稳定版
      // （形如 "1.99.0 (b940084d7 2026-09-28)"，正则只取数字部分）。
      // rustup-init 链接为定值，此处只用于展示版本。
      url: 'https://static.rust-lang.org/dist/channel-rust-stable.toml',
      regex: '\\[pkg\\.rust\\]\\s*version = "([0-9.]+)',
    },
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
  // ---- Temurin 非 LTS 大版本（OpenJDK 家族成员 16/18/19/20/22）----
  // 这些大版本已 EOL，仓库 release 冻结在最后一版；下载文件名的版本为下划线形式
  // （如 16.0.2_7），无法由 tag（jdk-16.0.2+7）模板化，故按下表生成：feature → [tag, 文件名版本]。
  // 新增/调整 Temurin 大版本时，只需在此表加一行。
  ...Object.fromEntries(
    Object.entries({
      16: ['jdk-16.0.2%2B7', '16.0.2_7'],
      18: ['jdk-18.0.2.1%2B1', '18.0.2.1_1'],
      19: ['jdk-19.0.2%2B7', '19.0.2_7'],
      20: ['jdk-20.0.2%2B9', '20.0.2_9'],
      22: ['jdk-22.0.2%2B9', '22.0.2_9'],
    }).map(([feature, [tag, fileVer]]) => {
      const repo = `adoptium/temurin${feature}-binaries`;
      const base = `https://github.com/${repo}/releases/download/${tag}`;
      const platformUrls = {};
      const assetMatch = {};
      const checksumMatch = {};
      for (const [plat, osName] of Object.entries({ windows: 'windows', macos: 'mac', linux: 'linux' })) {
        const ext = plat === 'windows' ? 'zip' : 'tar.gz';
        const stem = `OpenJDK${feature}U-jdk_x64_${osName}_hotspot_`;
        const extRe = ext.replace('.', '\\.');
        platformUrls[plat] = `${base}/${stem}${fileVer}.${ext}`;
        assetMatch[plat] = `^${stem}.*\\.${extRe}$`;
        checksumMatch[plat] = `^${stem}.*\\.${extRe}\\.sha256\\.txt$`;
      }
      return [
        `openjdk${feature}`,
        { platformUrls, versionSync: { type: 'github-releases', repo, assetMatch, checksumMatch } },
      ];
    }),
  ),
};
