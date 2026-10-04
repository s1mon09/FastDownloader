/**
 * 第二批扩充软件专题教程
 *
 * 本批共 30 款，覆盖「开发工具 / 影音图像 / 效率与远程 / 安全与网络」四个方向，
 * 均为「国内直连下载慢、但使用人数多、容易被第三方捆绑或盗版」的国外软件。
 * 按 software.id 索引（与 workers/src/data/catalog.json 的 id 一致）。
 *
 * 所有教程统一强调：只从官网或本站下载，警惕第三方「汉化版 / 破解版 / 绿色版」。
 */
import type { SoftwareTutorial } from './types';

const TUTORIALS: Record<string, SoftwareTutorial> = {
  // ============================ 开发工具 ============================
  'idea-community': {
    installSteps: [
      {
        title: '下载对应平台安装包',
        desc:
          'Windows 下载 idea-2025.3.exe，macOS 下载 idea-2025.3.dmg，' +
          'Linux 下载 idea-2025.3.tar.gz，请核对文件名为官方命名。',
      },
      {
        title: 'Windows：运行安装向导',
        desc:
          '双击 idea-2025.3.exe，选择安装目录（建议非中文、非系统盘路径），' +
          '勾选「创建桌面快捷方式」后点击「下一步」完成安装。',
      },
      {
        title: 'macOS：拖入应用程序',
        desc: '打开 idea-2025.3.dmg，将 IntelliJ IDEA CE 图标拖入「应用程序」文件夹。',
      },
      {
        title: 'Linux：解压并运行',
        desc: '把 tar.gz 解压到 /opt 或用户目录后运行其中的启动脚本。',
        command: 'tar -xzf idea-2025.3.tar.gz && ./idea-2025.3/bin/idea.sh',
      },
      {
        title: '验证安装',
        desc: '启动后进入「Help → About」，确认版本为 2025.3。',
      },
    ],
    swapCommands: [],
    plugins: [
      {
        name: 'Chinese (Simplified) 语言包',
        purpose: '官方中文界面语言包，把菜单与提示切换为简体中文。',
        installCmd: 'File → Settings → Plugins，搜索「Chinese (Simplified)」并 Install，重启生效。',
      },
      {
        name: 'Key Promoter X',
        purpose: '提示可用快捷键，帮助摆脱鼠标、提高编码效率。',
        installCmd: '在 Plugins 中搜索 Key Promoter X 并安装。',
      },
    ],
    firstRun: [
      {
        title: '导入或跳过设置',
        desc: '首次启动可选择导入已有配置，或选择「Do not import settings」全新开始。',
      },
      {
        title: '选择界面主题与字体',
        desc: '在欢迎页 Customize 中选择深浅色主题与编辑器字体大小。',
      },
      {
        title: '选择需要的功能（插件）',
        desc: '在 Plugins 页按开发方向勾选常用插件（如 Maven、Spring），后续可随时增删。',
      },
      {
        title: '登录 JetBrains 账号（可选）',
        desc: 'Community 版无需授权即可使用；统一分发包中若提示订阅，仅 Ultimate 功能需要，忽略即可。',
      },
    ],
    tips: [
      '只从 JetBrains 官网（jetbrains.com）或本站下载，切勿使用「破解版 / 绿色版」，此类改包常被植入后门或挖矿程序。',
      '2025.3 起 JetBrains 采用统一分发安装包，Community 版功能免费，Ultimate 需订阅，注意区分。',
      '安装路径避免包含中文或空格，可减少 Maven/Gradle 构建时的路径问题。',
      '国内下载与插件更新较慢，可在 Settings → HTTP Proxy 中按需配置网络。',
    ],
  },
  'pycharm-community': {
    installSteps: [
      {
        title: '下载对应平台安装包',
        desc:
          'Windows 下载 pycharm-2025.3.exe，macOS 下载 pycharm-2025.3.dmg，' +
          'Linux 下载 pycharm-2025.3.tar.gz。',
      },
      {
        title: 'Windows：运行安装向导',
        desc: '双击 pycharm-2025.3.exe，选择安装目录并勾选创建快捷方式，完成安装。',
      },
      {
        title: 'macOS / Linux 安装',
        desc:
          'macOS 打开 dmg 拖入「应用程序」；Linux 解压 tar.gz 后运行 bin/pycharm.sh。',
        command: 'tar -xzf pycharm-2025.3.tar.gz && ./pycharm-2025.3/bin/pycharm.sh',
      },
      {
        title: '验证安装',
        desc: '启动后进入「Help → About」，确认版本为 2025.3。',
      },
    ],
    plugins: [
      {
        name: 'Chinese (Simplified) 语言包',
        purpose: '官方中文界面语言包。',
        installCmd: 'Settings → Plugins 中搜索「Chinese (Simplified)」安装并重启。',
      },
      {
        name: 'Black / Ruff',
        purpose: '代码自动格式化与静态检查。',
        installCmd: '在 Plugins 中搜索 Black 或 Ruff 安装，或在项目解释器中安装对应工具。',
      },
    ],
    firstRun: [
      {
        title: '创建或打开项目',
        desc: 'New Project 选择项目目录；建议勾选「Create a main.py welcome script」。',
      },
      {
        title: '配置 Python 解释器',
        desc: '优先使用项目级 venv 虚拟环境，避免污染系统 Python；已有 Conda 环境也可直接选择。',
      },
      {
        title: '设置 pip 国内镜像（可选）',
        desc: '安装依赖慢时可切换清华/阿里镜像源，见下方「换源命令」。',
      },
    ],
    tips: [
      '只从 JetBrains 官网（jetbrains.com）或本站下载；「破解补丁」常携带木马，且可能窃取代码。',
      'Community 版已覆盖纯 Python 开发，数据科学/远程开发等 Ultimate 功能才需订阅。',
      '务必为每个项目创建独立虚拟环境，避免不同项目的依赖互相冲突。',
      '国内 pip 安装慢时，配置清华 TUNA 镜像可显著提速。',
    ],
    swapCommands: [
      {
        title: 'pip 切换清华 TUNA 镜像',
        desc: '一次性为当前用户配置 pip 国内镜像，加速第三方包安装。',
        command: 'pip config set global.index-url https://pypi.tuna.tsinghua.edu.cn/simple',
      },
      {
        title: '安装依赖时临时指定镜像',
        desc: '不想改全局配置时，可在安装命令中临时指定。',
        command: 'pip install -i https://pypi.tuna.tsinghua.edu.cn/simple <包名>',
      },
    ],
  },
  'android-studio': {
    installSteps: [
      {
        title: '下载官方安装包',
        desc:
          'Windows 下载 android-studio-rabbit1-windows.exe，macOS 下载对应 .dmg，' +
          'Linux 下载 .tar.gz；安装包体积约 1GB 以上，请确认文件名与版本。',
      },
      {
        title: 'Windows：按向导安装',
        desc: '双击 exe，勾选「Android Virtual Device」组件，选择安装目录后完成安装。',
      },
      {
        title: 'macOS / Linux 安装',
        desc: 'macOS 打开 dmg 拖入「应用程序」；Linux 解压 tar.gz 后运行 bin/studio.sh。',
        command: 'tar -xzf android-studio-rabbit1-linux.tar.gz && ./android-studio/bin/studio.sh',
      },
      {
        title: '首次启动下载 SDK',
        desc:
          '启动后进入 Setup Wizard，会提示下载 Android SDK 与构建工具；' +
          '国内直连较慢，可先在 SDK Manager 中把镜像源切换为国内镜像。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '配置 SDK 更新镜像（国内）',
        desc:
          '若下载 SDK 缓慢：Android Studio 内 Settings → HTTP Proxy 选择「No proxy」，' +
          '并在 SDK Manager → SDK Update Sites 中把地址替换为腾讯云/阿里云等国内镜像后重试。',
      },
      {
        title: '创建或导入项目',
        desc: 'New Project 选择模板（如 Empty Views Activity），设置包名与保存路径（避免中文路径）。',
      },
      {
        title: '创建虚拟设备（AVD）',
        desc: 'Device Manager → Create Device，选择机型与系统镜像，下载后即可启动模拟器调试。',
      },
    ],
    tips: [
      '只从 Google 官方（developer.android.com）或本站下载，第三方「汉化版」安装器可能捆绑推广软件。',
      '安装包较大且国内直连易断流，建议使用本站镜像或下载工具支持断点续传。',
      'SDK 下载慢时优先配置国内镜像源，而不是改用来源不明的 SDK 打包。',
      'Gradle 依赖下载慢可在项目 gradle 配置中改用阿里云 Maven 镜像（见官方文档指引）。',
    ],
  },
  flutter: {
    installSteps: [
      {
        title: '下载 Flutter SDK',
        desc:
          'Windows 下载 flutter_windows_3.47.5-stable.zip，macOS 下载 flutter_macos_3.47.5-stable.zip，' +
          'Linux 下载 flutter_linux_3.47.5-stable.tar.xz。',
      },
      {
        title: '解压到固定目录',
        desc:
          '把压缩包解压到一个不含空格与中文的目录（如 D:\\flutter 或 ~/development/flutter），' +
          '后续不要随意移动，否则需要重新配置环境变量。',
      },
      {
        title: '配置 PATH 环境变量',
        desc: '把 flutter/bin 加入系统 PATH，使 flutter 命令可在任意终端调用。',
        command:
          'Windows(PowerShell): [Environment]::SetEnvironmentVariable("Path", $env:Path + ";D:\\flutter\\bin", "User")',
      },
      {
        title: '配置国内镜像与检查环境',
        desc: '先设置 PUB / Storage 国内镜像，再运行 flutter doctor 检查依赖。',
        command: 'flutter doctor',
      },
      {
        title: '验证安装',
        desc: '运行 flutter --version，确认输出为 3.47.5（stable）。',
        command: 'flutter --version',
      },
    ],
    swapCommands: [
      {
        title: '配置 pub 与 storage 国内镜像（Windows）',
        desc: '把 Dart 包与 Flutter 资源下载指向清华 TUNA 镜像，显著加速。',
        winCmd:
          'setx PUB_HOSTED_URL "https://mirrors.tuna.tsinghua.edu.cn/dart-pub"\n' +
          'setx FLUTTER_STORAGE_BASE_URL "https://mirrors.tuna.tsinghua.edu.cn/flutter"',
        command:
          'export PUB_HOSTED_URL="https://mirrors.tuna.tsinghua.edu.cn/dart-pub"\n' +
          'export FLUTTER_STORAGE_BASE_URL="https://mirrors.tuna.tsinghua.edu.cn/flutter"',
      },
    ],
    plugins: [
      {
        name: 'Flutter / Dart 官方插件',
        purpose: '为 VS Code 或 Android Studio 提供代码补全、热重载与调试。',
        installCmd: '在 VS Code 扩展市场或 Android Studio 插件市场搜索 Flutter、Dart 并安装。',
      },
    ],
    firstRun: [
      {
        title: '运行 flutter doctor',
        desc: '逐项检查 Android 工具链、编辑器与设备连接，按提示补齐缺失组件。',
        command: 'flutter doctor -v',
      },
      {
        title: '接受 Android 许可',
        desc: '如提示 Android licenses 未接受，执行命令后按提示确认。',
        command: 'flutter doctor --android-licenses',
      },
      {
        title: '创建并运行示例项目',
        desc: '用 flutter create 生成项目并运行到模拟器或真机。',
        command: 'flutter create demo && cd demo && flutter run',
      },
    ],
    tips: [
      '只从 Flutter 官网（flutter.dev）或本站下载 SDK，第三方「整合包」可能夹带旧版或改动的工具链。',
      'SDK 解压目录不要包含空格或中文，否则部分构建脚本会失败。',
      '国内务必配置 PUB_HOSTED_URL / FLUTTER_STORAGE_BASE_URL，否则 pub get 会非常慢甚至超时。',
      '升级 SDK 用官方 flutter upgrade，不要手工替换部分目录文件。',
    ],
  },
  'dotnet-sdk': {
    installSteps: [
      {
        title: '下载对应平台安装包',
        desc:
          'Windows 下载 dotnet-sdk-10.0.401-win-x64.exe，macOS 下载 dotnet-sdk-10.0.401-osx-x64.pkg，' +
          'Linux 下载 dotnet-sdk-10.0.401-linux-x64.tar.gz。',
      },
      {
        title: 'Windows：运行安装程序',
        desc: '双击 exe，点击「Install」等待完成；安装后会自动把 dotnet 加入 PATH。',
      },
      {
        title: 'macOS / Linux 安装',
        desc: 'macOS 双击 pkg 安装；Linux 解压到 /usr/share/dotnet 并建立软链接。',
        command:
          'sudo tar -xzf dotnet-sdk-10.0.401-linux-x64.tar.gz -C /usr/share/dotnet && sudo ln -sf /usr/share/dotnet/dotnet /usr/bin/dotnet',
      },
      {
        title: '验证安装',
        desc: '打开新终端运行版本命令，确认输出 10.0.401。',
        command: 'dotnet --version',
      },
    ],
    swapCommands: [
      {
        title: '配置华为云 NuGet 镜像',
        desc: '加速 NuGet 包还原，避免 nuget.org 直连缓慢。',
        command:
          'dotnet nuget add source https://mirrors.huaweicloud.com/repository/nuget/v3/index.json -n huawei',
      },
    ],
    plugins: [
      {
        name: 'C# Dev Kit / C# 扩展',
        purpose: '为 VS Code 提供 .NET 项目支持与调试能力。',
        installCmd: '在 VS Code 扩展市场搜索「C# Dev Kit」并安装。',
      },
    ],
    firstRun: [
      {
        title: '配置 NuGet 镜像（可选）',
        desc: '按上方换源命令添加国内源；如需恢复官方源可用 dotnet nuget remove source 移除。',
      },
      {
        title: '创建并运行示例项目',
        desc: '用 CLI 快速验证 SDK 是否正常工作。',
        command: 'dotnet new console -o demo && cd demo && dotnet run',
      },
      {
        title: '查看已安装 SDK',
        desc: '列出本机所有 SDK 与运行时版本。',
        command: 'dotnet --list-sdks',
      },
    ],
    tips: [
      '只从微软官方（dotnet.microsoft.com）或本站下载 SDK，勿使用第三方打包的「绿色版」。',
      '一台机器可并存多个 SDK 版本，用 global.json 为项目锁定版本，避免团队环境不一致。',
      '国内 NuGet 还原慢时优先配置国内镜像源，而不是手工下载 dll。',
      '安装后请重开终端，让 PATH 变更生效。',
    ],
  },
  'github-desktop': {
    installSteps: [
      {
        title: '下载安装程序',
        desc:
          'Windows 下载的是 GitHub 官方固定直链（win32 安装包），macOS 对应 darwin 版本，' +
          '直链始终指向最新版，故无具体版本号。',
      },
      {
        title: 'Windows：运行安装程序',
        desc: '双击安装包，程序会自动安装到用户目录，无需管理员权限。',
      },
      {
        title: 'macOS：拖入应用程序',
        desc: '打开下载的安装包，将 GitHub Desktop 拖入「应用程序」文件夹。',
      },
      {
        title: '验证安装',
        desc: '启动后进入「帮助 → 关于 GitHub Desktop」查看版本信息。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '登录 GitHub 账号',
        desc: '首次启动点击 Sign in，浏览器授权登录 GitHub 账号（也支持企业版 GitHub Enterprise）。',
      },
      {
        title: '配置用户名与邮箱',
        desc: '进入 Settings → Git，确认提交时使用的姓名与邮箱与 GitHub 账号一致。',
      },
      {
        title: '克隆或新建仓库',
        desc: '在欢迎页选择 Clone a repository 克隆已有仓库，或 Create New 新建本地仓库。',
      },
    ],
    tips: [
      '只从 GitHub 官方（desktop.github.com）或本站下载，第三方站点常提供夹带广告的「修改版」。',
      '国内克隆速度慢可在 Settings → Git 中改用 SSH 方式，或为 git 配置代理。',
      '提交前留意「Changes」标签中的改动，避免误提交敏感文件（如 .env、密钥）。',
      '开启仓库的 .gitignore 模板可减少无关文件进入版本控制。',
    ],
  },
  tortoisegit: {
    installSteps: [
      {
        title: '先安装 Git for Windows',
        desc: 'TortoiseGit 只是图形外壳，需要依赖 Git for Windows，请先安装 git 并确保 git 在 PATH 中。',
      },
      {
        title: '下载并安装 TortoiseGit',
        desc:
          'Windows 包名为 TortoiseGit-2.19.0.0-64bit.msi，双击按向导安装，' +
          '默认会与资源管理器右键菜单集成。',
      },
      {
        title: '安装中文语言包（可选）',
        desc: '如需中文界面，从官方下载对应版本的 TortoiseGit 语言包（LanguagePack）并安装。',
      },
      {
        title: '验证安装',
        desc: '在任意文件夹空白处右键，若出现 Git Clone / Git Commit 等菜单即安装成功。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '配置全局用户名与邮箱',
        desc: '首次提交前必须配置，否则提交会失败或作者信息为空。',
        command: 'git config --global user.name "你的名字" && git config --global user.email "you@example.com"',
      },
      {
        title: '切换界面语言',
        desc: '右键 → TortoiseGit → Settings → General，在 Language 中选择「中文（简体）」后重启。',
      },
      {
        title: '配置默认 SSH 客户端',
        desc: '如使用 SSH 方式，在 Settings → Network 中把 SSH client 指向 TortoisePlink 或系统 ssh。',
      },
    ],
    tips: [
      '只从 tortoisegit.org 官方或本站下载，第三方「绿色版」可能被捆绑插件。',
      '务必先装 Git for Windows，TortoiseGit 单独安装无法完成 clone/commit。',
      '右键菜单过于杂乱时，可在 Settings → Context Menu 中关闭不常用的项。',
      '提交前用「Check for modifications」确认改动，防止误提交构建产物。',
    ],
  },
  'android-platform-tools': {
    installSteps: [
      {
        title: '下载压缩包',
        desc:
          'Windows 下载 platform-tools-latest-windows.zip，macOS 下载 -latest-darwin.zip，' +
          'Linux 下载 -latest-linux.zip；文件名不含具体版本号。',
      },
      {
        title: '解压到固定目录',
        desc: '解压到不含中文的目录（如 D:\\platform-tools），得到 adb.exe、fastboot.exe 等文件。',
      },
      {
        title: '加入 PATH 环境变量',
        desc: '把解压目录加入系统 PATH，使 adb / fastboot 可在任意终端调用。',
        command:
          'Windows(PowerShell): [Environment]::SetEnvironmentVariable("Path", $env:Path + ";D:\\platform-tools", "User")',
      },
      {
        title: '验证安装',
        desc: '重开终端运行 adb 版本命令，确认可正常输出。',
        command: 'adb version',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '开启手机 USB 调试',
        desc:
          '在手机「开发者选项」中开启「USB 调试」；部分机型还需开启「USB 安装」。' +
          '连续点击「版本号」7 次可进入开发者模式。',
      },
      {
        title: '确认设备已连接',
        desc: '用数据线连接手机，运行命令查看设备列表；首次连接需在手机上允许调试授权。',
        command: 'adb devices',
      },
      {
        title: '更新到最新工具',
        desc: 'platform-tools 无版本文件名，需要更新时重新下载覆盖解压即可。',
      },
    ],
    tips: [
      '只从 Google 官方（developer.android.com）或本站下载，第三方「一键刷机包」常捆绑全家桶。',
      'adb 报 unauthorized 通常是未在手机上确认调试授权，重新插拔并确认即可。',
      'fastboot 刷机会清空数据，操作前务必备份；不确定的命令不要执行。',
      '多设备同时连接时，用 adb -s <序列号> 指定目标设备。',
    ],
  },

  // ============================ 影音图像 ============================
  kdenlive: {
    installSteps: [
      {
        title: '下载安装包',
        desc:
          'Windows 下载 kdenlive-26.08.0_standalone.exe（文件名为下划线 _standalone，' +
          '并非连字符），请核对文件名。',
      },
      {
        title: 'Windows：运行安装程序',
        desc: '双击 exe，接受许可协议，选择安装目录后点击「安装」完成。',
      },
      {
        title: '验证安装',
        desc: '启动后进入「帮助 → 关于 Kdenlive」，确认版本为 26.08.0。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '切换界面语言',
        desc: 'Settings → Configure Kdenlive → Environment，在语言中选择「简体中文」后重启。',
      },
      {
        title: '设置项目分辨率与帧率',
        desc: '新建项目时按素材设置合适的分辨率与帧率，避免后期反复转码。',
      },
      {
        title: '配置代理剪辑（大素材更流畅）',
        desc: '在项目设置中启用代理（Proxy），用低分辨率副本剪辑、导出时自动替换为原片。',
      },
    ],
    tips: [
      '只从 KDE 官方（download.kde.org）或本站下载，第三方「绿色版」可能夹带广告。',
      'Windows 目录下同时有 standalone 与普通安装器，推荐 standalone（依赖更完整）。',
      '剪辑前先统一素材编码，避免时间线上出现卡顿或音画不同步。',
      '导出耗时长，建议关闭其他占用显卡/CPU 的程序。',
    ],
  },
  ffmpeg: {
    installSteps: [
      {
        title: '下载压缩包',
        desc:
          'Windows 下载 ffmpeg-master-latest-win64-gpl.zip，Linux 下载对应的 .tar.xz；' +
          '该构建为滚动更新，文件名不含具体版本号。',
      },
      {
        title: '解压到固定目录',
        desc: '解压到不含中文的目录（如 D:\\ffmpeg），其中的 bin 目录包含 ffmpeg.exe、ffprobe.exe、ffplay.exe。',
      },
      {
        title: '加入 PATH 环境变量',
        desc: '把 bin 目录加入系统 PATH，使 ffmpeg 命令可在任意终端调用。',
        command:
          'Windows(PowerShell): [Environment]::SetEnvironmentVariable("Path", $env:Path + ";D:\\ffmpeg\\bin", "User")',
      },
      {
        title: '验证安装',
        desc: '重开终端运行版本命令，确认输出正常。',
        command: 'ffmpeg -version',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '查看支持的编码器',
        desc: '列出本构建包含的编码器，确认是否需要 H.264/H.265 等。',
        command: 'ffmpeg -encoders | findstr /i "264 265 aac"',
      },
      {
        title: '转码一个测试文件',
        desc: '用简单命令验证音视频转码是否正常。',
        command: 'ffmpeg -i input.mp4 -c:v libx264 -crf 22 -preset medium output.mp4',
      },
      {
        title: '查看媒体信息',
        desc: '用 ffprobe 读取文件的分辨率、码率与编码格式。',
        command: 'ffprobe -hide_banner input.mp4',
      },
    ],
    tips: [
      '只从 FFmpeg 官网或本站下载（Windows 构建来自 BtbN/FFmpeg-Builds 官方仓库），勿用来源不明的 exe。',
      'ffmpeg 为命令行工具，无图形界面；需要图形界面可搭配可信前端使用。',
      '该 Windows 构建为 gpl 版，功能最全；如需更小体积可选用非 gpl 构建。',
      '批量处理前先在单个文件上验证命令，避免误覆盖原文件。',
    ],
  },
  potplayer: {
    installSteps: [
      {
        title: '下载安装程序',
        desc: 'Windows 包名为 PotPlayerSetup64.exe（官方 latest 直链，无版本号），仅支持 Windows。',
      },
      {
        title: '运行安装程序',
        desc: '双击 PotPlayerSetup64.exe，选择安装目录，点击「安装」完成。',
      },
      {
        title: '验证安装',
        desc: '启动后按 F1 打开信息窗口，或在「关于」中查看版本。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '关闭广告与推荐位',
        desc:
          '在「选项 → 基本 → 广告」中取消相关勾选，可关闭播放列表广告与推荐内容。',
      },
      {
        title: '设置文件关联',
        desc: '在「选项 → 关联」中按需勾选希望默认用 PotPlayer 打开的视频格式。',
      },
      {
        title: '调整解码与硬件加速',
        desc: '在「选项 → 滤镜 → 视频解码器」中按显卡情况选择硬件加速，提升 4K 播放流畅度。',
      },
    ],
    tips: [
      '只从 PotPlayer 官网或本站下载，第三方「去广告修改版」可能被植入捆绑软件。',
      '安装时留意附加组件勾选，取消不需要的捆绑项。',
      'PotPlayer 自带解码器，一般无需额外安装解码包。',
      '遇到播放花屏可在视频解码器中切换软/硬解码再试。',
    ],
  },
  xnviewmp: {
    installSteps: [
      {
        title: '下载对应平台安装包',
        desc:
          'Windows 下载 XnViewMP-win-x64.exe，macOS 下载 XnViewMP-mac.dmg，' +
          'Linux 下载 XnViewMP-linux-x64.tgz。',
      },
      {
        title: 'Windows / macOS 安装',
        desc: 'Windows 双击 exe 按向导安装；macOS 打开 dmg 拖入「应用程序」。',
      },
      {
        title: 'Linux 安装',
        desc: '解压 tgz 后运行其中的可执行文件（或使用官方 deb 包安装）。',
        command: 'tar -xzf XnViewMP-linux-x64.tgz && ./XnViewMP/xnview.sh',
      },
      {
        title: '验证安装',
        desc: '启动后进入「帮助 → 关于」，确认版本为 1.11.2。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '切换界面语言',
        desc: 'Tools → Settings → Interface，在 Language 中选择「简体中文」后重启。',
      },
      {
        title: '设置浏览器与查看器模式',
        desc: '按需选择「浏览模式」管理文件夹、或「查看模式」看单张图，工具栏可一键切换。',
      },
      {
        title: '建立批量转换预设',
        desc: 'Tools → Batch Convert，保存常用的缩放/加水印/转格式预设，方便重复使用。',
      },
    ],
    tips: [
      '只从 XnSoft 官网或本站下载，避免来历不明的「增强版」。',
      'Windows 与 macOS 均为免安装可用的直链，Linux 提供 tgz 与 deb。',
      '浏览超大图片目录时开启缓存可明显提速。',
      '批量重命名前勾选预览，确认命名规则无误再执行。',
    ],
  },
  faststone: {
    installSteps: [
      {
        title: '下载安装程序',
        desc: 'Windows 包名为 FSViewerSetup.exe（官方固定直链，无版本号），仅支持 Windows。',
      },
      {
        title: '运行安装程序',
        desc: '双击 exe，接受许可协议，选择安装目录完成安装。',
      },
      {
        title: '验证安装',
        desc: '启动后进入「帮助 → 关于」，确认版本信息。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '设置文件关联',
        desc: '在设置中按需把常见图片格式关联到 FastStone 打开。',
      },
      {
        title: '切换界面语言',
        desc: '在「设置 → 语言」中选择「简体中文」后重启。',
      },
      {
        title: '配置双屏与鼠标手势',
        desc: '在设置中调整双屏显示方式与鼠标手势，提升浏览效率。',
      },
    ],
    tips: [
      '只从 FastStone 官网或本站下载，第三方站点常提供被捆绑的安装器。',
      '个人与教育用途免费，商用需遵守官方授权说明。',
      '批量转换与批量重命名功能很实用，处理前建议先备份原图。',
      '安装时留意附加勾选，取消不需要的捆绑项。',
    ],
  },
  openshot: {
    installSteps: [
      {
        title: '下载对应平台安装包',
        desc:
          'Windows 下载 OpenShot-v4.0.1-x86_64.exe，macOS 下载 -x86_64.dmg，' +
          'Linux 下载 -x86_64.AppImage。',
      },
      {
        title: 'Windows：运行安装程序',
        desc: '双击 exe，按向导完成安装；首次启动可能需要几秒初始化。',
      },
      {
        title: 'macOS / Linux 安装',
        desc: 'macOS 打开 dmg 拖入「应用程序」；Linux 为 AppImage，加执行权限后直接运行。',
        command: 'chmod +x OpenShot-v4.0.1-x86_64.AppImage && ./OpenShot-v4.0.1-x86_64.AppImage',
      },
      {
        title: '验证安装',
        desc: '启动后进入「Help → About」，确认版本为 4.0.1。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '切换界面语言',
        desc: 'Edit → Preferences → General，在语言中选择「简体中文」后重启。',
      },
      {
        title: '新建项目并导入素材',
        desc: 'File → New Project 设置分辨率与帧率，再把视频/音频拖入时间线。',
      },
      {
        title: '配置导出预设',
        desc: '导出时选择合适的分辨率与格式（如 MP4/H.264），首次导出可先用默认预设。',
      },
    ],
    tips: [
      '只从 OpenShot 官网或本站下载，官方 GitHub Releases 为发布渠道。',
      'Linux 版为 AppImage，需系统已安装 FUSE 才能运行。',
      '剪辑长视频时建议先转码为统一格式，减少时间线卡顿。',
      '导出前先小段预览，确认音画同步与字幕位置。',
    ],
  },
  'mpc-be': {
    installSteps: [
      {
        title: '下载压缩包',
        desc:
          'Windows 资产为 MPC-BE.1.9.1.x64-installer.zip（官方仅提供 zip，' +
          '内含安装器），请核对架构为 x64。',
      },
      {
        title: '解压并运行安装器',
        desc: '解压 zip，运行其中的安装程序，选择安装目录完成安装。',
      },
      {
        title: '验证安装',
        desc: '启动后进入「帮助 → 关于」，确认版本为 1.9.1。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '设置界面语言',
        desc: 'View → Options → General，在语言中选择「Chinese（Simplified）」。',
      },
      {
        title: '配置解码器',
        desc: '在 Options → Internal Filters 中按需启用内置解码器，或指定外部滤镜。',
      },
      {
        title: '设置文件关联',
        desc: '在 Options → Formats/Misc 中按需关联常用视频格式。',
      },
    ],
    tips: [
      '只从 MPC-BE 官方发布渠道或本站下载，避免第三方「增强版」。',
      '官方安装包为 zip 容器，解压后再运行内部安装器；也有 7z 便携版可选。',
      'MPC-BE 体积小、占用低，适合老机器播放高清视频。',
      '播放异常时可在选项里切换渲染器（如 EVR / madVR）排查。',
    ],
  },
  'paint-net': {
    installSteps: [
      {
        title: '下载安装包',
        desc:
          'Windows 资产为 paint.net.5.1.12.winmsi.x64.zip（官方仅提供 zip 容器），' +
          '请核对为 x64 版本。',
      },
      {
        title: '解压并安装',
        desc: '解压 zip，运行其中的 .msi 安装包，按向导完成安装。',
      },
      {
        title: '验证安装',
        desc: '启动后进入「帮助 → 关于」，确认版本为 5.1.12。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '安装 .NET 运行时（如提示）',
        desc: 'Paint.NET 依赖 .NET 桌面运行时，若启动提示缺失，请到微软官网安装对应版本。',
      },
      {
        title: '选择界面与工具布局',
        desc: '在设置中选择浅色/深色主题，并按习惯排列工具栏。',
      },
      {
        title: '熟悉图层与选区',
        desc: '掌握「图层」与「选区」是使用 Paint.NET 的关键，可从官方帮助文档入手。',
      },
    ],
    tips: [
      '只从 Paint.NET 官网或本站下载，第三方「免安装版」常被篡改或捆绑。',
      '官方只发布 zip 容器，解压后才是真正的 msi 安装包，属正常现象。',
      '需要安装 .NET 运行时时，请从微软官网获取，勿用第三方打包版本。',
      '常用插件（如 Shape3D、Lens Flare）请到官方论坛下载。',
    ],
  },

  // ============================ 效率与远程 ============================
  'telegram-desktop': {
    installSteps: [
      {
        title: '下载对应平台安装包',
        desc:
          'Windows 下载 td-setup-win-x64-7.2.9.exe，macOS 下载 td-setup-mac-7.2.9.dmg，' +
          'Linux 下载 td-setup-linux-x64-7.2.9.tar.xz。',
      },
      {
        title: 'Windows：运行安装程序',
        desc: '双击 exe 按提示安装；也可使用官方便携版 zip。',
      },
      {
        title: 'macOS / Linux 安装',
        desc: 'macOS 打开 dmg 拖入「应用程序」；Linux 解压 tar.xz 后运行其中的 Telegram 可执行文件。',
        command: 'tar -xJf td-setup-linux-x64-7.2.9.tar.xz && ./Telegram/Telegram',
      },
      {
        title: '验证安装',
        desc: '启动后进入「设置 → 关于」，确认版本为 7.2.9。',
      },
    ],
    swapCommands: [],
    plugins: [
      {
        name: '中文本地化语言包',
        purpose: '把 Telegram 界面切换为简体中文。',
        installCmd: '在浏览器打开官方中文语言包链接（t.me/setlanguage/zhcncc）并点击「Change Language」。',
      },
    ],
    firstRun: [
      {
        title: '手机号登录',
        desc: '输入手机号接收验证码登录；建议同时在手机端开启两步验证，提升账号安全。',
      },
      {
        title: '切换中文界面',
        desc: '点击官方中文语言包链接即可一键切换为简体中文。',
      },
      {
        title: '配置隐私与通知',
        desc: '在「设置 → 隐私和安全」中设置手机号可见范围、会话自动销毁等。',
      },
    ],
    tips: [
      '只从 Telegram 官网或本站下载，第三方「破解版/多开版」可能窃取聊天记录。',
      '开启两步验证（Two-Step Verification），并将恢复邮箱离线保管好。',
      '官方客户端不会索要你的登录验证码；任何索要验证码的都是诈骗。',
      '国内直连可能不稳定，这是网络环境问题，与安装包本身无关。',
    ],
  },
  obsidian: {
    installSteps: [
      {
        title: '下载对应平台安装包',
        desc:
          'Windows 下载 Obsidian-1.13.7.exe，macOS 下载 Obsidian-1.13.7.dmg，' +
          'Linux 下载 Obsidian-1.13.7.AppImage。',
      },
      {
        title: 'Windows：运行安装程序',
        desc: '双击 exe，选择安装位置（可为当前用户）完成安装。',
      },
      {
        title: 'macOS / Linux 安装',
        desc: 'macOS 打开 dmg 拖入「应用程序」；Linux 为 AppImage，加执行权限后运行。',
        command: 'chmod +x Obsidian-1.13.7.AppImage && ./Obsidian-1.13.7.AppImage',
      },
      {
        title: '验证安装',
        desc: '启动后进入「设置 → 关于」，确认版本为 1.13.7。',
      },
    ],
    swapCommands: [],
    plugins: [
      {
        name: 'Dataview',
        purpose: '把笔记当作数据库查询，自动生成列表与表格。',
        installCmd: '设置 → 第三方插件 → 关闭安全模式 → 浏览，搜索 Dataview 并安装启用。',
      },
      {
        name: 'Templater',
        purpose: '强大的模板引擎，自动填充日期、变量与脚本。',
        installCmd: '在社区插件市场搜索 Templater 并安装启用。',
      },
    ],
    firstRun: [
      {
        title: '创建本地仓库（Vault）',
        desc: '选择「创建新仓库」，指定一个本地文件夹；笔记以 Markdown 文件直接保存在其中。',
      },
      {
        title: '开启中文界面',
        desc: '设置 → 外观/关于 → Language，选择「简体中文」后重启。',
      },
      {
        title: '开启同步备份',
        desc: '官方 Sync 为付费服务；也可自行用 Git/网盘同步仓库文件夹，注意避免冲突。',
      },
      {
        title: '开启社区插件前先备份',
        desc: '关闭安全模式前建议先备份仓库，部分插件会修改文件。',
      },
    ],
    tips: [
      '只从 Obsidian 官网或本站下载，避免第三方「增强版」客户端。',
      '笔记就是本地 Markdown 文件，请把仓库放在可信目录并做好备份，切勿只依赖云端。',
      '社区插件功能强大但需自行甄别，安装前看下载量与评价。',
      '用 Git 同步时，建议把 .obsidian/workspace 加入忽略，减少无谓冲突。',
    ],
  },
  zotero: {
    installSteps: [
      {
        title: '下载对应平台安装包',
        desc:
          'Windows 下载 Zotero-10.0.5_x64_setup.exe，macOS 下载 Zotero-10.0.5.dmg，' +
          'Linux 下载 Zotero-10.0.5_linux-x86_64.tar.xz。',
      },
      {
        title: 'Windows / macOS 安装',
        desc: 'Windows 双击 exe 安装；macOS 打开 dmg 拖入「应用程序」。',
      },
      {
        title: 'Linux 安装',
        desc: '解压 tar.xz 到 /opt 并运行其中的 zotero 脚本。',
        command: 'sudo tar -xJf Zotero-10.0.5_linux-x86_64.tar.xz -C /opt && /opt/Zotero_linux-x86_64/zotero',
      },
      {
        title: '验证安装',
        desc: '启动后进入「帮助 → 关于 Zotero」，确认版本为 10.0.5。',
      },
    ],
    swapCommands: [],
    plugins: [
      {
        name: 'Zotero Connector',
        purpose: '浏览器扩展，一键把网页中的文献信息抓取到 Zotero。',
        installCmd: '在 Chrome/Edge/Firefox 扩展商店搜索 Zotero Connector 安装，然后在浏览器中启用。',
      },
      {
        name: 'Better BibTeX',
        purpose: '为 LaTeX 写作提供稳定的引用键与导出。',
        installCmd: '在 Zotero 的「工具 → 插件」中搜索 Better BibTeX 并安装。',
      },
    ],
    firstRun: [
      {
        title: '注册并登录 Zotero 账号',
        desc: '在「编辑 → 设置 → 同步」中登录账号，可跨设备同步元数据（附件同步需配额）。',
      },
      {
        title: '安装浏览器连接器',
        desc: '安装 Zotero Connector 后，在文献页面点击图标即可保存条目与 PDF。',
      },
      {
        title: '设置中文界面',
        desc: '通过安装中文语言包或使用官方语言切换方式把界面改为简体中文。',
      },
    ],
    tips: [
      '只从 Zotero 官网或本站下载，避免第三方打包版本。',
      '定期导出资料库备份（File → Export Library），防止数据丢失。',
      '附件同步占用官方配额，图片较多时可只用网盘同步数据目录并关闭附件同步。',
      '插入引文前先统一文献类型与作者字段，能显著减少后续排版返工。',
    ],
  },
  'lm-studio': {
    installSteps: [
      {
        title: '下载对应平台安装包',
        desc:
          'Windows 下载 LM-Studio-0.4.25-1-x64.exe，macOS（Apple 芯片）下载 -arm64.dmg，' +
          'Linux 下载 -x64.AppImage；版本号带构建后缀（如 -1）。',
      },
      {
        title: 'Windows / macOS 安装',
        desc: 'Windows 双击 exe 安装；macOS 打开 dmg 拖入「应用程序」。',
      },
      {
        title: 'Linux 运行 AppImage',
        desc: '为 AppImage 添加执行权限后运行。',
        command: 'chmod +x LM-Studio-0.4.25-1-x64.AppImage && ./LM-Studio-0.4.25-1-x64.AppImage',
      },
      {
        title: '验证安装',
        desc: '启动后在左下角「About」中确认版本为 0.4.25。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '选择模型目录',
        desc: '首次启动设置模型存放目录，确保磁盘空间充足（大模型动辄数十 GB）。',
      },
      {
        title: '下载并加载模型',
        desc: '在搜索框选择合适尺寸的模型（如 7B/8B 量化版），下载后在聊天页加载。',
      },
      {
        title: '按显存调整参数',
        desc: '根据显卡显存调整 GPU Offload 层数与上下文长度，避免爆显存。',
      },
    ],
    tips: [
      '只从 LM Studio 官网或本站下载，避免第三方「整合包」。',
      '模型文件体积大，建议预留充足磁盘并在下载完成前不要关闭程序。',
      '显存不足时可选择更小的量化版本（如 Q4），或降低 GPU 卸载层数。',
      '本地模型推理无需联网，敏感数据不会外传，但仍需遵守模型的许可协议。',
    ],
  },
  anydesk: {
    installSteps: [
      {
        title: '下载安装程序',
        desc: 'Windows 包名为 AnyDesk.exe（官方固定直链，无版本号），仅 Windows 可直接安装。',
      },
      {
        title: '运行安装程序',
        desc:
          '双击 AnyDesk.exe 可选择「安装」或直接「仅运行」；' +
          '安装版可设置无人值守访问与开机自启。',
      },
      {
        title: '验证安装',
        desc: '启动后进入「设置 → 关于」，或查看主界面版本信息。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '记录本机 AnyDesk 地址',
        desc: '主界面顶部显示 9 位数字地址，是被控端需要提供给控制端的标识。',
      },
      {
        title: '设置访问密码',
        desc: '在「设置 → 安全」中为「无人值守访问」设置强密码，方便随时连接。',
      },
      {
        title: '限制权限',
        desc: '按需关闭文件传输、剪贴板同步等权限，降低被控端风险。',
      },
    ],
    tips: [
      '只从 AnyDesk 官网或本站下载，第三方「破解版」常被植入远控后门，极其危险。',
      '不要向陌生人提供本机地址与访问密码；被远程控制时屏幕会有明显提示。',
      '对外提供协助后记得关闭「无人值守访问」或修改密码。',
      '个人非商业使用免费，商业用途请购买授权。',
    ],
  },
  mobaxterm: {
    installSteps: [
      {
        title: '下载压缩包',
        desc:
          'Windows 下载 MobaXterm_Installer_v26.5.zip（或 Portable 版），' +
          '官方下载路径含内部构建号，请以官网当前链接为准。',
      },
      {
        title: '解压并安装',
        desc: '解压 zip，运行其中的安装程序；Portable 版解压后可直接运行 MobaXterm 可执行文件。',
      },
      {
        title: '验证安装',
        desc: '启动后进入「Help → About」，确认版本为 26.5。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '新建 SSH 会话',
        desc: 'Session → New session → SSH，填写主机、端口与用户名，保存后可一键连接。',
      },
      {
        title: '启用 X11 转发（可选）',
        desc: '在会话设置中开启 X11-Forwarding，运行图形化 Linux 程序时可在本机显示。',
      },
      {
        title: '配置密钥登录',
        desc: '在 Settings → SSH 中指定私钥，或用内置工具生成并上传公钥，免去重复输密码。',
      },
    ],
    tips: [
      '只从 Mobatek 官网或本站下载，第三方「绿色版」可能夹带插件。',
      '免费版对会话数量与部分高级功能有限制，个人学习通常够用。',
      '保存的会话中包含连接信息，注意不要放在公共电脑上。',
      '使用密钥登录时，私钥务必设置口令并妥善保管。',
    ],
  },
  powertoys: {
    installSteps: [
      {
        title: '下载安装包',
        desc:
          'Windows 资产为 PowerToysUserSetup-0.100.2-x64.exe（用户级安装，无需管理员），' +
          '另有机器级与 arm64 版本，请按需选择。',
      },
      {
        title: '运行安装程序',
        desc: '双击 exe，按提示完成安装；用户级安装不会修改系统级目录。',
      },
      {
        title: '验证安装',
        desc: '启动 PowerToys 后进入「设置 → 常规」，确认版本为 0.100.2。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '按需启用模块',
        desc:
          '在左侧模块列表中启用常用功能，如 PowerToys Run（快捷启动）、' +
          'FancyZones（窗口布局）、Color Picker（取色）、Text Extractor（文字提取）。',
      },
      {
        title: '为 PowerToys Run 设置快捷键',
        desc: '默认 Alt+Space 打开快捷启动，可按习惯在设置中修改。',
      },
      {
        title: '配置 FancyZones 布局',
        desc: '先编辑想要的窗口布局，再按住 Shift 拖动窗口即可吸附定位。',
      },
    ],
    tips: [
      '只从微软官方（GitHub Releases）或本站下载，勿用第三方「整合版」。',
      '安装时留意：PowerToys 有用户级与机器级两种安装包，个人电脑推荐用户级。',
      '部分模块（如 Always On Top）会注册全局快捷键，冲突时可在设置中改键。',
      'PowerToys 是官方开源项目，更新频繁，可开启「自动更新」保持最新。',
    ],
  },
  filezilla: {
    installSteps: [
      {
        title: '下载安装包',
        desc:
          'Windows 下载 FileZilla_3.71.1_win64-setup.exe（官方无捆绑安装包），' +
          '注意不要误下带 sponsored 字样的捆绑推广版。',
      },
      {
        title: 'Windows：运行安装程序',
        desc:
          '双击 exe 按向导安装；安装过程中如出现任何「推荐软件」勾选，请全部取消。',
      },
      {
        title: 'macOS / Linux 安装',
        desc:
          'macOS 下载 .app.tar.bz2 解压得到应用；Linux 下载 tar.bz2 解压后运行，' +
          '或使用发行版自带的包管理器安装。',
      },
      {
        title: '验证安装',
        desc: '启动后进入「帮助 → 关于」，确认版本为 3.71.1。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '新建站点连接',
        desc: '站点管理器 → 新建站点，填入主机、协议（FTP/SFTP）、端口、用户与密码。',
      },
      {
        title: '优先使用 SFTP',
        desc: 'SFTP（SSH 文件传输）比明文 FTP 安全得多；服务器支持时优先选 SFTP。',
      },
      {
        title: '设置传输模式与字符集',
        desc: '在站点设置中按需选择传输模式，并在字符集异常导致中文乱码时显式指定 UTF-8。',
      },
    ],
    tips: [
      '只从 FileZilla 官网或本站下载「无捆绑」安装包，官方另有带推广的 sponsored 版本，务必避开。',
      'FTP 为明文协议，用户名密码与数据均不加密，仅在受信任网络临时使用。',
      '登录信息保存在站点管理器中，公共电脑上请勿保存密码。',
      '传输大量小文件时开启多线程（默认并发）可提速。',
    ],
  },

  // ============================ 安全与网络 ============================
  nmap: {
    installSteps: [
      {
        title: '下载对应平台安装包',
        desc:
          'Windows 下载 nmap-7.991-setup.exe，macOS 下载 nmap-7.991.dmg，' +
          'Linux 下载 nmap-7.991.tar.bz2（或使用发行版包管理器）。',
      },
      {
        title: 'Windows：运行安装程序',
        desc: '双击 exe，接受许可协议；可勾选安装 Zenmap（图形界面）与 Npcap 抓包驱动。',
      },
      {
        title: 'macOS / Linux 安装',
        desc:
          'macOS 打开 dmg 运行安装脚本；Linux 编译源码或直接用包管理器安装。',
        command: 'tar -xjf nmap-7.991.tar.bz2 && cd nmap-7.991 && ./configure && make && sudo make install',
      },
      {
        title: '验证安装',
        desc: '运行版本命令，确认输出为 7.991。',
        command: 'nmap --version',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '确认本机基本扫描可用',
        desc: '先扫描本机常用端口，验证安装与权限是否正常。',
        command: 'nmap -F 127.0.0.1',
      },
      {
        title: '了解常用扫描参数',
        desc: '例如 -sV 识别服务版本、-O 识别操作系统、-p 指定端口范围。',
        command: 'nmap -sV -p 1-1000 192.168.1.1',
      },
      {
        title: '使用 Zenmap 图形界面（可选）',
        desc: 'Windows 安装时可勾选 Zenmap，用图形界面更直观地保存与对比扫描结果。',
      },
    ],
    tips: [
      '只从 Nmap 官网或本站下载，第三方「汉化版」可能被篡改。',
      '只扫描你拥有或已获授权的网络与主机，未授权扫描可能违法。',
      '仅扫描自己的设备时无需管理员权限；做 SYN 扫描等高级功能需要管理员权限。',
      '扫描会触发目标的安全告警，渗透测试前务必取得书面授权。',
    ],
  },
  openvpn: {
    installSteps: [
      {
        title: '下载安装程序',
        desc:
          'Windows 包名为 OpenVPN-2.7.7-I001-amd64.msi（文件名含构建号 -I001），' +
          '仅 Windows 提供官方客户端安装包。',
      },
      {
        title: '运行安装程序',
        desc: '双击 msi，按向导完成安装；安装过程会安装 TAP/Wintun 虚拟网卡驱动。',
      },
      {
        title: '验证安装',
        desc: '安装完成后，右下角出现 OpenVPN GUI 图标即成功。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '导入 OVPN 配置文件',
        desc:
          '把管理员提供的 .ovpn 配置文件放入 OpenVPN 的 config 目录，' +
          '或右键托盘图标选择「Import file」。',
      },
      {
        title: '连接 VPN',
        desc: '右键托盘图标选择对应配置并点击「Connect」，输入账号密码；连上后图标变绿。',
      },
      {
        title: '检查连接状态',
        desc: '连接后可访问内网资源即可确认隧道生效；断开时选择「Disconnect」。',
      },
    ],
    tips: [
      '只从 OpenVPN 官方或本站下载，第三方「加速器」常是改名后的未知客户端，风险高。',
      '只用可信来源的 .ovpn 配置，恶意配置可能把你的流量导向不可信服务器。',
      '首次安装会添加虚拟网卡驱动，企业电脑请确认符合 IT 策略。',
      '证书与私钥文件请勿外传，丢失后可让管理员重新签发。',
    ],
  },
  wireguard: {
    installSteps: [
      {
        title: '下载安装程序',
        desc: 'Windows 包名为 wireguard-installer.exe（官方固定直链，无版本号），仅 Windows 可直接安装。',
      },
      {
        title: '运行安装程序',
        desc: '双击 exe，按向导完成安装（会安装 Wintun 虚拟网卡驱动）。',
      },
      {
        title: '验证安装',
        desc: '启动 WireGuard 客户端，能看到主界面即安装成功。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '导入隧道配置',
        desc:
          '点击「导入隧道」，选择管理员提供的 .conf 配置文件（或从二维码导入）；' +
          '配置文件包含私钥，请妥善保管。',
      },
      {
        title: '启用隧道',
        desc: '选中配置后点击「激活」，状态变为「已激活」即连接成功。',
      },
      {
        title: '按需开关',
        desc: '不使用时在客户端中「停用」隧道，避免长期占用连接。',
      },
    ],
    tips: [
      '只从 WireGuard 官网或本站下载，第三方「客户端」可能篡改你的隧道。',
      '.conf 配置文件含私钥，切勿分享；泄露后对方可冒用你的身份。',
      'macOS 客户端仅通过 App Store 提供，Linux 通过系统包管理器安装。',
      'WireGuard 本身不提供账号，连接信息由你的服务端（管理员）提供。',
    ],
  },
  gpg4win: {
    installSteps: [
      {
        title: '下载安装程序',
        desc: 'Windows 包名为 gpg4win-5.1.1.exe，仅支持 Windows。',
      },
      {
        title: '运行安装程序',
        desc:
          '双击 exe，按向导选择要安装的组件（至少保留 GnuPG 与 Kleopatra 证书管理），完成安装。',
      },
      {
        title: '验证安装',
        desc: '打开命令提示符运行版本命令，确认输出。',
        command: 'gpg --version',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '生成密钥对',
        desc: '用 Kleopatra 图形界面或命令行生成密钥；建议同时生成吊销证书并离线保存。',
        command: 'gpg --full-generate-key',
      },
      {
        title: '备份私钥与吊销证书',
        desc: '导出并离线备份私钥与吊销证书，密钥丢失将无法解密历史文件。',
        command: 'gpg --export-secret-keys --armor "你的邮箱" > private-key.asc',
      },
      {
        title: '导出公钥供他人使用',
        desc: '把公钥发给需要给你发加密文件的人，或上传到可信的密钥服务器。',
        command: 'gpg --export --armor "你的邮箱" > public-key.asc',
      },
    ],
    tips: [
      '只从 Gpg4win 官网或本站下载，务必核对官方提供的哈希/签名。',
      '私钥与吊销证书必须离线备份；私钥泄露等于身份被盗用。',
      '为私钥设置强口令（passphrase），避免他人拿到文件即可使用。',
      '验证他人签名前，请通过可信渠道核对对方公钥指纹，防止中间人替换。',
    ],
  },
  'sandboxie-plus': {
    installSteps: [
      {
        title: '下载安装包',
        desc:
          'Windows 资产为 Sandboxie-Plus-x64-v1.18.5.exe（注意是 Plus-x64，' +
          '不存在 Plus-Plus 命名），仅支持 Windows。',
      },
      {
        title: '运行安装程序',
        desc: '双击 exe，按向导完成安装（会安装内核驱动用于隔离）。',
      },
      {
        title: '验证安装',
        desc: '启动 Sandboxie-Plus 控制台，能看到「沙盒」列表即安装成功。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '创建沙盒',
        desc: '在控制台点击「创建新沙盒」，按向导命名并设置存放位置。',
      },
      {
        title: '在沙盒中运行程序',
        desc: '右键沙盒选择「运行程序」，或右键任意 exe 选择「在沙盒中运行」。',
      },
      {
        title: '识别隔离表示',
        desc: '沙盒中运行的程序窗口通常带彩色边框，表示其文件与注册表改动被隔离。',
      },
    ],
    tips: [
      '只从 Sandboxie-Plus 官方发布渠道或本站下载，避免第三方打包版本。',
      '沙盒不等于杀毒：它隔离副作用，但仍可能被高级恶意软件逃逸，勿运行明显可疑的程序。',
      '沙盒内的重要文件需手动恢复出沙盒，否则删除沙盒时会一并清空。',
      '内核驱动的沙盒在部分系统安全设置下可能需要额外兼容配置。',
    ],
  },
  sysinternals: {
    installSteps: [
      {
        title: '下载压缩包',
        desc: 'Windows 下载 SysinternalsSuite.zip（微软官方固定直链，无版本号），仅支持 Windows。',
      },
      {
        title: '解压到固定目录',
        desc: '解压到不含中文的目录（如 D:\\Sysinternals），得到 Process Explorer、Autoruns 等工具。',
      },
      {
        title: '运行常用工具',
        desc: '双击 processexp.exe（Process Explorer）或 autoruns.exe 即可使用，无需安装。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '以管理员身份运行',
        desc: '多数工具需要管理员权限才能读取完整系统信息，右键选择「以管理员身份运行」。',
      },
      {
        title: '排查启动项',
        desc: '用 Autoruns 查看开机自启项，禁用可疑条目；改动前建议先备份（File → Save）。',
      },
      {
        title: '监控文件与注册表行为',
        desc: '用 Process Monitor 过滤目标进程，定位其读写的文件与注册表键。',
      },
    ],
    tips: [
      '只从微软官方 learn.microsoft.com/sysinternals 或本站下载，避免第三方「汉化整合包」。',
      '工具涉及系统关键区域，改动前先备份或创建还原点，避免误操作导致无法启动。',
      'Process Explorer 可替代任务管理器，查看进程树与句柄、DLL 更详细。',
      '部分工具（如 PsExec）功能强大，仅在你拥有授权的系统上使用。',
    ],
  },
};

export default TUTORIALS;