/**
 * 镜像源与软件配置
 * 与前端 app.js 中 SOFTWARE_DATA 保持一致
 */
import type { Software, Mirror } from './types';

/** 构建镜像源对象 */
function m(id: string, name: string, baseUrl: string, region = '国内'): Mirror {
  return { id, name, baseUrl, region };
}

/** 全部支持的软件列表 */
const SOFTWARE_LIST: Software[] = [
  {
    id: 'python',
    name: 'Python',
    description: '简洁优雅的通用编程语言，广泛用于数据科学、Web 开发、自动化脚本。',
    category: 'language',
    icon: '🐍',
    homepage: 'https://www.python.org/',
    mirrors: [
      m('huawei', '华为云', 'https://mirrors.huaweicloud.com/python/'),
      m('tuna', '清华大学', 'https://mirrors.tuna.tsinghua.edu.cn/python/'),
      m('ustc', '中国科学技术大学', 'https://mirrors.ustc.edu.cn/python/'),
      m('nju', '南京大学', 'https://mirrors.nju.edu.cn/python/'),
      m('bfsu', '北京外国语大学', 'https://mirrors.bfsu.edu.cn/python/'),
    ],
  },
  {
    id: 'node',
    name: 'Node.js',
    description: '基于 V8 引擎的 JavaScript 运行时，用于构建高性能服务端应用。',
    category: 'language',
    icon: '🟢',
    homepage: 'https://nodejs.org/',
    mirrors: [
      m('npmmirror', 'npmmirror', 'https://npmmirror.com/mirrors/node/'),
      m('huawei', '华为云', 'https://mirrors.huaweicloud.com/nodejs/'),
      m('tuna', '清华大学', 'https://mirrors.tuna.tsinghua.edu.cn/nodejs-release/'),
    ],
  },
  {
    id: 'go',
    name: 'Go',
    description: 'Google 出品的高效、简洁、并发友好的编译型语言。',
    category: 'language',
    icon: '🐹',
    homepage: 'https://go.dev/',
    mirrors: [
      m('golangcn', 'Go 语言中国', 'https://golang.google.cn/dl/'),
      m('aliyun', '阿里云', 'https://mirrors.aliyun.com/golang/'),
      m('ustc', '中国科学技术大学', 'https://mirrors.ustc.edu.cn/golang/'),
    ],
  },
  {
    id: 'rust',
    name: 'Rust',
    description: '注重安全、并发与性能的系统编程语言，无 GC 内存安全。',
    category: 'language',
    icon: '🦀',
    homepage: 'https://www.rust-lang.org/',
    mirrors: [
      m('ustc', '中国科学技术大学', 'https://mirrors.ustc.edu.cn/rust-static/dist/'),
      m('tuna', '清华大学', 'https://mirrors.tuna.tsinghua.edu.cn/rust-dist/'),
      m('rsproxy', '字节跳动 rsproxy', 'https://rsproxy.cn/dist/'),
    ],
  },
  {
    id: 'openjdk',
    name: 'OpenJDK',
    description: 'Java 平台开源实现，通过 Adoptium 提供 LTS 和最新版本构建。',
    category: 'language',
    icon: '☕',
    homepage: 'https://adoptium.net/',
    mirrors: [
      m('huawei', '华为云', 'https://mirrors.huaweicloud.com/openjdk/'),
      m('tuna', '清华大学', 'https://mirrors.tuna.tsinghua.edu.cn/Adoptium/'),
      m('aliyun', '阿里云', 'https://mirrors.aliyun.com/adoptium/'),
    ],
  },
  {
    id: 'dotnet',
    name: '.NET',
    description: '微软跨平台开发平台，支持构建云、桌面、移动和 IoT 应用。',
    category: 'language',
    icon: '🔵',
    homepage: 'https://dotnet.microsoft.com/',
    mirrors: [
      m('microsoft', '微软官方 CDN', 'https://dotnetcli.azureedge.net/dotnet/Runtime/'),
    ],
  },
  {
    id: 'chrome',
    name: 'Chrome',
    description: 'Chrome for Testing，用于自动化测试的 Chrome 独立版本。',
    category: 'tool',
    icon: '🌍',
    homepage: 'https://googlechromelabs.github.io/chrome-for-testing/',
    mirrors: [
      m('cft', 'Chrome for Testing', 'https://googlechromelabs.github.io/chrome-for-testing/known-good-versions-with-downloads.json'),
    ],
  },
  {
    id: 'vscode',
    name: 'VS Code',
    description: '微软出品的轻量级、可扩展的跨平台代码编辑器。',
    category: 'tool',
    icon: '📝',
    homepage: 'https://code.visualstudio.com/',
    mirrors: [
      m('microsoft', '微软官方 CDN', 'https://update.code.visualstudio.com/api/releases/stable'),
    ],
  },
  {
    id: 'git',
    name: 'Git for Windows',
    description: 'Windows 平台的 Git 版本控制工具，含 Git Bash 和 GUI。',
    category: 'tool',
    icon: '🔀',
    homepage: 'https://git-scm.com/',
    mirrors: [
      m('huawei', '华为云', 'https://mirrors.huaweicloud.com/git-for-windows/'),
      m('tuna', '清华大学', 'https://mirrors.tuna.tsinghua.edu.cn/git-for-windows/'),
      m('aliyun', '阿里云', 'https://mirrors.aliyun.com/git-for-windows/'),
    ],
  },
  {
    id: 'docker',
    name: 'Docker',
    description: '容器化开发与部署工具，包含 Docker Desktop 和 Docker CE。',
    category: 'tool',
    icon: '🐳',
    homepage: 'https://www.docker.com/',
    mirrors: [
      m('aliyun', '阿里云', 'https://mirrors.aliyun.com/docker-ce/'),
      m('ustc', '中国科学技术大学', 'https://mirrors.ustc.edu.cn/docker-ce/'),
    ],
  },
];

/** 获取全部软件列表 */
export function getSoftwareList(): Software[] {
  return SOFTWARE_LIST;
}

/** 按 id 获取单个软件 */
export function getSoftwareById(id: string): Software | undefined {
  return SOFTWARE_LIST.find((s) => s.id === id);
}
