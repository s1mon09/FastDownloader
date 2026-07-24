import type { SoftwareEntry } from './types';

/**
 * 下载后换源教程数据
 *
 * 根据软件类别和 ID 提供对应的镜像换源命令、Chrome 代理设置等辅助教程。
 * 用户下载软件后在弹窗中看到这些教程，一键复制命令。
 */

export interface TutorialStep {
  /** 步骤标题 */
  title: string;
  /** 命令内容（可复制） */
  command: string;
  /** 说明 */
  desc?: string;
}

export interface DownloadTutorial {
  /** 教程标题 */
  title: string;
  /** 教程图标 */
  icon: string;
  /** 步骤列表 */
  steps: TutorialStep[];
}

/** Chrome 代理绑定教程（通用，所有软件都显示） */
const CHROME_PROXY_TUTORIAL: DownloadTutorial = {
  title: 'Chrome 代理设置',
  icon: '🌐',
  steps: [
    {
      title: '方法一：Chrome 命令行启动带代理',
      command: 'chrome.exe --proxy-server="http://127.0.0.1:7890"',
      desc: '将 7890 替换为你的代理端口，适用于 Clash / V2Ray 等',
    },
    {
      title: '方法二：SwitchyOmega 插件（推荐）',
      command: 'Chrome 扩展商店搜索 "SwitchyOmega" 安装 → 配置代理服务器地址和端口',
      desc: '可灵活切换代理模式，支持自动切换规则',
    },
    {
      title: '方法三：系统代理（影响所有应用）',
      command: 'Windows 设置 → 网络和 Internet → 代理 → 手动设置代理 → 填入 127.0.0.1:7890',
      desc: '设置后所有 HTTP/HTTPS 流量都走代理',
    },
  ],
};

/** 通用下载加速教程 */
const GENERAL_SPEED_TUTORIAL: DownloadTutorial = {
  title: '下载加速技巧',
  icon: '⚡',
  steps: [
    {
      title: '使用 IDM/aria2 多线程下载',
      command: 'aria2c -x 16 -s 16 "下载链接"',
      desc: '16 线程并发下载，速度提升 3-5 倍',
    },
    {
      title: '使用 wget 断点续传',
      command: 'wget -c "下载链接"',
      desc: '-c 参数支持断点续传，网络中断后可继续',
    },
    {
      title: 'PowerShell 多线程下载',
      command: 'Start-BitsTransfer -Source "下载链接" -Destination "文件名"',
      desc: 'BITS 服务支持后台智能传输',
    },
  ],
};

