/**
 * 一条命令安装 — 各包管理器一行安装命令
 *
 * 详情页「一条命令安装」板块使用：针对已识别的操作系统，给出对应包管理器
 * （winget / scoop / choco / brew / apt / snap）的一行安装命令，用户复制即可执行。
 *
 * 数据来源说明：包管理器中的包名由各社区仓库维护，更新节奏可能与官网略有差异，
 * 因此这里只收录「包名稳定、社区长期维护」的软件，未收录的软件不展示该板块，
 * 避免给出错误的安装命令。
 *
 * 键为软件名小写；家族条目额外支持通过 familyId 命中（如 openjdk）。
 */

import type { Platform, SoftwareEntry } from './types';

/** 单条安装命令：包管理器标识 + 可执行命令 + 适用平台 */
export interface InstallCommand {
  /** 包管理器标识，例如 winget / brew */
  manager: string;
  /** 面向用户展示的包管理器名称 */
  label: string;
  /** 一行安装命令 */
  command: string;
  /** 适用平台；'any' 表示跨平台（语言包管理器 / 容器），与操作系统无关 */
  platform: Platform | 'any';
}

/** 按包管理器生成命令的简写工厂 */
const w = (command: string): InstallCommand => ({ manager: 'winget', label: 'winget', command, platform: 'windows' });
const s = (command: string): InstallCommand => ({ manager: 'scoop', label: 'scoop', command, platform: 'windows' });
const c = (command: string): InstallCommand => ({ manager: 'choco', label: 'choco', command, platform: 'windows' });
const b = (command: string): InstallCommand => ({ manager: 'brew', label: 'Homebrew', command, platform: 'macos' });
const a = (command: string): InstallCommand => ({ manager: 'apt', label: 'apt', command, platform: 'linux' });
/** 语言生态包管理器与容器命令：与操作系统无关，任何平台都可执行 */
const n = (command: string): InstallCommand => ({ manager: 'npm', label: 'npm', command, platform: 'any' });
const px = (command: string): InstallCommand => ({ manager: 'pipx', label: 'pipx', command, platform: 'any' });
const cargo = (command: string): InstallCommand => ({ manager: 'cargo', label: 'cargo', command, platform: 'any' });
const go = (command: string): InstallCommand => ({ manager: 'go', label: 'go install', command, platform: 'any' });
const docker = (command: string): InstallCommand => ({ manager: 'docker', label: 'Docker', command, platform: 'any' });

/**
 * 软件名（小写）→ 安装命令列表。
 * 同一软件可给出多个包管理器选项，前端按平台分组展示。
 */
