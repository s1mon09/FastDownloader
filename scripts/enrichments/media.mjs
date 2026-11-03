/**
 * media 类软件的 platformUrls / versionSync 配置
 *
 * 新增软件：在此对象内追加一条 `'<id>': { platformUrls?, versionSync, checksums? }`。
 * id 必须与 workers/src/data/catalog.json 中的条目 id 一致。
 */
export default {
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
  vlc: {
    platformUrls: {
      // get.videolan.org 为跳转器，对非浏览器客户端易返回 HTML；改用下载镜像直链
      windows: 'https://download.videolan.org/vlc/{version}/win64/vlc-{version}-win64.exe',
      macos: 'https://download.videolan.org/vlc/{version}/macosx/vlc-{version}-arm64.dmg',
    },
    versionSync: {
      type: 'text',
      // VideoLAN 官方 Windows 更新状态端点，首行即当前稳定版（x.y.z）。
      url: 'https://update.videolan.org/vlc/status-win-x64',
      regex: '^(\\d+\\.\\d+\\.\\d+)',
    },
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
    versionSync: {
      type: 'text',
      // 官网下载页的 "Download Krita x.y.z" 取的是站点主推版（5.3.x 与 6.0.x 双轨，
      // 站点仍主推 5.3.4），与 catalog 认定的稳定版不一致；故改为扫描 KDE 稳定镜像
      // 的版本目录，取最高版本（数值最大者），与 catalog 现有版本口径一致。
      url: 'https://download.kde.org/stable/krita/',
      regex: '(\\d+\\.\\d+\\.\\d+)/"',
      highest: true,
    },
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
    // 路径中的 Blender5.2 为大版本目录，Blender 大版本升级后需手动更新目录名
    platformUrls: {
      windows: 'https://download.blender.org/release/Blender5.2/blender-{version}-windows-x64.zip',
      macos: 'https://download.blender.org/release/Blender5.2/blender-{version}-macos-arm64.dmg',
      linux: 'https://download.blender.org/release/Blender5.2/blender-{version}-linux-x64.tar.xz',
    },
    versionSync: {
      type: 'text',
      // 该大版本目录 listing 中同时存在 blender-5.2.0/5.2.1/5.2.2 等多个小版本，
      // 取「第 1 个匹配」会同步出较旧的 5.2.0（降级），故开启 highest 取最大值。
      url: 'https://download.blender.org/release/Blender5.2/',
      regex: 'blender-(\\d+\\.\\d+\\.\\d+)-windows-x64\\.zip',
      highest: true,
    },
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
    // 官方下载链接含随机后缀与每次发版变化的 item id，无法模板化；主站对数据中心请求 403，
    // 亦无版本接口，故保留静态。
    versionSync: { type: 'static' },
  },
  kdenlive: {
    platformUrls: {
      // Windows 目录为 26.08 系列（大版本目录需随 KDE 发布节奏手动更新），
      // 文件名用下划线 _standalone，故模板用 {version} 自愈小版本。
      windows:
        'https://download.kde.org/stable/kdenlive/26.08/windows/kdenlive-{version}_standalone.exe',
    },
    versionSync: {
      type: 'text',
      // 该目录 listing 中的 kdenlive-x.y.z_standalone 文件名即最新小版本。
      url: 'https://download.kde.org/stable/kdenlive/26.08/windows/',
      regex: 'kdenlive-(\\d+\\.\\d+\\.\\d+)_standalone',
    },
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
    // BtbN 构建的 tag 固定为 latest（滚动覆盖），文件名不含版本号，无版本接口，故保留静态。
    versionSync: { type: 'static' },
  },
  potplayer: {
    platformUrls: {
      windows:
        'https://t1.daumcdn.net/potplayer/PotPlayer/Version/Latest/PotPlayerSetup64.exe',
    },
    // PotPlayer 下载为固定 latest 直链，官方无版本接口，故保留静态。
    versionSync: { type: 'static' },
  },
  xnviewmp: {
    platformUrls: {
      windows: 'https://download.xnview.com/XnViewMP-win-x64.exe',
      macos: 'https://download.xnview.com/XnViewMP-mac.dmg',
      linux: 'https://download.xnview.com/XnViewMP-linux-x64.tgz',
    },
    // XnViewMP 下载为固定 latest 直链，官方无版本接口，故保留静态。
    versionSync: { type: 'static' },
  },
  faststone: {
    platformUrls: {
      windows: 'https://www.faststone.org/DN/FSViewerSetup.exe',
    },
    // FastStone 下载为固定 latest 直链，官方无版本接口，故保留静态。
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
  // LosslessCut：视频无损剪切工具（Windows 官方仅提供 7z 便携包）
  'lossless-cut': {
    platformUrls: {
      windows: 'https://github.com/mifi/lossless-cut/releases/download/v{version}/LosslessCut-win-x64.7z',
      macos: 'https://github.com/mifi/lossless-cut/releases/download/v{version}/LosslessCut-mac-x64.dmg',
      linux: 'https://github.com/mifi/lossless-cut/releases/download/v{version}/LosslessCut-linux-x86_64.AppImage',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'mifi/lossless-cut',
      assetMatch: {
        windows: '^LosslessCut-win-x64\\.7z$',
        macos: '^LosslessCut-mac-x64\\.dmg$',
        linux: '^LosslessCut-linux-x86_64\\.AppImage$',
      },
    },
  },
  // ScreenToGif：Windows 屏幕录制与 GIF 制作
  'screen-to-gif': {
    platformUrls: {
      windows: 'https://github.com/NickeManarin/ScreenToGif/releases/download/{version}/ScreenToGif.{version}.Setup.x64.msi',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'NickeManarin/ScreenToGif',
      assetMatch: {
        windows: '^ScreenToGif\\.[\\d.]+\\.Setup\\.x64\\.msi$',
      },
    },
  },
};
