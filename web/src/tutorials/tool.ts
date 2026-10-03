/**
 * 工具类软件专题教程
 *
 * 覆盖 id：chromedriver-154.0.8037.92、git-2.54.0、docker-desktop-4.67.0、postman-12.18.5、
 * 7zip-26.02、dbeaver-23.3.0、redis-insight-2.56.0、gradle-8.5、maven-3.9.6、yt-dlp-2026.08.19、
 * ripgrep-15.2.0、cmake-4.4.4、pandoc-3.12、ninja-1.13.2、protoc-36.2、frp-0.71.0
 * 安装包文件名与 workers/src/data/catalog.json 的 platformUrls 保持一致。
 * 换源仅使用「华为云 mirrors.huaweicloud.com」与「南京大学 mirror.nju.edu.cn」。
 */
import type { SoftwareTutorial } from './types';

const TUTORIALS: Record<string, SoftwareTutorial> = {
  // ============================== ChromeDriver ==============================
  'chromedriver-154.0.8037.92': {
    installSteps: [
      {
        title: '下载对应系统的压缩包',
        desc:
          'Windows 下载 chromedriver-win64.zip；macOS 下载 chromedriver-mac-x64.zip；' +
          'Linux 下载 chromedriver-linux64.zip。三个平台都是 zip 包，无需安装。',
      },
      {
        title: '解压，得到 chromedriver 可执行文件',
        desc:
          'Windows 解压后是 chromedriver.exe；macOS / Linux 解压后是名为 chromedriver 的可执行文件。',
        command:
          'Windows: Expand-Archive chromedriver-win64.zip -DestinationPath .\n' +
          'Linux/macOS: unzip chromedriver-linux64.zip',
      },
      {
        title: '把 chromedriver 加入 PATH',
        desc:
          'Windows：新建一个固定文件夹（如 C:\\tools\\chromedriver），把 chromedriver.exe 放进去，' +
          '再把这个文件夹加入「系统环境变量 → Path」，最后重新打开终端；' +
          'macOS / Linux：把可执行文件移动到 /usr/local/bin。',
        command: 'sudo mv chromedriver-linux64/chromedriver /usr/local/bin/chromedriver',
      },
      {
        title: '验证安装',
        desc: '重新打开终端，运行下面命令，能打印出版本号即安装成功。',
        command: 'chromedriver --version',
      },
    ],
    swapCommands: [],
    plugins: [
      {
        name: 'Selenium（Python）',
        purpose: '最常用的浏览器自动化库，通过 WebDriver 协议控制 Chrome。',
        installCmd: 'pip install selenium',
      },
      {
        name: 'WebdriverIO（Node.js）',
        purpose: 'Node.js 生态的浏览器与移动端自动化测试框架，内置对 ChromeDriver 的调用。',
        installCmd: 'npm install webdriverio',
      },
      {
        name: 'Selenium（Java）',
        purpose: 'Java 版 Selenium 客户端，配合 ChromeDriver 驱动 Chrome 做 UI 测试。',
        installCmd:
          '<dependency>\n' +
          '  <groupId>org.seleniumhq.selenium</groupId>\n' +
          '  <artifactId>selenium-java</artifactId>\n' +
          '  <version>4.25.0</version>\n' +
          '</dependency>',
      },
    ],
    firstRun: [
      {
        title: '核对 Chrome 主版本',
        desc:
          'ChromeDriver 的版本号 154.0.8037.92 中的主版本（154）必须与本机 Chrome 主版本一致，' +
          '否则启动时会报 "session not created"。先确认本机 Chrome 主版本。',
        command: 'chrome --version',
      },
      {
        title: '确认驱动版本',
        desc: '运行下面命令，输出中的 154.0.8037.92 即当前驱动版本。',
        command: 'chromedriver --version',
      },
    ],
    tips: [
      '版本必须匹配：本机 Chrome 升级后，需同步下载对应主版本的 ChromeDriver。',
      'Selenium 4.6 及以上内置 Selenium Manager，可在驱动缺失时自动下载匹配版本，但仍建议手动放置驱动到 PATH。',
      '调试默认端口为 9515，可用 chromedriver --port=9515 手动指定。',
      '无头运行：在 Selenium 中加 --headless=new 启动参数即可。',
    ],
  },

  // ============================== Git ==============================
  'git-2.54.0': {
    installSteps: [
      {
        title: '运行安装程序',
        desc: '双击 Git-2.54.0-64-bit.exe 启动安装向导。',
      },
      {
        title: '选择组件',
        desc: '默认组件即可，点击 Next 继续。',
      },
      {
        title: '选择默认编辑器',
        desc: '建议选择 VS Code 作为 Git 的默认编辑器。',
      },
      {
        title: '配置 PATH',
        desc: '选择「Git from the command line and also from 3rd-party software」（推荐），方便在终端直接使用 git。',
      },
      {
        title: '完成安装',
        desc: '点击 Install 开始安装，等待完成后点击 Finish。',
      },
      {
        title: '验证安装',
        desc: '打开命令行执行以下命令，能打印版本号即安装成功。',
        command: 'git --version',
      },
    ],
    swapCommands: [
      {
        title: 'Git 加速设置',
        command:
          'git config --global http.proxy socks5://127.0.0.1:1080\n' +
          'git config --global https.proxy socks5://127.0.0.1:1080',
        desc: '设置 Git 走本地代理（需先启动代理软件，端口按实际修改）。',
      },
      {
        title: '取消代理',
        command:
          'git config --global --unset http.proxy\n' +
          'git config --global --unset https.proxy',
        desc: '取消 Git 代理配置。',
      },
      {
        title: '配置用户信息',
        command:
          'git config --global user.name "你的名字"\n' +
          'git config --global user.email "你的邮箱"',
        desc: '设置 Git 提交时使用的用户名和邮箱。',
      },
    ],
    firstRun: [
      {
        title: '配置用户信息',
        desc: '安装后第一次使用前，先配置全局用户名与邮箱，否则无法提交。',
        command:
          'git config --global user.name "你的名字"\n' +
          'git config --global user.email "你的邮箱"',
      },
      {
        title: '设置默认分支名',
        desc: '把新建仓库的默认分支设为 main（与 GitHub 等平台一致）。',
        command: 'git config --global init.defaultBranch main',
      },
      {
        title: 'Windows 换行符设置',
        desc:
          'Windows 用户建议把 core.autocrlf 设为 true，避免跨平台协作时出现换行符差异；' +
          '若项目已统一使用 LF，可设为 input。',
        command: 'git config --global core.autocrlf true',
        // 仅 Windows 需要
      },
    ],
    tips: [
      '查看当前配置：git config --list --show-origin。',
      '克隆加速除了代理，也可用 git clone --depth 1 做浅克隆，只拉取最新一次提交。',
      'Git Bash 随安装包提供，可在开始菜单搜索「Git Bash」打开类 Linux 终端。',
      '撤销代理后若发现仍走代理，检查系统环境变量 HTTP_PROXY / HTTPS_PROXY。',
    ],
  },

  // ============================== Docker Desktop ==============================
  'docker-desktop-4.67.0': {
    installSteps: [
      {
        title: '运行安装程序',
        desc: '双击 Docker Desktop Installer.exe 启动安装。',
      },
      {
        title: '接受协议',
        desc: '勾选接受许可协议，点击 OK。',
      },
      {
        title: '选择配置',
        desc: '建议勾选「Use WSL 2 instead of Hyper-V」（推荐），获得更好的性能。',
      },
      {
        title: '等待安装',
        desc: '安装过程约 2-5 分钟，完成后点击 Close。',
      },
      {
        title: '重启电脑',
        desc: '安装完成后需要重启电脑以使 Docker 生效。',
      },
      {
        title: '验证安装',
        desc: '重启后启动 Docker Desktop，执行以下命令确认。',
        command: 'docker --version && docker run hello-world',
      },
    ],
    swapCommands: [
      {
        title: 'Docker 镜像换源',
        command:
          '{\n' +
          '  "registry-mirrors": [\n' +
          '    "https://mirror.nju.edu.cn",\n' +
          '    "https://mirrors.huaweicloud.com"\n' +
          '  ]\n' +
          '}',
        desc: '编辑 Docker Desktop 设置 → Docker Engine，添加 registry-mirrors 配置。',
      },
      {
        title: '重启 Docker 生效',
        command: '重启 Docker Desktop',
        desc: '修改配置后需重启 Docker Desktop 使镜像源生效。',
      },
    ],
    firstRun: [
      {
        title: '启动并接受协议',
        desc: '首次启动 Docker Desktop 会弹出服务条款，接受后进入主界面；可跳过登录直接使用。',
      },
      {
        title: '确认 WSL 2 后端',
        desc:
          '设置 → General 中确认已启用「Use the WSL 2 based engine」；若使用 WSL 发行版，' +
          '可在 Resources → WSL Integration 中勾选需要集成的发行版。',
      },
      {
        title: '验证运行',
        desc: '运行 hello-world 镜像，输出 "Hello from Docker!" 即说明引擎工作正常。',
        command: 'docker run hello-world',
      },
    ],
    tips: [
      'Docker Desktop 对个人、教育和小型企业免费，大型企业商用需购买订阅。',
      '拉取镜像慢时，优先在 Docker Engine 配置 registry-mirrors，而不是反复重试。',
      'docker system prune -a 可清理无用镜像与缓存释放磁盘空间，执行前请确认不再需要。',
      'Windows 家庭版必须使用 WSL 2 后端；安装 WSL 2 可执行 wsl --install。',
    ],
  },

  // ============================== Postman ==============================
  'postman-12.18.5': {
    installSteps: [
      {
        title: '运行安装程序',
        desc: '双击下载的 Postman 安装包，自动安装到 %LOCALAPPDATA%\\Postman。',
      },
      {
        title: '登录或注册',
        desc: '首次启动可选择登录 Postman 账号，或跳过使用离线模式。',
      },
      {
        title: '创建工作区',
        desc: '点击「New Workspace」创建你的第一个 API 测试工作区。',
      },
      {
        title: '开始使用',
        desc: '点击「+」新建请求，输入 API URL 即可开始测试。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '创建集合',
        desc: '在左侧「Collections」中新建集合，把同一项目的多个请求归类到一起，方便管理。',
      },
      {
        title: '配置环境变量',
        desc:
          '在「Environments」中新建环境，把 base_url、token 等抽成变量，' +
          '请求里用 {{变量名}} 引用，切换环境时无需逐个改地址。',
      },
      {
        title: '导入 cURL（可选）',
        desc: '点击 Import → Raw text，粘贴浏览器里复制到的 cURL 命令，可一键还原成请求。',
      },
    ],
    tips: [
      '离线模式（Lightweight API Client）无需登录即可发请求，但无法使用团队协作与云同步。',
      '把常用鉴权信息放到环境变量中并设为 secret，避免直接写在请求里泄露。',
      '集合可通过 Export 导出为 JSON 文件，便于分享或纳入版本管理。',
      'Postman Agent 用于在浏览器版中发起需要本机网络的请求，按需安装。',
    ],
  },

  // ============================== 7-Zip ==============================
  '7zip-26.02': {
    installSteps: [
      {
        title: '运行安装程序',
        desc: '双击 7z2602-x64.exe 启动安装。',
      },
      {
        title: '选择安装路径',
        desc: '默认安装在 C:\\Program Files\\7-Zip，点击 Install。',
      },
      {
        title: '完成安装',
        desc: '等待几秒安装完成，点击 Finish。',
      },
      {
        title: '验证安装',
        desc: '右键任意文件可见 7-Zip 菜单选项即安装成功。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '关联常用压缩格式',
        desc:
          '若某些格式没有右键菜单，打开「7-Zip File Manager」→ 工具 → 选项 → 系统，' +
          '勾选需要关联的扩展名（7z、zip、rar 等）。',
      },
      {
        title: '启用右键菜单',
        desc:
          '安装时默认已集成右键菜单；若缺失，可在「工具 → 选项 → 7-Zip」中勾选' +
          '「整合到资源管理器右键菜单」。',
      },
    ],
    tips: [
      '7-Zip 支持 7z、ZIP、RAR、TAR、GZ、ISO 等大量格式，也是 .7z 格式的官方实现。',
      '命令行版本为 7z.exe（另有 7za.exe），可用于脚本批量压缩解压。',
      'Windows 版此安装包为 x64 版本，适配绝大多数现代电脑。',
      '压缩比优先时选 .7z + LZMA2；需要跨平台兼容时选 .zip。',
    ],
  },

  // ============================== DBeaver ==============================
  'dbeaver-23.3.0': {
    installSteps: [
      {
        title: '下载对应系统的安装包',
        desc:
          'Windows 下载 dbeaver-ce-23.3.0-x86_64-setup.exe；macOS 下载 dbeaver-ce-23.3.0-macos.dmg；' +
          'Linux 下载 dbeaver-ce-23.3.0-linux.gtk.x86_64.tar.gz。',
      },
      {
        title: '安装 / 解压',
        desc:
          'Windows 双击 setup 按向导安装；macOS 打开 dmg 把 DBeaver 拖入「应用程序」；' +
          'Linux 解压 tar.gz 后运行其中的 dbeaver 可执行文件。',
        command: 'tar -xzf dbeaver-ce-23.3.0-linux.gtk.x86_64.tar.gz',
      },
      {
        title: '启动 DBeaver',
        desc: '首次启动会初始化工作区与示例数据库，按提示完成即可。',
      },
      {
        title: '新建数据库连接',
        desc:
          '点击工具栏的「新建连接」（插头图标），选择数据库类型（MySQL、PostgreSQL、SQLite 等），' +
          '填写主机、端口、用户名与密码。',
      },
      {
        title: '测试连接',
        desc: '点击「Test Connection」，首次会提示下载对应 JDBC 驱动，确认后下载成功并显示 Connected 即完成。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '配置驱动下载镜像（可选）',
        desc:
          '首次连接数据库需要从 Maven 中央仓库下载 JDBC 驱动，国内可能较慢。' +
          '可打开 窗口 → 首选项 → 连接 → 驱动 → Maven，把仓库地址改为' +
          ' https://mirrors.huaweicloud.com/repository/maven/public/ ，再重新下载驱动。',
      },
      {
        title: '创建连接并测试',
        desc: '新建连接后点击 Test Connection，成功后再点 Finish 保存连接。',
      },
    ],
    tips: [
      'CE（社区版）免费开源，满足日常数据库管理；EE（企业版）含 NoSQL、云数据库等高级功能。',
      '支持 MySQL、PostgreSQL、Oracle、SQL Server、SQLite 等几乎所有主流数据库。',
      'SQL 编辑器支持自动补全与格式化，可用快捷键 Ctrl+Enter 执行当前语句。',
      '连接信息保存在工作区，敏感密码会加密存储，勿随意拷贝工作区目录给他人。',
    ],
  },

  // ============================== Redis Insight ==============================
  'redis-insight-2.56.0': {
    installSteps: [
      {
        title: '下载对应系统的安装包',
        desc:
          'Windows 下载 Redis-Insight-win-installer.exe；macOS 下载 Redis-Insight-mac-x64.dmg；' +
          'Linux 下载 Redis-Insight-linux-x86_64.AppImage。',
      },
      {
        title: '安装 / 运行',
        desc:
          'Windows 双击 exe 按向导安装；macOS 打开 dmg 把 RedisInsight 拖入「应用程序」；' +
          'Linux 先赋予执行权限再运行 AppImage。',
        command: 'chmod +x Redis-Insight-linux-x86_64.AppImage && ./Redis-Insight-linux-x86_64.AppImage',
      },
      {
        title: '启动 RedisInsight',
        desc: '启动后默认在浏览器中打开本地管理界面（默认地址 http://localhost:5540）。',
      },
      {
        title: '添加 Redis 连接',
        desc: '点击「Add Redis Database」，填写主机（如 127.0.0.1）、端口（默认 6379）与密码。',
      },
      {
        title: '验证连接',
        desc: '连接成功后即可在左侧看到数据库列表与键空间，点击可浏览数据。',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '连接本地 Redis',
        desc: '若本机已运行 Redis，使用 Host 127.0.0.1、Port 6379 即可直接连接。',
      },
      {
        title: '浏览键空间',
        desc: '在「Browser」标签页查看 key 列表，支持按类型与关键字过滤。',
      },
    ],
    tips: [
      'RedisInsight 是 Redis 官方可视化管理工具，支持 Redis、Redis Stack 与 Redis Cloud。',
      '内置 CLI，可在界面中直接执行 Redis 命令，方便调试。',
      '提供内存分析、慢日志、命令统计等性能分析面板。',
      '每个 RedisInsight 实例的数据保存在本地，连接凭据仅存储在本机。',
    ],
  },

  // ============================== Gradle ==============================
  'gradle-8.5': {
    installSteps: [
      {
        title: '下载安装包',
        desc:
          'Windows / macOS / Linux 均下载同一个 gradle-8.5-bin.zip（-bin 为仅含运行时的精简版，够用即可）。',
      },
      {
        title: '解压',
        desc: '把压缩包解压到一个固定目录，例如 Windows 的 C:\\Gradle\\gradle-8.5，或 Linux/macOS 的 /opt/gradle-8.5。',
        command:
          'Windows: Expand-Archive gradle-8.5-bin.zip -DestinationPath C:\\Gradle\n' +
          'Linux/macOS: unzip gradle-8.5-bin.zip -d /opt',
      },
      {
        title: '配置环境变量',
        desc:
          '新增 GRADLE_HOME 指向解压目录，并把其 bin 子目录加入 PATH；完成后重新打开终端。',
        command: 'export GRADLE_HOME=/opt/gradle-8.5 && export PATH=$GRADLE_HOME/bin:$PATH',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行下面命令，能打印版本号即安装成功。',
        command: 'gradle --version',
      },
    ],
    swapCommands: [
      {
        title: 'Gradle 全局换源（华为云，macOS / Linux）',
        command:
          'mkdir -p ~/.gradle && cat > ~/.gradle/init.gradle << EOF\n' +
          'allprojects {\n' +
          '    repositories {\n' +
          '        maven { url "https://mirrors.huaweicloud.com/repository/maven/public/" }\n' +
          '        mavenCentral()\n' +
          '    }\n' +
          '    buildscript {\n' +
          '        repositories {\n' +
          '            maven { url "https://mirrors.huaweicloud.com/repository/maven/public/" }\n' +
          '        }\n' +
          '    }\n' +
          '}\n' +
          'EOF',
        desc: '创建 ~/.gradle/init.gradle，对所有 Gradle 项目生效，统一使用华为云 Maven 镜像。',
        platforms: ['macos', 'linux'],
      },
      {
        title: 'Gradle 全局换源（华为云，Windows）',
        command: '',
        winCmd:
          '$g = "$env:USERPROFILE\\.gradle"\n' +
          'if (!(Test-Path $g)) { New-Item -ItemType Directory -Path $g }\n' +
          '@\'\n' +
          'allprojects {\n' +
          '    repositories {\n' +
          '        maven { url "https://mirrors.huaweicloud.com/repository/maven/public/" }\n' +
          '        mavenCentral()\n' +
          '    }\n' +
          '    buildscript {\n' +
          '        repositories {\n' +
          '            maven { url "https://mirrors.huaweicloud.com/repository/maven/public/" }\n' +
          '        }\n' +
          '    }\n' +
          '}\n' +
          '\'@ | Set-Content -Path "$g\\init.gradle" -Encoding UTF8',
        desc: '创建 %USERPROFILE%\\.gradle\\init.gradle，对所有 Gradle 项目生效，统一使用华为云 Maven 镜像。',
        platforms: ['windows'],
      },
      {
        title: 'Gradle 单项目换源（华为云）',
        command:
          'repositories {\n' +
          '    maven { url "https://mirrors.huaweicloud.com/repository/maven/public/" }\n' +
          '    mavenCentral()\n' +
          '}',
        desc: '只在当前项目的 build.gradle 中声明仓库时使用，不影响其他项目。',
      },
    ],
    tips: [
      '推荐用 Gradle Wrapper（./gradlew）构建项目，可锁定项目所需的 Gradle 版本，不必和本机版本一致。',
      'Gradle 默认用户目录为 ~/.gradle，缓存与 init.gradle 都在其中。',
      '查看依赖树：gradle dependencies；刷新依赖缓存：gradle --refresh-dependencies。',
      '配置镜像后若仍慢，检查是否存在 buildscript 块未覆盖，需同时为 buildscript 添加镜像仓库。',
    ],
  },

  // ============================== Apache Maven ==============================
  'maven-3.9.6': {
    installSteps: [
      {
        title: '下载对应系统的安装包',
        desc:
          'Windows / Linux 下载 apache-maven-3.9.6-bin.zip；macOS 下载 apache-maven-3.9.6-bin.tar.gz。',
      },
      {
        title: '解压到固定目录',
        desc:
          'Windows 解压到如 C:\\Program Files\\Apache\\maven-3.9.6；macOS / Linux 解压到如 /opt/apache-maven-3.9.6。',
        command: 'tar -xzf apache-maven-3.9.6-bin.tar.gz -C /opt',
      },
      {
        title: '配置环境变量',
        desc:
          '新增 MAVEN_HOME（或 M2_HOME）指向解压目录，并把其 bin 子目录加入 PATH；完成后重新打开终端。',
        command: 'export MAVEN_HOME=/opt/apache-maven-3.9.6 && export PATH=$MAVEN_HOME/bin:$PATH',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行下面命令，能打印版本号即安装成功。',
        command: 'mvn -v',
      },
    ],
    swapCommands: [
      {
        title: 'Maven 换源（华为云，macOS / Linux）',
        command:
          'mkdir -p ~/.m2 && cat > ~/.m2/settings.xml << EOF\n' +
          '<settings>\n' +
          '  <mirrors>\n' +
          '    <mirror>\n' +
          '      <id>huawei</id>\n' +
          '      <name>Huawei Cloud Mirror</name>\n' +
          '      <url>https://mirrors.huaweicloud.com/repository/maven/public/</url>\n' +
          '      <mirrorOf>central</mirrorOf>\n' +
          '    </mirror>\n' +
          '  </mirrors>\n' +
          '</settings>\n' +
          'EOF',
        desc: '创建 ~/.m2/settings.xml，把中央仓库镜像到华为云。',
        platforms: ['macos', 'linux'],
      },
      {
        title: 'Maven 换源（华为云，Windows）',
        command: '',
        winCmd:
          '$m2 = "$env:USERPROFILE\\.m2"\n' +
          'if (!(Test-Path $m2)) { New-Item -ItemType Directory -Path $m2 }\n' +
          '@\'\n' +
          '<settings>\n' +
          '  <mirrors>\n' +
          '    <mirror>\n' +
          '      <id>huawei</id>\n' +
          '      <name>Huawei Cloud Mirror</name>\n' +
          '      <url>https://mirrors.huaweicloud.com/repository/maven/public/</url>\n' +
          '      <mirrorOf>central</mirrorOf>\n' +
          '    </mirror>\n' +
          '  </mirrors>\n' +
          '</settings>\n' +
          '\'@ | Set-Content -Path "$m2\\settings.xml" -Encoding UTF8',
        desc: '创建 %USERPROFILE%\\.m2\\settings.xml，把中央仓库镜像到华为云。',
        platforms: ['windows'],
      },
      {
        title: '恢复默认源',
        command: 'rm ~/.m2/settings.xml',
        desc: '删除 settings.xml 即可恢复使用中央仓库默认地址。',
        platforms: ['macos', 'linux'],
      },
    ],
    tips: [
      'Maven 本地仓库默认在 ~/.m2/repository，换源后首次拉取依赖仍会较慢，属正常现象。',
      'settings.xml 也可放在 Maven 安装目录的 conf 下作为全局配置，但推荐放 ~/.m2 只对当前用户生效。',
      '跳过测试打包：mvn package -DskipTests；查看依赖树：mvn dependency:tree。',
      '配置了 <mirrorOf>central</mirrorOf> 后，若项目自定义仓库里也有所需依赖，仍可能走原仓库，可按需改为 *。',
    ],
  },

  // ============================== yt-dlp ==============================
  'yt-dlp-2026.08.19': {
    installSteps: [
      {
        title: '下载对应系统的可执行文件',
        desc:
          'Windows 下载 yt-dlp.exe；macOS 下载 yt-dlp_macos；Linux 下载 yt-dlp_linux。' +
          '三个平台都是单个可执行文件，无需安装。',
      },
      {
        title: '赋予执行权限（macOS / Linux）',
        desc: 'Windows 直接双击或命令行调用 yt-dlp.exe；macOS / Linux 先给文件加执行权限。',
        command: 'chmod +x yt-dlp_linux',
      },
      {
        title: '加入 PATH',
        desc:
          'Windows：把 yt-dlp.exe 放到固定文件夹（如 C:\\tools\\yt-dlp）并加入系统 Path；' +
          'macOS / Linux：移动到 /usr/local/bin 并改名。',
        command: 'sudo mv yt-dlp_linux /usr/local/bin/yt-dlp',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行下面命令，能打印版本号即安装成功（版本应为 2026.08.19）。',
        command: 'yt-dlp --version',
      },
    ],
    swapCommands: [
      {
        title: 'pip 换源（华为云）',
        command:
          'pip config set global.index-url https://mirrors.huaweicloud.com/repository/pypi/simple',
        desc: '若使用 pip 安装/更新 yt-dlp，先设置华为云 PyPI 镜像。',
      },
      {
        title: 'pip 换源（南京大学）',
        command: 'pip config set global.index-url https://mirror.nju.edu.cn/pypi/web/simple',
        desc: '南京大学 PyPI 镜像，设置后 pip install/update 默认走该源。',
      },
      {
        title: '通过 pip 更新 yt-dlp',
        command: 'pip install -U yt-dlp',
        desc: 'yt-dlp 更新频繁，用 pip 更新走上面配置的镜像源。',
      },
    ],
    firstRun: [
      {
        title: '安装 ffmpeg（强烈建议）',
        desc:
          '下载高清视频时需要把音视频流合并，yt-dlp 依赖 ffmpeg。请先安装 ffmpeg 并加入 PATH，' +
          '否则只能下载到分离的音视频文件。',
        command: 'ffmpeg -version',
      },
      {
        title: '测试下载',
        desc: '用一条视频链接试下载，能正常保存文件即配置成功。',
        command: 'yt-dlp "视频链接"',
      },
    ],
    tips: [
      '自更新：官方可执行文件用 yt-dlp -U 更新；pip 安装的用 pip install -U yt-dlp。',
      '只下载音频并转 mp3：yt-dlp -x --audio-format mp3 "链接"。',
      '下载带字幕：yt-dlp --write-subs --sub-langs "zh.*" "链接"。',
      '部分站点需要登录态，可用 --cookies-from-browser chrome 读取浏览器 Cookie。',
    ],
  },

  // ============================== ripgrep ==============================
  'ripgrep-15.2.0': {
    installSteps: [
      {
        title: '下载对应系统的压缩包',
        desc:
          'Windows 下载 ripgrep-15.2.0-x86_64-pc-windows-msvc.zip；' +
          'macOS 下载 ripgrep-15.2.0-x86_64-apple-darwin.tar.gz；' +
          'Linux 下载 ripgrep-15.2.0-x86_64-unknown-linux-musl.tar.gz。',
      },
      {
        title: '解压，得到 rg 可执行文件',
        desc: '解压后目录里有 rg.exe（Windows）或 rg（macOS / Linux），是单个静态可执行文件。',
        command:
          'Windows: Expand-Archive ripgrep-15.2.0-x86_64-pc-windows-msvc.zip -DestinationPath .\n' +
          'Linux/macOS: tar -xzf ripgrep-15.2.0-x86_64-apple-darwin.tar.gz',
      },
      {
        title: '把 rg 加入 PATH',
        desc:
          'Windows：把 rg.exe 放到固定文件夹（如 C:\\tools\\ripgrep）并加入系统 Path；' +
          'macOS / Linux：把 rg 移动到 /usr/local/bin。',
        command: 'sudo mv ripgrep-15.2.0-x86_64-unknown-linux-musl/rg /usr/local/bin/rg',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行下面命令，能打印版本号即安装成功。',
        command: 'rg --version',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '试跑一次搜索',
        desc: '在任意代码目录执行下面命令，递归搜索包含关键词的文件。',
        command: 'rg "TODO" .',
      },
      {
        title: '配置文件（可选）',
        desc:
          '设 RIPGREP_CONFIG_PATH 指向一个配置文件（如 ~/.ripgreprc），可写入常用默认参数，' +
          '例如 --smart-case、--hidden 等。',
      },
    ],
    tips: [
      'rg 默认遵守 .gitignore 并跳过隐藏文件，用 rg -uu 可搜索所有文件（含隐藏与忽略项）。',
      '常用参数：-i 忽略大小写，-w 匹配整词，-l 只列文件名，-c 统计匹配行数。',
      '指定文件类型：rg -t js "关键词"；排除类型：rg -T json "关键词"。',
      '相比 grep，rg 速度更快，且默认输出带行号与高亮，适合日常代码检索。',
    ],
  },

  // ============================== CMake ==============================
  'cmake-4.4.4': {
    installSteps: [
      {
        title: '下载对应系统的安装包',
        desc:
          'Windows 下载 cmake-4.4.4-windows-x86_64.msi；macOS 下载 cmake-4.4.4-macos-universal.dmg；' +
          'Linux 下载 cmake-4.4.4-linux-x86_64.tar.gz。',
      },
      {
        title: '安装 / 解压',
        desc:
          'Windows 双击 msi 安装，安装向导中务必选择「Add CMake to the system PATH」；' +
          'macOS 打开 dmg 并把 CMake 拖入「应用程序」，首次运行再按提示安装命令行工具；' +
          'Linux 解压 tar.gz。',
        command: 'tar -xzf cmake-4.4.4-linux-x86_64.tar.gz -C /opt',
      },
      {
        title: '配置 PATH（Linux / macOS）',
        desc: '把解压目录下的 bin 子目录加入 PATH；Windows 若安装时已勾选则无需手动配置。',
        command: 'export PATH=/opt/cmake-4.4.4-linux-x86_64/bin:$PATH',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行下面命令，能打印版本号即安装成功。',
        command: 'cmake --version',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '查看可用生成器',
        desc: '运行下面命令查看本机支持的构建系统生成器（如 Ninja、Visual Studio、Makefiles）。',
        command: 'cmake --help',
      },
      {
        title: '确认编译器可用',
        desc:
          'Windows 需安装 Visual Studio 或 MinGW 提供编译器；Linux / macOS 使用系统 gcc/clang。' +
          '配置前先确保编译器在 PATH 中。',
        command: 'gcc --version',
      },
    ],
    tips: [
      '标准构建流程：mkdir build && cd build && cmake .. && cmake --build .',
      '指定生成器（推荐 Ninja）：cmake -G Ninja ..；指定构建类型：cmake -DCMAKE_BUILD_TYPE=Release ..',
      '指定安装前缀：cmake -DCMAKE_INSTALL_PREFIX=/usr/local ..，安装用 cmake --install .',
      '调试时用 cmake -DCMAKE_EXPORT_COMPILE_COMMANDS=ON .. 生成 compile_commands.json 供编辑器使用。',
    ],
  },

  // ============================== Pandoc ==============================
  'pandoc-3.12': {
    installSteps: [
      {
        title: '下载对应系统的安装包',
        desc:
          'Windows 下载 pandoc-3.12-windows-x86_64.msi；macOS 下载 pandoc-3.12-x86_64-macOS.pkg；' +
          'Linux 下载 pandoc-3.12-linux-amd64.tar.gz。',
      },
      {
        title: '安装 / 解压',
        desc:
          'Windows 双击 msi 按向导安装；macOS 双击 pkg 按向导安装；' +
          'Linux 解压 tar.gz，再把其中的 bin 目录加入 PATH。',
        command: 'tar -xzf pandoc-3.12-linux-amd64.tar.gz',
      },
      {
        title: '配置 PATH（Linux）',
        desc: '把解压出的 pandoc-3.12/bin 加入 PATH 后重新打开终端。',
        command: 'export PATH=$PWD/pandoc-3.12/bin:$PATH',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行下面命令，能打印版本号即安装成功。',
        command: 'pandoc --version',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '测试 Markdown 转 HTML',
        desc: '用一条命令把 Markdown 文件转换为 HTML。',
        command: 'pandoc README.md -o out.html',
      },
      {
        title: '测试 Markdown 转 Word',
        desc: '转换为 docx，无需额外依赖。',
        command: 'pandoc README.md -o out.docx',
      },
    ],
    tips: [
      '生成 PDF 需要外部 LaTeX 引擎（如 MiKTeX、TeX Live），或改用 --pdf-engine=wkhtmltopdf / weasyprint。',
      '用 -f 指定输入格式、-t 指定输出格式，例如 pandoc -f markdown -t rst in.md -o out.rst。',
      '生成目录：pandoc README.md --toc -o out.html；独立 HTML 文件加 -s。',
      'Pandoc 支持 Markdown、Word、HTML、LaTeX、EPUB、PPTX 等数十种格式互转。',
    ],
  },

  // ============================== Ninja ==============================
  'ninja-1.13.2': {
    installSteps: [
      {
        title: '下载对应系统的压缩包',
        desc:
          'Windows 下载 ninja-win.zip；macOS 下载 ninja-mac.zip；Linux 下载 ninja-linux.zip。' +
          '压缩包内只有一个可执行文件。',
      },
      {
        title: '解压，得到 ninja 可执行文件',
        desc: 'Windows 解压后是 ninja.exe；macOS / Linux 解压后是名为 ninja 的可执行文件。',
        command:
          'Windows: Expand-Archive ninja-win.zip -DestinationPath .\n' +
          'Linux/macOS: unzip ninja-linux.zip',
      },
      {
        title: '把 ninja 加入 PATH',
        desc:
          'Windows：把 ninja.exe 放到固定文件夹（如 C:\\tools\\ninja）并加入系统 Path；' +
          'macOS / Linux：把 ninja 移动到 /usr/local/bin 并赋执行权限。',
        command: 'chmod +x ninja && sudo mv ninja /usr/local/bin/ninja',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行下面命令，能打印版本号即安装成功。',
        command: 'ninja --version',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '与 CMake 配合使用',
        desc: '用 CMake 生成 Ninja 构建文件，再用 ninja 编译，速度通常快于 make。',
        command: 'cmake -G Ninja -B build && ninja -C build',
      },
    ],
    tips: [
      'ninja --version 只输出一行版本号（如 1.13.2），便于脚本解析。',
      '在 build 目录执行 ninja 增量编译，只重建变更部分。',
      '常用：ninja -C build <target> 构建指定目标；ninja -t targets 列出所有目标。',
      'Ninja 本身不解析构建脚本，需由 CMake、GN 等工具生成 build.ninja 后使用。',
    ],
  },

  // ============================== Protocol Buffers (protoc) ==============================
  'protoc-36.2': {
    installSteps: [
      {
        title: '下载对应系统的压缩包',
        desc:
          'Windows 下载 protoc-36.2-win64.zip；macOS 下载 protoc-36.2-osx-universal_binary.zip；' +
          'Linux 下载 protoc-36.2-linux-x86_64.zip。',
      },
      {
        title: '解压，保留目录结构',
        desc:
          '压缩包内含 bin/protoc（可执行文件）与 include/ 目录（官方 .proto 定义）。' +
          '请整体解压到固定目录，不要只取 bin 里的 protoc。',
        command:
          'Windows: Expand-Archive protoc-36.2-win64.zip -DestinationPath .\n' +
          'Linux/macOS: unzip protoc-36.2-linux-x86_64.zip',
      },
      {
        title: '把 bin 加入 PATH',
        desc:
          'Windows：把解压目录的 bin 子目录（含 protoc.exe）加入系统 Path；' +
          'macOS / Linux：把 protoc 移动到 /usr/local/bin。',
        command: 'sudo mv bin/protoc /usr/local/bin/protoc',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行下面命令，能打印 libprotoc 版本号即安装成功。',
        command: 'protoc --version',
      },
    ],
    swapCommands: [],
    plugins: [
      {
        name: 'protoc-gen-go',
        purpose: 'Protocol Buffers 的 Go 代码生成插件，由 protoc 调用生成 .pb.go 文件。',
        installCmd: 'go install google.golang.org/protobuf/cmd/protoc-gen-go@latest',
      },
      {
        name: 'protoc-gen-go-grpc',
        purpose: 'gRPC 的 Go 服务与客户端代码生成插件。',
        installCmd: 'go install google.golang.org/grpc/cmd/protoc-gen-go-grpc@latest',
      },
      {
        name: 'grpcio-tools（Python）',
        purpose: 'Python 版 protoc 与 gRPC 代码生成工具，可直接生成 _pb2 模块。',
        installCmd: 'pip install grpcio-tools',
      },
    ],
    firstRun: [
      {
        title: '编译一个 .proto 文件',
        desc: '用 -I 指定 import 根目录，--*_out 指定生成语言的输出目录。',
        command: 'protoc -I=. --python_out=. hello.proto',
      },
      {
        title: '配合 Go 插件生成代码',
        desc:
          '安装 protoc-gen-go 后，用 --go_out 生成 Go 代码；插件需在 PATH 中，' +
          'protoc 会以 protoc-gen-go 命名查找。',
        command: 'protoc -I=. --go_out=. hello.proto',
      },
    ],
    tips: [
      'include/ 目录不要删除：import google/protobuf/ 下的官方 well-known 类型时需要它。',
      '用 --proto_path（简写 -I）指定 import 查找根目录，多个目录可用多次 -I。',
      'protoc --version 输出形如 libprotoc 36.2，即为编译器的 libprotoc 版本。',
      'protoc 只负责生成代码，语言运行时库（如 Java、Go、Python 的 protobuf 库）需另行安装。',
    ],
  },

  // ============================== frp ==============================
  'frp-0.71.0': {
    installSteps: [
      {
        title: '下载对应系统的压缩包',
        desc:
          'Windows 下载 frp_0.71.0_windows_amd64.tar.gz；macOS 下载 frp_0.71.0_darwin_amd64.tar.gz；' +
          'Linux 下载 frp_0.71.0_linux_amd64.tar.gz。',
      },
      {
        title: '解压',
        desc:
          '压缩包内含 frpc（客户端）与 frps（服务端）可执行文件，以及配套的 .toml 配置示例。' +
          'Windows 10/11 自带 tar，可直接用 tar 解压。',
        command:
          'Windows: tar -xzf frp_0.71.0_windows_amd64.tar.gz\n' +
          'Linux/macOS: tar -xzf frp_0.71.0_linux_amd64.tar.gz',
      },
      {
        title: '放入固定目录（可选加入 PATH）',
        desc:
          '把解压目录移动到固定位置，如 C:\\tools\\frp 或 /opt/frp；' +
          '若希望随处调用 frpc / frps，可把该目录加入 PATH。',
        command: 'sudo mv frp_0.71.0_linux_amd64 /opt/frp',
      },
      {
        title: '验证安装',
        desc: '运行下面命令，能打印版本号即安装成功。',
        command: 'frpc --version && frps --version',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '在公网服务器启动服务端 frps',
        desc:
          '服务端运行在带公网 IP 的服务器上，编辑 frps.toml 配置监听端口与认证：\n' +
          'bindPort = 7000\n' +
          'auth.token = "请改成自己的密钥"\n' +
          '然后启动 frps -c frps.toml，并放行防火墙端口。',
      },
      {
        title: '在本地机器配置客户端 frpc',
        desc:
          '编辑 frpc.toml，指向服务端并声明要穿透的服务：\n' +
          'serverAddr = "服务端公网IP"\n' +
          'serverPort = 7000\n' +
          'auth.token = "与服务端一致的密钥"\n' +
          '[[proxies]]\nname = "ssh"\ntype = "tcp"\nlocalIP = "127.0.0.1"\nlocalPort = 22\nremotePort = 6000',
      },
      {
        title: '启动客户端',
        desc: '保存配置后运行下面命令，日志显示 start proxy success 即穿透成功。',
        command: 'frpc -c frpc.toml',
      },
    ],
    tips: [
      '新版 frp（含 0.71.0）推荐使用 TOML 配置（frpc.toml / frps.toml），旧版 ini 配置仍兼容但已不推荐。',
      '务必设置 auth.token 并启用 TLS（默认开启），避免服务端被他人冒用。',
      '修改配置后可热重载而无需重启：frpc reload -c frpc.toml。',
      'Windows 上请在防火墙放行所用端口；穿透 HTTP 服务可在 frpc.toml 中使用 type = "http" 并配置 customDomains。',
    ],
  },
};

export default TUTORIALS;
