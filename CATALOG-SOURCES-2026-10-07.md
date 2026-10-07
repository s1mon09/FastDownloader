# 软件目录新增条目来源记录

**核验日期：2026-10-07（UTC+08:00）**。版本信息来自项目/厂商官方发布页、文档或 API。已列官方链接经 HEAD 核验可访问；包大小只在对应表格单元有记录的资产上确认。目录用 `platformUrls` 表示操作系统，并对已核验的软件使用 `architectureUrls` 分别维护 CPU 架构资产。

## 版本来源

| 软件 | 类别 | 核验稳定版 | 版本来源与自动同步方式 | Windows 默认包 |
| --- | --- | --- | --- | ---: |
| Kotlin 命令行编译器 | language | 2.4.20 | [JetBrains Kotlin Releases](https://github.com/JetBrains/kotlin/releases/latest)；GitHub Releases `JetBrains/kotlin` | 89,729,132 B |
| Kubernetes kubectl | devops | 1.37.1 | [stable.txt](https://dl.k8s.io/release/stable.txt)；从官方纯文本提取版本 | 63,456,768 B |
| AWS CLI v2 | cli | 2.37.9 | [AWS 官方 v2 CHANGELOG](https://raw.githubusercontent.com/aws/aws-cli/v2/CHANGELOG.rst)；解析首个正式版标题 | 50,057,216 B |
| Zed | editor | 1.22.0 | [Zed GitHub Releases](https://github.com/zed-industries/zed/releases/latest)；匹配三平台 x64 资产 | 84,005,568 B |
| Insomnia | tool | 13.3.0 | [Kong 官方 Releases API](https://api.github.com/repos/Kong/insomnia/releases?per_page=10)；筛选 `core@` 正式版并提取版本 | 524,800,768 B |

## 官方下载地址与验证大小

| 软件 | 平台 | 官方下载直链 | 大小 |
| --- | --- | --- | ---: |
| Kotlin 编译器 | Windows / macOS / Linux | <https://github.com/JetBrains/kotlin/releases/download/v2.4.20/kotlin-compiler-2.4.20.zip> | 89,729,132 B |
| kubectl | Windows x64 | <https://dl.k8s.io/release/v1.37.1/bin/windows/amd64/kubectl.exe> | 63,456,768 B |
| kubectl | Windows ARM64 | <https://dl.k8s.io/release/v1.37.1/bin/windows/arm64/kubectl.exe> | HEAD 已核验 |
| kubectl | macOS Intel x64 | <https://dl.k8s.io/release/v1.37.1/bin/darwin/amd64/kubectl> | 63,190,160 B |
| kubectl | macOS ARM64 | <https://dl.k8s.io/release/v1.37.1/bin/darwin/arm64/kubectl> | HEAD 已核验 |
| kubectl | Linux x64 | <https://dl.k8s.io/release/v1.37.1/bin/linux/amd64/kubectl> | 61,886,626 B |
| kubectl | Linux ARM64 | <https://dl.k8s.io/release/v1.37.1/bin/linux/arm64/kubectl> | HEAD 已核验 |
| AWS CLI v2 | Windows x64 | <https://awscli.amazonaws.com/AWSCLIV2.msi> | 50,057,216 B |
| AWS CLI v2 | macOS | <https://awscli.amazonaws.com/AWSCLIV2.pkg> | 60,623,265 B |
| AWS CLI v2 | Linux x64 | <https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip> | 74,061,592 B |
| Zed | Windows x64 | <https://github.com/zed-industries/zed/releases/download/v1.22.0/Zed-x86_64.exe> | 84,005,568 B |
| Zed | macOS Intel x64 | <https://github.com/zed-industries/zed/releases/download/v1.22.0/Zed-x86_64.dmg> | 130,906,586 B |
| Zed | Linux x64 | <https://github.com/zed-industries/zed/releases/download/v1.22.0/zed-linux-x86_64.tar.gz> | 125,529,682 B |
| Insomnia | Windows | <https://github.com/Kong/insomnia/releases/download/core%4013.3.0/Insomnia.Core-nsis-13.3.0.exe> | 524,800,768 B |
| Insomnia | macOS | <https://github.com/Kong/insomnia/releases/download/core%4013.3.0/Insomnia.Core-13.3.0.dmg> | 380,807,655 B |
| Insomnia | Linux Debian/Ubuntu | <https://github.com/Kong/insomnia/releases/download/core%4013.3.0/Insomnia.Core-13.3.0.deb> | 427,330,664 B |

## 官方文档与使用注意

| 软件 | 官方依据与平台注意事项 |
| --- | --- |
| Kotlin 编译器 | [命令行编译器文档](https://kotlinlang.org/docs/command-line.html)、[发布说明](https://kotlinlang.org/docs/releases.html)。三个平台共用独立编译器 ZIP，需另备兼容 JDK；不是按操作系统分别构建的安装器。 |
| kubectl | [Windows 安装](https://kubernetes.io/docs/tasks/tools/install-kubectl-windows/)、[macOS 安装](https://kubernetes.io/docs/tasks/tools/install-kubectl-macos/)、[Linux 安装](https://kubernetes.io/docs/tasks/tools/install-kubectl-linux/)、[版本兼容说明](https://kubernetes.io/docs/reference/kubectl/)。目录已为 Windows、macOS、Linux 配置 amd64 与 arm64 官方二进制；版本需在官方支持范围内匹配目标集群控制平面。 |
| AWS CLI v2 | [官方下载页](https://aws.amazon.com/cli/)、[官方安装文档](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)。安装包是 `latest` 固定直链，不按版本号固定历史文件，因此目录关闭历史版本选择；展示版本从 AWS 官方 v2 changelog 解析。 |
| Zed | [下载页](https://zed.dev/download)、[安装文档](https://zed.dev/docs/installation)、[Linux 要求](https://zed.dev/docs/linux)。目录选择 x64 资产；Linux 构建需要满足 Vulkan 1.3、桌面 portal 与 glibc 等运行要求。官方 Release 还提供 Apple Silicon 资产。 |
| Insomnia | [官方主页](https://insomnia.rest/)、[下载页](https://insomnia.rest/download)、[开发者文档](https://developer.konghq.com/insomnia/)。Linux 配置为官方 Debian/Ubuntu `.deb` 包。稳定 tag 带 `core@` 前缀，项目通用版本规范化器不会删除该前缀，因此在 JSON API 配置中显式提取纯数字版本。 |

## 维护方式

新软件先加入 `workers/src/data/catalog.json`，再在对应的 `scripts/enrichments/{language,devops,cli,editor,tool}.mjs` 中配置多平台 URL 和版本源，最后运行 `node scripts/enrich-catalog.mjs`。脚本会校验 enrichment 配置并同步 `shared/catalog.json`。

kubectl 已通过 `architectureUrls` 覆盖 Windows/macOS/Linux 的 x64 与 ARM64。Zed 当前配置使用 x64 资产；若以后增加其他架构，需先核验对应官方资产并补齐数据与回归测试，不能将缺失架构默认为兼容。
