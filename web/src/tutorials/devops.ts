/**
 * DevOps 类软件专题教程
 *
 * 覆盖 id：helm-3.19.0、terraform-1.14.0、k9s-0.51.0、docker-compose-2.41.0、cloudflared-2026.9.3
 * 安装包文件名与 workers/src/data/catalog.json 的 platformUrls 保持一致。
 * 换源仅使用「华为云 mirrors.huaweicloud.com」与「南京大学 mirror.nju.edu.cn」。
 */
import type { SoftwareTutorial } from './types';

const TUTORIALS: Record<string, SoftwareTutorial> = {
  // ============================== Helm ==============================
  'helm-3.19.0': {
    installSteps: [
      {
        title: '下载对应系统的安装包',
        desc:
          'Windows 下载 helm-v3.19.0-windows-amd64.zip；macOS 下载 helm-v3.19.0-darwin-amd64.tar.gz；' +
          'Linux 下载 helm-v3.19.0-linux-amd64.tar.gz。',
      },
      {
        title: '解压，找到 helm 可执行文件',
        desc:
          'Windows 用 PowerShell 解压，压缩包内的 windows-amd64 目录里有 helm.exe；' +
          'macOS / Linux 用 tar 解压，压缩包内的对应目录里有 helm 可执行文件。',
        command:
          'Windows: Expand-Archive helm-v3.19.0-windows-amd64.zip -DestinationPath .\n' +
          'Linux/macOS: tar -xzf helm-v3.19.0-linux-amd64.tar.gz',
      },
      {
        title: '把 helm 加入 PATH',
        desc:
          'Windows：新建一个固定文件夹（如 C:\\tools\\helm），把 helm.exe 放进去，再把这个文件夹加入「系统环境变量 → Path」，最后重新打开终端；' +
          'macOS / Linux：把 helm 移动到 /usr/local/bin。',
        command: 'sudo mv linux-amd64/helm /usr/local/bin/',
      },
      {
        title: '验证安装',
        desc: '重新打开终端，运行下面命令，能打印出版本号即安装成功。',
        command: 'helm version',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '确认能访问集群',
        desc:
          'helm 默认读取 ~/.kube/config。先确保 kubectl 能连上集群（配置好的 kubeconfig），' +
          '否则 helm list 会报找不到集群。',
        command: 'kubectl cluster-info',
      },
      {
        title: '添加常用 Chart 仓库',
        desc: '添加一个常用仓库并更新索引，之后就能直接 helm install 安装 Chart。',
        command: 'helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx && helm repo update',
      },
    ],
    tips: [
      '查看已安装的 Release：helm list --all-namespaces',
      '安装时建议加 --namespace 指定命名空间，避免都堆在 default',
      '回滚到上一个版本：helm rollback <release> <revision>',
    ],
  },

  // ============================== Terraform ==============================
  'terraform-1.14.0': {
    installSteps: [
      {
        title: '下载对应系统的安装包',
        desc:
          'Windows 下载 terraform_1.14.0_windows_amd64.zip；macOS 下载 terraform_1.14.0_darwin_amd64.zip；' +
          'Linux 下载 terraform_1.14.0_linux_amd64.zip。三个平台都是 zip 包，里面只有一个可执行文件。',
      },
      {
        title: '解压，得到 terraform 可执行文件',
        desc:
          'Windows 解压后是 terraform.exe；macOS / Linux 解压后是名为 terraform 的可执行文件。',
        command:
          'Windows: Expand-Archive terraform_1.14.0_windows_amd64.zip -DestinationPath .\n' +
          'Linux/macOS: unzip terraform_1.14.0_linux_amd64.zip',
      },
      {
        title: '把 terraform 加入 PATH',
        desc:
          'Windows：新建一个固定文件夹（如 C:\\tools\\terraform），把 terraform.exe 放进去，再把这个文件夹加入「系统环境变量 → Path」，最后重新打开终端；' +
          'macOS / Linux：把 terraform 移动到 /usr/local/bin。',
        command: 'sudo mv terraform /usr/local/bin/',
      },
      {
        title: '验证安装',
        desc: '重新打开终端，运行下面命令，能打印出版本号即安装成功。',
        command: 'terraform -version',
      },
    ],
    swapCommands: [],
    plugins: [
      {
        name: 'hashicorp/aws',
        purpose: '管理 AWS 云资源的官方 Provider，terraform init 时会自动下载。',
        installCmd: 'terraform providers mirror ./vendor   # 或直接在配置中声明后执行 terraform init',
      },
      {
        name: 'hashicorp/random',
        purpose: '生成随机值（密码、后缀等），常用于资源命名，几乎所有项目都会用到。',
        installCmd: 'terraform providers mirror ./vendor   # 或直接在配置中声明后执行 terraform init',
      },
    ],
    firstRun: [
      {
        title: '写一个最简单的配置文件',
        desc: '新建目录并创建 main.tf，声明 provider 与资源。下面是一个最小示例。',
        command:
          'terraform {\n  required_providers {\n    random = { source = "hashicorp/random" }\n  }\n}\n' +
          'resource "random_pet" "example" {}',
      },
      {
        title: '初始化并预览',
        desc:
          '在配置文件所在目录执行 terraform init 下载 provider；首次使用后可用 plan 预览将要创建的资源，' +
          '确认无误再 apply。',
        command: 'terraform init && terraform plan',
      },
    ],
    tips: [
      'terraform apply 前先 terraform plan 预览，避免误建误删',
      'provider 下载慢时，可配置缓存目录 TF_PLUGIN_CACHE_DIR 减少重复下载',
      '团队协作建议把 .terraform/ 和 state 文件排除出 Git',
    ],
  },

  // ============================== k9s ==============================
  'k9s-0.51.0': {
    installSteps: [
      {
        title: '下载对应系统的安装包',
        desc:
          'Windows 下载 k9s_Windows_amd64.zip；macOS 下载 k9s_Darwin_amd64.tar.gz；' +
          'Linux 下载 k9s_Linux_amd64.tar.gz。注意 Windows 包名是 amd64，不是 x86_64。',
      },
      {
        title: '解压，找到 k9s 可执行文件',
        desc:
          'Windows 用 PowerShell 解压，得到 k9s.exe；macOS / Linux 用 tar 解压，得到 k9s 可执行文件。',
        command:
          'Windows: Expand-Archive k9s_Windows_amd64.zip -DestinationPath .\n' +
          'Linux/macOS: tar -xzf k9s_Linux_amd64.tar.gz',
      },
      {
        title: '把 k9s 加入 PATH',
        desc:
          'Windows：新建一个固定文件夹（如 C:\\tools\\k9s），把 k9s.exe 放进去，再把这个文件夹加入「系统环境变量 → Path」，最后重新打开终端；' +
          'macOS / Linux：把 k9s 移动到 /usr/local/bin 并赋予执行权限。',
        command: 'sudo mv k9s /usr/local/bin/ && sudo chmod +x /usr/local/bin/k9s',
      },
      {
        title: '验证安装',
        desc: '重新打开终端，运行下面命令，能打印出版本号即安装成功。',
        command: 'k9s version',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '确认 kubeconfig 就绪',
        desc:
          'k9s 依赖 kubectl 的配置（默认 ~/.kube/config）。先确认当前上下文指向目标集群，' +
          '否则 k9s 启动后看不到任何资源。',
        command: 'kubectl config current-context',
      },
      {
        title: '启动 k9s',
        desc: '在终端直接运行 k9s 会进入全屏界面，默认展示 default 命名空间下的 Pod 列表。',
        command: 'k9s',
      },
    ],
    tips: [
      '常用快捷键：: 切换资源类型，d describe，l 看日志，Esc 返回，q 退出',
      '按 0 查看所有命名空间，或 :namespace <名称> 切换',
      '找不到集群时检查 KUBECONFIG 环境变量是否指向正确配置文件',
    ],
  },

  // ============================== Docker Compose ==============================
  'docker-compose-2.41.0': {
    installSteps: [
      {
        title: '下载对应系统的可执行文件',
        desc:
          'Windows 下载 docker-compose-windows-x86_64.exe；macOS 下载 docker-compose-darwin-x86_64；' +
          'Linux 下载 docker-compose-linux-x86_64。这是 Compose V2 的独立二进制文件。',
      },
      {
        title: '安装为 Docker CLI 插件',
        desc:
          'Compose V2 以 docker compose 子命令形式使用：把它放进 Docker 的 cli-plugins 目录并命名为 docker-compose。' +
          'Windows 目录为 %USERPROFILE%\\.docker\\cli-plugins\\docker-compose.exe；macOS / Linux 为 ~/.docker/cli-plugins/docker-compose。需要先安装好 Docker Engine（Docker Desktop）。',
        command:
          'mkdir -p ~/.docker/cli-plugins && mv docker-compose-linux-x86_64 ~/.docker/cli-plugins/docker-compose && ' +
          'chmod +x ~/.docker/cli-plugins/docker-compose',
      },
      {
        title: '确认 Docker 已运行',
        desc: 'docker compose 依赖 Docker Engine，先确认 Docker 服务已启动，命令能正常返回。',
        command: 'docker info',
      },
      {
        title: '验证安装',
        desc: '重新打开终端，运行下面命令，能打印出版本号即安装成功。',
        command: 'docker compose version',
      },
    ],
    swapCommands: [
      {
        title: 'Docker apt 源换成华为云（Linux 安装 Docker 前）',
        command:
          "sudo sed -i.bak 's|//download.docker.com|//mirrors.huaweicloud.com/docker-ce|g' /etc/apt/sources.list.d/docker.list && sudo apt update",
        desc:
          'Linux 安装 Docker Engine 时可用：把 apt 里的 Docker 官方源换成华为云镜像，安装/升级更快' +
          '（原文件会备份为 docker.list.bak）。',
        platforms: ['linux'],
      },
      {
        title: 'Docker apt 源换成南京大学（Linux 安装 Docker 前）',
        command:
          "sudo sed -i.bak 's|//download.docker.com|//mirror.nju.edu.cn/docker-ce|g' /etc/apt/sources.list.d/docker.list && sudo apt update",
        desc: '华为云源较慢时可改用南京大学镜像。',
        platforms: ['linux'],
      },
    ],
    firstRun: [
      {
        title: '编写 docker-compose.yml',
        desc: '在项目目录新建 docker-compose.yml，用 YAML 描述服务、镜像、端口与数据卷。',
        command:
          'services:\n  web:\n    image: nginx:latest\n    ports:\n      - "8080:80"',
      },
      {
        title: '启动容器',
        desc: '在 docker-compose.yml 所在目录执行，即可按配置拉取镜像并后台启动全部服务。',
        command: 'docker compose up -d',
      },
    ],
    tips: [
      '常用命令：docker compose up -d（启动）、down（停止并删除）、logs -f（看日志）',
      '旧写法 docker-compose（带横线）是 V1，已停止维护，建议统一用 docker compose',
      '镜像拉取慢时可配置 Docker 镜像加速器',
    ],
  },

  // ============================== cloudflared ==============================
  'cloudflared-2026.9.3': {
    installSteps: [
      {
        title: '下载对应系统的可执行文件',
        desc:
          'Windows 下载 cloudflared-windows-amd64.exe；macOS 下载 cloudflared-darwin-amd64.tgz；' +
          'Linux 下载 cloudflared-linux-amd64。',
      },
      {
        title: '重命名 / 解压并赋予执行权限',
        desc:
          'Windows 把 cloudflared-windows-amd64.exe 改名为 cloudflared.exe；macOS 用 tar 解压 tgz 得到 cloudflared；' +
          'Linux 的可执行文件改名为 cloudflared 并赋予执行权限。',
        command:
          'macOS: tar -xzf cloudflared-darwin-amd64.tgz\n' +
          'Linux: mv cloudflared-linux-amd64 cloudflared && chmod +x cloudflared',
      },
      {
        title: '把 cloudflared 加入 PATH',
        desc:
          'Windows：新建一个固定文件夹（如 C:\\tools\\cloudflared），把 cloudflared.exe 放进去，再把这个文件夹加入「系统环境变量 → Path」，最后重新打开终端；' +
          'macOS / Linux：把 cloudflared 移动到 /usr/local/bin。',
        command: 'sudo mv cloudflared /usr/local/bin/',
      },
      {
        title: '验证安装',
        desc: '重新打开终端，运行下面命令，能打印出版本号即安装成功。',
        command: 'cloudflared --version',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '登录并授权 Cloudflare 账号',
        desc:
          '执行后会打开浏览器，选择要使用 Tunnel 的域名并授权。首次登录会在本机生成凭证文件。',
        command: 'cloudflared tunnel login',
      },
      {
        title: '创建并运行隧道',
        desc:
          '创建一个命名隧道，然后把本地服务地址配置进去即可对外暴露（也可用 cloudflared tunnel run 配合配置文件启动）。',
        command: 'cloudflared tunnel create my-tunnel',
      },
    ],
    tips: [
      '快速临时分享本地端口（无需登录）：cloudflared tunnel --url http://localhost:8080',
      '凭证文件默认存放在 ~/.cloudflared（Windows 为 %USERPROFILE%\\.cloudflared）',
      '把 tunnel 注册为系统服务可实现开机自启：cloudflared service install',
    ],
  },
};

export default TUTORIALS;