const INSTALL_COMMANDS: Record<string, InstallCommand[]> = {
  'python': [
    w('winget install --id Python.Python.3.13 -e'),
    s('scoop install python'),
    c('choco install python -y'),
    b('brew install python'),
    a('sudo apt install python3 -y'),
  ],
  'node.js': [
    w('winget install --id OpenJS.NodeJS.LTS -e'),
    s('scoop install nodejs-lts'),
    c('choco install nodejs-lts -y'),
    b('brew install node'),
    a('sudo apt install nodejs npm -y'),
  ],
  'go': [
    w('winget install --id GoLang.Go -e'),
    s('scoop install go'),
    c('choco install golang -y'),
    b('brew install go'),
    a('sudo snap install go --classic'),
  ],
  'rust': [
    w('winget install --id Rustlang.Rustup -e'),
    s('scoop install rustup'),
    c('choco install rustup.install -y'),
    b('brew install rustup'),
    a('curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh'),
  ],
  'bun': [
    w('winget install --id Oven-sh.Bun -e'),
    s('scoop install bun'),
    b('brew install oven-sh/bun/bun'),
    a('curl -fsSL https://bun.sh/install | bash'),
    n('npm install -g bun'),
  ],
  'deno': [
    w('winget install --id DenoLand.Deno -e'),
    s('scoop install deno'),
    c('choco install deno -y'),
    b('brew install deno'),
    a('curl -fsSL https://deno.land/install.sh | sh'),
  ],
  'git': [
    w('winget install --id Git.Git -e'),
    s('scoop install git'),
    c('choco install git -y'),
    b('brew install git'),
    a('sudo apt install git -y'),
  ],
  'visual studio code': [
    w('winget install --id Microsoft.VisualStudioCode -e'),
    s('scoop install vscode'),
    c('choco install vscode -y'),
    b('brew install --cask visual-studio-code'),
  ],
  'cursor': [
    w('winget install --id Anysphere.Cursor -e'),
    b('brew install --cask cursor'),
  ],
  'windsurf': [
    w('winget install --id Codeium.Windsurf -e'),
    b('brew install --cask windsurf'),
  ],
  'zed': [
    w('winget install --id Zed.Zed -e'),
    b('brew install --cask zed'),
    a('curl -fsSL https://zed.dev/install.sh | sh'),
  ],
  'neovim': [
    w('winget install --id Neovim.Neovim -e'),
    s('scoop install neovim'),
    c('choco install neovim -y'),
    b('brew install neovim'),
    a('sudo apt install neovim -y'),
  ],
  'vim': [
    w('winget install --id vim.vim -e'),
    s('scoop install vim'),
    c('choco install vim -y'),
    b('brew install vim'),
    a('sudo apt install vim -y'),
  ],
  'sublime text': [
    w('winget install --id SublimeHQ.SublimeText.4 -e'),
    s('scoop install sublime-text'),
    c('choco install sublimetext4 -y'),
    b('brew install --cask sublime-text'),
  ],
  'notepad++': [
    w('winget install --id Notepad++.Notepad++ -e'),
    s('scoop install notepadplusplus'),
    c('choco install notepadplusplus -y'),
  ],
  'google chrome': [
    w('winget install --id Google.Chrome -e'),
    s('scoop install chrome'),
    c('choco install googlechrome -y'),
    b('brew install --cask google-chrome'),
  ],
  'mozilla firefox': [
    w('winget install --id Mozilla.Firefox -e'),
    s('scoop install firefox'),
    c('choco install firefox -y'),
    b('brew install --cask firefox'),
    a('sudo snap install firefox'),
  ],
  'microsoft edge': [
    w('winget install --id Microsoft.Edge -e'),
    c('choco install microsoft-edge -y'),
    b('brew install --cask microsoft-edge'),
  ],
  'brave': [
    w('winget install --id Brave.Brave -e'),
    s('scoop install brave'),
    c('choco install brave -y'),
    b('brew install --cask brave-browser'),
  ],
  'opera': [
    w('winget install --id Opera.Opera -e'),
    c('choco install opera -y'),
    b('brew install --cask opera'),
  ],
  '7-zip': [
    w('winget install --id 7zip.7zip -e'),
    s('scoop install 7zip'),
    c('choco install 7zip -y'),
    b('brew install sevenzip'),
  ],
  'vlc media player': [
    w('winget install --id VideoLAN.VLC -e'),
    s('scoop install vlc'),
    c('choco install vlc -y'),
    b('brew install --cask vlc'),
    a('sudo snap install vlc'),
  ],
  'obs studio': [
    w('winget install --id OBSProject.OBSStudio -e'),
    s('scoop install obs-studio'),
    c('choco install obs-studio -y'),
    b('brew install --cask obs'),
  ],
  'audacity': [
    w('winget install --id Audacity.Audacity -e'),
    s('scoop install audacity'),
    c('choco install audacity -y'),
    b('brew install --cask audacity'),
  ],
  'gimp': [
    w('winget install --id GIMP.GIMP -e'),
    s('scoop install gimp'),
    c('choco install gimp -y'),
    b('brew install --cask gimp'),
  ],
  'inkscape': [
    w('winget install --id Inkscape.Inkscape -e'),
    s('scoop install inkscape'),
    c('choco install inkscape -y'),
    b('brew install --cask inkscape'),
  ],
  'blender': [
    w('winget install --id BlenderFoundation.Blender -e'),
    s('scoop install blender'),
    c('choco install blender -y'),
    b('brew install --cask blender'),
    a('sudo snap install blender --classic'),
  ],
  'handbrake': [
    w('winget install --id HandBrake.HandBrake -e'),
    s('scoop install handbrake'),
    c('choco install handbrake -y'),
    b('brew install --cask handbrake'),
  ],
  'krita': [
    w('winget install --id KDE.Krita -e'),
    s('scoop install krita'),
    c('choco install krita -y'),
    b('brew install --cask krita'),
  ],
  'ffmpeg': [
    w('winget install --id Gyan.FFmpeg -e'),
    s('scoop install ffmpeg'),
    c('choco install ffmpeg -y'),
    b('brew install ffmpeg'),
    a('sudo apt install ffmpeg -y'),
  ],
  'sharex': [
    w('winget install --id ShareX.ShareX -e'),
    s('scoop install sharex'),
    c('choco install sharex -y'),
  ],
  'everything': [
    w('winget install --id voidtools.Everything -e'),
    s('scoop install everything'),
    c('choco install everything -y'),
  ],
  'microsoft powertoys': [
    w('winget install --id Microsoft.PowerToys -e'),
    s('scoop install powertoys'),
    c('choco install powertoys -y'),
  ],
  'docker compose': [
    w('winget install --id Docker.DockerCompose -e'),
    s('scoop install docker-compose'),
    b('brew install docker-compose'),
    a('sudo apt install docker-compose-plugin -y'),
  ],
  'kubectl': [
    w('winget install --id Kubernetes.kubectl -e'),
    s('scoop install kubectl'),
    c('choco install kubernetes-cli -y'),
    b('brew install kubectl'),
  ],
  'helm': [
    w('winget install --id Helm.Helm -e'),
    s('scoop install helm'),
    c('choco install kubernetes-helm -y'),
    b('brew install helm'),
  ],
  'terraform': [
    w('winget install --id Hashicorp.Terraform -e'),
    s('scoop install terraform'),
    c('choco install terraform -y'),
    b('brew install terraform'),
  ],
  'k9s': [
    w('winget install --id derailed.k9s -e'),
    s('scoop install k9s'),
    b('brew install k9s'),
    go('go install github.com/derailed/k9s@latest'),
  ],
  'github cli': [
    w('winget install --id GitHub.cli -e'),
    s('scoop install gh'),
    c('choco install gh -y'),
    b('brew install gh'),
    a('sudo apt install gh -y'),
  ],
  'postgresql': [
    w('winget install --id PostgreSQL.PostgreSQL -e'),
    s('scoop install postgresql'),
    c('choco install postgresql -y'),
    b('brew install postgresql@17'),
    a('sudo apt install postgresql -y'),
    docker('docker run -d --name postgres -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:17'),
  ],
  'mysql': [
    w('winget install --id Oracle.MySQL -e'),
    c('choco install mysql -y'),
    b('brew install mysql'),
    a('sudo apt install mysql-server -y'),
    docker('docker run -d --name mysql -e MYSQL_ROOT_PASSWORD=root -p 3306:3306 mysql:8'),
  ],
  'mongodb': [
    w('winget install --id MongoDB.Server -e'),
    c('choco install mongodb -y'),
    b('brew install mongodb-community'),
    docker('docker run -d --name mongodb -p 27017:27017 mongo:7'),
  ],
  'redis': [
    s('scoop install redis'),
    c('choco install redis-64 -y'),
    b('brew install redis'),
    a('sudo apt install redis-server -y'),
    docker('docker run -d --name redis -p 6379:6379 redis:7'),
  ],
  'dbeaver': [
    w('winget install --id dbeaver.DBeaver -e'),
    s('scoop install dbeaver'),
    c('choco install dbeaver -y'),
    b('brew install --cask dbeaver-community'),
  ],
  'duckdb': [
    w('winget install --id DuckDB.cli -e'),
    s('scoop install duckdb'),
    b('brew install duckdb'),
  ],
  'cmake': [
    w('winget install --id Kitware.CMake -e'),
    s('scoop install cmake'),
    c('choco install cmake -y'),
    b('brew install cmake'),
    a('sudo apt install cmake -y'),
  ],
  'ninja': [
    w('winget install --id Ninja-build.Ninja -e'),
    s('scoop install ninja'),
    c('choco install ninja -y'),
    b('brew install ninja'),
    a('sudo apt install ninja-build -y'),
  ],
  'gradle': [
    w('winget install --id Gradle.Gradle -e'),
    s('scoop install gradle'),
    c('choco install gradle -y'),
    b('brew install gradle'),
  ],
  'apache maven': [
    w('winget install --id Apache.Maven -e'),
    s('scoop install maven'),
    c('choco install maven -y'),
    b('brew install maven'),
    a('sudo apt install maven -y'),
  ],
  '.net sdk': [
    w('winget install --id Microsoft.DotNet.SDK.8 -e'),
    c('choco install dotnet-sdk -y'),
    b('brew install --cask dotnet-sdk'),
    a('sudo apt install dotnet-sdk-8.0 -y'),
  ],
  'powershell': [
    w('winget install --id Microsoft.PowerShell -e'),
    s('scoop install pwsh'),
    c('choco install powershell-core -y'),
    b('brew install --cask powershell'),
  ],
  'flutter sdk': [
    c('choco install flutter -y'),
    b('brew install --cask flutter'),
  ],
  'ollama': [
    w('winget install --id Ollama.Ollama -e'),
    s('scoop install ollama'),
    b('brew install ollama'),
    a('curl -fsSL https://ollama.com/install.sh | sh'),
    docker('docker run -d -v ollama:/root/.ollama -p 11434:11434 --name ollama ollama/ollama'),
  ],
  'lm studio': [
    w('winget install --id ElementLabs.LMStudio -e'),
    b('brew install --cask lm-studio'),
  ],
  'miniconda': [
    w('winget install --id Anaconda.Miniconda3 -e'),
    c('choco install miniconda3 -y'),
    b('brew install --cask miniconda'),
  ],
  'uv': [
    w('winget install --id astral-sh.uv -e'),
    s('scoop install uv'),
    b('brew install uv'),
    a('curl -LsSf https://astral.sh/uv/install.sh | sh'),
    px('pipx install uv'),
  ],
  'ripgrep': [
    w('winget install --id BurntSushi.ripgrep.MSVC -e'),
    s('scoop install ripgrep'),
    c('choco install ripgrep -y'),
    b('brew install ripgrep'),
    a('sudo apt install ripgrep -y'),
    cargo('cargo install ripgrep'),
  ],
  'fd': [
    w('winget install --id sharkdp.fd -e'),
    s('scoop install fd'),
    c('choco install fd -y'),
    b('brew install fd'),
    a('sudo apt install fd-find -y'),
    cargo('cargo install fd-find'),
  ],
  'bat': [
    w('winget install --id sharkdp.bat -e'),
    s('scoop install bat'),
    c('choco install bat -y'),
    b('brew install bat'),
    a('sudo apt install bat -y'),
    cargo('cargo install bat'),
  ],
  'fzf': [
    w('winget install --id junegunn.fzf -e'),
    s('scoop install fzf'),
    c('choco install fzf -y'),
    b('brew install fzf'),
    a('sudo apt install fzf -y'),
    go('go install github.com/junegunn/fzf@latest'),
  ],
  'lazygit': [
    w('winget install --id JesseDuffield.lazygit -e'),
    s('scoop install lazygit'),
    c('choco install lazygit -y'),
    b('brew install lazygit'),
    go('go install github.com/jesseduffield/lazygit@latest'),
  ],
  'delta': [
    w('winget install --id dandavison.delta -e'),
    s('scoop install delta'),
    b('brew install git-delta'),
    cargo('cargo install git-delta'),
  ],
  'yt-dlp': [
    w('winget install --id yt-dlp.yt-dlp -e'),
    s('scoop install yt-dlp'),
    c('choco install yt-dlp -y'),
    b('brew install yt-dlp'),
    px('pipx install yt-dlp'),
  ],
  'jq': [
    w('winget install --id jqlang.jq -e'),
    s('scoop install jq'),
    c('choco install jq -y'),
    b('brew install jq'),
    a('sudo apt install jq -y'),
  ],
  'yq': [
    s('scoop install yq'),
    c('choco install yq -y'),
    b('brew install yq'),
    a('sudo apt install yq -y'),
  ],
  'rclone': [
    w('winget install --id Rclone.Rclone -e'),
    s('scoop install rclone'),
    c('choco install rclone -y'),
    b('brew install rclone'),
    a('sudo apt install rclone -y'),
  ],
  'aria2': [
    s('scoop install aria2'),
    c('choco install aria2 -y'),
    b('brew install aria2'),
    a('sudo apt install aria2 -y'),
  ],
  'wireshark': [
    w('winget install --id WiresharkFoundation.Wireshark -e'),
    s('scoop install wireshark'),
    c('choco install wireshark -y'),
    b('brew install --cask wireshark'),
    a('sudo apt install wireshark -y'),
  ],
  'nmap': [
    w('winget install --id Insecure.Nmap -e'),
    s('scoop install nmap'),
    c('choco install nmap -y'),
    b('brew install nmap'),
    a('sudo apt install nmap -y'),
  ],
  'openvpn': [
    w('winget install --id OpenVPNTechnologies.OpenVPN -e'),
    c('choco install openvpn -y'),
    b('brew install openvpn'),
  ],
  'wireguard': [
    w('winget install --id WireGuard.WireGuard -e'),
    c('choco install wireguard -y'),
    b('brew install --cask wireguard-tools'),
  ],
  'veracrypt': [
    w('winget install --id IDRIX.VeraCrypt -e'),
    s('scoop install veracrypt'),
    c('choco install veracrypt -y'),
    b('brew install --cask veracrypt'),
  ],
  'keepassxc': [
    w('winget install --id KeePassXCTeam.KeePassXC -e'),
    s('scoop install keepassxc'),
    c('choco install keepassxc -y'),
    b('brew install --cask keepassxc'),
  ],
  'cryptomator': [
    w('winget install --id Cryptomator.Cryptomator -e'),
    s('scoop install cryptomator'),
    c('choco install cryptomator -y'),
    b('brew install --cask cryptomator'),
  ],
  'gpg4win': [
    w('winget install --id GnuPG.Gpg4win -e'),
    c('choco install gpg4win -y'),
    b('brew install gnupg'),
  ],
  'github desktop': [
    w('winget install --id GitHub.GitHubDesktop -e'),
    c('choco install github-desktop -y'),
    b('brew install --cask github'),
  ],
  'tortoisegit': [
    w('winget install --id TortoiseGit.TortoiseGit -e'),
    c('choco install tortoisegit -y'),
  ],
  'putty': [
    w('winget install --id PuTTY.PuTTY -e'),
    s('scoop install putty'),
    c('choco install putty -y'),
    b('brew install --cask putty'),
  ],
  'winscp': [
    w('winget install --id WinSCP.WinSCP -e'),
    s('scoop install winscp'),
    c('choco install winscp -y'),
  ],
  'filezilla client': [
    w('winget install --id TimKosse.FileZilla.Client -e'),
    s('scoop install filezilla'),
    c('choco install filezilla -y'),
    b('brew install --cask filezilla'),
  ],
  'anydesk': [
    w('winget install --id AnyDesk.AnyDesk -e'),
    s('scoop install anydesk'),
    c('choco install anydesk -y'),
    b('brew install --cask anydesk'),
  ],
  'qbittorrent': [
    w('winget install --id qBittorrent.qBittorrent -e'),
    s('scoop install qbittorrent'),
    c('choco install qbittorrent -y'),
    b('brew install --cask qbittorrent'),
    a('sudo apt install qbittorrent -y'),
  ],
  'transmission': [
    c('choco install transmission -y'),
    b('brew install --cask transmission'),
    a('sudo apt install transmission-gtk -y'),
  ],
  'telegram desktop': [
    w('winget install --id Telegram.TelegramDesktop -e'),
    s('scoop install telegram'),
    c('choco install telegram -y'),
    b('brew install --cask telegram'),
  ],
  'signal desktop': [
    w('winget install --id OpenWhisperSystems.Signal -e'),
    c('choco install signal -y'),
    b('brew install --cask signal'),
  ],
  'element desktop': [
    w('winget install --id Element.Element -e'),
    b('brew install --cask element'),
  ],
  'thunderbird': [
    w('winget install --id Mozilla.Thunderbird -e'),
    s('scoop install thunderbird'),
    c('choco install thunderbird -y'),
    b('brew install --cask thunderbird'),
  ],
  'obsidian': [
    w('winget install --id Obsidian.Obsidian -e'),
    s('scoop install obsidian'),
    c('choco install obsidian -y'),
    b('brew install --cask obsidian'),
  ],
  'zotero': [
    w('winget install --id DigitalScholar.Zotero -e'),
    s('scoop install zotero'),
    c('choco install zotero -y'),
    b('brew install --cask zotero'),
  ],
  'pandoc': [
    w('winget install --id JohnMacFarlane.Pandoc -e'),
    s('scoop install pandoc'),
    c('choco install pandoc -y'),
    b('brew install pandoc'),
    a('sudo apt install pandoc -y'),
  ],
  'sumatrapdf': [
    w('winget install --id SumatraPDF.SumatraPDF -e'),
    s('scoop install sumatrapdf'),
    c('choco install sumatrapdf -y'),
  ],
  'rufus': [
    w('winget install --id Rufus.Rufus -e'),
    s('scoop install rufus'),
    c('choco install rufus -y'),
  ],
  'ventoy': [
    w('winget install --id Ventoy.Ventoy -e'),
    c('choco install ventoy -y'),
    b('brew install --cask ventoy'),
  ],
  'clash verge rev': [
    w('winget install --id ClashVergeRev.ClashVergeRev -e'),
    s('scoop install clash-verge-rev'),
    b('brew install --cask clash-verge-rev'),
  ],
  'sing-box': [
    s('scoop install sing-box'),
    b('brew install sing-box'),
  ],
  'frp': [
    s('scoop install frp'),
    b('brew install frp'),
  ],
  'cloudflare tunnel (cloudflared)': [
    w('winget install --id Cloudflare.cloudflared -e'),
    s('scoop install cloudflared'),
    b('brew install cloudflared'),
    a('sudo apt install cloudflared -y'),
  ],
  'aws cli v2': [
    w('winget install --id Amazon.AWSCLI -e'),
    s('scoop install aws'),
    c('choco install awscli -y'),
    b('brew install awscli'),
  ],
  'android studio': [
    w('winget install --id Google.AndroidStudio -e'),
    c('choco install androidstudio -y'),
    b('brew install --cask android-studio'),
  ],
  'android sdk platform tools': [
    c('choco install adb -y'),
    b('brew install --cask android-platform-tools'),
    a('sudo apt install adb -y'),
  ],
  'jetbrains toolbox': [
    w('winget install --id JetBrains.Toolbox -e'),
    c('choco install jetbrains-toolbox -y'),
    b('brew install --cask jetbrains-toolbox'),
  ],
  'intellij idea community': [
    w('winget install --id JetBrains.IntelliJIDEA.Community -e'),
    s('scoop install intellij-idea-ce'),
    c('choco install intellijidea-community -y'),
    b('brew install --cask intellij-idea-ce'),
  ],
  'pycharm community': [
    w('winget install --id JetBrains.PyCharm.Community -e'),
    c('choco install pycharm-community -y'),
    b('brew install --cask pycharm-ce'),
  ],
  'postman': [
    w('winget install --id Postman.Postman -e'),
    c('choco install postman -y'),
    b('brew install --cask postman'),
  ],
  'insomnia': [
    w('winget install --id Insomnia.Insomnia -e'),
    s('scoop install insomnia'),
    b('brew install --cask insomnia'),
  ],
  'docker desktop': [
    w('winget install --id Docker.DockerDesktop -e'),
    c('choco install docker-desktop -y'),
    b('brew install --cask docker'),
  ],
  'chromedriver': [
    s('scoop install chromedriver'),
    c('choco install chromedriver -y'),
    b('brew install --cask chromedriver'),
  ],
  'protocol buffers (protoc)': [
    w('winget install --id Google.Protobuf -e'),
    s('scoop install protobuf'),
    c('choco install protoc -y'),
    b('brew install protobuf'),
    a('sudo apt install protobuf-compiler -y'),
  ],
  'kotlin 编译器': [
    w('winget install --id JetBrains.Kotlin -e'),
    s('scoop install kotlin'),
    b('brew install kotlin'),
  ],
  'graalvm community 21': [
    s('scoop install graalvm21'),
    b('brew install --cask graalvm-jdk'),
  ],
  'openshot': [
    c('choco install openshot -y'),
    b('brew install --cask openshot'),
  ],
  'shotcut': [
    c('choco install shotcut -y'),
    b('brew install --cask shotcut'),
  ],
  'kdenlive': [
    c('choco install kdenlive -y'),
    b('brew install --cask kdenlive'),
  ],
  'mobaxterm': [
    c('choco install mobaxterm -y'),
  ],
  'faststone image viewer': [
    c('choco install faststone-image-viewer -y'),
  ],
  'xnview mp': [
    c('choco install xnviewmp -y'),
  ],
  'potplayer': [
    c('choco install potplayer -y'),
  ],
  'bitcomet': [
    c('choco install bitcomet -y'),
  ],
  'mpc-be': [
    w('winget install --id clsid2.mpc-be -e'),
    s('scoop install mpc-be'),
  ],
  'sandboxie-plus': [
    w('winget install --id sandboxie-plus.SandboxiePlus -e'),
    c('choco install sandboxie-plus -y'),
  ],
  'sysinternals suite': [
    w('winget install --id Microsoft.Sysinternals -e'),
    s('scoop install sysinternals'),
    c('choco install sysinternals -y'),
  ],
};

/** 去掉名称首尾空白并转小写，作为查表键 */
function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * 获取某软件在各平台可用的一条命令安装方案。
 *
 * 命中顺序：软件名 → 家族 id（家族成员共用父条目的安装命令，如各 OpenJDK 大版本）。
 * 返回的命令均已限定平台，调用方可按当前系统过滤展示；无匹配返回空数组。
 */
export function getInstallCommands(software: SoftwareEntry): InstallCommand[] {
  const byName = INSTALL_COMMANDS[nameKey(software.name)];
  if (byName) return byName;
  if (software.familyId) {
    const byFamily = INSTALL_COMMANDS[nameKey(software.familyId)];
    if (byFamily) return byFamily;
  }
  return [];
}

/** 平台展示顺序与名称 */
export const INSTALL_PLATFORM_ORDER: Platform[] = ['windows', 'macos', 'linux'];

export const INSTALL_PLATFORM_LABELS: Record<Platform, string> = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
};
