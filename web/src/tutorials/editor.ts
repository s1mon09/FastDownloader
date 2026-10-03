/**
 * 代码编辑器 / 文本编辑器 专题教程
 *
 * 按 software.id 索引，供详情页展示安装步骤、插件推荐、首次设置与使用提示。
 * 安装步骤中引用的安装包文件名与 scripts/enrich-catalog.mjs 中的下载 URL 保持一致。
 */
import type { SoftwareTutorial } from './types';

const TUTORIALS: Record<string, SoftwareTutorial> = {
  // ===== Visual Studio Code =====
  'vscode-1.127.0': {
    installSteps: [
      { title: '运行用户安装器', desc: '双击下载的 VSCodeUserSetup-x64-1.127.0.exe（用户版，无需管理员权限）' },
      { title: '接受许可协议', desc: '勾选「我接受许可协议中的条款」，点击「下一步」' },
      { title: '选择附加任务', desc: '建议勾选「添加到 PATH」与「创建桌面快捷方式」，方便在命令行使用 code 命令' },
      { title: '开始安装', desc: '点击「安装」，等待进度完成后勾选「运行 Visual Studio Code」，点击「完成」' },
      { title: '验证安装', desc: '打开命令行执行以下命令，能输出版本号即安装成功', command: 'code --version' },
    ],
    swapCommands: [],
    plugins: [
      { name: 'Prettier', purpose: '代码格式化工具，统一团队代码风格', installCmd: 'code --install-extension esbenp.prettier-vscode' },
      { name: 'ESLint', purpose: 'JavaScript/TypeScript 静态检查与代码规范校验', installCmd: 'code --install-extension dbaeumer.vscode-eslint' },
      { name: 'GitLens', purpose: '增强 Git 集成，显示行级提交记录与作者信息', installCmd: 'code --install-extension eamodio.gitlens' },
      { name: 'Python', purpose: 'Python 语言支持，提供 IntelliSense、调试与测试', installCmd: 'code --install-extension ms-python.python' },
      { name: 'Live Server', purpose: '本地静态文件服务器，修改后自动刷新浏览器', installCmd: 'code --install-extension ritwickdey.liveserver' },
      { name: 'Material Icon Theme', purpose: '为文件与文件夹提供美观的 Material 风格图标', installCmd: 'code --install-extension PKief.material-icon-theme' },
    ],
    firstRun: [
      { title: '安装简体中文语言包', desc: '执行下方命令安装中文语言包，安装后按提示重启窗口即可切换为中文界面', command: 'code --install-extension MS-CEINTL.vscode-language-pack-zh-hans' },
      { title: '选择配色主题', desc: '按 Ctrl+K Ctrl+T 打开主题列表，选择喜欢的配色方案' },
      { title: '调整字体与字号', desc: '文件 → 首选项 → 设置，搜索 editor.fontSize 与 editor.fontFamily 按需调整' },
      { title: '开启自动保存', desc: '文件 → 自动保存，避免忘记保存而丢失修改' },
    ],
    tips: [
      '按 Ctrl+Shift+P 打开命令面板，几乎所有功能都能从这里调用',
      '按 Ctrl+P 输入文件名可快速跳转到文件',
      '扩展安装后如未生效，可按 Ctrl+Shift+P 执行「重新加载窗口」',
      'Windows 用户版默认安装在 %LOCALAPPDATA%\\Programs\\Microsoft VS Code',
    ],
  },

  // ===== JetBrains Toolbox =====
  'jetbrains-toolbox-3.6.1': {
    installSteps: [
      { title: '运行安装程序', desc: '双击 jetbrains-toolbox-3.6.1.85592.exe 启动' },
      { title: '等待自解压', desc: 'Toolbox 会自解压并启动，无需手动选择安装路径' },
      { title: '登录 JetBrains 账号', desc: '在 Toolbox App 中登录账号，以同步许可证与 IDE 配置' },
      { title: '安装 IDE', desc: '在 Toolbox 中选择需要的 IDE（IntelliJ IDEA、PyCharm 等），点击安装' },
    ],
    swapCommands: [],
    firstRun: [
      { title: '修改默认安装目录（可选）', desc: '在 Toolbox 右上角设置 → Tools 中可指定 IDE 的默认安装位置' },
      { title: '确认许可证', desc: '登录后可同步已购买的许可证；没有许可证也可先试用' },
      { title: '配置 IDE 主题与字体', desc: '安装 IDE 后，在其 Settings → Appearance & Behavior → Appearance 中调整主题与字号' },
    ],
    tips: [
      'Toolbox 会自动检测已安装 IDE 的新版本并提示更新',
      '可在设置中开启「开机自启动」，让 IDE 与插件保持最新',
      '通过 Toolbox 管理的 IDE 卸载时也会一并清理，便于统一维护',
    ],
  },

  // ===== Windsurf =====
  'windsurf-1.0.0': {
    installSteps: [
      { title: '运行安装程序', desc: 'Windows 双击 windsurf-windows-x64.exe；macOS 使用 windsurf-macos.dmg，Linux 使用 windsurf-linux-x64.tar.gz' },
      { title: '选择安装位置', desc: '默认安装到用户目录，无需管理员权限，可直接下一步' },
      { title: '完成安装', desc: '点击「安装」，等待完成后点击「完成」，Windsurf 会自动启动' },
      { title: '登录账号', desc: '首次启动使用邮箱、GitHub 或 Google 登录，以启用 AI 补全与对话功能' },
      { title: '打开项目', desc: '选择「打开文件夹」，定位到代码目录即可开始编辑' },
    ],
    swapCommands: [],
    plugins: [
      { name: 'Prettier', purpose: '代码格式化工具，保存时自动统一代码风格', installCmd: 'windsurf --install-extension esbenp.prettier-vscode' },
      { name: 'ESLint', purpose: 'JavaScript/TypeScript 静态检查与规范校验', installCmd: 'windsurf --install-extension dbaeumer.vscode-eslint' },
      { name: 'Python', purpose: 'Python 语言支持，提供补全、调试与测试', installCmd: 'windsurf --install-extension ms-python.python' },
      { name: 'Tailwind CSS IntelliSense', purpose: 'Tailwind CSS 类名补全与悬停提示', installCmd: 'windsurf --install-extension bradlc.vscode-tailwindcss' },
      { name: 'GitLens', purpose: '增强 Git 集成，查看行级提交记录与作者信息', installCmd: 'windsurf --install-extension eamodio.gitlens' },
    ],
    firstRun: [
      { title: '安装简体中文语言包', desc: '执行下方命令安装中文语言包，重启后界面切换为中文', command: 'windsurf --install-extension MS-CEINTL.vscode-language-pack-zh-hans' },
      { title: '选择配色主题', desc: '按 Ctrl+Shift+P 执行「Preferences: Color Theme」选择主题' },
      { title: '开启自动保存', desc: '文件 → 自动保存，或设置 files.autoSave 为 afterDelay' },
    ],
    tips: [
      'Windsurf 基于 VS Code，绝大多数 VS Code 扩展与快捷键可直接使用',
      'AI 补全与对话功能需登录 Codeium 账号后启用',
      '首次打开大型项目时，等待索引完成后再使用 AI 功能体验更佳',
    ],
  },

  // ===== Cursor =====
  'cursor-0.42.0': {
    installSteps: [
      { title: '运行安装程序', desc: '双击下载的 Cursor 安装包（Windows 用户版）启动安装向导' },
      { title: '选择安装位置', desc: '默认安装到用户目录，无需管理员权限，可直接下一步' },
      { title: '完成安装', desc: '点击「安装」，等待完成后点击「完成」，Cursor 会自动启动' },
      { title: '登录账号', desc: '首次启动可选择邮箱、GitHub 或 Google 登录，以启用 AI 功能' },
      { title: '导入 VS Code 配置', desc: '启动时可选择「Use VS Code Settings」，一键导入 VS Code 的扩展、主题与快捷键' },
    ],
    swapCommands: [],
    plugins: [
      { name: 'Prettier', purpose: '代码格式化工具，统一团队代码风格', installCmd: 'cursor --install-extension esbenp.prettier-vscode' },
      { name: 'ESLint', purpose: 'JavaScript/TypeScript 静态检查与代码规范校验', installCmd: 'cursor --install-extension dbaeumer.vscode-eslint' },
      { name: 'Python', purpose: 'Python 语言支持，提供补全、调试与测试', installCmd: 'cursor --install-extension ms-python.python' },
      { name: 'GitLens', purpose: '增强 Git 集成，显示行级提交记录与作者信息', installCmd: 'cursor --install-extension eamodio.gitlens' },
      { name: 'Tailwind CSS IntelliSense', purpose: 'Tailwind CSS 类名补全与悬停提示', installCmd: 'cursor --install-extension bradlc.vscode-tailwindcss' },
    ],
    firstRun: [
      { title: '安装简体中文语言包', desc: '执行下方命令安装中文语言包，重启后界面切换为中文', command: 'cursor --install-extension MS-CEINTL.vscode-language-pack-zh-hans' },
      { title: '禁用冲突的 AI 扩展', desc: 'Cursor 已内置 AI，建议禁用 GitHub Copilot、TabNine 等插件，避免补全相互冲突' },
      { title: '熟悉常用快捷键', desc: 'Ctrl+K 打开行内 AI 编辑，Ctrl+L 打开 AI 对话，Ctrl+I 打开 Composer' },
    ],
    tips: [
      'Cursor 基于 VS Code，可直接沿用 VS Code 的扩展与快捷键',
      '登录后包含一定的免费 AI 额度，超出后需订阅 Pro',
      '若扩展市场加载缓慢，可在设置中切换扩展市场源',
    ],
  },

  // ===== Sublime Text =====
  'sublime-text-4.4169': {
    installSteps: [
      { title: '运行安装程序', desc: '双击下载的 sublime_text_build_4169_x64_setup.exe 启动安装' },
      { title: '选择安装选项', desc: '建议勾选「Add to explorer context menu」，便于右键用 Sublime Text 打开文件' },
      { title: '选择安装位置', desc: '默认安装在 C:\\Program Files\\Sublime Text，可点击 Browse 修改' },
      { title: '开始安装', desc: '点击「Install」，等待进度完成后点击「Finish」' },
      { title: '首次启动', desc: '从开始菜单启动 Sublime Text，未注册也可无限期评估使用' },
    ],
    swapCommands: [],
    plugins: [
      { name: 'Package Control', purpose: 'Sublime 必备的包管理器，安装其他插件前需先安装它', installCmd: 'Ctrl+Shift+P → Install Package Control' },
      { name: 'Emmet', purpose: 'HTML/CSS 快速编码，输入缩写后按 Tab 自动展开', installCmd: 'Ctrl+Shift+P → Package Control: Install Package → Emmet' },
      { name: 'SublimeLinter', purpose: '实时代码检查框架，配合语言插件提示语法与风格问题', installCmd: 'Ctrl+Shift+P → Package Control: Install Package → SublimeLinter' },
      { name: 'GitGutter', purpose: '在行号槽显示 Git 增删改标记，直观查看改动', installCmd: 'Ctrl+Shift+P → Package Control: Install Package → GitGutter' },
      { name: 'SideBarEnhancements', purpose: '增强侧边栏右键菜单，支持新建、复制、在浏览器中打开等操作', installCmd: 'Ctrl+Shift+P → Package Control: Install Package → SideBarEnhancements' },
      { name: 'A File Icon', purpose: '为文件树中不同类型的文件显示对应图标', installCmd: 'Ctrl+Shift+P → Package Control: Install Package → A File Icon' },
    ],
    firstRun: [
      { title: '安装 Package Control', desc: '按 Ctrl+Shift+P 打开命令面板，执行「Install Package Control」，装好后再安装其他插件' },
      { title: '选择配色方案与主题', desc: 'Preferences → Select Color Scheme 选择配色，Preferences → Select Theme 选择界面主题' },
      { title: '调整字体与字号', desc: 'Preferences → Settings 中修改 "font_size" 与 "font_face"（注意保持 JSON 格式正确）' },
    ],
    tips: [
      'Ctrl+Shift+P 打开命令面板，Ctrl+P 快速打开文件、Ctrl+R 跳转符号',
      '多光标：按住 Ctrl 点击可添加光标，Ctrl+D 选中下一个相同词',
      '未购买许可证也可无限期评估使用，仅会偶尔弹出提醒',
      '所有插件均通过 Package Control 安装与更新，无需手动下载',
    ],
  },

  // ===== Vim =====
  'vim-9.0': {
    installSteps: [
      { title: '运行安装程序', desc: 'Windows 双击 gvim_9.2.1161_x64.exe；macOS/Linux 下载的是源码包 v9.2.1161.tar.gz，需自行编译安装' },
      { title: '选择组件', desc: '安装向导中建议勾选「Create .bat files for command line use」，以便在命令行直接使用 vim 命令' },
      { title: '选择安装路径', desc: '默认安装在 C:\\Program Files\\Vim，可直接下一步' },
      { title: '完成安装', desc: '点击「Install」，等待完成后点击「Finish」' },
      { title: '验证安装', desc: '打开命令行执行以下命令，能输出版本信息即安装成功', command: 'vim --version' },
    ],
    swapCommands: [],
    plugins: [
      { name: 'NERDTree', purpose: '文件树侧边栏，方便浏览与打开项目文件', installCmd: 'git clone https://github.com/preservim/nerdtree.git ~/.vim/pack/plugins/start/nerdtree' },
      { name: 'vim-airline', purpose: '美化底部状态栏，显示模式、文件与 Git 信息', installCmd: 'git clone https://github.com/vim-airline/vim-airline.git ~/.vim/pack/plugins/start/vim-airline' },
      { name: 'fzf.vim', purpose: '模糊查找文件与内容（需先安装 fzf 本体）', installCmd: 'git clone https://github.com/junegunn/fzf.vim.git ~/.vim/pack/plugins/start/fzf.vim' },
      { name: 'vim-fugitive', purpose: '在 Vim 内执行 Git 操作，如 status、commit、diff', installCmd: 'git clone https://github.com/tpope/vim-fugitive.git ~/.vim/pack/plugins/start/vim-fugitive' },
      { name: 'vim-surround', purpose: '快速添加、修改、删除成对符号（引号、括号、标签）', installCmd: 'git clone https://github.com/tpope/vim-surround.git ~/.vim/pack/plugins/start/vim-surround' },
      { name: 'nerdcommenter', purpose: '快速注释与取消注释代码', installCmd: 'git clone https://github.com/preservim/nerdcommenter.git ~/.vim/pack/plugins/start/nerdcommenter' },
    ],
    firstRun: [
      { title: '创建配置文件', desc: '新建 vimrc 配置文件：Windows 为 %USERPROFILE%\\_vimrc，macOS/Linux 为 ~/.vimrc' },
      { title: '开启行号与语法高亮', desc: '在 vimrc 中加入以下配置，保存后重启 Vim 生效', command: 'set number\nsyntax on' },
      { title: '设置编码与缩进', desc: '在 vimrc 中加入常用编辑配置', command: 'set encoding=utf-8\nset tabstop=4\nset shiftwidth=4\nset expandtab' },
    ],
    tips: [
      'Vim 有普通、插入、可视等模式，按 i 进入插入模式，按 Esc 返回普通模式',
      ':w 保存，:q 退出，:wq 保存并退出，:q! 放弃修改强制退出',
      '输入 :help 查看内置帮助，命令行运行 vimtutor 可打开交互式教程',
      'Windows 下的插件目录为 %USERPROFILE%\\vimfiles\\pack\\plugins\\start\\，macOS/Linux 为 ~/.vim/pack/plugins/start/',
    ],
  },

  // ===== Notepad++ =====
  'notepad-plus-plus-8.9.8.1': {
    installSteps: [
      { title: '运行安装程序', desc: '双击下载的 npp.8.9.8.1.Installer.x64.exe 启动安装' },
      { title: '选择界面语言', desc: '安装向导中选择「简体中文」，方便后续使用' },
      { title: '接受许可协议', desc: '勾选接受协议，点击「下一步」' },
      { title: '选择安装位置与组件', desc: '安装路径默认 C:\\Program Files\\Notepad++，组件保持默认即可' },
      { title: '完成安装', desc: '点击「安装」，等待完成后勾选「运行 Notepad++」并点击「完成」' },
      { title: '验证安装', desc: '右键任意文本文件，右键菜单中出现「Edit with Notepad++」即安装成功' },
    ],
    swapCommands: [],
    plugins: [
      { name: 'Compare', purpose: '并排比较两个文件的差异，逐行高亮不同之处', installCmd: '插件 → Plugin Admin，勾选 Compare 后点击安装' },
      { name: 'NppFTP', purpose: '内置 FTP/SFTP 客户端，直接在编辑器内上传下载文件', installCmd: '插件 → Plugin Admin，勾选 NppFTP 后点击安装' },
      { name: 'NppExport', purpose: '将带语法高亮的代码导出为 HTML 或 RTF 格式', installCmd: '插件 → Plugin Admin，勾选 NppExport 后点击安装' },
      { name: 'JSON Viewer', purpose: '格式化与折叠查看 JSON 数据，便于阅读接口返回', installCmd: '插件 → Plugin Admin，勾选 JSON Viewer 后点击安装' },
      { name: 'XML Tools', purpose: 'XML 格式化、校验与 XPath 查询', installCmd: '插件 → Plugin Admin，勾选 XML Tools 后点击安装' },
      { name: 'EditorConfig', purpose: '按项目 .editorconfig 自动统一缩进、换行等风格', installCmd: '插件 → Plugin Admin，勾选 EditorConfig 后点击安装' },
    ],
    firstRun: [
      { title: '确认中文界面', desc: '若界面仍为英文，进入 Settings → Preferences → General → Localization 选择「简体中文」后重启' },
      { title: '选择主题与字体', desc: 'Settings → Style Configurator 可选择主题，并调整字体与字号' },
      { title: '开启会话备份', desc: 'Settings → Preferences → Backup 勾选「Enable session snapshot and periodic backup」，防止意外丢失内容' },
    ],
    tips: [
      '按 F5 可直接运行当前文件的脚本或命令',
      'Ctrl+Shift+F 在整个目录中查找，支持正则表达式',
      '支持多标签编辑与列编辑（按住 Alt 拖动鼠标）',
      '插件均通过「插件 → Plugin Admin」在线安装，安装后需重启生效',
    ],
  },
};

export default TUTORIALS;