/** 根据软件生成换源教程 */
export function getDownloadTutorials(software: SoftwareEntry): DownloadTutorial[] {
  const tutorials: DownloadTutorial[] = [];

  // 根据软件 ID 或类别生成对应的换源教程
  const id = software.id.toLowerCase();
  const cat = software.category;

  // Python 相关
  if (id.includes('python') || id.includes('pip')) {
    tutorials.push({
      title: 'pip 换源教程',
      icon: '🐍',
      steps: [
        {
          title: '清华源（推荐）',
          command: 'pip config set global.index-url https://pypi.tuna.tsinghua.edu.cn/simple',
          desc: '永久生效，教育网速度最快',
        },
        {
          title: '阿里云源',
          command: 'pip config set global.index-url https://mirrors.aliyun.com/pypi/simple/',
        },
        {
          title: '腾讯云源',
          command: 'pip config set global.index-url https://mirrors.cloud.tencent.com/pypi/simple',
        },
        {
          title: '临时使用（单次）',
          command: 'pip install 包名 -i https://pypi.tuna.tsinghua.edu.cn/simple',
          desc: '不加 global 则只对本次安装生效',
        },
      ],
    });
  }

  // Node.js / npm 相关
  if (id.includes('node') || id.includes('npm') || id.includes('yarn') || id.includes('pnpm')) {
    tutorials.push({
      title: 'npm/yarn/pnpm 换源教程',
      icon: '📦',
      steps: [
        {
          title: 'npm 淘宝源（推荐）',
          command: 'npm config set registry https://registry.npmmirror.com',
          desc: '淘宝 npm 镜像，全国 CDN 加速',
        },
        {
          title: 'yarn 淘宝源',
          command: 'yarn config set registry https://registry.npmmirror.com',
        },
        {
          title: 'pnpm 淘宝源',
          command: 'pnpm config set registry https://registry.npmmirror.com',
        },
        {
          title: '恢复官方源',
          command: 'npm config set registry https://registry.npmjs.org',
        },
      ],
    });
  }

  // Go 相关
  if (id.includes('go') || id.includes('golang')) {
    tutorials.push({
      title: 'Go 模块代理换源',
      icon: '🔵',
      steps: [
        {
          title: '阿里云 GOPROXY（推荐）',
          command: 'go env -w GOPROXY=https://mirrors.aliyun.com/goproxy/,direct',
          desc: '阿里云提供，全国 CDN 加速',
        },
        {
          title: '七牛云 GOPROXY',
          command: 'go env -w GOPROXY=https://goproxy.cn,direct',
        },
        {
          title: '开启 Go Modules',
          command: 'go env -w GO111MODULE=on',
        },
      ],
    });
  }

  // Rust 相关
  if (id.includes('rust') || id.includes('cargo')) {
    tutorials.push({
      title: 'Cargo 换源教程',
      icon: '🦀',
      steps: [
        {
          title: '清华源（推荐）',
          command:
            '[source.crates-io]\nreplace-with = "tuna"\n\n[source.tuna]\nregistry = "sparse+https://mirrors.tuna.tsinghua.edu.cn/crates.io-index/"',
          desc: '写入 ~/.cargo/config.toml 文件',
        },
        {
          title: '阿里云源',
          command:
            '[source.crates-io]\nreplace-with = "ustc"\n\n[source.ustc]\nregistry = "sparse+https://mirrors.ustc.edu.cn/crates.io-index/"',
        },
      ],
    });
  }

  // Java/Maven 相关
  if (id.includes('java') || id.includes('jdk') || id.includes('maven') || id.includes('openjdk')) {
    tutorials.push({
      title: 'Maven 换源教程',
      icon: '☕',
      steps: [
        {
          title: '阿里云源（推荐）',
          command:
            '<settings>\n  <mirrors>\n    <mirror>\n      <id>aliyun</id>\n      <mirrorOf>central</mirrorOf>\n      <url>https://maven.aliyun.com/repository/public</url>\n    </mirror>\n  </mirrors>\n</settings>',
          desc: '写入 ~/.m2/settings.xml 文件',
        },
        {
          title: '腾讯云源',
          command:
            '<mirror>\n  <id>tencent</id>\n  <mirrorOf>central</mirrorOf>\n  <url>https://mirrors.cloud.tencent.com/maven/</url>\n</mirror>',
        },
      ],
    });
  }

  // Docker 相关
  if (id.includes('docker')) {
    tutorials.push({
      title: 'Docker 镜像换源',
      icon: '🐳',
      steps: [
        {
          title: '配置 Docker Hub 镜像加速',
          command:
            'sudo tee /etc/docker/daemon.json << EOF\n{\n  "registry-mirrors": [\n    "https://mirror.ccs.tencentyun.com",\n    "https://docker.mirrors.ustc.edu.cn"\n  ]\n}\nEOF',
          desc: '写入后执行 sudo systemctl restart docker',
        },
        {
          title: 'Windows Docker Desktop',
          command: 'Docker Desktop → Settings → Docker Engine → 添加 "registry-mirrors" 配置',
        },
      ],
    });
  }

  // Git 相关
  if (id.includes('git')) {
    tutorials.push({
      title: 'Git 加速设置',
      icon: '🔧',
      steps: [
        {
          title: 'GitHub 镜像加速（clone）',
          command: 'git clone https://mirror.ghproxy.com/https://github.com/user/repo.git',
          desc: '通过 ghproxy 镜像加速 GitHub 仓库克隆',
        },
        {
          title: 'Git 全局代理（走本地代理）',
          command: 'git config --global http.proxy http://127.0.0.1:7890\ngit config --global https.proxy http://127.0.0.1:7890',
          desc: '需要本地有代理软件运行',
        },
        {
          title: '取消 Git 代理',
          command: 'git config --global --unset http.proxy\ngit config --global --unset https.proxy',
        },
      ],
    });
  }

  // 浏览器类：显示代理教程
  if (cat === 'browser' || id.includes('chrome') || id.includes('firefox') || id.includes('edge') || id.includes('brave')) {
    tutorials.push(CHROME_PROXY_TUTORIAL);
  }

  // 通用加速教程（所有软件都显示）
  tutorials.push(GENERAL_SPEED_TUTORIAL);

  // 如果没有特定教程，也显示 Chrome 代理教程
  if (tutorials.length <= 1) {
    tutorials.unshift(CHROME_PROXY_TUTORIAL);
  }

  return tutorials;
}
