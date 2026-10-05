import type { SoftwareTutorial } from './types';

const TUTORIALS: Record<string, SoftwareTutorial> = {
  // ===== sing-box =====
  'sing-box-1.14.2': {
    installSteps: [
      { title: '确认安装包来源', desc: 'Windows 包名为 sing-box-1.14.2-windows-amd64.zip；macOS 为 sing-box-1.14.2-darwin-amd64.tar.gz；Linux 为 sing-box-1.14.2-linux-amd64.tar.gz，请确认来自官方 GitHub Releases 或本站' },
      { title: 'Windows 解压', desc: '解压 sing-box-1.14.2-windows-amd64.zip，得到 sing-box.exe、LICENSE 等文件，建议放到独立目录（如 D:\\sing-box），它不会自动写入系统目录' },
      { title: 'macOS / Linux 解压', desc: 'macOS 解压 sing-box-1.14.2-darwin-amd64.tar.gz；Linux 解压 sing-box-1.14.2-linux-amd64.tar.gz 后为其添加可执行权限', command: 'tar -xzf sing-box-1.14.2-linux-amd64.tar.gz && chmod +x sing-box' },
      { title: '校验版本', desc: '在解压目录打开终端运行版本命令（Windows 为 .\\sing-box.exe version，macOS/Linux 为 ./sing-box version），应输出 1.14.2', command: '.\\sing-box.exe version' },
      { title: '准备配置并启动', desc: 'sing-box 没有图形界面，需自备 config.json 后运行：sing-box run -c config.json' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '编写 config.json', desc: '参照官方文档示例编写配置文件，填入自己的出站（代理服务器）信息与本地监听端口；请勿使用来源不明的配置，配置中可能包含可窃取流量的恶意服务器' },
      { title: '启动内核', desc: '运行 sing-box run -c config.json，看到启动日志且无报错即表示内核已在本地监听' },
      { title: '设置系统或浏览器代理', desc: 'sing-box 默认只监听本地端口，需把系统代理或浏览器代理指向配置文件中的入站端口（如 127.0.0.1:2080）' },
    ],
    tips: [
      '只从官方 GitHub Releases（github.com/SagerNet/sing-box）或本站下载，第三方站点常夹带篡改过的内核或配置',
      '认准官方哈希：官方发布页提供各平台安装包的 SHA-256 校验值，下载后可自行核对',
      'sing-box 多数版本未做数字签名，务必核对文件来源与哈希，不要运行来源不明的 exe',
      '切勿使用他人发来的「开箱即用配置」，恶意配置可能把流量转发到不可信服务器',
      '本目录仅收录命令行内核，如需图形界面请搭配信任的第三方客户端，并同样从官方渠道获取',
    ],
  },

  // ===== Clash Verge Rev =====
  'clash-verge-rev-2.5.7': {
    installSteps: [
      { title: '确认安装包', desc: 'Windows 包名为 Clash.Verge_2.5.7_x64-setup.exe；macOS 为 Clash.Verge_2.5.7_x64.dmg；Linux 为 Clash.Verge_2.5.7_amd64.deb，请核对文件名与版本' },
      { title: 'Windows 安装', desc: '双击 Clash.Verge_2.5.7_x64-setup.exe 按向导安装；若出现 SmartScreen 提示，请先确认来源为本站或官方 GitHub 再选择继续' },
      { title: 'macOS 安装', desc: '打开 Clash.Verge_2.5.7_x64.dmg，将 Clash Verge 拖入「应用程序」后启动' },
      { title: 'Linux 安装 deb 包', desc: '使用 dpkg 安装官方 deb 包', command: 'sudo dpkg -i Clash.Verge_2.5.7_amd64.deb' },
      { title: '启动并检查版本', desc: '打开 Clash Verge Rev，进入「设置」查看版本信息，确认显示 2.5.7' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '导入订阅或配置文件', desc: '在「订阅」中粘贴自己的订阅链接，或点击「导入」选择本地 Clash 配置文件；只使用自己信任的机场/节点配置' },
      { title: '选择节点并启用代理', desc: '在「代理」页选择节点，然后在首页打开「系统代理」开关，浏览器与系统流量才会走代理' },
      { title: '按需开启 TUN 模式', desc: '需要全局接管流量时开启「TUN 模式」，首次会要求安装系统服务/授权（需管理员权限）' },
    ],
    tips: [
      '只从官方 GitHub Releases（github.com/clash-verge-rev/clash-verge-rev）或本站下载，切勿使用网盘流传的「破解版/加速版」',
      '认准官方哈希：官方发布页提供安装包校验值，下载后可核对文件完整性',
      '订阅链接等同于账号凭证，请勿在不可信网站或群里公开，避免节点被盗用',
      '开启 TUN 模式会修改系统网络设置，安装服务时请确认来源可信；关闭代理后再卸载可减少残留',
      '如杀毒软件误报，请核对来源与哈希后再决定是否放行，不要盲目关闭杀软',
    ],
  },

  // ===== OBS Studio =====
  'obs-studio-32.0.1': {
    installSteps: [
      { title: '确认安装包', desc: 'Windows 包名为 OBS-Studio-32.0.1-Windows-x64-Installer.exe；macOS 为 OBS-Studio-32.0.1-macOS-Apple.dmg；Linux 为 OBS-Studio-32.0.1-Ubuntu-24.04-x86_64.deb' },
      { title: 'Windows 安装', desc: '双击 OBS-Studio-32.0.1-Windows-x64-Installer.exe，按向导完成安装；安装目录可保持默认' },
      { title: 'macOS 安装', desc: '打开 OBS-Studio-32.0.1-macOS-Apple.dmg，将 OBS 拖入「应用程序」；首次启动若被拦截，请在「系统设置」→「隐私与安全性」中允许打开' },
      { title: 'Linux 安装 deb 包', desc: '使用 apt 安装已下载的官方 deb 包（apt 会自动补齐依赖）', command: 'sudo apt install ./OBS-Studio-32.0.1-Ubuntu-24.04-x86_64.deb' },
      { title: '启动并检查版本', desc: '启动 OBS，点击「帮助」→「关于 OBS Studio」，确认版本为 32.0.1' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '运行自动配置向导', desc: '首次启动点击「自动配置向导」，选择「仅用于录制」或「用于直播」，OBS 会自动测试并给出分辨率、帧率与码率建议' },
      { title: '添加来源与场景', desc: '在「来源」面板添加「显示器采集」「窗口采集」或「视频采集设备」，在「场景」中组合不同画面' },
      { title: '设置录像路径与格式', desc: '在「设置」→「输出」中指定录像保存目录与格式（推荐 MKV 以防中断损坏，事后可无损转 MP4）' },
      { title: '检查编码器', desc: '在「设置」→「输出」中确认编码器（如 NVENC / QuickSync / x264），硬件编码可显著降低 CPU 占用' },
    ],
    tips: [
      '只从 OBS 官网（obsproject.com）或本站下载，官方通过 GitHub Releases 发布，第三方「直播增强版」常捆绑推广软件',
      '认准官方签名：Windows 安装程序带 OBS Project 数字签名，可右键「属性」→「数字签名」核对',
      '直播推流密钥（Stream Key）等同账号密码，切勿截图泄露；泄露后请到直播平台重置',
      '录制重要内容建议使用 MKV 容器，避免断电/崩溃导致 MP4 无法播放',
      '显卡驱动建议保持较新版本，否则硬件编码可能不可用',
    ],
  },

  // ===== Rufus =====
  'rufus-4.15': {
    installSteps: [
      { title: '确认安装包', desc: '包名为 rufus-4.15.exe，单个可执行文件即完整程序，请确认来自 Rufus 官网或本站' },
      { title: '直接运行（免安装）', desc: '双击 rufus-4.15.exe 即可启动，无需安装；Rufus 为便携程序，不会写入系统目录' },
      { title: '核对版本', desc: '程序窗口标题栏会显示版本号，确认运行的是 4.15' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '插入 U 盘并选择设备', desc: '插入 U 盘后，在「设备」下拉框中选择正确的目标 U 盘，务必核对盘符与容量，写盘会清空该盘全部数据' },
      { title: '选择镜像文件', desc: '点击「选择」载入 Windows/Linux 的 ISO 镜像；若镜像本身无法启动，可在「镜像选项」中尝试「DD 模式」写入' },
      { title: '设置分区类型', desc: '现代电脑选择「GPT」+「UEFI（非 CSM）」；老旧设备选「MBR」+「BIOS（或 UEFI-CSM）」。勾选「快速格式化」可加快速度' },
      { title: '开始写入', desc: '点击「开始」，确认警告后等待进度完成；出现「准备就绪」即可安全弹出 U 盘' },
    ],
    tips: [
      '只从 Rufus 官网（rufus.ie）或本站下载，切勿使用第三方「增强版/汉化版」',
      '认准官方签名：Rufus 可执行文件带 Akeo（Pete Batard）数字签名，右键「属性」→「数字签名」可核对',
      '写盘前务必备份 U 盘内数据，操作会不可逆地清空目标盘',
      '选择设备时务必确认盘符，误写系统盘或移动硬盘将造成数据丢失',
      '制作 Windows 11 启动盘时，若提示绕过 TPM/联机账户限制，请确认这些选项符合自己的使用需求',
    ],
  },

  // ===== Ventoy =====
  'ventoy-1.1.17': {
    installSteps: [
      { title: '确认安装包', desc: 'Windows 包名为 ventoy-1.1.17-windows.zip；Linux 为 ventoy-1.1.17-linux.tar.gz，请核对版本' },
      { title: 'Windows 解压并运行', desc: '解压 ventoy-1.1.17-windows.zip，在解压目录中以管理员身份运行 Ventoy2Disk.exe' },
      { title: 'Linux 解压并运行', desc: '解压 ventoy-1.1.17-linux.tar.gz，进入解压目录执行安装脚本（需 root 权限）', command: 'tar -xzf ventoy-1.1.17-linux.tar.gz && cd ventoy-1.1.17 && sudo ./Ventoy2Disk.sh' },
      { title: '核对版本', desc: 'Ventoy2Disk 主界面会显示版本号，确认运行的是 1.1.17' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '安装 Ventoy 到 U 盘', desc: '在「设备」中选择目标 U 盘，点击「安装」把 Ventoy 写入 U 盘；此操作会格式化该 U 盘，请先备份数据' },
      { title: '拷贝 ISO 文件', desc: '安装完成后，直接把 Windows/Linux 等 ISO 文件复制到 U 盘根目录或任意子目录，无需再用工具写入' },
      { title: '从 U 盘启动选择镜像', desc: '开机进入启动菜单选择该 U 盘，Ventoy 会列出所有 ISO，选中即可启动' },
      { title: '（可选）升级 Ventoy', desc: 'U 盘已安装旧版时，点击「升级」即可保留盘内 ISO 更新 Ventoy 程序，无需重新拷贝镜像' },
    ],
    tips: [
      '只从 Ventoy 官网（ventoy.net）或本站下载，官方通过 GitHub Releases 发布',
      '认准官方哈希：官方发布页提供校验值与 SHA-256，建议下载后核对',
      '安装 Ventoy 到 U 盘会格式化该盘，务必提前备份盘内所有数据',
      '选择目标设备时仔细核对容量与盘符，避免误格式化硬盘',
      '部分主板需在 BIOS/UEFI 中关闭「安全启动（Secure Boot）」才能从 Ventoy 启动，如遇无法启动请检查该项',
    ],
  },

  // ===== HandBrake =====
  'handbrake-1.11.2': {
    installSteps: [
      { title: '确认安装包', desc: 'Windows 包名为 HandBrake-1.11.2-x86_64-Win_GUI.exe；macOS 为 HandBrake-1.11.2.dmg，请核对版本' },
      { title: 'Windows 安装', desc: '双击 HandBrake-1.11.2-x86_64-Win_GUI.exe，按向导完成安装（安装程序会自动部署所需的运行库）' },
      { title: 'macOS 安装', desc: '打开 HandBrake-1.11.2.dmg，将 HandBrake 拖入「应用程序」后启动' },
      { title: '启动并检查版本', desc: '启动 HandBrake，点击「HandBrake」菜单 →「关于」，确认版本为 1.11.2' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '选择转码预设', desc: '右侧「Presets」按设备分类（如 Fast 1080p30、H.265），先在通用预设里选一个接近需求的方案' },
      { title: '打开源文件', desc: '点击「Open Source」选择要转码的视频，也可直接拖入窗口' },
      { title: '设置输出路径与容器', desc: '在「Save As」指定输出文件名，容器建议选 MP4（兼容性最好）；如追求体积可选 MKV' },
      { title: '开始编码', desc: '确认「Video」「Audio」参数后点击「Start Encode」，编码期间请勿关闭窗口' },
    ],
    tips: [
      '只从 HandBrake 官网（handbrake.fr）或本站下载，官方通过 GitHub Releases 发布',
      '认准官方签名：Windows/macOS 安装包带官方签名，可核对来源',
      '请勿下载和使用来路不明的「破解版/绿色版」，转码软件夹带挖矿程序的情况并不少见',
      '转码是 CPU/GPU 密集操作，建议在电源充足时进行并保持散热',
      '转换受版权保护的内容可能违法，请确保仅处理自己拥有合法权利的视频',
    ],
  },

  // ===== qBittorrent =====
  qbittorrent: {
    installSteps: [
      { title: '确认安装包', desc: 'Windows 包名为 qbittorrent_5.2.4_x64_setup.exe；macOS 为 SourceForge 上的 qbittorrent-5.2.3.dmg；Linux 为 qbittorrent-5.2.4_x86_64.AppImage，请核对文件名与版本' },
      { title: 'Windows 安装', desc: '双击 qbittorrent_5.2.4_x64_setup.exe，按向导安装；如安装程序提供附加组件（如搜索引擎插件），可按需勾选' },
      { title: 'macOS 安装', desc: '打开 qbittorrent-5.2.3.dmg，将 qBittorrent 拖入「应用程序」；官方 macOS 构建由 SourceForge 分发，版本通常略滞后于 Windows/Linux' },
      { title: 'Linux 运行 AppImage', desc: '为 qbittorrent-5.2.4_x86_64.AppImage 添加可执行权限后直接运行', command: 'chmod +x qbittorrent-5.2.4_x86_64.AppImage && ./qbittorrent-5.2.4_x86_64.AppImage' },
      { title: '启动并检查版本', desc: '启动 qBittorrent，点击「帮助」→「关于」，确认版本号' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '设置界面语言', desc: '点击「工具」→「选项」→「行为」，在「语言」下拉框中选择「简体中文」，点击「应用」后重启生效' },
      { title: '设置默认下载目录', desc: '在「选项」→「下载」中指定默认保存路径；建议与临时目录分开，并放在空间充足的磁盘' },
      { title: '检查连接与端口', desc: '在「选项」→「连接」中确认监听端口与「随机端口」策略；如需外网可访问，请在路由器/防火墙中放行对应端口' },
      { title: '按需开启匿名与限速', desc: '可在「连接」中启用协议加密、在「速度」中设置上传/下载限速，避免占满带宽' },
    ],
    tips: [
      '只从 qBittorrent 官网（qbittorrent.org）、官方 GitHub Releases / SourceForge 或本站下载，qBittorrent 官方完全免费且无广告',
      '认准官方签名：Windows 安装包带官方数字签名，可右键「属性」→「数字签名」核对',
      '网上流传的「去广告版/增强版」多为第三方二次打包，存在捆绑与后门风险，请勿使用',
      '下载种子时注意版权，仅下载自己有权获取的资源；公开网络建议开启协议加密',
      '新版 qBittorrent 的默认密码可能改为随机生成，首次使用 Web UI 时请在启动日志或设置中查看初始账号',
    ],
  },

  // ===== BitComet =====
  bitcomet: {
    installSteps: [
      { title: '确认安装包', desc: 'macOS 包名为 BitComet_2.22.0.dmg；Linux 为 BitComet-2.22.0-x86_64.deb，请核对文件名与版本' },
      { title: 'macOS 安装', desc: '打开 BitComet_2.22.0.dmg，将 BitComet 拖入「应用程序」后启动' },
      { title: 'Linux 安装', desc: '在 Debian / Ubuntu 等发行版执行安装命令；其他发行版可改用官网提供的 AppImage / Flatpak', command: 'sudo dpkg -i BitComet-2.22.0-x86_64.deb' },
      { title: 'Windows 用户', desc: 'BitComet 的 Windows 安装包只在官网以一次性签名链接分发，无可直链，请前往 bitcomet.com 官网下载' },
      { title: '启动并检查版本', desc: '启动 BitComet，在「帮助」→「关于」中确认版本为 2.22.0' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '设置界面语言', desc: '在「工具」→「选项」→「界面」中把语言切换为简体中文，重启后生效' },
      { title: '设置下载目录', desc: '在「选项」→「任务」中指定默认下载保存路径，建议放在空间充足的磁盘' },
      { title: '开启协议加密', desc: '在「选项」→「连接」中启用协议加密，并考虑使用随机端口，减少被扫描与限速' },
      { title: '按需限速', desc: '在「选项」的带宽/连接设置中配置上传、下载限速，避免占满带宽影响其他应用' },
    ],
    tips: [
      'BitComet 为非商用免费软件，个人家用免费；商用请遵守其授权协议',
      '只从 BitComet 官网（bitcomet.com）或本站下载，避免第三方二次打包的「增强版/绿色版」',
      'Windows 版请核对安装包的数字签名，降低捆绑与篡改风险',
      '下载种子时注意版权，仅下载自己有权获取的资源；公开网络建议开启协议加密',
      '本目录仅收录 macOS 与 Linux 官方直链，Windows 安装包请前往官网获取',
    ],
  },

  // ===== Transmission =====
  transmission: {
    installSteps: [
      { title: '确认安装包', desc: 'Windows 包名为 transmission-4.1.3-x64.msi；macOS 为 Transmission-4.1.3.dmg；本目录仅收录 Windows 与 macOS 版本，请核对版本' },
      { title: 'Windows 安装', desc: '双击 transmission-4.1.3-x64.msi，按向导完成安装；安装后会以托盘图标方式驻留后台' },
      { title: 'macOS 安装', desc: '打开 Transmission-4.1.3.dmg，将 Transmission 拖入「应用程序」后启动' },
      { title: '启动并检查版本', desc: '打开 Transmission，进入「关于 / About」确认版本为 4.1.3' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '设置下载目录', desc: '进入「偏好设置」→「下载」，指定默认下载文件夹，并可选「仅下载到临时目录直至完成」' },
      { title: '检查端口与加密', desc: '在「网络」中确认监听端口，启用「协议加密」并勾选「使用随机端口」，可减少被扫描与限速' },
      { title: '设置开机自启与托盘', desc: '在 Windows 版中勾选开机启动与最小化到托盘，便于后台做种' },
      { title: '（可选）启用远程 Web 界面', desc: '在「远程」中启用 Web 界面并设置用户名密码，即可通过浏览器管理下载任务；请勿暴露到公网' },
    ],
    tips: [
      '只从 Transmission 官网（transmissionbt.com）或本站下载，官方通过 GitHub Releases 发布，本目录仅收录 Windows/macOS',
      '认准官方签名：Windows 安装包带官方数字签名，可核对来源',
      'Transmission 以界面简洁、资源占用低著称，不要下载所谓「高速破解版」，此类改包常被植入后门',
      '启用 Web 远程界面时务必设置强密码，切勿直接暴露在公网端口上',
      '下载资源请注意版权，仅获取自己有权使用的内容',
    ],
  },

  // ===== ShareX =====
  sharex: {
    installSteps: [
      { title: '确认安装包', desc: '包名为 ShareX-21.0.0-setup-x64.exe，请确认来自 ShareX 官网或本站' },
      { title: 'Windows 安装', desc: '双击 ShareX-21.0.0-setup-x64.exe，按向导完成安装' },
      { title: '如提示缺少运行库', desc: '若启动时提示需要 .NET 桌面运行时，请到 Microsoft 官网下载并安装对应的「.NET Desktop Runtime（x64）」，不要从第三方站点下载运行库' },
      { title: '启动并检查版本', desc: '启动 ShareX，点击「应用设置」→「关于」确认版本为 21.0.0' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '设置截图保存位置', desc: '在「应用设置」→「路径」中指定截图、录屏的保存目录；建议放在非系统盘' },
      { title: '配置截图快捷键', desc: '在「快捷键」→「任务」中确认或修改全屏、区域、窗口截图的快捷键（如 Ctrl+PrintScreen 区域截图）' },
      { title: '设置「任务」后置动作', desc: '在「任务」中勾选截图后是否复制到剪贴板、保存到文件、打开图像编辑器等，按习惯调整' },
      { title: '（可选）配置 OCR 与上传', desc: 'ShareX 内置 OCR，可在「OCR」中选择识别语言；如需自动上传，请在「上传目标」中选择可信的图床并自备账号' },
    ],
    tips: [
      '只从 ShareX 官网（getsharex.com）或本站下载，官方通过 GitHub Releases 发布',
      '认准官方签名：Windows 安装包带官方数字签名，可右键「属性」→「数字签名」核对',
      '若提示缺少运行库，请从 Microsoft 官网获取 .NET 运行时，第三方「运行库合集」常夹带捆绑',
      '自动上传截图会把内容发送到第三方图床，涉及隐私的截图请关闭自动上传或使用自建目标',
      'ShareX 功能强大，快捷键较多，建议先熟悉常用快捷键再逐步启用高级任务',
    ],
  },

  // ===== SumatraPDF =====
  sumatrapdf: {
    installSteps: [
      { title: '确认安装包', desc: '包名为 SumatraPDF-3.6.1-64-install.exe，请确认来自 SumatraPDF 官网或本站' },
      { title: '运行安装程序', desc: '双击 SumatraPDF-3.6.1-64-install.exe；在安装界面可选择安装位置，以及是否「设为默认 PDF 阅读器」和「为所有用户安装」' },
      { title: '启动并检查版本', desc: '启动 SumatraPDF，打开左上角菜单 →「关于」，确认版本为 3.6.1' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '设为默认阅读器（可选）', desc: '若安装时未勾选，可在「选项」→「设为默认 PDF 阅读器」中启用，之后双击 PDF 即用 SumatraPDF 打开' },
      { title: '调整显示与主题', desc: '在「设置」→「选项」中启用「使用固定页面布局」「记住上次打开位置」；新版还提供浅色/深色主题' },
      { title: '熟悉常用快捷键', desc: 'Ctrl+O 打开文件，Ctrl+= / Ctrl+- 缩放，F11 全屏，F3 搜索，便于快速阅读' },
    ],
    tips: [
      '只从 SumatraPDF 官网（sumatrapdfreader.org）或本站下载，切勿使用第三方「汉化版」',
      '认准官方签名：安装程序带官方数字签名，可右键「属性」→「数字签名」核对',
      'SumatraPDF 胜在轻量快速，但不支持表单编辑等高级功能；需要编辑 PDF 时请使用其它可信工具',
      '打开来源不明的 PDF 时请保持警惕，恶意 PDF 可能利用阅读器漏洞，建议及时更新到最新版本',
      '便携版（portable）不写系统目录，适合放在 U 盘随身使用，可从官网获取',
    ],
  },

  // ===== Everything =====
  everything: {
    installSteps: [
      { title: '确认安装包', desc: '包名为 Everything-1.4.1.1032.x64-Setup.exe，请确认来自 voidtools 官网或本站' },
      { title: '运行安装程序', desc: '双击 Everything-1.4.1.1032.x64-Setup.exe；安装向导中可选择界面语言、安装类型，并可按需勾选「随系统启动」等选项' },
      { title: '（可选）安装为服务或启用 ETP/FTP', desc: '如需普通用户也能索引、或提供 HTTP/ETP 搜索，可在向导中勾选相应选项（涉及服务需管理员权限）' },
      { title: '启动并检查版本', desc: '启动 Everything，点击菜单「帮助」→「关于 Everything」，确认版本为 1.4.1.1032' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '等待首次建立索引', desc: '首次启动会自动扫描本机 NTFS 卷并建立索引，盘越大耗时越长；索引完成前搜索结果可能不完整' },
      { title: '添加需要索引的文件夹', desc: '在「工具」→「选项」→「文件夹」中添加 NTFS 之外的目录（如网络盘、FAT32 盘），或在「索引」中勾选要监控的本地卷' },
      { title: '设置排除规则', desc: '在「索引」→「排除列表」中排除缓存、临时目录等无关内容，可缩小索引体积、提升搜索速度' },
      { title: '配置全局快捷键', desc: '在「选项」→「快捷键」中设置一个全局热键（如 Ctrl+Alt+E），随时唤出搜索框' },
    ],
    tips: [
      '只从 Everything 官网（voidtools.com）或本站下载，切勿使用第三方「汉化增强版」',
      '认准官方签名：安装程序带 voidtools 数字签名，可右键「属性」→「数字签名」核对',
      'Everything 只索引文件名与路径，内容搜索需另用其它工具，请勿轻信「文件内容秒搜」的夸大宣传',
      '若启用 HTTP/ETP 服务，请设置访问密码并仅在内网使用，切勿直接暴露到公网',
      '迁移或重装系统前，可通过「工具」→「导出」保存设置与索引，重装后导入即可恢复',
    ],
  },

  // ===== Wireshark =====
  wireshark: {
    installSteps: [
      { title: '确认安装包', desc: 'Windows 包名为 Wireshark-4.6.9-x64.exe；macOS 为 Wireshark 4.6.9.dmg，请核对版本' },
      { title: 'Windows 安装并勾选 Npcap', desc: '双击 Wireshark-4.6.9-x64.exe，在组件选择步骤务必勾选「Install Npcap」，这是 Windows 上抓包所必需的驱动；USBPcap 按需勾选' },
      { title: 'macOS 安装', desc: '打开 Wireshark 4.6.9.dmg，将 Wireshark 拖入「应用程序」；首次启动会提示安装抓包权限组件（ChmodBPF），按提示输入密码完成' },
      { title: '启动并检查版本', desc: '启动 Wireshark，点击「帮助」→「关于 Wireshark」，确认版本为 4.6.9' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '授予抓包权限', desc: 'Windows 需安装 Npcap 并以管理员身份运行才能抓包；macOS/Linux 需要加入 BPF 权限组（安装时会创建 access_bpf 组），否则只能看到部分接口' },
      { title: '选择网卡开始抓包', desc: '在主界面接口列表双击要抓包的网卡（如 WLAN、以太网）即开始捕获；抓完点击红色方块停止' },
      { title: '使用显示过滤器', desc: '在顶部过滤栏输入表达式（如 http、tcp.port==443、ip.addr==1.2.3.4）缩小结果范围，便于分析' },
      { title: '保存与导出抓包', desc: '「文件」→「保存」把抓包存为 .pcapng；分析时可导出特定会话或按协议统计' },
    ],
    tips: [
      '只从 Wireshark 官网（wireshark.org）或本站下载，官方安装包本身免费，注意区分官网与假冒钓鱼站',
      '认准官方签名：Windows 安装包带 Wireshark Foundation 数字签名，可右键「属性」→「数字签名」核对',
      '抓包需管理员/BPF 权限，请仅在自己的设备与网络中进行；未经授权抓取他人流量可能违法',
      '抓包文件可能包含账号密码等敏感信息，分享前务必脱敏',
      'Npcap 为官方推荐抓包驱动，请从 Wireshark 安装程序内置来源获取，勿从第三方单独下载',
    ],
  },

  // ===== VirtualBox =====
  virtualbox: {
    installSteps: [
      { title: '确认安装包', desc: 'Windows 包名为 VirtualBox-7.2.20-175154-Win.exe；macOS 为 VirtualBox-7.2.20-175154-OSX.dmg；Linux 为 VirtualBox-7.2.20-175154-Linux_amd64.run，请核对版本' },
      { title: 'Windows 安装', desc: '双击 VirtualBox-7.2.20-175154-Win.exe，按向导完成安装；安装虚拟网卡驱动时网络会短暂断开，属正常现象' },
      { title: 'macOS 安装', desc: '打开 VirtualBox-7.2.20-175154-OSX.dmg 运行安装程序；若被系统拦截，请在「系统设置」→「隐私与安全性」中允许来自 Oracle 的扩展' },
      { title: 'Linux 安装', desc: '运行官方安装包并安装依赖模块', command: 'sudo sh VirtualBox-7.2.20-175154-Linux_amd64.run' },
      { title: '启动并检查版本', desc: '启动 VirtualBox，点击「帮助」→「关于 VirtualBox」，确认版本为 7.2.20' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '在 BIOS/UEFI 开启虚拟化', desc: '进入主板 BIOS/UEFI，开启 Intel VT-x 或 AMD-V（虚拟化技术），否则无法运行 64 位客户机' },
      { title: '处理 Hyper-V / WSL2 冲突', desc: 'Windows 上若启用了 Hyper-V、WSL2 或内核隔离，VirtualBox 可能降速或报错；请根据实际需要取舍，并在「控制面板」→「Windows 功能」中调整' },
      { title: '安装扩展包 Extension Pack', desc: '下载与 7.2.20 版本一致的 Oracle_VM_VirtualBox_Extension_Pack-7.2.20.vbox-extpack，通过「管理」→「扩展包管理器」安装，可启用 USB 2.0/3.0、RDP 远程显示与磁盘加密' },
      { title: '创建虚拟机', desc: '点击「新建」，填写名称、选择 ISO 镜像与内存/磁盘规格，然后按向导完成安装系统' },
    ],
    tips: [
      '只从 VirtualBox 官网（virtualbox.org）或本站下载，官方安装包由 download.virtualbox.org 分发',
      '认准官方哈希：官网下载页同时提供安装包与 SHA-256，扩展包也需与主程序版本完全一致',
      '扩展包 Extension Pack 必须与 VirtualBox 主程序版本号一致，否则无法安装',
      '安装虚拟网卡驱动会短暂断开网络，请避免在关键网络操作时安装',
      '虚拟机磁盘文件可能很大，建议放在空间充足的非系统盘，并定期备份重要虚拟机',
    ],
  },

  // ===== WinSCP =====
  winscp: {
    installSteps: [
      { title: '确认安装包', desc: '包名为 WinSCP-6.5.7-Setup.exe，请确认来自 WinSCP 官网或本站' },
      { title: 'Windows 安装', desc: '双击 WinSCP-6.5.7-Setup.exe，在安装类型中可选「典型安装」（集成右键菜单）或「便携式安装」（仅解压到目录，不写入系统）' },
      { title: '启动并检查版本', desc: '启动 WinSCP，点击「帮助」→「关于」，确认版本为 6.5.7' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '新建站点会话', desc: '在登录窗口选择「新建站点」，协议推荐「SFTP」（或 SCP），填写主机名/IP、端口（默认 22）、用户名' },
      { title: '选择认证方式', desc: '可使用密码登录，更安全的方式是「高级」→「SSH」→「验证」中导入私钥（.ppk）；WinSCP 可用内置工具把 OpenSSH 私钥转换为 .ppk 格式' },
      { title: '保存会话并登录', desc: '点击「保存」以便下次直接选择；首次连接会弹出主机密钥指纹，请与服务器管理员核对后再「接受」' },
      { title: '选择界面模式', desc: '登录后可在「选项」→「界面」中切换资源管理器式或双栏式界面，按习惯传输文件' },
    ],
    tips: [
      '只从 WinSCP 官网（winscp.net）或本站下载，切勿使用第三方「汉化版」',
      '认准官方签名：安装程序带 Martin Prikryl 数字签名，可右键「属性」→「数字签名」核对',
      '优先使用密钥认证并设置私钥口令，比密码更安全；私钥文件切勿外泄',
      '首次连接出现的服务器指纹要主动核对，指纹不符可能是中间人攻击',
      '保存的会话若含密码，请在「选项」中设置主密码加密保存，避免明文落盘',
    ],
  },

  // ===== PuTTY =====
  putty: {
    installSteps: [
      { title: '确认安装包', desc: '包名为 putty-64bit-0.85-installer.msi，请确认来自 PuTTY 官网或本站' },
      { title: 'Windows 安装', desc: '双击 putty-64bit-0.85-installer.msi，按向导完成安装；也可下载单文件绿色版直接使用' },
      { title: '直接运行 putty.exe', desc: '安装后可从开始菜单或安装目录直接运行 putty.exe；PuTTY 为免安装图形化 SSH 客户端，无需额外配置即可使用' },
      { title: '核对版本', desc: '在主界面「About」或配置窗口标题中确认版本为 0.85' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '填写会话信息', desc: '在「Session」页的 Host Name（或 IP）填入服务器地址，Port 默认 22，Connection type 选择「SSH」' },
      { title: '保存会话', desc: '在「Saved Sessions」输入名称并点击「Save」，下次可直接双击列表中的会话连接' },
      { title: '连接并核对主机密钥', desc: '点击「Open」，首次连接会显示服务器密钥指纹，请与管理员核对无误后再点击「Accept」' },
      { title: '按需配置字体与编码', desc: '在「Window」→「Translation」中选择 UTF-8 以正确显示中文，在「Appearance」中调整字体与字号' },
    ],
    tips: [
      '只从 PuTTY 官网（putty.org / the.earth.li/~sgtatham/putty）或本站下载，第三方站点存在被篡改的「汉化版」',
      '认准官方哈希：官方页面提供各版本安装包的校验值，也可核对 MSI 的数字签名',
      '首次连接务必核对主机密钥指纹，指纹不符说明可能遭遇中间人攻击，请立即中止',
      'PuTTY 本身不保存密码属正常设计；如需免密登录请改用密钥（配套工具 PuTTYgen），并妥善保管私钥',
      '使用密钥认证时建议设私钥口令；密钥文件不要放在共享或同步目录中',
    ],
  },
};

export default TUTORIALS;
