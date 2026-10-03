/**
 * 运行时环境专题教程（runtime 分类）
 *
 * 覆盖 Miniconda / Bun / Deno 等脚本语言运行时。
 * 按 software.id 匹配，在软件详情页展示安装指南、换源与插件推荐。
 */
import type { SoftwareTutorial } from './types';

const TUTORIALS: Record<string, SoftwareTutorial> = {
  // ===== Miniconda =====
  'miniconda-23.1.0': {
    installSteps: [
      { title: '运行安装程序', desc: '双击下载的 Miniconda3-py310_23.1.0-1-Windows-x86_64.exe 启动安装向导' },
      { title: '接受许可协议', desc: '点击 I Agree 接受许可协议' },
      { title: '选择安装范围', desc: '选择 Just Me（仅当前用户）或 All Users（需管理员权限），点击 Next' },
      { title: '选择安装目录', desc: '默认安装在 C:\\Users\\<用户名>\\miniconda3，也可自行修改，点击 Next' },
      { title: '完成安装', desc: '点击 Install 开始安装，等待完成后点击 Finish；建议保留「Register Miniconda3 as my default Python」选项' },
      { title: '验证安装', desc: '打开开始菜单中的「Anaconda Prompt (miniconda3)」执行以下命令确认版本', command: 'conda --version' },
    ],
    swapCommands: [
      {
        title: 'conda 换源（华为云）',
        command: 'conda config --add default_channels https://mirrors.huaweicloud.com/anaconda/pkgs/main\nconda config --add default_channels https://mirrors.huaweicloud.com/anaconda/pkgs/r\nconda config --add default_channels https://mirrors.huaweicloud.com/anaconda/pkgs/msys2\nconda config --set show_channel_urls yes',
        desc: '把 conda 默认频道切换到华为云 anaconda 镜像；若重复执行会产生重复项，可先用 conda config --remove-key default_channels 清空',
      },
      {
        title: 'conda 换源（南京大学）',
        command: 'conda config --add default_channels https://mirror.nju.edu.cn/anaconda/pkgs/main\nconda config --add default_channels https://mirror.nju.edu.cn/anaconda/pkgs/r\nconda config --add default_channels https://mirror.nju.edu.cn/anaconda/pkgs/msys2\nconda config --set show_channel_urls yes',
        desc: '把 conda 默认频道切换到南京大学 anaconda 镜像',
      },
      {
        title: 'pip 永久换源（华为云）',
        command: 'pip config set global.index-url https://mirrors.huaweicloud.com/repository/pypi/simple',
        desc: 'Miniconda 自带 pip，设置后 pip install 默认走华为云镜像',
      },
      {
        title: 'pip 永久换源（南京大学）',
        command: 'pip config set global.index-url https://mirror.nju.edu.cn/pypi/web/simple',
        desc: '设置后 pip install 默认走南大镜像',
      },
      {
        title: '恢复官方源',
        command: 'conda config --remove-key default_channels\npip config unset global.index-url',
        desc: '取消 conda 与 pip 的镜像配置，恢复官方默认源',
      },
    ],
    plugins: [
      { name: 'NumPy', purpose: '科学计算基础库，提供多维数组与数值运算能力', installCmd: 'conda install numpy' },
      { name: 'pandas', purpose: '数据分析与处理库，提供 DataFrame 等高效数据结构', installCmd: 'conda install pandas' },
      { name: 'SciPy', purpose: '科学计算库，提供优化、积分、信号处理等算法', installCmd: 'conda install scipy' },
      { name: 'Matplotlib', purpose: '绘图与数据可视化库，支持多种图表与交互式图形', installCmd: 'conda install matplotlib' },
      { name: 'scikit-learn', purpose: '经典机器学习库，覆盖分类、回归、聚类等算法', installCmd: 'conda install scikit-learn' },
      { name: 'Jupyter', purpose: '交互式笔记本环境，适合数据分析与教学演示', installCmd: 'conda install jupyter' },
    ],
    firstRun: [
      { title: '初始化 shell', desc: '让 conda 命令在 cmd / PowerShell 中可用，执行后需关闭并重开终端', command: 'conda init' },
      { title: '创建独立环境', desc: '为项目创建独立的 Python 环境，避免依赖互相冲突（本包自带 Python 3.10）', command: 'conda create -n myenv python=3.10' },
      { title: '激活环境', desc: '进入刚创建的环境，之后安装的包只作用于该环境', command: 'conda activate myenv' },
      { title: '退出环境', desc: '回到 base 基础环境', command: 'conda deactivate' },
    ],
    tips: [
      '本条目为 Miniconda（精简版），只自带 Python 与 conda，不含 Anaconda 预装的数百个科学计算包，需要时用 conda install 安装',
      '若安装时未把 conda 加入 PATH，可通过开始菜单的「Anaconda Prompt (miniconda3)」使用，或执行 conda init 后重开终端',
      '国内网络建议先按上方命令将 conda 与 pip 切换到华为云或南大镜像，再安装依赖',
    ],
  },

  // ===== Bun =====
  'bun-1.0.20': {
    installSteps: [
      { title: '解压 ZIP 包', desc: '将下载的 bun-windows-x64.zip 解压，得到可执行文件 bun.exe' },
      { title: '移动到安装目录', desc: '新建目录并把 bun.exe 放进去，例如 C:\\Program Files\\bun\\bun.exe，便于统一管理' },
      { title: '加入 PATH 环境变量', desc: '打开命令行执行以下命令，把安装目录加入系统 PATH', command: 'setx PATH "%PATH%;C:\\Program Files\\bun"' },
      { title: '重启终端', desc: '关闭并重新打开命令行，使 PATH 修改生效' },
      { title: '验证安装', desc: '执行以下命令确认版本', command: 'bun --version' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '初始化项目', desc: '在空目录中运行，交互式生成 package.json 与入口文件', command: 'bun init' },
      { title: '安装依赖', desc: '读取 package.json 并安装依赖，速度远快于 npm', command: 'bun install' },
      { title: '运行脚本', desc: 'Bun 内置 TypeScript 支持，可直接运行 .ts 文件', command: 'bun run index.ts' },
    ],
    tips: [
      'Windows 版为 ZIP 压缩包，解压后得到 bun.exe，需要手动加入 PATH 才能在任意终端使用',
      'Bun 兼容大部分 npm 生态，bun install / bun run 可直接替代 node 与 npm 的日常用法',
      '若只想快速体验，也可通过 npm install -g bun 安装；本条目提供的是官方独立二进制包',
    ],
  },

  // ===== Deno =====
  'deno-1.39.0': {
    installSteps: [
      { title: '解压 ZIP 包', desc: '将下载的 deno-x86_64-pc-windows-msvc.zip 解压，得到可执行文件 deno.exe' },
      { title: '移动到安装目录', desc: '新建目录并把 deno.exe 放进去，例如 C:\\Program Files\\deno\\deno.exe，便于统一管理' },
      { title: '加入 PATH 环境变量', desc: '打开命令行执行以下命令，把安装目录加入系统 PATH', command: 'setx PATH "%PATH%;C:\\Program Files\\deno"' },
      { title: '重启终端', desc: '关闭并重新打开命令行，使 PATH 修改生效' },
      { title: '验证安装', desc: '执行以下命令确认版本，本条目对应 Deno 1.39.0', command: 'deno --version' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '运行 TypeScript', desc: 'Deno 内置 TypeScript 支持，可直接运行 .ts 文件，无需额外编译', command: 'deno run hello.ts' },
      { title: '查看帮助', desc: '列出全部子命令与常用参数', command: 'deno --help' },
    ],
    tips: [
      'Windows 版为 ZIP 压缩包，解压后得到 deno.exe，需要手动加入 PATH 才能在任意终端使用',
      'Deno 默认以沙箱方式运行，访问网络、文件或环境变量需显式授权（如 -A 表示全部授权）',
      'Deno 内置 TypeScript、格式化与测试工具，可直接运行 .ts 文件，无需额外编译',
    ],
  },
};

export default TUTORIALS;
