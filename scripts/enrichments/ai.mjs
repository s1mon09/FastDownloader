/**
 * ai 类软件的 platformUrls / versionSync 配置
 *
 * 新增软件：在此对象内追加一条 `'<id>': { platformUrls?, versionSync, checksums? }`。
 * id 必须与 workers/src/data/catalog.json 中的条目 id 一致。
 */
export default {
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
    // LM Studio 无公开版本 API：versions-prod 接口返回 400，changelog 无机器可读版本，
    // 且 installers 路径对较新版本号（0.4.21+）普遍 404，模板无法安全代入，故保留静态。
    versionSync: { type: 'static' },
  },
  // Jan：本地优先的开源 AI 桌面客户端，GitHub Releases 提供三平台安装包
  jan: {
    platformUrls: {
      windows: 'https://github.com/janhq/jan/releases/download/v{version}/Jan_{version}_x64-setup.exe',
      macos: 'https://github.com/janhq/jan/releases/download/v{version}/Jan_{version}_universal.dmg',
      linux: 'https://github.com/janhq/jan/releases/download/v{version}/Jan_{version}_amd64.AppImage',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'janhq/jan',
      assetMatch: {
        windows: '^Jan_[\\d.]+_x64-setup\\.exe$',
        macos: '^Jan_[\\d.]+_universal\\.dmg$',
        linux: '^Jan_[\\d.]+_amd64\\.AppImage$',
      },
    },
  },
};
