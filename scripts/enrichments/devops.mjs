/**
 * devops 类软件的 platformUrls / versionSync 配置
 *
 * 新增软件：在此对象内追加一条 `'<id>': { platformUrls?, versionSync, checksums? }`。
 * id 必须与 workers/src/data/catalog.json 中的条目 id 一致。
 */
export default {
  kubectl: {
    platformUrls: {
      windows: 'https://dl.k8s.io/release/v{version}/bin/windows/amd64/kubectl.exe',
      macos: 'https://dl.k8s.io/release/v{version}/bin/darwin/amd64/kubectl',
      linux: 'https://dl.k8s.io/release/v{version}/bin/linux/amd64/kubectl',
    },
    versionSync: {
      type: 'text',
      url: 'https://dl.k8s.io/release/stable.txt',
      // stable.txt 返回 vX.Y.Z；目录展示纯数字版本，链接模板补回 v 前缀。
      regex: 'v([0-9]+\\.[0-9]+\\.[0-9]+)',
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
  act: {
    platformUrls: {
      windows: 'https://github.com/nektos/act/releases/download/v{version}/act_Windows_x86_64.zip',
      macos: 'https://github.com/nektos/act/releases/download/v{version}/act_Darwin_x86_64.tar.gz',
      linux: 'https://github.com/nektos/act/releases/download/v{version}/act_Linux_x86_64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'nektos/act',
      assetMatch: {
        windows: '^act_Windows_x86_64\\.zip$',
        macos: '^act_Darwin_x86_64\\.tar\\.gz$',
        linux: '^act_Linux_x86_64\\.tar\\.gz$',
      },
      // 官方 checksums.txt 汇总文件（每行「<hash>  <文件名>」）
      checksum: {
        url: 'https://github.com/nektos/act/releases/download/v{version}/checksums.txt',
        fileMatch: {
          windows: 'act_Windows_x86_64\\.zip$',
          macos: 'act_Darwin_x86_64\\.tar\\.gz$',
          linux: 'act_Linux_x86_64\\.tar\\.gz$',
        },
      },
    },
    // 冷启动校验和（取自 0.2.94 官方 checksums.txt；同步器每日自动刷新）
    checksums: {
      windows: 'ad6910dc0d16c1550854a67a1ae9404afe9f1b5f262480252135089dcc07305b',
      macos: '0843730c8b201e914798d3f00e7f4fca3bcbcf1818370f238056dae611c85dd5',
      linux: '33e6748e3c07affb6855f19fb7a28bc6c344c1d0888fae0564e6d34d4a71915a',
    },
  },
  lazydocker: {
    platformUrls: {
      windows:
        'https://github.com/jesseduffield/lazydocker/releases/download/v{version}/lazydocker_{version}_Windows_x86_64.zip',
      macos:
        'https://github.com/jesseduffield/lazydocker/releases/download/v{version}/lazydocker_{version}_Darwin_x86_64.tar.gz',
      linux:
        'https://github.com/jesseduffield/lazydocker/releases/download/v{version}/lazydocker_{version}_Linux_x86_64.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'jesseduffield/lazydocker',
      assetMatch: {
        windows: '^lazydocker_[\\d.]+_Windows_x86_64\\.zip$',
        macos: '^lazydocker_[\\d.]+_Darwin_x86_64\\.tar\\.gz$',
        linux: '^lazydocker_[\\d.]+_Linux_x86_64\\.tar\\.gz$',
      },
      checksum: {
        url: 'https://github.com/jesseduffield/lazydocker/releases/download/v{version}/checksums.txt',
        fileMatch: {
          windows: 'lazydocker_{version}_Windows_x86_64\\.zip$',
          macos: 'lazydocker_{version}_Darwin_x86_64\\.tar\\.gz$',
          linux: 'lazydocker_{version}_Linux_x86_64\\.tar\\.gz$',
        },
      },
    },
    // 冷启动校验和（取自 0.25.2 官方 checksums.txt；同步器每日自动刷新）
    checksums: {
      windows: 'facae8869c1bf144468191c563002162273a2c2761f052659170530cae3fa8a9',
      macos: 'af70b6e234089aa24924db25fc201d17f224e76d334e743e4595d30cf83a013b',
      linux: '0d9dbfc26068b218e7ed84b104748cadc6e3cf733c0afd35465306fb39b9523c',
    },
  },
};
