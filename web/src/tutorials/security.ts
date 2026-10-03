import type { SoftwareTutorial } from './types';

const TUTORIALS: Record<string, SoftwareTutorial> = {
  // ===== Tor Browser =====
  'tor-browser': {
    installSteps: [
      { title: '确认安装包来源', desc: 'Windows 便携版包名为 tor-browser-windows-x86_64-portable-15.0.24.exe，请确认来自 Tor 官网（torproject.org）或本站，切勿使用来源不明的「加速版/汉化版」' },
      { title: 'Windows 解压便携版', desc: '双击 tor-browser-windows-x86_64-portable-15.0.24.exe，选择一个目录（如桌面）进行自解压，Tor Browser 不会写入系统目录' },
      { title: 'macOS 与 Linux 安装', desc: 'macOS 打开 tor-browser-macos-15.0.24.dmg 拖入「应用程序」；Linux 解压 tor-browser-linux-x86_64-15.0.24.tar.xz 后运行其中的 start-tor-browser.desktop' },
      { title: '启动并检查版本', desc: '启动 Tor Browser，点击右上角菜单 →「关于 Tor Browser」，确认版本为 15.0.24' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '连接 Tor 网络', desc: '首次启动点击「连接」，多数网络可直接连上；连接期间请不要关闭窗口' },
      { title: '网络受限时使用网桥', desc: '若无法连接，点击「配置连接」→「选择内置网桥」，或向官方申请 obfs4/meek 网桥地址后填入' },
      { title: '调整安全级别', desc: '点击地址栏左侧盾牌图标，按需把「安全级别」提升为「更安全」或「最安全」，会相应禁用部分脚本功能' },
      { title: '验证匿名性', desc: '访问 check.torproject.org，页面出现「Congratulations」即表示流量已经过 Tor 网络' },
    ],
    tips: [
      '只从 Tor 官网（torproject.org）或本站下载；官网是唯一官方发布渠道，第三方站点常见捆绑或篡改版本',
      '认准官方签名：官网提供安装包的 GPG 签名（.asc）与哈希值，安装前可校验，确保文件未被篡改',
      'Tor Browser 无账号密码，但请勿通过明文渠道分享网桥地址等敏感信息，也不要保存真实身份相关文件',
      '切勿使用「去广告版/加速版」等改建版 Tor，此类改包极可能破坏匿名性甚至植入后门',
      '浏览时避免登录真实身份账号、上传个人文件，以免去匿名化',
    ],
  },

  // ===== KeePassXC =====
  keepassxc: {
    installSteps: [
      { title: '确认安装包', desc: 'Windows 包名为 KeePassXC-2.7.12-Win64.msi；macOS 为 KeePassXC-2.7.12-x86_64.dmg；Linux 为 KeePassXC-2.7.12-x86_64.AppImage，请核对文件名与版本' },
      { title: '运行安装程序', desc: 'Windows 双击 KeePassXC-2.7.12-Win64.msi 按向导安装；macOS 打开 dmg 后拖入「应用程序」' },
      { title: 'Linux 安装', desc: '为 KeePassXC-2.7.12-x86_64.AppImage 添加可执行权限后直接运行', command: 'chmod +x KeePassXC-2.7.12-x86_64.AppImage && ./KeePassXC-2.7.12-x86_64.AppImage' },
      { title: '启动并检查版本', desc: '启动 KeePassXC，点击「帮助」→「关于」，确认版本为 2.7.12' },
    ],
    swapCommands: [],
    plugins: [
      { name: 'KeePassXC-Browser', purpose: '官方浏览器扩展，与本地 KeePassXC 联动实现网页账号自动填充', installCmd: '在 Chrome/Edge/Firefox 扩展商店搜索 KeePassXC-Browser 并安装（https://keepassxc.org/download/#browser）' },
    ],
    firstRun: [
      { title: '创建数据库', desc: '点击「数据库」→「新建数据库」，选择本地保存位置并命名，数据库文件扩展名为 .kdbx' },
      { title: '设置强主密码', desc: '主密码是打开数据库的唯一凭证，建议使用 4 个以上无关联单词组成的长口令；务必记住，官方无法找回' },
      { title: '添加密钥文件（可选）', desc: '可勾选「添加密钥文件」作为第二因子；密钥文件需单独离线备份，丢失同样无法打开数据库' },
      { title: '启用浏览器集成', desc: '进入「工具」→「设置」→「浏览器集成」勾选启用，然后用 KeePassXC-Browser 扩展与本机客户端配对连接' },
      { title: '立即备份数据库', desc: '把 .kdbx 文件复制到离线介质（U 盘/移动硬盘），并定期更新备份' },
    ],
    tips: [
      '只从 KeePassXC 官网（keepassxc.org）或本站下载，官方 GitHub Releases 为发布渠道，第三方站点可能夹带捆绑',
      '认准官方签名：官方发布附带 .sig 签名与 SHA-256 校验值，安装前务必核对',
      '主密码丢失无法恢复，请设置足够长的强主密码，并把密码与数据库分开保存',
      '.kdbx 数据库请离线多处备份，定期测试能否用主密码正常打开',
      '不要把主密码写在数据库文件旁边或同一云盘目录中；浏览器扩展仅在本地通信，任何网页索要主密码都是骗局',
    ],
  },

  // ===== VeraCrypt =====
  veracrypt: {
    installSteps: [
      { title: '确认安装包', desc: 'Windows 包名为 VeraCrypt_Setup_x64_1.26.29.msi；macOS 为 VeraCrypt_1.26.29.dmg；Linux 为 veracrypt-1.26.29-Ubuntu-24.04-amd64.deb' },
      { title: 'Windows / macOS 安装', desc: 'Windows 双击 VeraCrypt_Setup_x64_1.26.29.msi 按向导安装；macOS 打开 VeraCrypt_1.26.29.dmg 后运行安装程序' },
      { title: 'Linux 安装 deb 包', desc: '使用 dpkg 安装官方 deb 包', command: 'sudo dpkg -i veracrypt-1.26.29-Ubuntu-24.04-amd64.deb' },
      { title: '启动并检查版本', desc: '启动 VeraCrypt，点击「帮助」→「关于」，确认版本为 1.26.29' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '创建加密卷', desc: '点击「创建加密卷」，选择「创建文件型加密卷」或「加密非系统分区/整个磁盘」，按向导下一步' },
      { title: '选择加密算法', desc: '默认使用 AES + SHA-512 已足够安全；如无特殊合规要求，直接采用默认即可' },
      { title: '设置卷大小与存放位置', desc: '指定加密卷文件保存路径与容量，建议放在可信的本地磁盘或加密后的云盘目录' },
      { title: '设置强密码', desc: '卷密码是唯一入口，建议使用长口令；也可添加密钥文件（Keyfile）。密码丢失将无法恢复数据' },
      { title: '格式化加密卷', desc: '向导会使用随机数据做完整格式化，耗时取决于卷大小，请耐心等待并保持供电' },
      { title: '备份加密卷头', desc: '安装完成后进入「工具」→「备份加密卷头」，把卷头备份文件离线保存，卷头损坏时可用其恢复' },
    ],
    tips: [
      '只从 VeraCrypt 官网（veracrypt.fr）或本站下载，官方 GitHub Releases 为发布渠道；「汉化版/破解版」风险极高，切勿使用',
      '认准官方签名：官方提供公钥与 .sig 签名及 SHA-256，安装前务必核对文件完整性',
      '卷密码丢失无法恢复，请设置强密码并离线记录；建议同时设置密钥文件并单独备份',
      '务必备份加密卷头并离线保存，这是卷头损坏时唯一的恢复途径',
      '卸载、重装或系统更新前，先卸载所有已挂载的加密卷，避免数据损坏',
    ],
  },

  // ===== Cryptomator =====
  cryptomator: {
    installSteps: [
      { title: '确认安装包', desc: 'Windows 包名为 Cryptomator-1.19.3-x64.msi；macOS 为 Cryptomator-1.19.3-arm64.dmg；Linux 为 cryptomator-1.19.3-x86_64.AppImage' },
      { title: 'Windows / macOS 安装', desc: 'Windows 双击 Cryptomator-1.19.3-x64.msi 完成安装；macOS 打开 Cryptomator-1.19.3-arm64.dmg 拖入「应用程序」' },
      { title: 'Linux 运行 AppImage', desc: '为 Cryptomator-1.19.3-x86_64.AppImage 添加可执行权限后运行（需系统已安装 FUSE）', command: 'chmod +x cryptomator-1.19.3-x86_64.AppImage && ./cryptomator-1.19.3-x86_64.AppImage' },
      { title: '启动并检查版本', desc: '启动 Cryptomator，在「关于」中确认版本为 1.19.3' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '创建保险库', desc: '点击「添加保险库」→「创建新的保险库」，为保险库命名并选择存放位置（建议放在云盘同步目录内）' },
      { title: '设置强密码', desc: '保险库密码是解密的唯一凭证，务必设置强口令并离线记录；忘记密码将无法恢复数据' },
      { title: '启用恢复密钥（可选）', desc: '在创建向导中可下载「恢复密钥」文件，请复制到离线介质妥善保存' },
      { title: '解锁并挂载', desc: '输入密码后点击「解锁」，Cryptomator 会挂载一个虚拟盘符，通过该盘读写的文件会自动加解密' },
      { title: '测试同步', desc: '向虚拟盘写入一个文件，确认云盘能把加密后的密文正常同步，而明文只存在于本机' },
    ],
    tips: [
      '只从 Cryptomator 官网（cryptomator.org）或本站下载，官方 GitHub Releases 为发布渠道',
      '认准官方签名：官方发布附带 .asc 签名与 SHA-256 校验值，安装前核对',
      '保险库密码与恢复密钥是唯一入口，丢失几乎无法恢复，请离线多处备份',
      '只在挂载的虚拟盘内读写文件；不要直接在密文目录中改动文件，以免破坏加密数据',
      '云盘里只保存密文，请把密码记录单独保管，避免「云盘还在、密码忘了」的窘境',
    ],
  },

  // ===== Signal Desktop =====
  'signal-desktop': {
    installSteps: [
      { title: '确认安装包', desc: 'Windows 包名为 signal-desktop-win-8.29.0.exe；macOS 为 signal-desktop-mac-universal-8.29.0.dmg；Linux 为 signal-desktop_8.29.0_amd64.deb' },
      { title: '运行安装程序', desc: 'Windows 双击 signal-desktop-win-8.29.0.exe 按提示安装；macOS 打开 signal-desktop-mac-universal-8.29.0.dmg 拖入「应用程序」' },
      { title: 'Linux 安装 deb 包', desc: '使用 dpkg 安装官方 deb 包', command: 'sudo dpkg -i signal-desktop_8.29.0_amd64.deb' },
      { title: '启动并检查版本', desc: '启动 Signal Desktop，进入「设置」→「关于」，确认版本为 8.29.0' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '用手机扫描二维码', desc: '打开手机 Signal，「设置」→「已链接的设备」→「链接新设备」，扫描桌面端显示的二维码' },
      { title: '等待同步完成', desc: '手机上确认后，桌面端会开始同步最近聊天记录，请保持联网直到同步结束' },
      { title: '设置通知与开机自启', desc: '在桌面端「设置」中按需开启通知、开机自动启动，避免错过消息' },
      { title: '保管好注册锁 PIN', desc: '若手机端启用了「注册锁 PIN」，请离线记录保存；重装或更换手机时需要它来恢复账号' },
    ],
    tips: [
      '只从 Signal 官网（signal.org）或本站下载，安装包由官方 updates.signal.org 分发',
      '认准官方签名：Windows 安装包带数字签名，可右键「属性」→「数字签名」核对签发者为 Signal Messenger',
      '桌面端是「已链接设备」，聊天记录以手机为主；请保管好手机，可在手机上随时解除桌面端链接',
      '若启用了注册锁 PIN，请离线妥善保存，换机或重装时需要；请勿向任何人透露',
      '不要在第三方站点下载所谓「破解版」Signal，其端到端加密可能已被破坏',
    ],
  },

  // ===== Element Desktop =====
  'element-desktop': {
    installSteps: [
      { title: '确认安装包', desc: 'Windows 包名为 Element Setup 1.12.30.exe；macOS 为 Element-1.12.30-universal.dmg；本目录仅收录 Windows 与 macOS 版本' },
      { title: 'Windows 安装', desc: '双击 Element Setup 1.12.30.exe，按安装向导提示完成安装' },
      { title: 'macOS 安装', desc: '打开 Element-1.12.30-universal.dmg，将 Element 拖入「应用程序」后启动' },
      { title: '启动并检查版本', desc: '启动 Element，进入「设置」→「帮助与关于」，确认版本为 1.12.30' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '登录或注册账号', desc: '选择 matrix.org 公共服务器注册，或填入自建服务器的 homeserver 地址后登录' },
      { title: '启用安全备份并保存恢复密钥', desc: '进入「设置」→「安全」，启用「安全备份」，抄写或下载「恢复密钥（Recovery Key）」并离线保存' },
      { title: '设置备份口令', desc: '为安全备份设置一个强口令，口令与恢复密钥都需妥善保管，二者是找回加密历史的唯一途径' },
      { title: '验证本设备', desc: '通过已有设备或恢复密钥验证本设备为可信设备，才能解密并查看历史消息' },
      { title: '确认房间加密', desc: '在需要保密的房间中进入「房间设置」→「安全」，确认已开启端到端加密' },
    ],
    tips: [
      '只从 Element 官网（element.io）或本站下载，官方安装包由 packages.element.io 分发',
      '认准官方签名：官方发布的安装包带签名，请核对来源，避免使用第三方二次打包文件',
      '恢复密钥与备份口令是还原加密聊天记录的唯一凭证，务必离线多处备份',
      '自建服务器用户请向管理员确认正确的 homeserver 地址，不要在来历不明的服务器上注册账号',
      '任何人以任何理由索要你的恢复密钥都是骗局，请勿提供',
    ],
  },

  // ===== Thunderbird =====
  thunderbird: {
    installSteps: [
      { title: '获取官方安装程序', desc: 'Windows/macOS/Linux 安装包由 Mozilla 官方 download.mozilla.org 提供（product=thunderbird-157.0.1），请从官网或本站下载' },
      { title: '运行安装程序', desc: '双击下载的 Thunderbird 安装程序，按向导提示完成安装' },
      { title: '启动 Thunderbird', desc: '安装完成后启动 Thunderbird，首次运行会进入账号配置向导' },
      { title: '检查版本', desc: '点击右上角菜单 →「帮助」→「关于 Thunderbird」，确认版本为 157.0.1' },
    ],
    swapCommands: [],
    plugins: [
      { name: 'Provider for Google Calendar', purpose: '让 Thunderbird 日历与 Google 日历双向同步', installCmd: '在 Thunderbird「工具」→「附加组件」中搜索 Provider for Google Calendar 并安装（https://addons.thunderbird.net/）' },
      { name: 'CardBook', purpose: '增强通讯录，支持通过 CardDAV 同步多个地址簿', installCmd: '在「附加组件」中搜索 CardBook 并安装' },
    ],
    firstRun: [
      { title: '添加邮箱账号', desc: '首次启动输入姓名、邮箱地址与密码，Thunderbird 会自动探测 IMAP/SMTP 服务器配置' },
      { title: '手动配置（如需要）', desc: '若自动探测失败，按邮箱服务商提供的 IMAP/POP3、SMTP 服务器地址、端口与加密方式手动填写' },
      { title: '使用授权码登录', desc: 'Gmail、QQ 邮箱等服务需先在网页端生成「应用专用密码/授权码」，不要直接填写账号登录密码' },
      { title: '设置 OpenPGP 加密（可选）', desc: '在「账号设置」→「端到端加密」中生成或导入 OpenPGP 密钥，即可收发加密邮件' },
      { title: '设置签名与默认账号', desc: '在「账号设置」中填写邮件签名，并把常用账号设为默认发件账号' },
    ],
    tips: [
      '只从 Thunderbird 官网（thunderbird.net）或本站下载，安装包由 Mozilla 官方分发',
      '认准官方签名：Windows 安装程序带 Mozilla 数字签名，可核验来源',
      '邮箱建议使用「应用专用密码/授权码」而非账号主密码，并妥善保管这些凭据',
      'OpenPGP 私钥是解密邮件的唯一凭证，请离线备份私钥与恢复码',
      '定期备份配置文件（Windows 位于 %APPDATA%\\Thunderbird），避免重装后邮件与账号丢失',
    ],
  },
};

export default TUTORIALS;
