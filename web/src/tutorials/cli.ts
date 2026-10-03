import type { SoftwareTutorial } from './types';

const TUTORIALS: Record<string, SoftwareTutorial> = {
  'jq-1.8.2': {
    installSteps: [
      {
        title: '下载对应系统的文件',
        desc: 'Windows 下载 jq-windows-amd64.exe；macOS 下载 jq-macos-amd64；Linux 下载 jq-linux-amd64。三个都是单个可执行文件，无需安装。',
      },
      {
        title: '重命名 / 赋予执行权限',
        desc: 'Windows 把 jq-windows-amd64.exe 改名为 jq.exe；macOS / Linux 先给文件加上执行权限。',
        command: 'chmod +x jq-macos-amd64',
      },
      {
        title: '放到 PATH 目录',
        desc: 'Windows：新建一个固定文件夹（如 C:\\tools\\jq），把 jq.exe 放进去，再把这个文件夹加入「系统环境变量 → Path」，最后重新打开终端。macOS / Linux：移动到 /usr/local/bin。',
        command: 'sudo mv jq-linux-amd64 /usr/local/bin/jq   # macOS 改成 jq-macos-amd64',
      },
      {
        title: '验证安装',
        desc: '重新打开终端，运行下面命令，能打印出版本号即安装成功。',
        command: 'jq --version',
      },
    ],
    swapCommands: [
      {
        title: 'apt 换用南京大学源（Linux 安装前）',
        command: "sudo sed -i.bak 's|//archive.ubuntu.com|//mirror.nju.edu.cn|g; s|//security.ubuntu.com|//mirror.nju.edu.cn|g; s|//cn.archive.ubuntu.com|//mirror.nju.edu.cn|g' /etc/apt/sources.list && sudo apt update",
        desc: 'Debian / Ubuntu 系可用：先把系统 apt 源换成南京大学镜像，再执行 sudo apt install jq（原文件会备份为 sources.list.bak）。',
        platforms: ['linux'],
      },
    ],
    tips: [
      '格式化查看：curl -s https://api.github.com | jq .',
      '提取字段：jq ".name"，遍历数组：jq ".[] | .name"',
      '过滤数据：jq ".[] | select(.age > 18)"',
      '结合管道最常用：cat data.json | jq ".items[0]"',
    ],
  },

  'fzf-0.74.4': {
    installSteps: [
      {
        title: '下载对应系统的压缩包',
        desc: 'Windows 下载 fzf-0.74.4-windows_amd64.zip；macOS 下载 fzf-0.74.4-darwin_amd64.tar.gz；Linux 下载 fzf-0.74.4-linux_amd64.tar.gz。',
      },
      {
        title: '解压',
        desc: 'Windows 用 PowerShell 解压；macOS / Linux 用 tar 解压，压缩包内就是 fzf 可执行文件。',
        command: 'tar -xzf fzf-0.74.4-linux_amd64.tar.gz',
      },
      {
        title: '放到 PATH 目录',
        desc: 'Windows：把解压出的 fzf.exe 放到固定文件夹并加入系统 Path；macOS / Linux：把 fzf 移动到 /usr/local/bin。',
        command: 'sudo mv fzf /usr/local/bin/',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行，能显示版本号即成功。',
        command: 'fzf --version',
      },
    ],
    swapCommands: [
      {
        title: 'Go 模块代理换成华为云',
        command: 'go env -w GOPROXY=https://mirrors.huaweicloud.com/repository/goproxy,direct',
        desc: '若用 go install github.com/junegunn/fzf@latest 安装，先设置华为云 Go 代理，依赖下载更快。',
      },
      {
        title: 'apt 换用南京大学源（Linux 安装前）',
        command: "sudo sed -i.bak 's|//archive.ubuntu.com|//mirror.nju.edu.cn|g; s|//security.ubuntu.com|//mirror.nju.edu.cn|g; s|//cn.archive.ubuntu.com|//mirror.nju.edu.cn|g' /etc/apt/sources.list && sudo apt update",
        desc: 'Debian / Ubuntu 系可用：换成南京大学镜像后再 sudo apt install fzf。',
        platforms: ['linux'],
      },
    ],
    firstRun: [
      {
        title: '启用 shell 快捷键（可选，推荐）',
        desc: 'fzf 可以接管 Ctrl+R（搜索历史命令）、Ctrl+T（搜索文件）。把这行加入 shell 配置文件后重开终端即可。',
        command: 'eval "$(fzf --bash)"   # zsh / fish 用户换成 --zsh / --fish',
      },
    ],
    tips: [
      '直接运行 fzf 就能交互式挑选文件',
      '配合命令：vim $(fzf) 或 code $(fzf)',
      '搜索历史命令：按 Ctrl+R',
      '管道筛选：ls | fzf 挑一个结果再传给下一步',
    ],
  },

  'bat-0.26.1': {
    installSteps: [
      {
        title: '下载对应系统的压缩包',
        desc: 'Windows 下载 bat-v0.26.1-x86_64-pc-windows-msvc.zip；macOS 下载 bat-v0.26.1-x86_64-apple-darwin.tar.gz；Linux 下载 bat-v0.26.1-x86_64-unknown-linux-gnu.tar.gz。',
      },
      {
        title: '解压并找到可执行文件',
        desc: 'Windows 用 PowerShell 解压后为 bat.exe；macOS / Linux 解压后进入以 bat-v0.26.1 开头的目录，其中是 bat 可执行文件。',
        command: 'tar -xzf bat-v0.26.1-x86_64-unknown-linux-gnu.tar.gz',
      },
      {
        title: '放到 PATH 目录',
        desc: 'Windows：把 bat.exe 放到固定文件夹并加入系统 Path；macOS / Linux：把 bat 移动到 /usr/local/bin。',
        command: 'sudo mv bat-v0.26.1-x86_64-unknown-linux-gnu/bat /usr/local/bin/',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行，能显示版本号即成功。',
        command: 'bat --version',
      },
    ],
    swapCommands: [
      {
        title: 'apt 换用南京大学源（Linux 安装前）',
        command: "sudo sed -i.bak 's|//archive.ubuntu.com|//mirror.nju.edu.cn|g; s|//security.ubuntu.com|//mirror.nju.edu.cn|g; s|//cn.archive.ubuntu.com|//mirror.nju.edu.cn|g' /etc/apt/sources.list && sudo apt update",
        desc: 'Debian / Ubuntu 系可用：换成南京大学镜像后再 sudo apt install bat。',
        platforms: ['linux'],
      },
    ],
    firstRun: [
      {
        title: '设置默认主题（可选）',
        desc: 'bat 自带多套配色。Linux / macOS 把这行加入 shell 配置，Windows 可在「环境变量」中新建 BAT_THEME。',
        command: 'export BAT_THEME="TwoDark"   # 列出全部主题：bat --list-themes',
      },
    ],
    tips: [
      '查看文件：bat README.md（自动语法高亮 + 行号）',
      '当 cat 用：alias cat=bat（Linux / macOS）',
      '只输出纯文本：bat --plain 文件',
      '查看全部主题：bat --list-themes',
    ],
  },

  'fd-10.5.0': {
    installSteps: [
      {
        title: '下载对应系统的压缩包',
        desc: 'Windows 下载 fd-v10.5.0-x86_64-pc-windows-msvc.zip；macOS 下载 fd-v10.5.0-x86_64-apple-darwin.tar.gz；Linux 下载 fd-v10.5.0-x86_64-unknown-linux-gnu.tar.gz。',
      },
      {
        title: '解压并找到可执行文件',
        desc: 'Windows 解压后为 fd.exe；macOS / Linux 解压后进入以 fd-v10.5.0 开头的目录，其中是 fd 可执行文件。',
        command: 'tar -xzf fd-v10.5.0-x86_64-unknown-linux-gnu.tar.gz',
      },
      {
        title: '放到 PATH 目录',
        desc: 'Windows：把 fd.exe 放到固定文件夹并加入系统 Path；macOS / Linux：把 fd 移动到 /usr/local/bin。',
        command: 'sudo mv fd-v10.5.0-x86_64-unknown-linux-gnu/fd /usr/local/bin/',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行，能显示版本号即成功。',
        command: 'fd --version',
      },
    ],
    swapCommands: [
      {
        title: 'apt 换用南京大学源（Linux 安装前）',
        command: "sudo sed -i.bak 's|//archive.ubuntu.com|//mirror.nju.edu.cn|g; s|//security.ubuntu.com|//mirror.nju.edu.cn|g; s|//cn.archive.ubuntu.com|//mirror.nju.edu.cn|g' /etc/apt/sources.list && sudo apt update",
        desc: 'Debian / Ubuntu 系可用：换成南京大学镜像后再 sudo apt install fd-find。',
        platforms: ['linux'],
      },
    ],
    tips: [
      '按文件名查找：fd 关键词',
      '按扩展名：fd -e md',
      '包含隐藏文件：fd -H',
      '执行命令：fd -e zip -x unzip',
    ],
  },

  'neovim-0.12.5': {
    installSteps: [
      {
        title: '下载对应系统的压缩包',
        desc: 'Windows 下载 nvim-win64.zip；macOS 下载 nvim-macos-x86_64.tar.gz；Linux 下载 nvim-linux-x86_64.tar.gz。',
      },
      {
        title: '解压',
        desc: 'Windows 解压 nvim-win64.zip，得到 nvim-win64 文件夹（里面 bin/nvim.exe）；macOS / Linux 用 tar 解压。',
        command: 'tar -xzf nvim-linux-x86_64.tar.gz',
      },
      {
        title: '放到 PATH 目录',
        desc: 'Windows：把解压目录里的 bin 文件夹加入系统 Path（指向 nvim.exe 所在目录）；macOS / Linux：把 nvim 移动到 /usr/local/bin。',
        command: 'sudo mv nvim-linux-x86_64/bin/nvim /usr/local/bin/',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行，能显示版本号即成功。',
        command: 'nvim --version',
      },
    ],
    swapCommands: [
      {
        title: 'apt 换用南京大学源（Linux 安装前）',
        command: "sudo sed -i.bak 's|//archive.ubuntu.com|//mirror.nju.edu.cn|g; s|//security.ubuntu.com|//mirror.nju.edu.cn|g; s|//cn.archive.ubuntu.com|//mirror.nju.edu.cn|g' /etc/apt/sources.list && sudo apt update",
        desc: 'Debian / Ubuntu 系可用：换成南京大学镜像后再 sudo apt install neovim。',
        platforms: ['linux'],
      },
    ],
    plugins: [
      {
        name: 'lazy.nvim',
        purpose: '现代插件管理器，用它统一安装和管理下面的插件。',
        installCmd: 'git clone https://github.com/folke/lazy.nvim ~/.local/share/nvim/lazy/lazy.nvim',
      },
      {
        name: 'nvim-treesitter',
        purpose: '更精确的语法高亮与代码缩进。',
        installCmd: ':Lazy install nvim-treesitter',
      },
      {
        name: 'telescope.nvim',
        purpose: '模糊查找文件、内容、Git 提交等。',
        installCmd: ':Lazy install telescope.nvim',
      },
      {
        name: 'nvim-lspconfig',
        purpose: '一键接入代码补全、跳转、诊断等 LSP 能力。',
        installCmd: ':Lazy install nvim-lspconfig',
      },
      {
        name: 'catppuccin',
        purpose: '好看且护眼的主题配色。',
        installCmd: ':Lazy install catppuccin',
      },
    ],
    firstRun: [
      {
        title: '创建配置文件目录',
        desc: 'Neovim 会读取配置文件 init.lua。Windows 路径为 %LOCALAPPDATA%\\nvim\\init.lua；macOS / Linux 为 ~/.config/nvim/init.lua，新建后即可写入配置。',
        command: 'mkdir -p ~/.config/nvim',
      },
      {
        title: '（可选）启用 lazy.nvim 引导',
        desc: '把上一节 git clone 命令执行一次，并新建 ~/.config/nvim/init.lua 写入 require("lazy").setup({})，重启 nvim 即会自动召唤插件管理界面。',
      },
      {
        title: '验证可用',
        desc: '运行 nvim 进入编辑器，输入 :q 回车可退出。',
        command: 'nvim',
      },
    ],
    tips: [
      '不熟悉 Vim 按键：先执行 nvim 再输入 :Tutor 打开内置教程',
      '保存退出：:wq，退出不保存：:q!',
      'Windows 用户注意把含 nvim.exe 的目录加入 Path',
      '插件安装/更新：在 nvim 内执行 :Lazy sync',
    ],
  },

  'lazygit-0.65.1': {
    installSteps: [
      {
        title: '下载对应系统的压缩包',
        desc: 'Windows 下载 lazygit_0.65.1_windows_x86_64.zip；macOS 下载 lazygit_0.65.1_darwin_x86_64.tar.gz；Linux 下载 lazygit_0.65.1_linux_x86_64.tar.gz。',
      },
      {
        title: '解压并找到可执行文件',
        desc: 'Windows 解压后为 lazygit.exe；macOS / Linux 解压后为 lazygit 可执行文件。',
        command: 'tar -xzf lazygit_0.65.1_linux_x86_64.tar.gz',
      },
      {
        title: '放到 PATH 目录',
        desc: 'Windows：把 lazygit.exe 放到固定文件夹并加入系统 Path；macOS / Linux：把 lazygit 移动到 /usr/local/bin。',
        command: 'sudo mv lazygit /usr/local/bin/',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行，能显示版本号即成功。',
        command: 'lazygit --version',
      },
    ],
    swapCommands: [
      {
        title: 'Go 模块代理换成华为云',
        command: 'go env -w GOPROXY=https://mirrors.huaweicloud.com/repository/goproxy,direct',
        desc: '若用 go install github.com/jesseduffield/lazygit@latest 安装，先设置华为云 Go 代理。',
      },
    ],
    firstRun: [
      {
        title: '准备一个 Git 仓库',
        desc: 'lazygit 需要在 Git 仓库中使用。进入任意仓库目录后直接运行 lazygit 即可打开图形界面。',
        command: 'lazygit',
      },
      {
        title: '配置文件位置（可选）',
        desc: '需要自定义时，Windows 路径为 %APPDATA%\\lazygit\\config.yml；macOS / Linux 为 ~/.config/lazygit/config.yml。',
      },
    ],
    tips: [
      '常用按键：空格暂存文件，c 提交，P 推送，p 拉取',
      '上下选择用方向键或 j / k，q 退出',
      'x 打开菜单，? 查看全部快捷键',
    ],
  },

  'delta-0.19.2': {
    installSteps: [
      {
        title: '下载对应系统的压缩包',
        desc: 'Windows 下载 delta-0.19.2-x86_64-pc-windows-msvc.zip；macOS 下载 delta-0.19.2-aarch64-apple-darwin.tar.gz；Linux 下载 delta-0.19.2-x86_64-unknown-linux-gnu.tar.gz。',
      },
      {
        title: '解压并找到可执行文件',
        desc: 'Windows 解压后为 delta.exe；macOS / Linux 解压后进入以 delta-0.19.2 开头的目录，其中是 delta 可执行文件。',
        command: 'tar -xzf delta-0.19.2-x86_64-unknown-linux-gnu.tar.gz',
      },
      {
        title: '放到 PATH 目录',
        desc: 'Windows：把 delta.exe 放到固定文件夹并加入系统 Path；macOS / Linux：把 delta 移动到 /usr/local/bin。',
        command: 'sudo mv delta-0.19.2-x86_64-unknown-linux-gnu/delta /usr/local/bin/',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行，能显示版本号即成功。',
        command: 'delta --version',
      },
    ],
    swapCommands: [
      {
        title: 'apt 换用南京大学源（Linux 安装前）',
        command: "sudo sed -i.bak 's|//archive.ubuntu.com|//mirror.nju.edu.cn|g; s|//security.ubuntu.com|//mirror.nju.edu.cn|g; s|//cn.archive.ubuntu.com|//mirror.nju.edu.cn|g' /etc/apt/sources.list && sudo apt update",
        desc: 'Debian / Ubuntu 系可用：换成南京大学镜像后再 sudo apt install git-delta。',
        platforms: ['linux'],
      },
    ],
    firstRun: [
      {
        title: '让 git diff 使用 delta',
        desc: '把 delta 设为 Git 的分页器，之后 git diff / git log 都会高亮显示。依次执行以下命令即可。',
        command: 'git config --global core.pager delta',
      },
      {
        title: '开启并排对比与语法高亮',
        desc: '继续执行这几条配置，得到更直观的对比效果。',
        command: 'git config --global interactive.diffFilter "delta --color-only" && git config --global delta.navigate true && git config --global merge.conflictstyle zdiff3',
      },
    ],
    tips: [
      '查看效果：随便在一个 Git 仓库执行 git diff',
      '并排模式：git config --global delta.side-by-side true',
      '行号：git config --global delta.line-numbers true',
      '恢复默认分页器：git config --global --unset core.pager',
    ],
  },

  'duckdb-1.5.6': {
    installSteps: [
      {
        title: '下载对应系统的压缩包',
        desc: 'Windows 下载 duckdb_cli-windows-amd64.zip；macOS 下载 duckdb_cli-osx-amd64.zip；Linux 下载 duckdb_cli-linux-amd64.zip（压缩包内就是命令行程序）。',
      },
      {
        title: '解压',
        desc: '各平台都用解压工具解开即可，得到名为 duckdb 的可执行文件（Windows 为 duckdb.exe）。',
        command: 'unzip duckdb_cli-linux-amd64.zip',
      },
      {
        title: '放到 PATH 目录',
        desc: 'Windows：把 duckdb.exe 放到固定文件夹并加入系统 Path；macOS / Linux：把 duckdb 移动到 /usr/local/bin。',
        command: 'sudo mv duckdb /usr/local/bin/',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行，能显示版本号即成功。',
        command: 'duckdb --version',
      },
    ],
    swapCommands: [
      {
        title: 'pip / uv 换用华为云 PyPI 源',
        command: 'pip config set global.index-url https://mirrors.huaweicloud.com/repository/pypi/simple && pip config set global.trusted-host mirrors.huaweicloud.com',
        desc: '若用 Python 方式 pip install duckdb 使用，先换成华为云源再安装，避免下载超时。',
      },
    ],
    plugins: [
      {
        name: 'httpfs',
        purpose: '直接从 HTTP(S) / S3 读取远程数据文件。',
        installCmd: 'INSTALL httpfs; LOAD httpfs;',
      },
      {
        name: 'json',
        purpose: '读写 JSON 文件与处理 JSON 类型字段。',
        installCmd: 'INSTALL json; LOAD json;',
      },
      {
        name: 'spatial',
        purpose: '地理空间数据（GIS）分析能力。',
        installCmd: 'INSTALL spatial; LOAD spatial;',
      },
      {
        name: 'iceberg',
        purpose: '直接查询 Apache Iceberg 表格式数据。',
        installCmd: 'INSTALL iceberg; LOAD iceberg;',
      },
    ],
    firstRun: [
      {
        title: '进入交互式命令行',
        desc: '直接运行 duckdb 即进入 SQL 交互模式，首次会创建一个内存数据库。',
        command: 'duckdb',
      },
      {
        title: '常用快捷命令',
        desc: '进入后可用 .help 查看帮助，.mode box 让查询结果更美观，.quit 退出。',
        command: '.mode box',
      },
    ],
    tips: [
      '打开本地数据库文件：duckdb my.db',
      '直接查 CSV：SELECT * FROM "data.csv" LIMIT 10;',
      '查看建表：.schema',
      '导出结果：COPY (SELECT 1) TO "out.csv" (HEADER);',
    ],
  },

  'powershell-7.6.6': {
    installSteps: [
      {
        title: '下载对应系统的安装包',
        desc: 'Windows 下载 PowerShell-7.6.6-win-x64.msi；macOS 下载 powershell-7.6.6-osx-x64.pkg；Linux 下载 powershell-7.6.6-linux-x64.tar.gz。',
      },
      {
        title: '安装（Windows / macOS）',
        desc: 'Windows 双击 .msi 安装包按提示下一步即可；macOS 双击 .pkg 安装。安装后命令名为 pwsh。',
      },
      {
        title: '安装（Linux 解压方式）',
        desc: 'Linux 用 tar 解压后，把解压出的目录移动到 /opt/microsoft/powershell/7，并创建软链接到 /usr/local/bin/pwsh。',
        command: 'tar -xzf powershell-7.6.6-linux-x64.tar.gz && sudo mv powershell-7.6.6-linux-x64 /opt/microsoft/powershell/7 && sudo ln -s /opt/microsoft/powershell/7/pwsh /usr/local/bin/pwsh',
      },
      {
        title: '验证安装',
        desc: '打开新的终端运行，能显示版本号即成功。',
        command: 'pwsh --version',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '放开脚本执行权限（Windows）',
        desc: '首次使用若要运行本地脚本，需允许执行策略。只对当前用户生效，较安全。',
        command: 'Set-ExecutionPolicy -Scope CurrentUser RemoteSigned',
      },
      {
        title: '查看个人配置文件路径',
        desc: '进入 pwsh 后执行下面命令，可查看并编辑你的启动配置文件 $PROFILE。',
        command: 'echo $PROFILE',
      },
    ],
    tips: [
      '7 代命令是 pwsh，与系统自带的 Windows PowerShell 5 的 powershell 共存',
      '查看版本：$PSVersionTable',
      '常用命令：Get-ChildItem（列目录）、Get-Help 命令',
      '跨平台脚本注意路径分隔符差异',
    ],
  },

  'uv-0.10.0': {
    installSteps: [
      {
        title: '下载对应系统的压缩包',
        desc: 'Windows 下载 uv-x86_64-pc-windows-msvc.zip；macOS 下载 uv-x86_64-apple-darwin.tar.gz；Linux 下载 uv-x86_64-unknown-linux-gnu.tar.gz。',
      },
      {
        title: '解压并找到可执行文件',
        desc: 'Windows 解压后是 uv.exe（可能附带 uvx.exe）；macOS / Linux 用 tar 解压，得到 uv 可执行文件。',
        command: 'tar -xzf uv-x86_64-unknown-linux-gnu.tar.gz',
      },
      {
        title: '放到 PATH 目录',
        desc: 'Windows：把 uv.exe 放到固定文件夹并加入系统 Path；macOS / Linux：把 uv 移动到 /usr/local/bin。',
        command: 'sudo mv uv /usr/local/bin/',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行，能显示版本号即成功。',
        command: 'uv --version',
      },
    ],
    swapCommands: [
      {
        title: 'pip / uv 换用华为云 PyPI 源',
        command: 'pip config set global.index-url https://mirrors.huaweicloud.com/repository/pypi/simple && pip config set global.trusted-host mirrors.huaweicloud.com',
        desc: 'uv 默认从 PyPI 拉包，先换成华为云源可显著提速国内下载。',
      },
    ],
    firstRun: [
      {
        title: '安装一个 Python 版本',
        desc: 'uv 可以自己管理 Python，无需额外安装。运行下面命令安装最新稳定版。',
        command: 'uv python install',
      },
      {
        title: '初始化一个项目',
        desc: '在空目录下执行，会自动创建虚拟环境与项目文件。',
        command: 'uv init',
      },
    ],
    tips: [
      '创建虚拟环境：uv venv',
      '装依赖：uv add requests',
      '用 pip 接口：uv pip install requests',
      '直接运行脚本：uv run main.py',
    ],
  },

  'gh-2.81.0': {
    installSteps: [
      {
        title: '下载对应系统的压缩包',
        desc: 'Windows 下载 gh_2.81.0_windows_amd64.zip；macOS 下载 gh_2.81.0_macOS_amd64.zip；Linux 下载 gh_2.81.0_linux_amd64.tar.gz。',
      },
      {
        title: '解压并找到可执行文件',
        desc: 'Windows 解压后进入 gh_2.81.0_windows_amd64 目录，其 bin 子目录里是 gh.exe；macOS / Linux 解压后在 bin 目录里是 gh。',
        command: 'tar -xzf gh_2.81.0_linux_amd64.tar.gz',
      },
      {
        title: '放到 PATH 目录',
        desc: 'Windows：把 gh.exe 所在目录加入系统 Path；macOS / Linux：把 gh 移动到 /usr/local/bin。',
        command: 'sudo mv gh_2.81.0_linux_amd64/bin/gh /usr/local/bin/',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行，能显示版本号即成功。',
        command: 'gh --version',
      },
    ],
    swapCommands: [],
    plugins: [
      {
        name: 'gh-dash',
        purpose: '在终端里用面板集中查看 PR、Issue 状态。',
        installCmd: 'gh extension install dlvhdr/gh-dash',
      },
      {
        name: 'gh-copilot',
        purpose: '在终端里向 GitHub Copilot 提问、解释命令。',
        installCmd: 'gh extension install github/gh-copilot',
      },
    ],
    firstRun: [
      {
        title: '登录 GitHub 账号',
        desc: '首次使用需授权登录，按提示在浏览器中完成即可。',
        command: 'gh auth login',
      },
      {
        title: '确认登录状态',
        desc: '显示已登录账号即表示配置完成。',
        command: 'gh auth status',
      },
    ],
    tips: [
      '克隆仓库：gh repo clone 用户名/仓库名',
      '查看 PR：gh pr list，创建 PR：gh pr create',
      '查看 Issue：gh issue list',
      '查看扩展：gh extension list',
    ],
  },

  'rclone-1.75.1': {
    installSteps: [
      {
        title: '下载对应系统的压缩包',
        desc: 'Windows 下载 rclone-v1.75.1-windows-amd64.zip；macOS 下载 rclone-v1.75.1-osx-amd64.zip；Linux 下载 rclone-v1.75.1-linux-amd64.zip（均为 zip）。',
      },
      {
        title: '解压并找到可执行文件',
        desc: '解压后进入以 rclone-v1.75.1 开头的目录，其中是 rclone 可执行文件（Windows 为 rclone.exe）。',
        command: 'unzip rclone-v1.75.1-linux-amd64.zip',
      },
      {
        title: '放到 PATH 目录',
        desc: 'Windows：把 rclone.exe 放到固定文件夹并加入系统 Path；macOS / Linux：把 rclone 移动到 /usr/local/bin。',
        command: 'sudo mv rclone-v1.75.1-linux-amd64/rclone /usr/local/bin/',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行，能显示版本号即成功。',
        command: 'rclone version',
      },
    ],
    swapCommands: [
      {
        title: 'apt 换用南京大学源（Linux 安装前）',
        command: "sudo sed -i.bak 's|//archive.ubuntu.com|//mirror.nju.edu.cn|g; s|//security.ubuntu.com|//mirror.nju.edu.cn|g; s|//cn.archive.ubuntu.com|//mirror.nju.edu.cn|g' /etc/apt/sources.list && sudo apt update",
        desc: 'Debian / Ubuntu 系可用：换成南京大学镜像后再 sudo apt install rclone。',
        platforms: ['linux'],
      },
    ],
    firstRun: [
      {
        title: '配置云存储',
        desc: '运行交互式配置向导，按提示选择存储类型并填入密钥，即可连接 OneDrive、S3、Google Drive 等。',
        command: 'rclone config',
      },
      {
        title: '查看已配置的存储',
        desc: '列出你添加过的所有远程存储名称。',
        command: 'rclone listremotes',
      },
    ],
    tips: [
      '复制到云端：rclone copy ./文件 myremote:备份目录',
      '同步（会删除对方多余文件）：rclone sync 源 目标',
      '查看云端文件：rclone ls myremote:',
      '挂载为本地磁盘：rclone mount myremote: X:',
    ],
  },

  'aria2-1.37.0': {
    installSteps: [
      {
        title: '下载方式（Windows 推荐）',
        desc: 'Windows 下载 aria2-1.37.0-win-64bit-build1.zip，解压后进入目录，里面是 aria2c.exe（命令名带 c）。',
      },
      {
        title: '放入 PATH（Windows）',
        desc: '把 aria2c.exe 放到固定文件夹并加入系统 Path，重新打开终端即可调用。',
      },
      {
        title: '安装方式（Linux / macOS）',
        desc: 'Linux 官方只提供源码（aria2-1.37.0.tar.gz），非技术用户建议直接用系统包管理器：sudo apt install aria2 或 sudo apt install -y aria2。',
        command: 'sudo apt install -y aria2',
      },
      {
        title: '验证安装',
        desc: '打开终端运行下面命令，能显示版本号即成功。',
        command: 'aria2c --version',
      },
    ],
    swapCommands: [
      {
        title: 'apt 换用南京大学源（Linux 安装前）',
        command: "sudo sed -i.bak 's|//archive.ubuntu.com|//mirror.nju.edu.cn|g; s|//security.ubuntu.com|//mirror.nju.edu.cn|g; s|//cn.archive.ubuntu.com|//mirror.nju.edu.cn|g' /etc/apt/sources.list && sudo apt update",
        desc: 'Debian / Ubuntu 系可用：Linux 用 apt 安装 aria2 前先换成南京大学镜像，下载更快。',
        platforms: ['linux'],
      },
    ],
    firstRun: [
      {
        title: '最简单的多线程下载',
        desc: '用 -x 16 开启 16 线程并发下载，速度明显提升。',
        command: 'aria2c -x 16 -s 16 "下载链接"',
      },
      {
        title: '断点续传',
        desc: '加上 -c 参数，中断后重新执行同一条命令即可继续下载。',
        command: 'aria2c -c -x 16 "下载链接"',
      },
    ],
    tips: [
      '指定保存文件名：aria2c -o 文件名 "链接"',
      '从文本文件批量下载：aria2c -i urls.txt',
      '配置文件（可选）位于 ~/.aria2/aria2.conf（Windows 在 %USERPROFILE%\\.aria2\\）',
      '命令名是 aria2c，不是 aria2',
    ],
  },

  'yq-4.54.1': {
    installSteps: [
      {
        title: '下载对应系统的文件',
        desc: 'Windows 下载 yq_windows_amd64.exe；macOS 下载 yq_darwin_amd64.tar.gz；Linux 下载 yq_linux_amd64.tar.gz。',
      },
      {
        title: '解压 / 重命名',
        desc: 'Windows 把 yq_windows_amd64.exe 改名为 yq.exe；macOS / Linux 用 tar 解压，得到 yq_linux_amd64（或 yq_darwin_amd64）可执行文件。',
        command: 'tar -xzf yq_linux_amd64.tar.gz',
      },
      {
        title: '放到 PATH 目录并改名为 yq',
        desc: 'Windows：把 yq.exe 放到固定文件夹并加入系统 Path；macOS / Linux：把可执行文件改名为 yq 并移动到 /usr/local/bin。',
        command: 'sudo mv yq_linux_amd64 /usr/local/bin/yq',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行，能显示版本号即成功。',
        command: 'yq --version',
      },
    ],
    swapCommands: [
      {
        title: 'Go 模块代理换成华为云',
        command: 'go env -w GOPROXY=https://mirrors.huaweicloud.com/repository/goproxy,direct',
        desc: '若用 go install github.com/mikefarah/yq/v4@latest 安装，先设置华为云 Go 代理。',
      },
    ],
    tips: [
      '读取字段：yq ".metadata.name" deploy.yaml',
      '修改字段：yq -i ".spec.replicas = 3" deploy.yaml',
      'YAML 转 JSON：yq -o=json deploy.yaml',
      '处理多文档：yq "select(.kind == \\"Deployment\\")" k8s.yaml',
    ],
  },
};

export default TUTORIALS;
