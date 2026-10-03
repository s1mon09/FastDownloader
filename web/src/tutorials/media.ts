/**
 * 创意 / 媒体类软件专题教程
 *
 * 覆盖 id：vlc、gimp、krita、audacity、blender、shotcut、inkscape
 * 安装包文件名与 workers/src/data/catalog.json 的 platformUrls 保持一致。
 * 换源仅允许「华为云 mirrors.huaweicloud.com」与「南京大学 mirror.nju.edu.cn」，
 * 媒体类桌面软件官方无对应镜像，故 swapCommands 均为空数组。
 */
import type { SoftwareTutorial } from './types';

const TUTORIALS: Record<string, SoftwareTutorial> = {
  // ============================== VLC ==============================
  'vlc': {
    installSteps: [
      {
        title: '下载对应平台安装包',
        desc:
          '从本站下载页或 VLC 官网获取安装包：Windows 为 vlc-3.0.24-win64.exe，' +
          'macOS 为 vlc-3.0.24-arm64.dmg。',
      },
      {
        title: 'Windows：运行安装程序',
        desc: '双击 vlc-3.0.24-win64.exe，选择「简体中文」语言，接受许可协议后点击「下一步」。',
      },
      {
        title: 'Windows：选择安装位置',
        desc: '保持默认安装目录 C:\\Program Files\\VideoLAN\\VLC，点击「安装」并等待进度完成。',
      },
      {
        title: 'macOS：拖入应用程序',
        desc: '打开 vlc-3.0.24-arm64.dmg，将 VLC 图标拖入「应用程序」文件夹即可完成安装。',
      },
      {
        title: '验证安装',
        desc: '启动 VLC，打开「帮助 → 关于」确认版本为 3.0.24。',
        command: 'vlc --version',
      },
    ],
    swapCommands: [],
    plugins: [
      {
        name: 'VLC 扩展（.vlp）',
        purpose: '为 VLC 增加额外功能，如下载字幕、音频可视化、界面皮肤等。',
        installCmd:
          '从 addons.videolan.org 下载 .vlp 扩展文件后双击，VLC 会自动安装；' +
          '或将其放入插件目录（Windows: C:\\Program Files\\VideoLAN\\VLC\\plugins）。',
      },
    ],
    firstRun: [
      {
        title: '切换界面语言',
        desc: '工具 → 偏好设置 → 界面 → 语言，选择「简体中文」，重启 VLC 后生效。',
      },
      {
        title: '调整界面主题与配色',
        desc: '工具 → 偏好设置 → 界面，可切换自定义皮肤并调整配色方案。',
      },
      {
        title: '配置缓存与硬件加速',
        desc: '工具 → 偏好设置 → 输入/编解码器，按机器性能调整文件缓存并开启硬件解码。',
      },
    ],
    tips: [
      '只从 VLC 官网（videolan.org）或本站下载，第三方修改版常被植入捆绑软件或广告。',
      '安装时留意向导中的附加选项，取消不需要的捆绑勾选。',
      '下载后可核对数字签名，确认发布者为 VideoLAN，避免使用被篡改的安装包。',
    ],
  },

  // ============================== GIMP ==============================
  'gimp': {
    installSteps: [
      {
        title: '下载对应平台安装包',
        desc:
          'Windows 下载 gimp-3.2.6-setup.exe，macOS 下载 gimp-3.2.6-x86_64.dmg，' +
          'Linux 下载 GIMP-3.2.6-x86_64.AppImage。',
      },
      {
        title: 'Windows：按向导安装',
        desc:
          '双击 gimp-3.2.6-setup.exe，选择语言并接受许可协议，保持默认目录 ' +
          'C:\\Program Files\\GIMP 3，点击「安装」。',
      },
      {
        title: 'macOS：拖入应用程序',
        desc: '打开 gimp-3.2.6-x86_64.dmg，将 GIMP 图标拖入「应用程序」文件夹。',
      },
      {
        title: 'Linux：赋予执行权限并运行',
        desc: '为 AppImage 添加可执行权限后直接运行，无需安装。',
        command: 'chmod +x GIMP-3.2.6-x86_64.AppImage && ./GIMP-3.2.6-x86_64.AppImage',
      },
      {
        title: '验证安装',
        desc: '启动 GIMP，打开「帮助 → 关于」确认版本为 3.2.6。',
      },
    ],
    swapCommands: [],
    plugins: [
      {
        name: "G'MIC-Qt",
        purpose: '为 GIMP 提供数百种滤镜与特效，是使用最广的扩展之一。',
        installCmd:
          "从 gmic.eu 下载 G'MIC-Qt 插件，解压后将可执行文件放入 GIMP 的 plug-ins 目录，" +
          '重启 GIMP 即可在「滤镜」菜单中看到。',
      },
    ],
    firstRun: [
      {
        title: '切换界面语言',
        desc: '编辑 → 首选项 → 界面 → 语言，选择「简体中文」，重启 GIMP 后生效。',
      },
      {
        title: '选择界面主题',
        desc: '编辑 → 首选项 → 界面，可切换浅色/深色主题与图标风格。',
      },
      {
        title: '配置内存与缓存',
        desc: '编辑 → 首选项 → 系统资源，按内存大小调整 GIMP 可用的内存与缓存上限。',
      },
    ],
    tips: [
      '只从 GIMP 官网（gimp.org）或本站下载，第三方站点常提供夹带广告的安装包。',
      '安装时留意附加选项，取消不需要的捆绑勾选。',
      '认准官方签名安装包，避免下载来历不明的「汉化版」「精简版」。',
    ],
  },

  // ============================== Krita ==============================
  'krita': {
    installSteps: [
      {
        title: '下载对应平台安装包',
        desc:
          'Windows 下载 krita-x64-6.0.4-setup.exe，macOS 下载 krita-6.0.4-signed.dmg，' +
          'Linux 下载 krita-6.0.4-x86_64.AppImage。',
      },
      {
        title: 'Windows：运行安装向导',
        desc:
          '双击 krita-x64-6.0.4-setup.exe，接受许可协议，保持默认目录 ' +
          'C:\\Program Files\\Krita，点击「下一步」完成安装。',
      },
      {
        title: 'macOS：拖入应用程序',
        desc: '打开 krita-6.0.4-signed.dmg，将 Krita 图标拖入「应用程序」文件夹。',
      },
      {
        title: 'Linux：赋予执行权限并运行',
        desc: '为 AppImage 添加可执行权限后直接运行。',
        command: 'chmod +x krita-6.0.4-x86_64.AppImage && ./krita-6.0.4-x86_64.AppImage',
      },
      {
        title: '验证安装',
        desc: '启动 Krita，打开「帮助 → 关于 Krita」确认版本为 6.0.4。',
      },
    ],
    swapCommands: [],
    plugins: [
      {
        name: 'Python 插件',
        purpose: '安装社区脚本，扩展面板、批处理与自动化功能。',
        installCmd: '工具 → 脚本 → 从文件导入 Python 插件，选择插件 .zip 后重启 Krita 生效。',
      },
      {
        name: '资源包（笔刷 / 纹理）',
        purpose: '导入笔刷、图案、渐变等绘画资源。',
        installCmd: '在「资源库」中导入 .bundle 资源包，或在设置 → 管理资源中加载。',
      },
    ],
    firstRun: [
      {
        title: '切换界面语言',
        desc: '设置 → 配置 Krita → 通用 → 语言，选择「简体中文」，重启后生效。',
      },
      {
        title: '选择界面主题',
        desc: '设置 → 配置 Krita → 主题，可切换深浅色主题。',
      },
      {
        title: '配置内存与画笔',
        desc: '设置 → 配置 Krita → 性能，按内存大小调整分配；在「设置 → 配置画笔」中调整笔压曲线。',
      },
    ],
    tips: [
      '只从 Krita 官网（krita.org）或本站下载，勿使用标注「破解」「绿色」的第三方版本。',
      '安装时留意向导中的附加勾选，取消不需要的捆绑项。',
      '认准官方签名安装包（macOS 版本已带签名），保证来源可信。',
    ],
  },

  // ============================= Audacity =============================
  'audacity': {
    installSteps: [
      {
        title: '下载对应平台安装包',
        desc:
          'Windows 下载 audacity-win-4.0.1-x86_64.msi，macOS 下载 audacity-macOS-4.0.1-universal.dmg，' +
          'Linux 下载 audacity-linux-4.0.1-x86_64.AppImage。',
      },
      {
        title: 'Windows：运行 MSI 安装包',
        desc:
          '双击 audacity-win-4.0.1-x86_64.msi，接受许可协议，保持默认目录 ' +
          'C:\\Program Files\\Audacity，点击「安装」。',
      },
      {
        title: 'macOS：拖入应用程序',
        desc: '打开 audacity-macOS-4.0.1-universal.dmg，将 Audacity 图标拖入「应用程序」文件夹。',
      },
      {
        title: 'Linux：赋予执行权限并运行',
        desc: '为 AppImage 添加可执行权限后直接运行。',
        command: 'chmod +x audacity-linux-4.0.1-x86_64.AppImage && ./audacity-linux-4.0.1-x86_64.AppImage',
      },
      {
        title: '验证安装',
        desc: '启动 Audacity，打开「帮助 → 关于 Audacity」确认版本为 4.0.1。',
      },
    ],
    swapCommands: [],
    plugins: [
      {
        name: 'FFmpeg 导入 / 导出库',
        purpose: '让 Audacity 支持 M4A、AC3 等更多音频格式的导入导出。',
        installCmd: '从官方页面下载 FFmpeg 库后，在「编辑 → 偏好设置 → 库」中指定 FFmpeg 库文件位置。',
      },
      {
        name: 'VST / LV2 效果器',
        purpose: '添加混响、压缩、均衡等音效处理。',
        installCmd: '安装效果器后，在「编辑 → 偏好设置 → 效果」中启用 VST/LV2 并指定插件目录。',
      },
    ],
    firstRun: [
      {
        title: '切换界面语言',
        desc: '编辑 → 偏好设置 → 界面 → 语言，选择「简体中文」，重启 Audacity 后生效。',
      },
      {
        title: '选择界面主题',
        desc: '编辑 → 偏好设置 → 界面，可切换深色/浅色主题。',
      },
      {
        title: '设置录音与输出设备',
        desc: '编辑 → 偏好设置 → 设备，选择麦克风输入与扬声器输出，并设定默认采样率。',
      },
    ],
    tips: [
      '只从 Audacity 官网（audacityteam.org）或本站下载，第三方「汉化版」常被捆绑安装器。',
      '安装时留意向导中的附加组件勾选，取消不需要的捆绑项。',
      '认准官方签名安装包，首次启动如出现联网提示请按需谨慎选择。',
    ],
  },

  // ============================== Blender =============================
  'blender': {
    installSteps: [
      {
        title: '下载对应平台安装包',
        desc:
          'Windows 下载 blender-5.2.2-windows-x64.zip，macOS 下载 blender-5.2.2-macos-arm64.dmg，' +
          'Linux 下载 blender-5.2.2-linux-x64.tar.xz。',
      },
      {
        title: 'Windows：解压即用',
        desc: 'Blender Windows 版为便携压缩包，将 blender-5.2.2-windows-x64.zip 解压到目标目录，双击其中的 blender.exe 启动。',
      },
      {
        title: 'macOS：拖入应用程序',
        desc: '打开 blender-5.2.2-macos-arm64.dmg，将 Blender.app 拖入「应用程序」文件夹。',
      },
      {
        title: 'Linux：解压并运行',
        desc: '解压 tar.xz 后直接运行其中的可执行文件。',
        command: 'tar -xJf blender-5.2.2-linux-x64.tar.xz && ./blender-5.2.2-linux-x64/blender',
      },
      {
        title: '验证安装',
        desc: '启动 Blender，在启动画面或「帮助 → 关于 Blender」中确认版本为 5.2.2。',
      },
    ],
    swapCommands: [],
    plugins: [
      {
        name: '官方扩展（Extensions）',
        purpose: '一键安装建模、材质、动画、渲染等社区扩展。',
        installCmd:
          '编辑 → 偏好设置 → 扩展（Get Extensions），在 extensions.blender.org 中搜索并点击「安装」。',
      },
      {
        name: '离线插件（Add-ons）',
        purpose: '安装以 .zip 打包的旧版插件。',
        installCmd: '编辑 → 偏好设置 → 插件 → 从磁盘安装，选择插件 .zip 文件并勾选启用。',
      },
    ],
    firstRun: [
      {
        title: '切换界面语言',
        desc: '编辑 → 偏好设置 → 界面 → 翻译，选择「简体中文」并勾选「工具提示」「新数据」后应用。',
      },
      {
        title: '选择主题与缩放',
        desc: '编辑 → 偏好设置 → 界面 → 主题，可切换深色主题并按屏幕调整界面缩放。',
      },
      {
        title: '设置渲染设备与输出目录',
        desc: '编辑 → 偏好设置 → 系统，选择显卡渲染后端；在「输出」中设定默认渲染输出目录。',
      },
    ],
    tips: [
      '只从 Blender 官网（blender.org）或本站下载，避免使用来源不明的「整合版」。',
      'Blender 官方压缩包无捆绑，安装时若被第三方引导出现附加勾选请取消。',
      '认准官方签名包；下载后可校验文件哈希，确认与被篡改编的版本无关。',
    ],
  },

  // ============================== Shotcut ============================
  'shotcut': {
    installSteps: [
      {
        title: '下载对应平台安装包',
        desc:
          'Windows 下载 shotcut-win64-26.9.27.exe，macOS 下载 shotcut-macos-26.9.27.dmg，' +
          'Linux 下载 shotcut-linux-x86_64-26.9.27.AppImage。',
      },
      {
        title: 'Windows：运行安装程序',
        desc:
          '双击 shotcut-win64-26.9.27.exe，接受许可协议，保持默认目录 ' +
          'C:\\Program Files\\Shotcut，点击「安装」。',
      },
      {
        title: 'macOS：拖入应用程序',
        desc: '打开 shotcut-macos-26.9.27.dmg，将 Shotcut 图标拖入「应用程序」文件夹。',
      },
      {
        title: 'Linux：赋予执行权限并运行',
        desc: '为 AppImage 添加可执行权限后直接运行。',
        command:
          'chmod +x shotcut-linux-x86_64-26.9.27.AppImage && ./shotcut-linux-x86_64-26.9.27.AppImage',
      },
      {
        title: '验证安装',
        desc: '启动 Shotcut，打开「帮助 → 关于 Shotcut」确认版本为 26.9.27。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '切换界面语言',
        desc: '设置 → 语言，选择「简体中文」，重启 Shotcut 后生效。',
      },
      {
        title: '选择界面主题',
        desc: '设置 → 主题，可在深色/浅色主题间切换。',
      },
      {
        title: '配置代理与硬件处理',
        desc: '在「导出 → 高级」中设置编码参数，并在「设置 → 代理」中为高分辨率素材启用代理以提升剪辑流畅度。',
      },
    ],
    tips: [
      '只从 Shotcut 官网（shotcut.org）或本站下载，勿使用第三方「精简版」。',
      '安装时留意向导中的附加勾选，取消不需要的捆绑项。',
      '认准官方发布页并核对 sha256sums.txt 校验值，确认安装包未被篡改。',
    ],
  },

  // ============================== Inkscape ===========================
  'inkscape': {
    installSteps: [
      {
        title: '下载对应平台安装包',
        desc:
          'Windows 下载 inkscape-1.4.4_2026-05-05_dcaf3e7-x64.signed.msi，' +
          'macOS 下载 Inkscape-1.4.4_arm64.dmg，Linux 下载 Inkscape-1.4.4.AppImage。',
      },
      {
        title: 'Windows：运行 MSI 安装包',
        desc:
          '双击 inkscape-1.4.4_2026-05-05_dcaf3e7-x64.signed.msi，接受许可协议，' +
          '保持默认目录 C:\\Program Files\\Inkscape，点击「安装」。',
      },
      {
        title: 'macOS：拖入应用程序',
        desc: '打开 Inkscape-1.4.4_arm64.dmg，将 Inkscape 图标拖入「应用程序」文件夹。',
      },
      {
        title: 'Linux：赋予执行权限并运行',
        desc: '为 AppImage 添加可执行权限后直接运行。',
        command: 'chmod +x Inkscape-1.4.4.AppImage && ./Inkscape-1.4.4.AppImage',
      },
      {
        title: '验证安装',
        desc: '启动 Inkscape，打开「帮助 → 关于 Inkscape」确认版本为 1.4.4。',
      },
    ],
    swapCommands: [],
    plugins: [
      {
        name: 'Inkscape 扩展',
        purpose: '添加导出、路径处理、绘图等扩展功能。',
        installCmd:
          '从 inkscape.org 下载扩展后，将 .inx 及对应脚本文件放入扩展目录' +
          '（Windows: C:\\Program Files\\Inkscape\\share\\inkscape\\extensions），重启 Inkscape 生效。',
      },
    ],
    firstRun: [
      {
        title: '切换界面语言',
        desc: '编辑 → 首选项 → 界面 → 语言，选择「简体中文」，重启 Inkscape 后生效。',
      },
      {
        title: '选择界面主题与图标',
        desc: '编辑 → 首选项 → 界面，可切换深浅色主题与图标集。',
      },
      {
        title: '设置默认单位与页面',
        desc: '在「文件 → 文档属性」中设定默认单位（如像素/毫米）与页面尺寸，并按需保存为模板。',
      },
    ],
    tips: [
      '只从 Inkscape 官网（inkscape.org）或本站下载，避免使用第三方「汉化版」。',
      '安装时留意向导中的附加组件勾选，取消不需要的捆绑项。',
      '认准文件名含 signed 的官方安装包，确保来源可信未被篡改。',
    ],
  },
};

export default TUTORIALS;
