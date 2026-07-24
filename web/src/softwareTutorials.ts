/**
 * 软件专题教程数据
 *
 * 为每个软件提供安装指南和换源代码，在详情页专题展示。
 * 按 software.id 匹配，未匹配的软件不显示教程区块。
 */
import type { SoftwareEntry } from './types';

/** 安装步骤 */
export interface InstallStep {
  /** 步骤标题 */
  title: string;
  /** 步骤说明 */
  desc: string;
  /** 可选的命令行（如有） */
  command?: string;
}

/** 换源命令项 */
export interface SwapCommand {
  /** 命令标题 */
  title: string;
  /** 命令内容（通用，跨平台） */
  command: string;
  /** 命令说明 */
  desc?: string;
  /** 适用平台标签，缺省=全平台 */
  platforms?: ('windows' | 'macos' | 'linux')[];
  /** Windows 专用命令（覆盖 command） */
  winCmd?: string;
  /** macOS 专用命令（覆盖 command） */
  macCmd?: string;
  /** Linux 专用命令（覆盖 command） */
  linuxCmd?: string;
}

/** 插件与扩展推荐项 */
export interface TutorialPlugin {
  /** 插件/扩展名称 */
  name: string;
  /** 用途说明 */
  purpose: string;
  /** 安装命令 */
  installCmd: string;
}

/** 软件专题教程 */
export interface SoftwareTutorial {
  /** 安装指南步骤 */
  installSteps: InstallStep[];
  /** 换源命令列表 */
  swapCommands: SwapCommand[];
  /** 插件与扩展推荐列表 */
  plugins?: TutorialPlugin[];
}

