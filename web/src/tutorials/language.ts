/**
 * 编程语言与 JDK 专题教程（language 分类）
 *
 * 覆盖 Python / Node.js / Go / Rust 及主流 OpenJDK 发行版。
 * 按 software.id 匹配，在软件详情页展示安装指南、换源与插件推荐。
 */
import type { SoftwareTutorial } from './types';

const TUTORIALS: Record<string, SoftwareTutorial> = {
  // ===== Python =====
  'python-3.14.6': {
    installSteps: [
      { title: '运行安装程序', desc: '双击下载的 python-3.14.8-amd64.exe 启动安装' },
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
    firstRun: [
      { title: '升级 pip', desc: '首次使用建议把 pip 升到最新版，避免依赖解析问题', command: 'python -m pip install --upgrade pip' },
      { title: '创建虚拟环境（推荐）', desc: '为每个项目创建独立虚拟环境，隔离依赖', command: 'python -m venv venv' },
      { title: '激活虚拟环境', desc: 'Windows 下激活 venv 后即可在该环境安装依赖', command: 'venv\\Scripts\\activate' },
    ],
    tips: [
      '若命令行提示找不到 python，可改试 py（Windows 的 Python 启动器）',
      '安装向导第一步务必勾选「Add Python to PATH」，否则需手动配置环境变量',
      '不同项目建议使用独立 venv，避免依赖版本互相冲突',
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
    firstRun: [
      { title: '确认 npx 可用', desc: 'npx 随 npm 一同安装，用于临时运行命令行工具', command: 'npx --version' },
      { title: '查看 npm 配置', desc: '确认 registry、prefix 等关键配置是否符合预期', command: 'npm config list' },
    ],
    tips: [
      'Windows 的 MSI 安装器会自动把 node 与 npm 加入 PATH，无需手动配置',
      '全局安装若报权限错误，请用管理员身份打开命令行',
      '本条目为 LTS 长期支持版本，适合生产环境；尝鲜可用 Current 版',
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
    firstRun: [
      { title: '查看 Go 环境', desc: '确认 GOROOT、GOPATH、GOPROXY 等默认配置', command: 'go env' },
      { title: '初始化第一个模块', desc: '在项目目录创建 go.mod，作为工程起点', command: 'go mod init example.com/hello' },
    ],
    tips: [
      'MSI 安装器默认安装到 C:\\Program Files\\Go，并自动把 go 加入 PATH',
      'Go 1.16+ 默认开启模块模式，无需再配置 GOPATH 即可编译',
      '国内建议先按上方命令将 GOPROXY 切到华为云或南大镜像',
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
    firstRun: [
      { title: '更新工具链', desc: '确保使用最新稳定版工具链与组件', command: 'rustup update stable' },
      { title: '安装常用组件', desc: '添加 clippy（静态检查）与 rustfmt（格式化）组件', command: 'rustup component add clippy rustfmt' },
    ],
    tips: [
      'Windows 上 rustup 默认使用 MSVC 工具链，需先安装 Visual Studio C++ 生成工具',
      '安装完成后需重启命令行，使 %USERPROFILE%\\.cargo\\bin 的环境变量生效',
      'cargo add 需要较新的 Cargo；旧版可在 Cargo.toml 的 [dependencies] 手动添加依赖',
    ],
  },

  // ===== OpenJDK 家族（多版本合一）=====
  // 家族父条目教程：供没有独立教程的成员（如 16/18/19/20/22）回退使用，
  // 文案保持版本无关，避免随小版本漂移而失效。
  openjdk: {
    installSteps: [
      { title: '解压下载的安装包', desc: 'Windows 版为 .zip，解压到如 C:\\Program Files\\Java\\jdk-<大版本>（把 <大版本> 换成实际版本号，如 jdk-22）' },
      { title: '设置 JAVA_HOME', desc: '新建系统环境变量 JAVA_HOME，指向解压后的 JDK 目录', command: 'setx JAVA_HOME "C:\\Program Files\\Java\\jdk-22"' },
      { title: '配置 PATH', desc: '把 %JAVA_HOME%\\bin 追加到系统 PATH', command: 'setx PATH "%PATH%;%JAVA_HOME%\\bin"' },
      { title: '验证安装', desc: '重开命令行，能打印出版本号即安装成功', command: 'java -version' },
    ],
    swapCommands: [
      {
        title: 'Maven 换源（华为云）',
        command: 'mkdir -p ~/.m2 && cat > ~/.m2/settings.xml << \'EOF\'\n<settings>\n  <mirrors>\n    <mirror>\n      <id>huawei</id>\n      <name>Huawei Cloud Mirror</name>\n      <url>https://mirrors.huaweicloud.com/repository/maven/public/</url>\n      <mirrorOf>central</mirrorOf>\n    </mirror>\n  </mirrors>\n</settings>\nEOF',
        winCmd: '$m2 = "$env:USERPROFILE\\.m2"\nif (!(Test-Path $m2)) { New-Item -ItemType Directory -Path $m2 }\n@\'\n<settings>\n  <mirrors>\n    <mirror>\n      <id>huawei</id>\n      <name>Huawei Cloud Mirror</name>\n      <url>https://mirrors.huaweicloud.com/repository/maven/public/</url>\n      <mirrorOf>central</mirrorOf>\n    </mirror>\n  </mirrors>\n</settings>\n\'@ | Set-Content -Path "$m2\\settings.xml" -Encoding UTF8',
        desc: '创建/覆盖 ~/.m2/settings.xml，添加华为云 Maven 镜像',
      },
      {
        title: 'Gradle 换源',
        command: 'allprojects {\n  repositories {\n    maven { url \'https://mirrors.huaweicloud.com/repository/maven/public/\' }\n  }\n}',
        desc: '在项目 build.gradle 中加入华为云 Maven 镜像',
      },
    ],
    plugins: [
      { name: 'Lombok', purpose: '注解化消除 Java 样板代码（getter/setter/构造器）', installCmd: '<dependency>\n  <groupId>org.projectlombok</groupId>\n  <artifactId>lombok</artifactId>\n  <version>1.18.34</version>\n  <scope>provided</scope>\n</dependency>' },
      { name: 'Spring Boot', purpose: '快速构建生产级 Java Web 应用', installCmd: '<dependency>\n  <groupId>org.springframework.boot</groupId>\n  <artifactId>spring-boot-starter-web</artifactId>\n  <version>3.3.4</version>\n</dependency>' },
      { name: 'JUnit', purpose: '主流 Java 单元测试框架（JUnit 5 Jupiter）', installCmd: '<dependency>\n  <groupId>org.junit.jupiter</groupId>\n  <artifactId>junit-jupiter</artifactId>\n  <version>5.11.0</version>\n  <scope>test</scope>\n</dependency>' },
    ],
    firstRun: [
      { title: '确认 JAVA_HOME 生效', desc: '重开命令行查看 JAVA_HOME 是否指向解压目录', command: 'echo %JAVA_HOME%' },
      { title: '确认编译器可用', desc: 'javac 能打印版本号即环境配置正确', command: 'javac -version' },
    ],
    tips: [
      'Java 8 / 11 / 17 / 21 / 25 为 LTS 长期支持版本，生产环境优先选择',
      '16 / 18 / 19 / 20 / 22 等非 LTS 版本已停止更新，仅建议用于兼容性测试',
      '多版本共存时，PATH 中 %JAVA_HOME%\\bin 的先后顺序决定默认 java 版本',
      'macOS / Linux 用户解压 .tar.gz 后同样配置 JAVA_HOME 与 PATH 即可',
    ],
  },

  // ===== OpenJDK 25 (Temurin) =====
  'openjdk-25.0.3': {
    installSteps: [
      { title: '解压 ZIP 包', desc: '将下载的 OpenJDK25U-jdk_x64_windows_hotspot_25.0.4.1_1.zip 解压到 C:\\Program Files\\Java\\jdk-25.0.4.1+1' },
      { title: '设置 JAVA_HOME', desc: '系统环境变量中新增 JAVA_HOME 指向 JDK 目录', command: 'setx JAVA_HOME "C:\\Program Files\\Java\\jdk-25.0.4.1+1"' },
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
    firstRun: [
      { title: '确认 JAVA_HOME 生效', desc: '新开命令行查看 JAVA_HOME 是否指向解压目录', command: 'echo %JAVA_HOME%' },
      { title: '确认编译器可用', desc: 'javac 可编译 Java 源码即环境配置正确', command: 'javac -version' },
    ],
    tips: [
      '解压后的目录名包含完整版本号，可重命名为 jdk-25 便于记忆',
      'PATH 中 %JAVA_HOME%\\bin 的顺序决定默认 java 版本，多版本共存时尤为关键',
      '本条目为 Temurin 官方构建的 OpenJDK 25 LTS，下载文件名中的版本可能与页面标题不完全一致，以实际 URL 为准',
    ],
  },

  // ===== OpenJDK 8 (Temurin) =====
  'openjdk8': {
    installSteps: [
      { title: '解压 ZIP 包', desc: '将 OpenJDK8U-jdk_x64_windows_hotspot_8u504b01.zip 解压到 C:\\Program Files\\Java\\jdk8u504-b01' },
      { title: '设置 JAVA_HOME', desc: '系统环境变量新增 JAVA_HOME 指向 JDK 目录', command: 'setx JAVA_HOME "C:\\Program Files\\Java\\jdk8u504-b01"' },
      { title: '配置 PATH', desc: '将 %JAVA_HOME%\\bin 添加到系统 PATH', command: 'setx PATH "%PATH%;%JAVA_HOME%\\bin"' },
      { title: '验证安装', desc: '重启命令行后确认版本，应显示 1.8.0_504', command: 'java -version' },
    ],
    swapCommands: [
      { title: 'Maven 换源（华为云）', command: '<!-- 编辑 ~/.m2/settings.xml，在 <mirrors> 节点内加入 -->\n<mirror>\n  <id>huawei</id>\n  <url>https://mirrors.huaweicloud.com/repository/maven/public/</url>\n  <mirrorOf>central</mirrorOf>\n</mirror>', desc: '在 Maven settings.xml 的 <mirrors> 节点加入华为云镜像' },
    ],
    firstRun: [
      { title: '确认 JAVA_HOME 生效', desc: '新开命令行查看 JAVA_HOME 是否指向解压目录', command: 'echo %JAVA_HOME%' },
    ],
    tips: [
      'JDK 8 版本号显示为 1.8.0_xxx，属正常现象',
      '适合仍需 Java 8 的存量项目与老系统；新项目建议使用 17 或 21',
      'Windows 版为 ZIP 压缩包，解压即用，无需运行安装器',
    ],
  },

  // ===== OpenJDK 11 (Temurin) =====
  'openjdk11': {
    installSteps: [
      { title: '解压 ZIP 包', desc: '将 OpenJDK11U-jdk_x64_windows_hotspot_11.0.32.1_1.zip 解压到 C:\\Program Files\\Java\\jdk-11.0.32.1+1' },
      { title: '设置 JAVA_HOME', desc: '系统环境变量新增 JAVA_HOME 指向 JDK 目录', command: 'setx JAVA_HOME "C:\\Program Files\\Java\\jdk-11.0.32.1+1"' },
      { title: '配置 PATH', desc: '将 %JAVA_HOME%\\bin 添加到系统 PATH', command: 'setx PATH "%PATH%;%JAVA_HOME%\\bin"' },
      { title: '验证安装', desc: '重启命令行后确认版本，应显示 11.0.32', command: 'java -version' },
    ],
    swapCommands: [
      { title: 'Maven 换源（华为云）', command: '<!-- 编辑 ~/.m2/settings.xml，在 <mirrors> 节点内加入 -->\n<mirror>\n  <id>huawei</id>\n  <url>https://mirrors.huaweicloud.com/repository/maven/public/</url>\n  <mirrorOf>central</mirrorOf>\n</mirror>', desc: '在 Maven settings.xml 的 <mirrors> 节点加入华为云镜像' },
    ],
    firstRun: [
      { title: '确认 JAVA_HOME 生效', desc: '新开命令行查看 JAVA_HOME 是否指向解压目录', command: 'echo %JAVA_HOME%' },
    ],
    tips: [
      'JDK 11 是目前企业存量项目使用最广的 LTS 版本之一',
      '下载包为 ZIP 压缩包，解压后配置 JAVA_HOME 与 PATH 即可使用',
      '多版本共存时，可将不同 JDK 的 bin 目录分别配置，按需切换 PATH 顺序',
    ],
  },

  // ===== OpenJDK 17 (Temurin) =====
  'openjdk17': {
    installSteps: [
      { title: '解压 ZIP 包', desc: '将 OpenJDK17U-jdk_x64_windows_hotspot_17.0.20.1_1.zip 解压到 C:\\Program Files\\Java\\jdk-17.0.20.1+1' },
      { title: '设置 JAVA_HOME', desc: '系统环境变量新增 JAVA_HOME 指向 JDK 目录', command: 'setx JAVA_HOME "C:\\Program Files\\Java\\jdk-17.0.20.1+1"' },
      { title: '配置 PATH', desc: '将 %JAVA_HOME%\\bin 添加到系统 PATH', command: 'setx PATH "%PATH%;%JAVA_HOME%\\bin"' },
      { title: '验证安装', desc: '重启命令行后确认版本，应显示 17.0.20', command: 'java -version' },
    ],
    swapCommands: [
      { title: 'Maven 换源（华为云）', command: '<!-- 编辑 ~/.m2/settings.xml，在 <mirrors> 节点内加入 -->\n<mirror>\n  <id>huawei</id>\n  <url>https://mirrors.huaweicloud.com/repository/maven/public/</url>\n  <mirrorOf>central</mirrorOf>\n</mirror>', desc: '在 Maven settings.xml 的 <mirrors> 节点加入华为云镜像' },
    ],
    firstRun: [
      { title: '确认 JAVA_HOME 生效', desc: '新开命令行查看 JAVA_HOME 是否指向解压目录', command: 'echo %JAVA_HOME%' },
    ],
    tips: [
      'Spring Boot 3.x 与许多现代框架的最低要求即为 Java 17',
      '下载包为 ZIP 压缩包，解压即用',
      '若同时安装多个版本，请确保 PATH 中顺序与期望的默认版本一致',
    ],
  },

  // ===== OpenJDK 21 (Temurin) =====
  'openjdk21': {
    installSteps: [
      { title: '解压 ZIP 包', desc: '将 OpenJDK21U-jdk_x64_windows_hotspot_21.0.12.1_1.zip 解压到 C:\\Program Files\\Java\\jdk-21.0.12.1+1' },
      { title: '设置 JAVA_HOME', desc: '系统环境变量新增 JAVA_HOME 指向 JDK 目录', command: 'setx JAVA_HOME "C:\\Program Files\\Java\\jdk-21.0.12.1+1"' },
      { title: '配置 PATH', desc: '将 %JAVA_HOME%\\bin 添加到系统 PATH', command: 'setx PATH "%PATH%;%JAVA_HOME%\\bin"' },
      { title: '验证安装', desc: '重启命令行后确认版本，应显示 21.0.12', command: 'java -version' },
    ],
    swapCommands: [
      { title: 'Maven 换源（华为云）', command: '<!-- 编辑 ~/.m2/settings.xml，在 <mirrors> 节点内加入 -->\n<mirror>\n  <id>huawei</id>\n  <url>https://mirrors.huaweicloud.com/repository/maven/public/</url>\n  <mirrorOf>central</mirrorOf>\n</mirror>', desc: '在 Maven settings.xml 的 <mirrors> 节点加入华为云镜像' },
    ],
    firstRun: [
      { title: '确认 JAVA_HOME 生效', desc: '新开命令行查看 JAVA_HOME 是否指向解压目录', command: 'echo %JAVA_HOME%' },
    ],
    tips: [
      'JDK 21 为 LTS 版本，支持虚拟线程（Project Loom）等新特性',
      '下载包为 ZIP 压缩包，解压后配置环境变量即可',
      '生产环境建议优先选择本 LTS 版本',
    ],
  },

  // ===== Amazon Corretto 21 =====
  'corretto-21.0.12.12.1': {
    installSteps: [
      { title: '解压 ZIP 包', desc: '将 amazon-corretto-21.0.12.12.1-windows-x64-jdk.zip 解压到 C:\\Program Files\\Java\\amazon-corretto-21.0.12.12.1-windows-x64-jdk' },
      { title: '设置 JAVA_HOME', desc: '系统环境变量新增 JAVA_HOME 指向 Corretto 目录', command: 'setx JAVA_HOME "C:\\Program Files\\Java\\amazon-corretto-21.0.12.12.1-windows-x64-jdk"' },
      { title: '配置 PATH', desc: '将 %JAVA_HOME%\\bin 添加到系统 PATH', command: 'setx PATH "%PATH%;%JAVA_HOME%\\bin"' },
      { title: '验证安装', desc: '重启命令行后确认版本，应显示 21.0.12', command: 'java -version' },
    ],
    swapCommands: [
      { title: 'Maven 换源（华为云）', command: '<!-- 编辑 ~/.m2/settings.xml，在 <mirrors> 节点内加入 -->\n<mirror>\n  <id>huawei</id>\n  <url>https://mirrors.huaweicloud.com/repository/maven/public/</url>\n  <mirrorOf>central</mirrorOf>\n</mirror>', desc: '在 Maven settings.xml 的 <mirrors> 节点加入华为云镜像' },
    ],
    firstRun: [
      { title: '确认 JAVA_HOME 生效', desc: '新开命令行查看 JAVA_HOME 是否指向解压目录', command: 'echo %JAVA_HOME%' },
    ],
    tips: [
      'Corretto 由 Amazon 长期免费维护，提供安全更新，可放心用于生产环境',
      'Windows 版为 ZIP 压缩包，解压即用',
      '与标准 OpenJDK 完全兼容，可无缝替换',
    ],
  },

  // ===== Azul Zulu 21 =====
  'zulu-21.0.12.1': {
    installSteps: [
      { title: '解压 ZIP 包', desc: '将 zulu21.52.203-ca-jdk21.0.12.1-win_x64.zip 解压到 C:\\Program Files\\Java\\zulu21.52.203-ca-jdk21.0.12.1-win_x64' },
      { title: '设置 JAVA_HOME', desc: '系统环境变量新增 JAVA_HOME 指向 Zulu 目录', command: 'setx JAVA_HOME "C:\\Program Files\\Java\\zulu21.52.203-ca-jdk21.0.12.1-win_x64"' },
      { title: '配置 PATH', desc: '将 %JAVA_HOME%\\bin 添加到系统 PATH', command: 'setx PATH "%PATH%;%JAVA_HOME%\\bin"' },
      { title: '验证安装', desc: '重启命令行后确认版本，应显示 21.0.12', command: 'java -version' },
    ],
    swapCommands: [
      { title: 'Maven 换源（华为云）', command: '<!-- 编辑 ~/.m2/settings.xml，在 <mirrors> 节点内加入 -->\n<mirror>\n  <id>huawei</id>\n  <url>https://mirrors.huaweicloud.com/repository/maven/public/</url>\n  <mirrorOf>central</mirrorOf>\n</mirror>', desc: '在 Maven settings.xml 的 <mirrors> 节点加入华为云镜像' },
    ],
    firstRun: [
      { title: '确认 JAVA_HOME 生效', desc: '新开命令行查看 JAVA_HOME 是否指向解压目录', command: 'echo %JAVA_HOME%' },
    ],
    tips: [
      'Azul Zulu 为企业级 OpenJDK 发行版，覆盖多平台多架构',
      'Windows 版为 ZIP 压缩包，解压即用',
      '目录名中的 ca 表示 Class-A 认证构建，符合 TCK 规范',
    ],
  },

  // ===== 阿里巴巴 Dragonwell 21 =====
  'dragonwell-21.0.12.0.12.8': {
    installSteps: [
      { title: '解压 ZIP 包', desc: '将 Alibaba_Dragonwell_Standard_21.0.12.0.12.8_x64_windows.zip 解压到 C:\\Program Files\\Java\\Alibaba_Dragonwell_Standard_21.0.12.0.12.8_x64_windows' },
      { title: '设置 JAVA_HOME', desc: '系统环境变量新增 JAVA_HOME 指向 Dragonwell 目录', command: 'setx JAVA_HOME "C:\\Program Files\\Java\\Alibaba_Dragonwell_Standard_21.0.12.0.12.8_x64_windows"' },
      { title: '配置 PATH', desc: '将 %JAVA_HOME%\\bin 添加到系统 PATH', command: 'setx PATH "%PATH%;%JAVA_HOME%\\bin"' },
      { title: '验证安装', desc: '重启命令行后确认版本，应显示 21.0.12', command: 'java -version' },
    ],
    swapCommands: [
      { title: 'Maven 换源（华为云）', command: '<!-- 编辑 ~/.m2/settings.xml，在 <mirrors> 节点内加入 -->\n<mirror>\n  <id>huawei</id>\n  <url>https://mirrors.huaweicloud.com/repository/maven/public/</url>\n  <mirrorOf>central</mirrorOf>\n</mirror>', desc: '在 Maven settings.xml 的 <mirrors> 节点加入华为云镜像' },
    ],
    firstRun: [
      { title: '确认 JAVA_HOME 生效', desc: '新开命令行查看 JAVA_HOME 是否指向解压目录', command: 'echo %JAVA_HOME%' },
    ],
    tips: [
      'Dragonwell 针对大规模分布式 Java 应用做了深度优化，适合国内云原生生产环境',
      'Windows 版为 ZIP 压缩包，解压即用（该发行版未提供 macOS 版本）',
      '与标准 OpenJDK 21 兼容，可直接替换使用',
    ],
  },

  // ===== 腾讯 Kona 21 =====
  'kona-21.0.12': {
    installSteps: [
      { title: '解压 ZIP 包', desc: '将 TencentKona-21.0.12.b1_jdk_windows-x86_64_signed.zip 解压到 C:\\Program Files\\Java\\TencentKona-21.0.12.b1_jdk_windows-x86_64_signed' },
      { title: '设置 JAVA_HOME', desc: '系统环境变量新增 JAVA_HOME 指向 Kona 目录', command: 'setx JAVA_HOME "C:\\Program Files\\Java\\TencentKona-21.0.12.b1_jdk_windows-x86_64_signed"' },
      { title: '配置 PATH', desc: '将 %JAVA_HOME%\\bin 添加到系统 PATH', command: 'setx PATH "%PATH%;%JAVA_HOME%\\bin"' },
      { title: '验证安装', desc: '重启命令行后确认版本，应显示 21.0.12', command: 'java -version' },
    ],
    swapCommands: [
      { title: 'Maven 换源（华为云）', command: '<!-- 编辑 ~/.m2/settings.xml，在 <mirrors> 节点内加入 -->\n<mirror>\n  <id>huawei</id>\n  <url>https://mirrors.huaweicloud.com/repository/maven/public/</url>\n  <mirrorOf>central</mirrorOf>\n</mirror>', desc: '在 Maven settings.xml 的 <mirrors> 节点加入华为云镜像' },
    ],
    firstRun: [
      { title: '确认 JAVA_HOME 生效', desc: '新开命令行查看 JAVA_HOME 是否指向解压目录', command: 'echo %JAVA_HOME%' },
    ],
    tips: [
      '腾讯 Kona 针对大数据与云场景优化，兼容 JDK 21',
      'Windows 版文件名含 signed 标识，为官方签名构建，解压即用',
      '适合国内企业级 Java 服务与大数据组件',
    ],
  },

  // ===== GraalVM Community 21 =====
  'graalvm-21.0.2': {
    installSteps: [
      { title: '解压 ZIP 包', desc: '将 graalvm-community-jdk-21.0.2_windows-x64_bin.zip 解压到 C:\\Program Files\\Java\\graalvm-community-jdk-21.0.2_windows-x64_bin' },
      { title: '设置 JAVA_HOME', desc: '系统环境变量新增 JAVA_HOME 指向 GraalVM 目录', command: 'setx JAVA_HOME "C:\\Program Files\\Java\\graalvm-community-jdk-21.0.2_windows-x64_bin"' },
      { title: '配置 PATH', desc: '将 %JAVA_HOME%\\bin 添加到系统 PATH', command: 'setx PATH "%PATH%;%JAVA_HOME%\\bin"' },
      { title: '验证安装', desc: '重启命令行后确认版本，应显示 21.0.2', command: 'java -version' },
    ],
    swapCommands: [
      { title: 'Maven 换源（华为云）', command: '<!-- 编辑 ~/.m2/settings.xml，在 <mirrors> 节点内加入 -->\n<mirror>\n  <id>huawei</id>\n  <url>https://mirrors.huaweicloud.com/repository/maven/public/</url>\n  <mirrorOf>central</mirrorOf>\n</mirror>', desc: '在 Maven settings.xml 的 <mirrors> 节点加入华为云镜像' },
    ],
    firstRun: [
      { title: '确认 JAVA_HOME 生效', desc: '新开命令行查看 JAVA_HOME 是否指向解压目录', command: 'echo %JAVA_HOME%' },
      { title: '验证 native-image 可用', desc: 'GraalVM 21 内置 native-image，可编译为原生可执行文件', command: 'native-image --version' },
    ],
    tips: [
      'GraalVM 内置 Graal JIT，具备原生镜像（Native Image）能力，可显著提升启动速度',
      '使用 native-image 前需安装 Visual Studio C++ 生成工具（提供链接器）',
      'Windows 版为 ZIP 压缩包，解压后配置 JAVA_HOME 与 PATH 即可',
    ],
  },
};

export default TUTORIALS;
