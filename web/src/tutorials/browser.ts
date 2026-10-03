import type { SoftwareTutorial } from './types';

const TUTORIALS: Record<string, SoftwareTutorial> = {
  // ===== Google Chrome =====
  'chrome-150.0.7871.124': {
    installSteps: [
      { title: '运行 MSI 安装包', desc: '双击下载的 googlechromestandaloneenterprise64.msi 启动安装' },
      { title: '点击下一步', desc: '按照安装向导提示点击「下一步」，默认即可，无需额外配置' },
      { title: '完成安装', desc: '点击「安装」开始，等待安装完成后 Chrome 会自动打开' },
      { title: '验证版本', desc: '在地址栏输入 chrome://version 回车，确认版本为 150.0.7871.124', command: 'chrome://version' },
    ],
    swapCommands: [],
    plugins: [
      { name: 'uBlock Origin', purpose: '高效广告与跟踪脚本拦截扩展，占用低、过滤规则强大', installCmd: '在 Chrome 应用商店搜索 uBlock Origin 并安装（https://chromewebstore.google.com/）' },
      { name: 'Tampermonkey', purpose: '用户脚本管理器，可为网页添加自定义脚本增强功能', installCmd: '在 Chrome 应用商店搜索 Tampermonkey 并安装' },
      { name: '沉浸式翻译', purpose: '对照式网页翻译扩展，支持主流翻译引擎', installCmd: '在 Chrome 应用商店搜索「沉浸式翻译」并安装' },
      { name: 'Bitwarden', purpose: '开源密码管理器，跨设备同步账号密码', installCmd: '在 Chrome 应用商店搜索 Bitwarden 并安装' },
    ],
    firstRun: [
      { title: '导入书签与密码', desc: '首次打开若提示，选择「从其他浏览器导入」，导入书签、密码与历史记录；也可在设置 → 导入书签和设置中手动导入' },
      { title: '登录 Google 账号', desc: '点击右上角头像登录 Google 账号，开启书签、密码、扩展的跨设备同步' },
      { title: '检查隐私与安全设置', desc: '进入设置 → 隐私和安全，建议开启「安全浏览（增强保护）」，按需调整第三方 Cookie 与广告设置' },
      { title: '设为默认浏览器', desc: '进入设置 → 默认浏览器，点击「设为默认」，以后点击网页链接自动用 Chrome 打开' },
    ],
    tips: [
      '只从 Chrome 官网（google.com/chrome）或本站下载安装包，避免第三方站点的捆绑版本',
      '保持自动更新开启（设置 → 关于 Chrome 会自动检查更新），及时修复安全漏洞',
      '安装扩展时优先选择官方应用商店，警惕要求过高权限的扩展',
      '典型 MSI 包名为 googlechromestandaloneenterprise64.msi，macOS/Linux 安装包与 Windows 版本号一致',
    ],
  },

  // ===== Mozilla Firefox =====
  'firefox-150.0.3': {
    installSteps: [
      { title: '运行安装程序', desc: '双击下载的 Firefox Setup 150.0.3.exe 启动安装' },
      { title: '选择安装类型', desc: '选择「标准安装」即可，点击「下一步」' },
      { title: '完成安装', desc: '点击「安装」开始，等待完成后 Firefox 会自动打开' },
      { title: '验证版本', desc: '在地址栏输入 about:support 回车，确认版本为 150.0.3', command: 'about:support' },
    ],
    swapCommands: [],
    plugins: [
      { name: 'uBlock Origin', purpose: '高效广告与跟踪脚本拦截扩展，性能友好', installCmd: '在 Firefox 附加组件商店搜索 uBlock Origin 并安装（https://addons.mozilla.org/）' },
      { name: 'Dark Reader', purpose: '为任意网站生成深色主题，保护夜间视力', installCmd: '在 Firefox 附加组件商店搜索 Dark Reader 并安装' },
      { name: 'Bitwarden', purpose: '开源密码管理器，跨设备同步账号密码', installCmd: '在 Firefox 附加组件商店搜索 Bitwarden 并安装' },
      { name: 'Multi-Account Containers', purpose: '官方容器扩展，隔离不同账号的 Cookie 与登录状态', installCmd: '在 Firefox 附加组件商店搜索 Multi-Account Containers 并安装' },
    ],
    firstRun: [
      { title: '导入书签与设置', desc: '首次启动如弹出导入向导，选择「从其他浏览器导入」迁移书签、密码与历史记录' },
      { title: '登录 Mozilla 账号', desc: '点击右上角账号图标登录 Mozilla 账号，开启书签、密码、标签页跨设备同步' },
      { title: '开启增强跟踪保护', desc: '进入设置 → 隐私与安全，将「增强跟踪保护」设为「严格」，并按需调整 Cookie 策略' },
      { title: '设为默认浏览器', desc: '进入设置 → 常规 → 启动，点击「设为默认浏览器」' },
    ],
    tips: [
      '只从 Firefox 官网（mozilla.org）或本站下载，Windows 安装包为「Firefox Setup 150.0.3.exe」',
      '保持自动更新开启（设置 → 常规 → Firefox 更新），及时修复安全问题',
      '扩展优先从官方附加组件商店安装，安装前留意其请求的权限',
      'macOS 安装包为「Firefox 150.0.3.dmg」，Linux 为「firefox-150.0.3.tar.xz」，与 Windows 版本一致',
    ],
  },

  // ===== Microsoft Edge =====
  'edge-120.0.2210.91': {
    installSteps: [
      { title: '运行在线安装器', desc: '双击下载的 Edge 安装程序。注意这是微软官方在线安装器（约 2 MB），并非完整离线包' },
      { title: '等待联网下载', desc: '安装器会联网下载 Edge 程序主体（约 170 MB），请保持网络畅通，勿中途关闭窗口' },
      { title: '自动完成安装', desc: '下载完成后自动安装，无需手动选择路径，等待进度条走完' },
      { title: '验证版本', desc: '在地址栏输入 edge://version 回车，确认版本为 120.0.2210.91', command: 'edge://version' },
    ],
    swapCommands: [],
    plugins: [
      { name: 'uBlock Origin', purpose: '高效广告与跟踪脚本拦截扩展', installCmd: '在 Edge 加载项商店搜索 uBlock Origin 并安装（https://microsoftedge.microsoft.com/addons/）' },
      { name: '沉浸式翻译', purpose: '对照式网页翻译扩展，支持多种翻译引擎', installCmd: '在 Edge 加载项商店搜索「沉浸式翻译」并安装' },
      { name: 'Bitwarden', purpose: '开源密码管理器，跨设备同步账号密码', installCmd: '在 Edge 加载项商店搜索 Bitwarden 并安装' },
    ],
    firstRun: [
      { title: '导入收藏夹与数据', desc: '首次启动选择「从其他浏览器导入」，迁移收藏夹、密码与历史记录' },
      { title: '登录微软账号', desc: '点击右上角头像登录 Microsoft 账号，开启收藏夹、密码、设置的跨设备同步' },
      { title: '调整隐私与搜索设置', desc: '进入设置 → 隐私、搜索和服务，按需关闭个性化广告、选择默认搜索引擎' },
      { title: '设为默认浏览器', desc: '进入设置 → 默认浏览器，点击「设为默认值」' },
    ],
    tips: [
      'Edge 官方安装器为在线引导器，只从微软官网（microsoft.com/edge）或本站下载购买链接',
      '安装过程需要联网，若网络不稳定可稍后重试，避免使用来源不明的「离线完整版」',
      '保持自动更新开启，Edge 会随系统或后台自动更新以修复漏洞',
      '本目录仅提供 Windows 平台安装包，macOS/Linux 请前往微软官网获取',
    ],
  },

  // ===== Opera =====
  'opera-106.0.4998.19': {
    installSteps: [
      { title: '运行安装程序', desc: '双击下载的 Opera_106.0.4998.19_Setup_x64.exe 启动安装' },
      { title: '选择安装选项', desc: '在安装界面点击「选项」可取消附带项，按需勾选创建桌面快捷方式' },
      { title: '开始安装', desc: '点击「安装」按钮，等待安装进度完成' },
      { title: '验证版本', desc: '在地址栏输入 opera://about 回车，确认版本为 106.0.4998.19', command: 'opera://about' },
    ],
    swapCommands: [],
    plugins: [
      { name: 'uBlock Origin', purpose: '广告与跟踪脚本拦截扩展（Opera 亦内置广告拦截，可按需二选一）', installCmd: '打开 opera://extensions，在 Chrome 网上应用店搜索 uBlock Origin 并安装' },
      { name: '沉浸式翻译', purpose: '对照式网页翻译扩展，支持多种翻译引擎', installCmd: '打开 opera://extensions，搜索「沉浸式翻译」并安装' },
      { name: 'Bitwarden', purpose: '开源密码管理器，跨设备同步账号密码', installCmd: '打开 opera://extensions，搜索 Bitwarden 并安装' },
    ],
    firstRun: [
      { title: '导入书签与数据', desc: '首次启动选择「从其他浏览器导入」，迁移书签、密码与历史记录' },
      { title: '登录 Opera 账号', desc: '点击左侧边栏账号图标登录 Opera 账号，开启书签、标签页同步' },
      { title: '启用内置功能', desc: '在设置中按需开启「内置 VPN」「广告拦截」与「跟踪防护」' },
      { title: '设为默认浏览器', desc: '进入设置 → 浏览器，找到默认浏览器选项并设为 Opera' },
    ],
    tips: [
      '只从 Opera 官网（opera.com）或本站下载，Windows 包名为「Opera_106.0.4998.19_Setup_x64.exe」',
      '安装时留意可选组件，取消不需要的附带推广内容',
      '保持自动更新开启，及时获取安全补丁',
      'macOS 安装包为「Opera_106.0.4998.19_Setup.dmg」，Linux 为「opera-stable_106.0.4998.19_amd64.deb」',
    ],
  },

  // ===== Brave =====
  'brave-1.61.101': {
    installSteps: [
      { title: '运行安装程序', desc: '双击下载的 BraveBrowserStandaloneSilentSetup.exe，这是静默安装包，双击后自动安装' },
      { title: '等待静默安装', desc: '安装过程无向导界面，等待约 10-30 秒自动完成' },
      { title: '启动 Brave', desc: '安装完成后从开始菜单或桌面快捷方式启动 Brave 浏览器' },
      { title: '验证版本', desc: '在地址栏输入 brave://version 回车，确认版本为 1.61.101', command: 'brave://version' },
    ],
    swapCommands: [],
    plugins: [
      { name: 'Brave Shields', purpose: 'Brave 内置的广告与跟踪防护（无需额外安装，通过地址栏盾牌图标开启）', installCmd: '点击地址栏右侧盾牌图标启用 Brave Shields' },
      { name: 'uBlock Origin', purpose: '补充广告过滤扩展，规则更细粒度', installCmd: '在 Chrome 网上应用店搜索 uBlock Origin 并安装' },
      { name: 'Bitwarden', purpose: '开源密码管理器，跨设备同步账号密码', installCmd: '在 Chrome 网上应用店搜索 Bitwarden 并安装' },
    ],
    firstRun: [
      { title: '导入书签与数据', desc: '首次启动选择「从其他浏览器导入」，迁移书签、密码与历史记录' },
      { title: '配置 Brave Shields', desc: '点击地址栏盾牌图标，设置默认防护级别，可按网站单独放行' },
      { title: '隐私设置', desc: '进入设置 → 隐私和安全，按需关闭隐私统计报告、调整广告与跟踪防护' },
      { title: '设为默认浏览器', desc: '进入设置 → 开始使用，点击「将 Brave 设为默认浏览器」' },
    ],
    tips: [
      '只从 Brave 官网（brave.com）或本站下载，Windows 包名为「BraveBrowserStandaloneSilentSetup.exe」',
      '该安装包为静默安装，双击后无界面属正常现象，请耐心等待完成',
      '保持自动更新开启（brave://settings/help 会检查更新），及时修复安全漏洞',
      'macOS 安装包为「Brave-Browser-universal.dmg」，Linux 为「brave-browser_1.61.101_amd64.deb」',
    ],
  },
};

export default TUTORIALS;