/** 按 software.id 存储的专题教程数据 */
const TUTORIALS: Record<string, SoftwareTutorial> = {
  // ===== Python =====
  'python-3.14.6': {
    installSteps: [
      { title: '运行安装程序', desc: '双击下载的 python-3.14.6-amd64.exe 启动安装' },
      { title: '勾选 Add Python to PATH', desc: '安装界面底部务必勾选「Add Python to PATH」，否则需手动配置环境变量' },
      { title: '选择 Install Now', desc: '点击「Install Now」开始安装，等待完成即可' },
      { title: '验证安装', desc: '打开命令行执行以下命令确认版本', command: 'python --version' },
    ],
    swapCommands: [
      { title: 'pip 永久换源（华为云）', command: 'pip config set global.index-url https://mirrors.huaweicloud.com/repository/pypi/simple', desc: '设置后所有 pip install 默认走华为云镜像' },
      { title: 'pip 永久换源（南京大学）', command: 'pip config set global.index-url https://mirror.nju.edu.cn/pypi/web/simple', desc: '设置后所有 pip install 默认走南大镜像' },
      { title: 'pip 临时换源', command: 'pip install package_name -i https://mirrors.huaweicloud.com/repository/pypi/simple', desc: '仅当次安装使用镜像' },
      { title: '恢复官方源', command: 'pip config unset global.index-url', desc: '取消镜像配置，恢复默认 PyPI 源' },
    ],
    plugins: [
      { name: 'requests', purpose: 'HTTP 客户端库，用于发送网络请求与调用 REST API', installCmd: 'pip install requests' },
      { name: 'Flask', purpose: '轻量级 Web 框架，适合快速构建 API 与小型网站', installCmd: 'pip install flask' },
      { name: 'Django', purpose: '全栈 Web 框架，内置 ORM、Admin 与认证系统', installCmd: 'pip install django' },
      { name: 'FastAPI', purpose: '现代异步 Web 框架，基于类型注解自动生成文档', installCmd: 'pip install fastapi' },
      { name: 'pandas', purpose: '数据分析与处理库，提供 DataFrame 等高效数据结构', installCmd: 'pip install pandas' },
      { name: 'NumPy', purpose: '科学计算基础库，提供多维数组与数值运算能力', installCmd: 'pip install numpy' },
    ],
  },

  // ===== Node.js =====
  'node-v24.18.0': {
    installSteps: [
      { title: '运行 MSI 安装包', desc: '双击 node-v24.18.0-x64.msi 启动安装向导' },
      { title: '接受协议并 Next', desc: '勾选接受许可协议，点击 Next' },
      { title: '选择安装路径', desc: '默认安装在 C:\\Program Files\\nodejs，可直接 Next' },
      { title: '完成安装', desc: '点击 Install 开始安装，完成后点击 Finish' },
      { title: '验证安装', desc: '打开命令行执行以下命令确认版本', command: 'node -v && npm -v' },
    ],
    swapCommands: [
      { title: 'npm 永久换源（华为云）', command: 'npm config set registry https://mirrors.huaweicloud.com/repository/npm/', desc: '设置后所有 npm install 默认走华为云镜像' },
      { title: 'npm 永久换源（南京大学）', command: 'npm config set registry https://mirror.nju.edu.cn/npm/', desc: '设置后所有 npm install 默认走南大镜像' },
      { title: 'yarn 换源', command: 'yarn config set registry https://mirrors.huaweicloud.com/repository/npm/', desc: 'yarn 包管理器换源' },
      { title: 'pnpm 换源', command: 'pnpm config set registry https://mirrors.huaweicloud.com/repository/npm/', desc: 'pnpm 包管理器换源' },
      { title: '恢复官方源', command: 'npm config set registry https://registry.npmjs.org/', desc: '取消镜像配置，恢复默认 npm 源' },
    ],
    plugins: [
      { name: 'TypeScript', purpose: '为 JavaScript 提供静态类型系统，提升代码健壮性', installCmd: 'npm install -g typescript' },
      { name: 'ts-node', purpose: '直接执行 TypeScript 文件，无需手动编译', installCmd: 'npm install -g ts-node' },
      { name: 'nodemon', purpose: '监听文件变化自动重启 Node 服务，提升开发效率', installCmd: 'npm install -g nodemon' },
      { name: 'pm2', purpose: '生产级进程管理器，提供守护进程、日志与负载均衡', installCmd: 'npm install -g pm2' },
      { name: 'yarn', purpose: '快速可靠的依赖管理工具，支持工作区与离线缓存', installCmd: 'npm install -g yarn' },
      { name: 'pnpm', purpose: '高效磁盘占用的包管理器，支持 monorepo 工作区', installCmd: 'npm install -g pnpm' },
    ],
  },

  // ===== Go =====
  'go-1.24.4': {
    installSteps: [
      { title: '运行 MSI 安装包', desc: '双击 go1.24.4.windows-amd64.msi 启动安装' },
      { title: '接受协议', desc: '勾选接受许可协议，点击 Next' },
      { title: '选择安装路径', desc: '默认安装在 C:\\Program Files\\Go，可直接 Next' },
      { title: '完成安装', desc: '点击 Install 开始安装，完成后点击 Finish' },
      { title: '验证安装', desc: '打开命令行执行以下命令确认版本', command: 'go version' },
    ],
    swapCommands: [
      { title: 'Go 模块代理换源（华为云）', command: 'go env -w GOPROXY=https://mirrors.huaweicloud.com/goproxy,direct', desc: '设置 Go 模块下载代理为华为云' },
      { title: 'Go 模块代理换源（南京大学）', command: 'go env -w GOPROXY=https://mirror.nju.edu.cn/goproxy/,direct', desc: '设置 Go 模块下载代理为南大' },
      { title: '恢复官方代理', command: 'go env -w GOPROXY=https://proxy.golang.org,direct', desc: '恢复默认 Go 代理（国内可能较慢）' },
    ],
    plugins: [
      { name: 'Gin', purpose: '高性能 HTTP Web 框架，API 简洁、中间件丰富', installCmd: 'go get github.com/gin-gonic/gin' },
      { name: 'Echo', purpose: '极简且高性能的 Web 框架，支持 HTTP/2 与自动 TLS', installCmd: 'go get github.com/labstack/echo/v4' },
      { name: 'GORM', purpose: '友好的 ORM 库，支持多种数据库与自动迁移', installCmd: 'go get gorm.io/gorm' },
      { name: 'Cobra', purpose: '强大的 CLI 应用框架，支持子命令与自动补全', installCmd: 'go get github.com/spf13/cobra' },
      { name: 'Viper', purpose: '配置管理库，支持 JSON/YAML/环境变量等多源读取', installCmd: 'go get github.com/spf13/viper' },
      { name: 'gorilla/mux', purpose: '灵活的 HTTP 路由库，支持路径变量与中间件', installCmd: 'go get github.com/gorilla/mux' },
    ],
  },

  // ===== Rust =====
  'rust-latest': {
    installSteps: [
      { title: '运行 rustup-init.exe', desc: '双击下载的 rustup-init.exe 启动安装' },
      { title: '选择安装方式', desc: '按 Enter 选择默认安装（推荐），或输入 1 自定义' },
      { title: '等待下载工具链', desc: 'rustup 会自动下载 stable 工具链（rustc、cargo 等），等待完成' },
      { title: '配置环境变量', desc: '安装完成后重启命令行，或手动将 %USERPROFILE%\\.cargo\\bin 加入 PATH' },
      { title: '验证安装', desc: '打开命令行执行以下命令确认版本', command: 'rustc --version && cargo --version' },
    ],
    swapCommands: [
      {
        title: 'Cargo 换源（华为云）',
        command: 'cat > ~/.cargo/config.toml << \'EOF\'\n[source.crates-io]\nreplace-with = "huawei"\n\n[source.huawei]\nregistry = "https://mirrors.huaweicloud.com/crates.io-index/"\nEOF',
        desc: '创建/覆盖 ~/.cargo/config.toml 配置文件，使用华为云镜像',
        platforms: ['macos', 'linux'],
      },
      {
        title: 'Cargo 换源（华为云）',
        command: '',
        winCmd: '@\'\n[source.crates-io]\nreplace-with = "huawei"\n\n[source.huawei]\nregistry = "https://mirrors.huaweicloud.com/crates.io-index/"\n\'@ | Set-Content -Path "$env:USERPROFILE\\.cargo\\config.toml" -Encoding UTF8',
        desc: '创建/覆盖 %USERPROFILE%\\.cargo\\config.toml 配置文件，使用华为云镜像',
        platforms: ['windows'],
      },
      {
        title: 'Cargo 换源（南京大学）',
        command: 'cat > ~/.cargo/config.toml << \'EOF\'\n[source.crates-io]\nreplace-with = "nju"\n\n[source.nju]\nregistry = "https://mirror.nju.edu.cn/crates.io-index/"\nEOF',
        desc: '使用南京大学镜像',
        platforms: ['macos', 'linux'],
      },
      {
        title: 'Cargo 换源（南京大学）',
        command: '',
        winCmd: '@\'\n[source.crates-io]\nreplace-with = "nju"\n\n[source.nju]\nregistry = "https://mirror.nju.edu.cn/crates.io-index/"\n\'@ | Set-Content -Path "$env:USERPROFILE\\.cargo\\config.toml" -Encoding UTF8',
        desc: '使用南京大学镜像',
        platforms: ['windows'],
      },
      {
        title: 'rustup 镜像换源',
        command: 'echo \'export RUSTUP_DIST_SERVER=https://mirrors.huaweicloud.com/rustup\' >> ~/.bashrc\necho \'export RUSTUP_UPDATE_ROOT=https://mirrors.huaweicloud.com/rustup/rustup\' >> ~/.bashrc\nsource ~/.bashrc',
        winCmd: 'setx RUSTUP_DIST_SERVER https://mirrors.huaweicloud.com/rustup\nsetx RUSTUP_UPDATE_ROOT https://mirrors.huaweicloud.com/rustup/rustup',
        desc: '加速 rustup 工具链下载（需重启命令行生效）',
      },
    ],
    plugins: [
      { name: 'serde', purpose: '通用序列化/反序列化框架，支持 JSON/YAML 等格式', installCmd: 'cargo add serde' },
      { name: 'tokio', purpose: '异步运行时库，提供 async/await 与异步 IO 支持', installCmd: 'cargo add tokio' },
      { name: 'reqwest', purpose: '现代化 HTTP 客户端，基于 tokio 与 hyper', installCmd: 'cargo add reqwest' },
      { name: 'clap', purpose: '命令行参数解析库，支持派生宏与子命令', installCmd: 'cargo add clap' },
      { name: 'anyhow', purpose: '轻量级错误处理库，简化 Result 类型的错误传播', installCmd: 'cargo add anyhow' },
      { name: 'axum', purpose: '基于 tokio 的模块化 Web 框架，与 tower 生态兼容', installCmd: 'cargo add axum' },
    ],
  },

  // ===== OpenJDK =====
  'openjdk-25.0.3': {
    installSteps: [
      { title: '解压 ZIP 包', desc: '将下载的 OpenJDK25U-jdk_x64_windows_hotspot_25.0.3_9.zip 解压到 C:\\Program Files\\Java\\jdk-25' },
      { title: '设置 JAVA_HOME', desc: '系统环境变量中新增 JAVA_HOME 指向 JDK 目录', command: 'setx JAVA_HOME "C:\\Program Files\\Java\\jdk-25"' },
      { title: '配置 PATH', desc: '将 %JAVA_HOME%\\bin 添加到系统 PATH 变量', command: 'setx PATH "%PATH%;%JAVA_HOME%\\bin"' },
      { title: '验证安装', desc: '重启命令行后执行以下命令确认版本', command: 'java -version' },
    ],
    swapCommands: [
      {
        title: 'Maven 换源（华为云）',
        command: 'mkdir -p ~/.m2 && cat > ~/.m2/settings.xml << \'EOF\'\n<settings>\n  <mirrors>\n    <mirror>\n      <id>huawei</id>\n      <name>Huawei Cloud Mirror</name>\n      <url>https://mirrors.huaweicloud.com/repository/maven/public/</url>\n      <mirrorOf>central</mirrorOf>\n    </mirror>\n  </mirrors>\n</settings>\nEOF',
        winCmd: '$m2 = "$env:USERPROFILE\\.m2"\nif (!(Test-Path $m2)) { New-Item -ItemType Directory -Path $m2 }\n@\'\n<settings>\n  <mirrors>\n    <mirror>\n      <id>huawei</id>\n      <name>Huawei Cloud Mirror</name>\n      <url>https://mirrors.huaweicloud.com/repository/maven/public/</url>\n      <mirrorOf>central</mirrorOf>\n    </mirror>\n  </mirrors>\n</settings>\n\'@ | Set-Content -Path "$m2\\settings.xml" -Encoding UTF8',
        desc: '创建/覆盖 settings.xml，添加华为云 Maven 镜像（<mirrors> 节点）',
      },
      {
        title: 'Gradle 换源',
        command: 'allprojects {\n  repositories {\n    maven { url \'https://mirrors.huaweicloud.com/repository/maven/public/\' }\n  }\n}',
        desc: '在项目 build.gradle 中添加华为云 Maven 镜像',
      },
    ],
    plugins: [
      { name: 'Lombok', purpose: '通过注解消除 Java 样板代码（getter/setter/构造器等）', installCmd: '<dependency>\n  <groupId>org.projectlombok</groupId>\n  <artifactId>lombok</artifactId>\n  <version>1.18.34</version>\n  <scope>provided</scope>\n</dependency>' },
      { name: 'Spring Boot', purpose: '快速构建生产级 Java 应用，内嵌 Tomcat 与自动配置', installCmd: '<dependency>\n  <groupId>org.springframework.boot</groupId>\n  <artifactId>spring-boot-starter-web</artifactId>\n  <version>3.3.4</version>\n</dependency>' },
      { name: 'JUnit', purpose: '主流 Java 单元测试框架，支持 JUnit 5 Jupiter API', installCmd: '<dependency>\n  <groupId>org.junit.jupiter</groupId>\n  <artifactId>junit-jupiter</artifactId>\n  <version>5.11.0</version>\n  <scope>test</scope>\n</dependency>' },
      { name: 'Maven', purpose: 'Java 项目构建与依赖管理工具，可通过 maven-core 编程式集成', installCmd: '<dependency>\n  <groupId>org.apache.maven</groupId>\n  <artifactId>maven-core</artifactId>\n  <version>3.9.9</version>\n</dependency>' },
      { name: 'Guava', purpose: 'Google 核心工具库，提供集合/缓存/并发等实用工具', installCmd: '<dependency>\n  <groupId>com.google.guava</groupId>\n  <artifactId>guava</artifactId>\n  <version>33.3.1-jre</version>\n</dependency>' },
      { name: 'Jackson', purpose: '高性能 JSON 序列化/反序列化库，支持流式与数据绑定', installCmd: '<dependency>\n  <groupId>com.fasterxml.jackson.core</groupId>\n  <artifactId>jackson-databind</artifactId>\n  <version>2.17.2</version>\n</dependency>' },
    ],
  },

  // ===== Chrome =====
  'chrome-150.0.7871.124': {
    installSteps: [
      { title: '运行 MSI 安装包', desc: '双击 googlechromestandaloneenterprise64.msi 启动安装' },
      { title: '点击下一步', desc: '按照安装向导提示点击「下一步」，无需额外配置' },
      { title: '完成安装', desc: '点击「安装」开始，等待完成后 Chrome 自动打开' },
      { title: '设为默认浏览器', desc: '打开 Chrome → 设置 → 默认浏览器 → 设为默认' },
    ],
    swapCommands: [],
  },

  // ===== Firefox =====
  'firefox-150.0.3': {
    installSteps: [
      { title: '运行安装程序', desc: '双击下载的 Firefox Setup 150.0.3.exe 启动安装' },
      { title: '选择安装类型', desc: '选择「标准安装」即可，点击「下一步」' },
      { title: '完成安装', desc: '点击「安装」开始，等待完成后 Firefox 自动打开' },
      { title: '设为默认浏览器', desc: '打开 Firefox → 设置 → 常规 → 设为默认浏览器' },
    ],
    swapCommands: [],
  },

  // ===== VSCode =====
  'vscode-1.127.0': {
    installSteps: [
      { title: '运行用户安装器', desc: '双击下载的 VSCode 用户安装器（无需管理员权限）' },
      { title: '接受协议', desc: '勾选接受许可协议，点击下一步' },
      { title: '选择附加任务', desc: '建议勾选「添加到 PATH」和「创建桌面快捷方式」' },
      { title: '完成安装', desc: '点击安装开始，完成后点击完成' },
      { title: '验证安装', desc: '打开命令行执行以下命令确认版本', command: 'code --version' },
    ],
    swapCommands: [],
    plugins: [
      { name: 'Prettier', purpose: '代码格式化工具，统一团队代码风格', installCmd: 'code --install-extension esbenp.prettier-vscode' },
      { name: 'ESLint', purpose: 'JavaScript/TypeScript 静态检查与代码规范校验', installCmd: 'code --install-extension dbaeumer.vscode-eslint' },
      { name: 'GitLens', purpose: '增强 Git 集成，显示行级提交记录与作者信息', installCmd: 'code --install-extension eamodio.gitlens' },
      { name: 'Python', purpose: 'Python 语言支持，提供 IntelliSense/调试与测试', installCmd: 'code --install-extension ms-python.python' },
      { name: 'Live Server', purpose: '本地静态文件服务器，支持修改自动刷新浏览器', installCmd: 'code --install-extension ritwickdey.liveserver' },
      { name: 'Material Icon Theme', purpose: '为文件与文件夹提供美观的 Material 风格图标', installCmd: 'code --install-extension PKief.material-icon-theme' },
    ],
  },

  // ===== JetBrains Toolbox =====
  'jetbrains-toolbox-3.6.1': {
    installSteps: [
      { title: '运行安装程序', desc: '双击 jetbrains-toolbox-3.6.1.85592.exe 启动' },
      { title: '等待自解压', desc: 'Toolbox 会自解压并启动，无需手动选择路径' },
      { title: '登录 JetBrains 账号', desc: '在 Toolbox App 中登录账号以同步许可证' },
      { title: '安装 IDE', desc: '在 Toolbox 中选择需要的 IDE（IntelliJ IDEA、PyCharm 等）点击安装' },
    ],
    swapCommands: [],
  },

  // ===== Git =====
  'git-2.54.0': {
    installSteps: [
      { title: '运行安装程序', desc: '双击 Git-2.54.0-64-bit.exe 启动安装向导' },
      { title: '选择组件', desc: '默认组件即可，点击 Next' },
      { title: '选择默认编辑器', desc: '建议选择 VS Code 作为默认编辑器' },
      { title: '配置 PATH', desc: '选择「Git from the command line and also from 3rd-party software」（推荐）' },
      { title: '完成安装', desc: '点击 Install 开始安装，完成后点击 Finish' },
      { title: '验证安装', desc: '打开命令行执行以下命令确认版本', command: 'git --version' },
    ],
    swapCommands: [
      { title: 'Git 加速设置', command: 'git config --global http.proxy socks5://127.0.0.1:1080\ngit config --global https.proxy socks5://127.0.0.1:1080', desc: '设置 Git 走本地代理（需先启动代理软件，端口按实际修改）' },
      { title: '取消代理', command: 'git config --global --unset http.proxy\ngit config --global --unset https.proxy', desc: '取消 Git 代理配置' },
      { title: '配置用户信息', command: 'git config --global user.name "你的名字"\ngit config --global user.email "你的邮箱"', desc: '设置 Git 提交用户名和邮箱' },
    ],
  },

  // ===== Docker Desktop =====
  'docker-desktop-4.67.0': {
    installSteps: [
      { title: '运行安装程序', desc: '双击 Docker Desktop Installer.exe 启动安装' },
      { title: '接受协议', desc: '勾选接受许可协议，点击 OK' },
      { title: '选择配置', desc: '建议勾选「Use WSL 2 instead of Hyper-V」（推荐）' },
      { title: '等待安装', desc: '安装过程约 2-5 分钟，完成后点击 Close' },
      { title: '重启电脑', desc: '安装完成后需要重启电脑以使 Docker 生效' },
      { title: '验证安装', desc: '重启后启动 Docker Desktop，执行以下命令确认', command: 'docker --version && docker run hello-world' },
    ],
    swapCommands: [
      { title: 'Docker 镜像换源', command: '{\n  "registry-mirrors": [\n    "https://mirror.nju.edu.cn",\n    "https://mirrors.huaweicloud.com"\n  ]\n}', desc: '编辑 Docker Desktop 设置 → Docker Engine，添加 registry-mirrors 配置' },
      { title: '重启 Docker 生效', command: '重启 Docker Desktop', desc: '修改配置后需重启 Docker Desktop 使镜像源生效' },
    ],
  },

  // ===== Postman =====
  'postman-12.18.5': {
    installSteps: [
      { title: '运行安装程序', desc: '双击下载的 Postman 安装包，自动安装到 %LOCALAPPDATA%\\Postman' },
      { title: '登录或注册', desc: '首次启动可选择登录 Postman 账号或跳过使用离线模式' },
      { title: '创建工作区', desc: '点击「New Workspace」创建你的第一个 API 测试工作区' },
      { title: '开始使用', desc: '点击「+」新建请求，输入 API URL 即可开始测试' },
    ],
    swapCommands: [],
  },

  // ===== 7-Zip =====
  '7zip-26.02': {
    installSteps: [
      { title: '运行安装程序', desc: '双击 7z2602-x64.exe 启动安装' },
      { title: '选择安装路径', desc: '默认安装在 C:\\Program Files\\7-Zip，点击 Install' },
      { title: '完成安装', desc: '等待几秒安装完成，点击 Finish' },
      { title: '验证安装', desc: '右键任意文件可见 7-Zip 菜单选项即安装成功' },
    ],
    swapCommands: [],
  },
};

/**
 * 获取软件的专题教程
 * @returns 教程数据，若无匹配返回 null
 */
export function getSoftwareTutorial(software: SoftwareEntry): SoftwareTutorial | null {
  return TUTORIALS[software.id] ?? null;
}
