import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import CopyButton from '../components/CopyButton';
import ChecksumVerifier from '../components/ChecksumVerifier';
import PlatformAutoHint from '../components/PlatformAutoHint';
import Explainer, { StepsStrip, SectionExplainer } from '../components/Explainer';
import { getGuidesList, getGuide, testMirrorLatency } from '../api';
import type { GuideListItem, Platform } from '../types';
import { detectPlatform, resolveInitialPlatform, rememberPlatform } from '../platform';

/* ---------- guides 列表/详情 sessionStorage 缓存 ---------- */

const GUIDES_LIST_CACHE_KEY = 'ms_guides_list_cache';
const GUIDES_DETAIL_CACHE_PREFIX = 'ms_guide_detail_';
const GUIDES_CACHE_TTL = 10 * 60 * 1000; // 10 分钟

function readCachedGuidesList(): GuideListItem[] | null {
  try {
    const raw = sessionStorage.getItem(GUIDES_LIST_CACHE_KEY);
    if (!raw) return null;
    const { ts, data } = JSON.parse(raw);
    if (Date.now() - ts > GUIDES_CACHE_TTL) return null;
    return data as GuideListItem[];
  } catch {
    return null;
  }
}

function writeCachedGuidesList(data: GuideListItem[]) {
  try {
    sessionStorage.setItem(GUIDES_LIST_CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    /* ignore */
  }
}

function readCachedGuideDetail(manager: string): { name: string; url: string }[] | null {
  try {
    const raw = sessionStorage.getItem(`${GUIDES_DETAIL_CACHE_PREFIX}${manager}`);
    if (!raw) return null;
    const { ts, data } = JSON.parse(raw);
    if (Date.now() - ts > GUIDES_CACHE_TTL) return null;
    return data as { name: string; url: string }[];
  } catch {
    return null;
  }
}

function writeCachedGuideDetail(manager: string, data: { name: string; url: string }[]) {
  try {
    sessionStorage.setItem(`${GUIDES_DETAIL_CACHE_PREFIX}${manager}`, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    /* ignore */
  }
}

/* ---------- 安装脚本预设 ---------- */

type ScriptPreset = 'python' | 'node' | 'rust' | 'java' | 'go' | 'frontend';
type ScriptPlatform = 'windows' | 'unix';

const SCRIPT_PRESETS: { key: ScriptPreset; label: string; desc: string; icon: string }[] = [
  { key: 'python', label: 'Python 开发环境', desc: 'Python + pip 镜像 + 常用包', icon: 'PY' },
  { key: 'node', label: 'Node.js 全栈', desc: 'Node.js + npm 镜像 + 全局工具', icon: 'N' },
  { key: 'rust', label: 'Rust 开发', desc: 'Rust + cargo 镜像', icon: 'RS' },
  { key: 'java', label: 'Java 开发', desc: 'JDK + Maven 镜像', icon: 'JV' },
  { key: 'go', label: 'Go 开发', desc: 'Go + GOPROXY 镜像', icon: 'GO' },
  { key: 'frontend', label: '前端开发', desc: 'Node.js + pnpm + 工具链', icon: 'FE' },
];

/** 生成安装脚本 — 脚本在运行时自动从官方源获取最新版本号 */
function generateInstallScript(preset: ScriptPreset, platform: ScriptPlatform): string {
  const isWin = platform === 'windows';
  const comment = '#';
  const lines: string[] = [];

  lines.push(`${comment} ============================================`);
  lines.push(`${comment}  一键安装脚本 · ${SCRIPT_PRESETS.find(p => p.key === preset)?.label || preset}`);
  lines.push(`${comment}  平台: ${isWin ? 'Windows (PowerShell)' : 'Linux / macOS (Bash)'}`);
  lines.push(`${comment}  版本: 自动从官方源获取最新稳定版`);
  lines.push(`${comment}  生成自 MIRROR_STATION 工具箱`);
  lines.push(`${comment} ============================================`);
  lines.push('');

  if (isWin) {
    lines.push(`${comment} 以管理员身份运行 PowerShell`);
    lines.push('');
  }

  switch (preset) {
    case 'python':
      lines.push(`${comment} 1. 从 Python 官方源获取最新稳定版版本号`);
      if (isWin) {
        lines.push(`$pyJson = (Invoke-WebRequest -Uri "https://www.python.org/api/v2/downloads/release/?is_published=true" -UseBasicParsing).Content | ConvertFrom-Json`);
        lines.push(`$pyVer = $pyJson[0].version`);
        lines.push(`Write-Host "检测到最新 Python 版本: $pyVer"`);
        lines.push(`$pyVerPlain = $pyVer.Replace('.', '')`);
        lines.push('');
        lines.push(`${comment} 2. 从华为云镜像下载并安装 Python（版本号自动）`);
        lines.push(`$dlUrl = "https://mirrors.huaweicloud.com/python/$pyVer/python-$pyVer-amd64.exe"`);
        lines.push(`Write-Host "下载: $dlUrl"`);
        lines.push(`Invoke-WebRequest -Uri $dlUrl -OutFile "python-installer.exe"`);
        lines.push(`Start-Process -FilePath "python-installer.exe" -ArgumentList "/quiet","InstallAllUsers=1","PrependPath=1" -Wait`);
        lines.push(`Remove-Item "python-installer.exe"`);
      } else {
        lines.push(`PY_VER=$(curl -s https://www.python.org/api/v2/downloads/release/?is_published=true | python3 -c "import sys,json; print(json.load(sys.stdin)[0]['version'])")`);
        lines.push(`echo "检测到最新 Python 版本: $PY_VER"`);
        lines.push('');
        lines.push(`${comment} 2. 从华为云镜像下载并安装 Python（版本号自动）`);
        lines.push(`wget -O python.tgz "https://mirrors.huaweicloud.com/python/$PY_VER/Python-$PY_VER.tgz"`);
        lines.push(`tar -xzf "Python-$PY_VER.tgz" && cd "Python-$PY_VER"`);
        lines.push(`./configure --enable-optimizations && make -j$(nproc) && sudo make install`);
        lines.push(`cd .. && rm -rf "Python-$PY_VER"*`);
      }
      lines.push('');
      lines.push(`${comment} 3. 配置 pip 华为云镜像源`);
      lines.push(`pip config set global.index-url https://mirrors.huaweicloud.com/repository/pypi/simple`);
      lines.push(`pip config set install.trusted-host mirrors.huaweicloud.com`);
      lines.push('');
      lines.push(`${comment} 4. 安装常用 Python 包`);
      lines.push(`pip install requests flask django fastapi pandas numpy matplotlib jupyter`);
      lines.push('');
      lines.push(`${comment} ✅ Python 开发环境安装完成！`);
      break;

    case 'node':
      lines.push(`${comment} 1. 从 Node.js 官方源获取最新 LTS 版本号`);
      if (isWin) {
        lines.push(`$nodeJson = (Invoke-WebRequest -Uri "https://nodejs.org/dist/index.json" -UseBasicParsing).Content | ConvertFrom-Json`);
        lines.push(`$lts = $nodeJson | Where-Object { $_.lts -ne $false } | Select-Object -First 1`);
        lines.push(`$nodeVer = $lts.version`);
        lines.push(`Write-Host "检测到最新 Node.js LTS 版本: $nodeVer"`);
        lines.push('');
        lines.push(`${comment} 2. 从华为云镜像下载并安装 Node.js（版本号自动）`);
        lines.push(`$dlUrl = "https://mirrors.huaweicloud.com/nodejs/$nodeVer/node-$nodeVer-x64.msi"`);
        lines.push(`Write-Host "下载: $dlUrl"`);
        lines.push(`Invoke-WebRequest -Uri $dlUrl -OutFile "node-installer.msi"`);
        lines.push(`Start-Process -FilePath "node-installer.msi" -ArgumentList "/quiet" -Wait`);
        lines.push(`Remove-Item "node-installer.msi"`);
      } else {
        lines.push(`NODE_VER=$(curl -s https://nodejs.org/dist/index.json | python3 -c "import sys,json; d=json.load(sys.stdin); print(next(x['version'] for x in d if x.get('lts')))")`);
        lines.push(`echo "检测到最新 Node.js LTS 版本: $NODE_VER"`);
        lines.push('');
        lines.push(`${comment} 2. 从华为云镜像下载并安装 Node.js（版本号自动）`);
        lines.push(`wget -O node.tar.xz "https://mirrors.huaweicloud.com/nodejs/$NODE_VER/node-$NODE_VER-linux-x64.tar.xz"`);
        lines.push(`sudo tar -xJf "node-$NODE_VER-linux-x64.tar.xz" -C /usr/local --strip-components=1`);
        lines.push(`rm "node-$NODE_VER-linux-x64.tar.xz"`);
      }
      lines.push('');
      lines.push(`${comment} 3. 配置 npm 华为云镜像源`);
      lines.push(`npm config set registry https://mirrors.huaweicloud.com/repository/npm/`);
      lines.push('');
      lines.push(`${comment} 4. 安装常用全局工具`);
      lines.push(`npm install -g yarn pnpm typescript ts-node nodemon pm2 serve`);
      lines.push('');
      lines.push(`${comment} ✅ Node.js 全栈环境安装完成！`);
      break;

    case 'rust':
      lines.push(`${comment} 1. 安装 Rust 最新稳定版（通过 rustup，自动获取）`);
      if (isWin) {
        lines.push(`Invoke-WebRequest -Uri "https://win.rustup.rs/x86_64" -OutFile "rustup-init.exe"`);
        lines.push(`Start-Process -FilePath "rustup-init.exe" -ArgumentList "-y","--default-toolchain","stable" -Wait`);
        lines.push(`Remove-Item "rustup-init.exe"`);
      } else {
        lines.push(`curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --default-toolchain stable`);
        lines.push(`source ~/.cargo/env`);
      }
      lines.push(`${comment} rustup 会自动安装最新 stable 工具链`);
      lines.push(`rustup default stable`);
      lines.push(`rustup update stable`);
      lines.push('');
      lines.push(`${comment} 2. 配置 cargo 华为云镜像源`);
      if (isWin) {
        lines.push(`$cargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { "$env:USERPROFILE\\.cargo" }`);
        lines.push(`@'
[source.crates-io]
replace-with = "huawei"

[source.huawei]
registry = "https://mirrors.huaweicloud.com/crates.io-index/"
'@ | Set-Content -Path "$cargoHome/config.toml" -Encoding UTF8`);
      } else {
        lines.push(`cat >> ~/.cargo/config.toml << 'EOF'`);
        lines.push(`[source.crates-io]`);
        lines.push(`replace-with = "huawei"`);
        lines.push(``);
        lines.push(`[source.huawei]`);
        lines.push(`registry = "https://mirrors.huaweicloud.com/crates.io-index/"`);
        lines.push(`EOF`);
      }
      lines.push('');
      lines.push(`${comment} 3. 安装常用工具`);
      lines.push(`cargo install cargo-edit cargo-watch cargo-cache sccache`);
      lines.push('');
      lines.push(`${comment} ✅ Rust 开发环境安装完成！`);
      break;

    case 'java':
      lines.push(`${comment} 1. 从 Adoptium 官方 API 获取最新 LTS 版本号`);
      if (isWin) {
        lines.push(`$api = "https://api.adoptium.net/v3/info/available_releases"`);
        lines.push(`$relJson = (Invoke-WebRequest -Uri $api -UseBasicParsing).Content | ConvertFrom-Json`);
        lines.push(`$jdkFeature = $relJson.most_recent_lts`);
        lines.push(`$verJson = (Invoke-WebRequest -Uri "https://api.adoptium.net/v3/assets/feature_releases/$jdkFeature?release_type=ga&heap_size=normal&os=windows&architecture=x64&image_type=jdk" -UseBasicParsing).Content | ConvertFrom-Json`);
        lines.push(`$jdkBin = $verJson[0].binary.package.name`);
        lines.push(`$jdkVer = $verJson[0].release_name`);
        lines.push(`Write-Host "检测到最新 OpenJDK $jdkFeature LTS: $jdkVer"`);
        lines.push('');
        lines.push(`${comment} 2. 从华为云镜像下载并安装 JDK（版本号自动）`);
        lines.push(`$dlUrl = "https://mirrors.huaweicloud.com/adoptium/$jdkFeature/jdk/x64/windows/$jdkBin"`);
        lines.push(`Write-Host "下载: $dlUrl"`);
        lines.push(`Invoke-WebRequest -Uri $dlUrl -OutFile "jdk.zip"`);
        lines.push(`Expand-Archive -Path "jdk.zip" -DestinationPath "C:\\Program Files\\Java" -Force`);
        lines.push(`Remove-Item "jdk.zip"`);
        lines.push(`$jdkDir = (Get-ChildItem "C:\\Program Files\\Java" -Directory | Select-Object -First 1).FullName`);
        lines.push(`setx JAVA_HOME "$jdkDir"`);
        lines.push(`setx PATH "%PATH%;%JAVA_HOME%\\bin"`);
      } else {
        lines.push('JDK_LTS=$(curl -s https://api.adoptium.net/v3/info/available_releases | python3 -c "import sys,json;print(json.load(sys.stdin)[\'most_recent_lts\'])")');
        lines.push('JDK_VER=$(curl -s "https://api.adoptium.net/v3/assets/feature_releases/' + '$JDK_LTS' + '?release_type=ga&heap_size=normal&os=linux&architecture=x64&image_type=jdk" | python3 -c "import sys,json;print(json.load(sys.stdin)[0][\'release_name\'])")');
        lines.push('echo "检测到最新 OpenJDK LTS: $JDK_VER"');
        lines.push('');
        lines.push(`${comment} 2. 从华为云镜像下载并安装 JDK（版本号自动）`);
        lines.push('JDK_MAJOR=$(echo $JDK_VER | cut -d. -f1)');
        lines.push('JDK_FILE=$(echo $JDK_VER | sed "s/+/_/g")');
        lines.push('wget -O jdk.tar.gz "https://mirrors.huaweicloud.com/adoptium/$JDK_MAJOR/jdk/x64/linux/OpenJDK${JDK_MAJOR}U-jdk_x64_linux_hotspot_${JDK_FILE}.tar.gz"');
        lines.push('sudo tar -xzf jdk.tar.gz -C /usr/lib/jvm/');
        lines.push('JDK_DIR=$(ls /usr/lib/jvm | head -1)');
        lines.push('echo "export JAVA_HOME=/usr/lib/jvm/$JDK_DIR" >> ~/.bashrc');
        lines.push('echo "export PATH=$PATH:$JAVA_HOME/bin" >> ~/.bashrc');
        lines.push('source ~/.bashrc');
        lines.push('rm jdk.tar.gz');
      }
      lines.push('');
      lines.push(`${comment} 3. 从 Apache 官方获取最新 Maven 版本号并下载`);
      if (isWin) {
        lines.push(`$mavenHtml = (Invoke-WebRequest -Uri "https://dlcdn.apache.org/maven/maven-3/" -UseBasicParsing).Content`);
        lines.push(`$mavenVer = ([regex]::Match($mavenHtml, 'href="(3\.\d+\.\d+)/"').Groups[1].Value)`);
        lines.push(`Write-Host "检测到最新 Maven 版本: $mavenVer"`);
        lines.push(`$dlUrl = "https://mirrors.huaweicloud.com/apache/maven/maven-3/$mavenVer/binaries/apache-maven-$mavenVer-bin.zip"`);
        lines.push(`Write-Host "下载: $dlUrl"`);
        lines.push(`Invoke-WebRequest -Uri $dlUrl -OutFile "maven.zip"`);
        lines.push(`Expand-Archive -Path "maven.zip" -DestinationPath "C:\\Program Files" -Force`);
        lines.push(`Remove-Item "maven.zip"`);
        lines.push(`setx PATH "%PATH%;C:\\Program Files\\apache-maven-$mavenVer\\bin"`);
      } else {
        lines.push('MAVEN_VER=$(curl -s "https://dlcdn.apache.org/maven/maven-3/" | grep -oE "3\\.[0-9]+\\.[0-9]+" | sort -V | tail -1)');
        lines.push(`echo "检测到最新 Maven 版本: $MAVEN_VER"`);
        lines.push(`wget -O maven.tar.gz "https://mirrors.huaweicloud.com/apache/maven/maven-3/$MAVEN_VER/binaries/apache-maven-$MAVEN_VER-bin.tar.gz"`);
        lines.push(`sudo tar -xzf "apache-maven-$MAVEN_VER-bin.tar.gz" -C /opt/`);
        lines.push(`echo "export PATH=\$PATH:/opt/apache-maven-$MAVEN_VER/bin" >> ~/.bashrc`);
        lines.push(`source ~/.bashrc`);
        lines.push(`rm "apache-maven-$MAVEN_VER-bin.tar.gz"`);
      }
      lines.push('');
      lines.push(`${comment} 4. 配置 Maven 华为云镜像`);
      if (isWin) {
        lines.push(`$m2 = "$env:USERPROFILE\\.m2"`);
        lines.push(`if (!(Test-Path $m2)) { New-Item -ItemType Directory -Path $m2 }`);
        lines.push(`@'
<settings>
  <mirrors>
    <mirror>
      <id>huawei</id>
      <mirrorOf>central</mirrorOf>
      <url>https://mirrors.huaweicloud.com/repository/maven/public/</url>
    </mirror>
  </mirrors>
</settings>
'@ | Set-Content -Path "$m2/settings.xml" -Encoding UTF8`);
      } else {
        lines.push(`mkdir -p ~/.m2`);
        lines.push(`cat > ~/.m2/settings.xml << 'EOF'`);
        lines.push(`<settings>`);
        lines.push(`  <mirrors>`);
        lines.push(`    <mirror>`);
        lines.push(`      <id>huawei</id>`);
        lines.push(`      <mirrorOf>central</mirrorOf>`);
        lines.push(`      <url>https://mirrors.huaweicloud.com/repository/maven/public/</url>`);
        lines.push(`    </mirror>`);
        lines.push(`  </mirrors>`);
        lines.push(`</settings>`);
        lines.push(`EOF`);
      }
      lines.push('');
      lines.push(`${comment} ✅ Java 开发环境安装完成！`);
      break;

    case 'go':
      lines.push(`${comment} 1. 从 Go 官方源获取最新稳定版版本号`);
      if (isWin) {
        lines.push(`$goHtml = (Invoke-WebRequest -Uri "https://go.dev/dl/?mode=json" -UseBasicParsing).Content`);
        lines.push(`$goVer = ($goHtml | ConvertFrom-Json)[0].version`);
        lines.push(`Write-Host "检测到最新 Go 版本: $goVer"`);
        lines.push('');
        lines.push(`${comment} 2. 从华为云镜像下载并安装 Go（版本号自动）`);
        lines.push(`$dlUrl = "https://mirrors.huaweicloud.com/golang/go$goVer.windows-amd64.zip"`);
        lines.push(`Write-Host "下载: $dlUrl"`);
        lines.push(`Invoke-WebRequest -Uri $dlUrl -OutFile "go.zip"`);
        lines.push(`Expand-Archive -Path "go.zip" -DestinationPath "C:\\" -Force`);
        lines.push(`Remove-Item "go.zip"`);
        lines.push(`setx GOPATH "%USERPROFILE%\\go"`);
        lines.push(`setx PATH "%PATH%;C:\\Go\\bin;%GOPATH%\\bin"`);
      } else {
        lines.push(`GO_VER=$(curl -s "https://go.dev/dl/?mode=json" | python3 -c "import sys,json;print(json.load(sys.stdin)[0]['version'])")`);
        lines.push(`echo "检测到最新 Go 版本: $GO_VER"`);
        lines.push('');
        lines.push(`${comment} 2. 从华为云镜像下载并安装 Go（版本号自动）`);
        lines.push(`wget -O go.tar.gz "https://mirrors.huaweicloud.com/golang/go$GO_VER.linux-amd64.tar.gz"`);
        lines.push(`sudo tar -xzf "go$GO_VER.linux-amd64.tar.gz" -C /usr/local/`);
        lines.push(`echo 'export GOPATH=$HOME/go' >> ~/.bashrc`);
        lines.push(`echo 'export PATH=$PATH:/usr/local/go/bin:$GOPATH/bin' >> ~/.bashrc`);
        lines.push(`source ~/.bashrc`);
        lines.push(`rm "go$GO_VER.linux-amd64.tar.gz"`);
      }
      lines.push('');
      lines.push(`${comment} 3. 配置 GOPROXY 华为云镜像`);
      lines.push(`go env -w GOPROXY=https://mirrors.huaweicloud.com/goproxy,direct`);
      lines.push(`go env -w GO111MODULE=on`);
      lines.push('');
      lines.push(`${comment} 4. 安装常用 Go 工具`);
      lines.push(`go install github.com/golang/mock/mockgen@latest`);
      lines.push(`go install github.com/golangci/golangci-lint/cmd/golangci-lint@latest`);
      lines.push(`go install github.com/air-verse/air@latest`);
      lines.push('');
      lines.push(`${comment} ✅ Go 开发环境安装完成！`);
      break;

    case 'frontend':
      lines.push(`${comment} 1. 从 Node.js 官方源获取最新 LTS 版本号`);
      if (isWin) {
        lines.push(`$nodeJson = (Invoke-WebRequest -Uri "https://nodejs.org/dist/index.json" -UseBasicParsing).Content | ConvertFrom-Json`);
        lines.push(`$lts = $nodeJson | Where-Object { $_.lts -ne $false } | Select-Object -First 1`);
        lines.push(`$nodeVer = $lts.version`);
        lines.push(`Write-Host "检测到最新 Node.js LTS 版本: $nodeVer"`);
        lines.push('');
        lines.push(`${comment} 2. 从华为云镜像下载并安装 Node.js（版本号自动）`);
        lines.push(`$dlUrl = "https://mirrors.huaweicloud.com/nodejs/$nodeVer/node-$nodeVer-x64.msi"`);
        lines.push(`Write-Host "下载: $dlUrl"`);
        lines.push(`Invoke-WebRequest -Uri $dlUrl -OutFile "node-installer.msi"`);
        lines.push(`Start-Process -FilePath "node-installer.msi" -ArgumentList "/quiet" -Wait`);
        lines.push(`Remove-Item "node-installer.msi"`);
      } else {
        lines.push(`NODE_VER=$(curl -s https://nodejs.org/dist/index.json | python3 -c "import sys,json; d=json.load(sys.stdin); print(next(x['version'] for x in d if x.get('lts')))")`);
        lines.push(`echo "检测到最新 Node.js LTS 版本: $NODE_VER"`);
        lines.push('');
        lines.push(`${comment} 2. 从华为云镜像下载并安装 Node.js（版本号自动）`);
        lines.push(`wget -O node.tar.xz "https://mirrors.huaweicloud.com/nodejs/$NODE_VER/node-$NODE_VER-linux-x64.tar.xz"`);
        lines.push(`sudo tar -xJf "node-$NODE_VER-linux-x64.tar.xz" -C /usr/local --strip-components=1`);
        lines.push(`rm "node-$NODE_VER-linux-x64.tar.xz"`);
      }
      lines.push('');
      lines.push(`${comment} 3. 配置 npm 华为云镜像并安装 pnpm`);
      lines.push(`npm config set registry https://mirrors.huaweicloud.com/repository/npm/`);
      lines.push(`npm install -g pnpm`);
      lines.push(`pnpm config set registry https://mirrors.huaweicloud.com/repository/npm/`);
      lines.push('');
      lines.push(`${comment} 4. 安装前端常用全局工具`);
      lines.push(`npm install -g typescript ts-node vite create-vite create-react-app`);
      lines.push(`pnpm add -g @vue/cli @angular/cli`);
      lines.push('');
      lines.push(`${comment} 5. 创建新项目示例`);
      lines.push(`${comment} Vite 项目: npm create vite@latest my-app -- --template react-ts`);
      lines.push(`${comment} Next.js:  npx create-next-app@latest my-app`);
      lines.push('');
      lines.push(`${comment} ✅ 前端开发环境安装完成！`);
      break;
  }

  return lines.join('\n');
}

/* ============================================================
 * 工具箱页面
 *
 * 提供五大实用模块：
 * 1. 包管理器命令生成器 — 选管理器 + 操作 + 包名 → 生成可复制命令
 * 2. 环境变量配置助手 — 选软件 + 平台 → 生成 PATH 配置命令
 * 3. 镜像加速测试 — 从后端拉取镜像列表，测速并推荐最快镜像
 * 4. 一键安装脚本 — 按开发环境生成完整安装脚本
 * 5. 文件校验 — 浏览器本地计算 SHA256 并与官方值比对
 * ============================================================ */

/* ---------- 类型定义 ---------- */

type PkgManager = 'pip' | 'npm' | 'yarn' | 'pnpm' | 'cargo' | 'composer' | 'apt' | 'brew' | 'go';
type PkgAction = 'install' | 'update' | 'uninstall' | 'search' | 'list' | 'cache';
type EnvSoftware = 'python' | 'node' | 'go' | 'rust' | 'java';
type LatencyState = 'idle' | 'testing' | number | -1;

/* ---------- 常量配置 ---------- */

const PKG_MANAGERS: { key: PkgManager; label: string; icon: string; platforms: string[] }[] = [
  { key: 'pip', label: 'pip', icon: 'PY', platforms: ['windows', 'macos', 'linux'] },
  { key: 'npm', label: 'npm', icon: 'N', platforms: ['windows', 'macos', 'linux'] },
  { key: 'yarn', label: 'yarn', icon: 'Y', platforms: ['windows', 'macos', 'linux'] },
  { key: 'pnpm', label: 'pnpm', icon: 'P', platforms: ['windows', 'macos', 'linux'] },
  { key: 'cargo', label: 'cargo', icon: 'RS', platforms: ['windows', 'macos', 'linux'] },
  { key: 'composer', label: 'composer', icon: 'PHP', platforms: ['windows', 'macos', 'linux'] },
  { key: 'apt', label: 'apt', icon: 'APT', platforms: ['linux'] },
  { key: 'brew', label: 'brew', icon: 'BR', platforms: ['macos', 'linux'] },
  { key: 'go', label: 'go', icon: 'GO', platforms: ['windows', 'macos', 'linux'] },
];

const PKG_ACTIONS: { key: PkgAction; label: string; icon: string }[] = [
  { key: 'install', label: '安装', icon: '+' },
  { key: 'update', label: '更新', icon: '↑' },
  { key: 'uninstall', label: '卸载', icon: '−' },
  { key: 'search', label: '搜索', icon: '?' },
  { key: 'list', label: '列表', icon: '#' },
  { key: 'cache', label: '清理缓存', icon: '×' },
];

const ENV_SOFTWARE: { key: EnvSoftware; label: string }[] = [
  { key: 'python', label: 'Python' },
  { key: 'node', label: 'Node.js' },
  { key: 'go', label: 'Go' },
  { key: 'rust', label: 'Rust' },
  { key: 'java', label: 'Java (JDK)' },
];

const PLATFORMS: { key: Platform; label: string }[] = [
  { key: 'windows', label: 'Windows' },
  { key: 'macos', label: 'macOS' },
  { key: 'linux', label: 'Linux' },
];

/* ---------- 命令生成器规则 ---------- */

const PKG_COMMANDS: Record<PkgManager, Record<PkgAction, (pkg: string) => string>> = {
  pip: {
    install: (p) => `pip install ${p}`,
    update: (p) => `pip install --upgrade ${p}`,
    uninstall: (p) => `pip uninstall -y ${p}`,
    search: (p) => `pip index versions ${p}`,
    list: () => `pip list`,
    cache: () => `pip cache purge`,
  },
  npm: {
    install: (p) => `npm install ${p}`,
    update: (p) => `npm update ${p}`,
    uninstall: (p) => `npm uninstall ${p}`,
    search: (p) => `npm search ${p}`,
    list: () => `npm list --depth=0`,
    cache: () => `npm cache clean --force`,
  },
  yarn: {
    install: (p) => `yarn add ${p}`,
    update: (p) => `yarn upgrade ${p}`,
    uninstall: (p) => `yarn remove ${p}`,
    search: (p) => `yarn search ${p}`,
    list: () => `yarn list --depth=0`,
    cache: () => `yarn cache clean`,
  },
  pnpm: {
    install: (p) => `pnpm add ${p}`,
    update: (p) => `pnpm update ${p}`,
    uninstall: (p) => `pnpm remove ${p}`,
    search: (p) => `pnpm search ${p}`,
    list: () => `pnpm list --depth=0`,
    cache: () => `pnpm store prune`,
  },
  cargo: {
    install: (p) => `cargo add ${p}`,
    update: (p) => `cargo update ${p}`,
    uninstall: (p) => `cargo remove ${p}`,
    search: (p) => `cargo search ${p}`,
    list: () => `cargo tree --depth 1`,
    cache: () => `cargo cache clean`,
  },
  composer: {
    install: (p) => `composer require ${p}`,
    update: (p) => `composer update ${p}`,
    uninstall: (p) => `composer remove ${p}`,
    search: (p) => `composer search ${p}`,
    list: () => `composer show --installed`,
    cache: () => `composer clear-cache`,
  },
  apt: {
    install: (p) => `sudo apt install ${p}`,
    update: (p) => `sudo apt upgrade ${p}`,
    uninstall: (p) => `sudo apt remove ${p}`,
    search: (p) => `apt search ${p}`,
    list: () => `apt list --installed`,
    cache: () => `sudo apt clean && sudo apt autoremove`,
  },
  brew: {
    install: (p) => `brew install ${p}`,
    update: (p) => `brew upgrade ${p}`,
    uninstall: (p) => `brew uninstall ${p}`,
    search: (p) => `brew search ${p}`,
    list: () => `brew list`,
    cache: () => `brew cleanup`,
  },
  go: {
    install: (p) => `go get ${p}`,
    update: (p) => `go get -u ${p}`,
    uninstall: (p) => `go get ${p}@none`,
    search: (p) => `go list -m all | grep ${p}`,
    list: () => `go list -m all`,
    cache: () => `go clean -modcache`,
  },
};

/* ---------- 环境变量配置规则 ---------- */

const ENV_COMMANDS: Record<EnvSoftware, Record<Platform, string[]>> = {
  python: {
    windows: [
      `# 自动探测 Python 安装路径（推荐用安装包勾选 Add to PATH）`,
      `$pyPath = (Get-Command python -ErrorAction SilentlyContinue).Source | Split-Path`,
      `if ($pyPath) { setx PATH "%PATH%;$pyPath;$pyPath\\Scripts" } else { Write-Host "未找到 Python，请先安装" }`,
      `# 重启终端后生效`,
    ],
    macos: [
      `echo 'export PATH="/usr/local/bin/python3:$PATH"' >> ~/.zshrc`,
      `source ~/.zshrc`,
    ],
    linux: [
      `echo 'export PATH="/usr/local/bin/python3:$PATH"' >> ~/.bashrc`,
      `source ~/.bashrc`,
    ],
  },
  node: {
    windows: [
      `setx PATH "%PATH%;C:\\Program Files\\nodejs"`,
      `# 重启终端后生效`,
    ],
    macos: [
      `echo 'export PATH="/usr/local/bin:$PATH"' >> ~/.zshrc`,
      `source ~/.zshrc`,
    ],
    linux: [
      `echo 'export PATH="/usr/local/bin:$PATH"' >> ~/.bashrc`,
      `source ~/.bashrc`,
    ],
  },
  go: {
    windows: [
      `setx GOPATH "%USERPROFILE%\\go"`,
      `setx PATH "%PATH%;C:\\Go\\bin;%GOPATH%\\bin"`,
      `# 重启终端后生效`,
    ],
    macos: [
      `echo 'export GOPATH=$HOME/go' >> ~/.zshrc`,
      `echo 'export PATH=$PATH:$GOPATH/bin' >> ~/.zshrc`,
      `source ~/.zshrc`,
    ],
    linux: [
      `echo 'export GOPATH=$HOME/go' >> ~/.bashrc`,
      `echo 'export PATH=$PATH:$GOPATH/bin' >> ~/.bashrc`,
      `source ~/.bashrc`,
    ],
  },
  rust: {
    windows: [
      `# Rust 由 rustup 自动配置环境变量`,
      `# 如需手动添加：`,
      `setx PATH "%PATH%;%USERPROFILE%\\.cargo\\bin"`,
    ],
    macos: [
      `echo 'export PATH="$HOME/.cargo/bin:$PATH"' >> ~/.zshrc`,
      `source ~/.zshrc`,
    ],
    linux: [
      `echo 'export PATH="$HOME/.cargo/bin:$PATH"' >> ~/.bashrc`,
      `source ~/.bashrc`,
    ],
  },
  java: {
    windows: [
      `# 自动探测 JDK 安装路径`,
      `$jdk = Get-ChildItem "C:\\Program Files\\Java" -Directory -ErrorAction SilentlyContinue | Select-Object -First 1`,
      `if ($jdk) { setx JAVA_HOME $jdk.FullName; setx PATH "%PATH%;%JAVA_HOME%\\bin" } else { Write-Host "未找到 JDK，请先安装" }`,
      `# 重启终端后生效`,
    ],
    macos: [
      `# 自动探测 JDK 路径`,
      `echo 'export JAVA_HOME=$(/usr/libexec/java_home 2>/dev/null)' >> ~/.zshrc`,
      `echo 'export PATH=$PATH:$JAVA_HOME/bin' >> ~/.zshrc`,
      `source ~/.zshrc`,
    ],
    linux: [
      `# 自动探测 JDK 路径`,
      `JDK_DIR=$(ls -d /usr/lib/jvm/* 2>/dev/null | head -1)`,
      `echo "export JAVA_HOME=$JDK_DIR" >> ~/.bashrc`,
      `echo 'export PATH=$PATH:$JAVA_HOME/bin' >> ~/.bashrc`,
      `source ~/.bashrc`,
    ],
  },
};

/* ---------- 延迟颜色辅助 ---------- */

function latencyColor(latency: LatencyState): string {
  if (latency === 'idle' || latency === 'testing') return 'var(--text-faint)';
  if (latency === -1) return 'var(--neon-pink)';
  if (latency < 100) return 'var(--neon-green)';
  if (latency < 300) return 'var(--neon-cyan)';
  if (latency < 800) return 'var(--neon-yellow)';
  return 'var(--neon-pink)';
}

function latencyText(latency: LatencyState): string {
  if (latency === 'idle') return '待测';
  if (latency === 'testing') return '测速中...';
  if (latency === -1) return '超时';
  return `${latency}ms`;
}

/* ---------- 脚本行渲染辅助（注释/成功/命令分色） ---------- */

function renderScriptLine(line: string) {
  let cls = '';
  const trimmed = line.trimStart();
  if (trimmed.startsWith('#')) cls = 'cmt';
  else if (line.includes('✅')) cls = 'ok';
  return <span className={cls}>{line || '\u00A0'}</span>;
}

/* ============================================================
 * 主组件
 * ============================================================ */

export default function ToolsPage() {
  // —— Tab 切换 ——
  const [activeTab, setActiveTab] = useState<'cmd' | 'env' | 'mirror' | 'script' | 'verify'>('cmd');

  // SEO：动态 title 和 meta description
  useEffect(() => {
    const prevTitle = document.title;
    const prevDesc = document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '';
    const newTitle = '开发者工具箱 · 命令生成 + 环境变量配置 + 镜像测速 + 文件校验 | MIRROR_STATION';
    const newDesc = '在线生成 pip/npm/yarn/pnpm/cargo/composer/apt/brew/go 等包管理器常用命令，配置 Python/Node/Java/Go/Rust 环境变量，一键测速对比华为云、南京大学等镜像源延迟，并在浏览器本地校验下载文件的 SHA256 是否完整。';
    document.title = newTitle;
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) descMeta.setAttribute('content', newDesc);
    return () => {
      document.title = prevTitle;
      if (descMeta) descMeta.setAttribute('content', prevDesc);
    };
  }, []);

  /* —— 4. 安装脚本生成器状态 —— */
  const [scriptPreset, setScriptPreset] = useState<ScriptPreset>('python');
  const [scriptPlatform, setScriptPlatform] = useState<ScriptPlatform>(() =>
    resolveInitialPlatform() === 'windows' ? 'windows' : 'unix',
  );
  const generatedScript = useMemo(
    () => generateInstallScript(scriptPreset, scriptPlatform),
    [scriptPreset, scriptPlatform],
  );

  /* —— 1. 命令生成器状态 —— */
  const [pkgManager, setPkgManager] = useState<PkgManager>('pip');
  const [pkgAction, setPkgAction] = useState<PkgAction>('install');
  const [pkgName, setPkgName] = useState('');
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);

  // 生成命令
  const generatedCmd = useMemo(() => {
    const fn = PKG_COMMANDS[pkgManager][pkgAction];
    return fn(pkgName.trim());
  }, [pkgManager, pkgAction, pkgName]);

  // 需要包名的操作
  const needsPkgName = pkgAction !== 'list' && pkgAction !== 'cache';

  /* —— 2. 环境变量配置状态 —— */
  const [envSoftware, setEnvSoftware] = useState<EnvSoftware>('python');
  const [envPlatform, setEnvPlatform] = useState<Platform>(() => resolveInitialPlatform());

  const envCommands = useMemo(
    () => ENV_COMMANDS[envSoftware][envPlatform],
    [envSoftware, envPlatform],
  );

  /* —— 3. 镜像测速状态 —— */
  const [managers, setManagers] = useState<GuideListItem[]>([]);
  const [selectedManager, setSelectedManager] = useState('');
  const [mirrorUrls, setMirrorUrls] = useState<{ name: string; url: string }[]>([]);
  const [latencies, setLatencies] = useState<Record<number, LatencyState>>({});
  const [testingAll, setTestingAll] = useState(false);
  const [loadingManagers, setLoadingManagers] = useState(true);
  const abortRef = useRef(false);

  // 加载包管理器列表（优先读 sessionStorage 缓存，后台静默刷新）
  useEffect(() => {
    let cancelled = false;
    setLoadingManagers(true);

    // 优先用缓存快速渲染
    const cached = readCachedGuidesList();
    if (cached && cached.length > 0) {
      setManagers(cached);
      setSelectedManager(cached[0].manager);
      setLoadingManagers(false);
    }

    getGuidesList()
      .then((res) => {
        if (cancelled) return;
        const list = res.data ?? [];
        setManagers(list);
        writeCachedGuidesList(list);
        // 仅在没缓存时设置默认选中（避免覆盖用户选择）
        if (list.length > 0 && !selectedManager) {
          setSelectedManager(list[0].manager);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingManagers(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 从后端加载选中包管理器的镜像详情（改用 api.ts 的 getGuide，修复端点路径 bug）
  const fetchMirrorUrls = useCallback(async (manager: string) => {
    if (!manager) return;
    // 优先读缓存
    const cached = readCachedGuideDetail(manager);
    if (cached) {
      setMirrorUrls(cached);
      setLatencies({});
    }
    try {
      const data = await getGuide(manager);
      const urls: { name: string; url: string }[] = [];
      if (data.mirrors && Array.isArray(data.mirrors)) {
        data.mirrors.forEach((m) => {
          urls.push({ name: m.name, url: m.url });
        });
      } else if (data.mirror) {
        urls.push({ name: data.displayName || manager, url: data.mirror });
      }
      setMirrorUrls(urls);
      writeCachedGuideDetail(manager, urls);
      setLatencies({});
    } catch {
      // 请求失败且无缓存时清空
      if (!cached) setMirrorUrls([]);
    }
  }, []);

  useEffect(() => {
    if (!selectedManager) return;
    fetchMirrorUrls(selectedManager);
  }, [selectedManager, fetchMirrorUrls]);

  // 测试单个镜像延迟
  const testOne = useCallback(async (idx: number, url: string) => {
    setLatencies((prev) => ({ ...prev, [idx]: 'testing' }));
    const result = await testMirrorLatency(url);
    if (abortRef.current) return;
    setLatencies((prev) => ({ ...prev, [idx]: result }));
  }, []);

  // 测试全部镜像延迟
  const testAll = useCallback(async () => {
    if (!mirrorUrls.length || testingAll) return;
    abortRef.current = false;
    setTestingAll(true);
    setLatencies({});
    mirrorUrls.forEach((_, i) =>
      setLatencies((prev) => ({ ...prev, [i]: 'testing' })),
    );
    await Promise.all(
      mirrorUrls.map((m, i) => testOne(i, m.url)),
    );
    setTestingAll(false);
  }, [mirrorUrls, testingAll, testOne]);

  // 找出最快镜像
  const fastestIdx = useMemo(() => {
    let best = -1;
    let bestVal = Infinity;
    for (const [k, v] of Object.entries(latencies)) {
      if (typeof v === 'number' && v > 0 && v < bestVal) {
        bestVal = v;
        best = Number(k);
      }
    }
    return best;
  }, [latencies]);

  // 测速完成后按延迟升序排序显示（最快在顶）；未测速或测速中保持原始顺序
  const sortedMirrorUrls = useMemo(() => {
    const hasNumeric = Object.values(latencies).some(
      (v) => typeof v === 'number' && v > 0,
    );
    if (testingAll || !hasNumeric) {
      return mirrorUrls.map((m, originalIdx) => ({ ...m, originalIdx }));
    }
    return mirrorUrls
      .map((m, originalIdx) => ({ ...m, originalIdx }))
      .sort((a, b) => {
        const la = latencies[a.originalIdx];
        const lb = latencies[b.originalIdx];
        const va = typeof la === 'number' && la > 0 ? la : Infinity;
        const vb = typeof lb === 'number' && lb > 0 ? lb : Infinity;
        return va - vb;
      });
  }, [mirrorUrls, latencies, testingAll]);

  // 记录命令到历史
  const handleCopyCmd = (cmd: string) => {
    setCmdHistory((prev) => {
      if (prev[0] === cmd) return prev;
      return [cmd, ...prev].slice(0, 8);
    });
  };

  /* ============================================================
   * 渲染
   * ============================================================ */

  return (
    <>
      <div className="page-head">
        <div className="page-eyebrow">TOOLS // 开发者工具箱</div>
        <h1 className="page-title">
          开发者<span className="accent">工具箱</span>
          <span className="cursor" aria-hidden="true" />
        </h1>
        <p className="page-sub">
          包管理器命令生成器、环境变量配置助手、镜像加速测试与文件校验，一站式提升开发效率。
        </p>
        <StepsStrip
          steps={[
            { n: 1, label: '切换 Tab 选工具' },
            { n: 2, label: '按编号步骤配置' },
            { n: 3, label: '复制生成结果' },
            { n: 4, label: '终端粘贴执行' },
          ]}
        />
      </div>

      {/* Tab 切换 */}
      <div className="tools-tabs" role="tablist">
        <button
          className={`tool-tab ${activeTab === 'cmd' ? 'active' : ''}`}
          role="tab"
          aria-selected={activeTab === 'cmd'}
          onClick={() => setActiveTab('cmd')}
        >
          <span aria-hidden="true">{'>'}</span> 命令生成器
        </button>
        <button
          className={`tool-tab ${activeTab === 'env' ? 'active' : ''}`}
          role="tab"
          aria-selected={activeTab === 'env'}
          onClick={() => setActiveTab('env')}
        >
          <span aria-hidden="true">{'>'}</span> 环境变量配置
        </button>
        <button
          className={`tool-tab ${activeTab === 'mirror' ? 'active' : ''}`}
          role="tab"
          aria-selected={activeTab === 'mirror'}
          onClick={() => setActiveTab('mirror')}
        >
          <span aria-hidden="true">{'>'}</span> 镜像测速
        </button>
        <button
          className={`tool-tab ${activeTab === 'script' ? 'active' : ''}`}
          role="tab"
          aria-selected={activeTab === 'script'}
          onClick={() => setActiveTab('script')}
        >
          <span aria-hidden="true">{'>'}</span> 一键安装脚本
        </button>
        <button
          className={`tool-tab ${activeTab === 'verify' ? 'active' : ''}`}
          role="tab"
          aria-selected={activeTab === 'verify'}
          onClick={() => setActiveTab('verify')}
        >
          <span aria-hidden="true">{'>'}</span> 文件校验
        </button>
      </div>

      {/* ============ 1. 命令生成器 ============ */}
      {activeTab === 'cmd' && (
        <div className="tool-panel reveal">
          <Explainer
            variant="info"
            title="这是什么？"
            noMargin
          >
            帮你快速生成 <b>pip / npm / yarn / pnpm / cargo / composer / apt / brew / go</b> 等包管理器的常用命令，
            不用手记语法。选好管理器和操作，自动拼好命令，复制粘贴即可执行。
          </Explainer>

          {/* 包管理器选择 */}
          <div className="tool-section">
            <div className="tool-label">01. 选择包管理器</div>
            <SectionExplainer>
              <b>怎么选？</b>按你当前项目用的工具选。Python 用 <b>pip</b>、Node 用 <b>npm/pnpm/yarn</b>、Rust 用 <b>cargo</b>、PHP 用 <b>composer</b>。
            </SectionExplainer>
            <div className="pkg-manager-grid">
              {PKG_MANAGERS.map((mgr) => (
                <button
                  key={mgr.key}
                  className={`pkg-mgr-chip ${pkgManager === mgr.key ? 'active' : ''}`}
                  onClick={() => setPkgManager(mgr.key)}
                  title={`适用平台：${mgr.platforms.join(' / ')}`}
                >
                  <span className="pkg-mgr-icon">{mgr.icon}</span>
                  <span className="pkg-mgr-name">{mgr.label}</span>
                  <span className="pkg-mgr-pfs">
                    {mgr.platforms.map((p) => (
                      <span key={p} className={`pf-tag pf-${p === 'windows' ? 'win' : p === 'macos' ? 'mac' : 'linux'}`}>
                        {p === 'windows' ? 'W' : p === 'macos' ? 'M' : 'L'}
                      </span>
                    ))}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* 操作类型选择 */}
          <div className="tool-section">
            <div className="tool-label">02. 选择操作类型</div>
            <div className="pkg-action-row">
              {PKG_ACTIONS.map((act) => (
                <button
                  key={act.key}
                  className={`pkg-action-chip ${pkgAction === act.key ? 'active' : ''}`}
                  onClick={() => setPkgAction(act.key)}
                >
                  <span className="pkg-action-icon">{act.icon}</span>
                  {act.label}
                </button>
              ))}
            </div>
          </div>

          {/* 包名输入 */}
          {needsPkgName && (
            <div className="tool-section">
              <div className="tool-label">03. 输入包名</div>
              <SectionExplainer>
                填写要操作的包名，多个包用空格分隔，例如 <b>requests flask</b>。无需加版本号。
              </SectionExplainer>
              <div className="cmd-input-row">
                <span className="cmd-prefix">$</span>
                <input
                  className="cmd-input"
                  type="text"
                  name="packageName"
                  aria-label="包名"
                  placeholder="例如：requests / express / serde / lodash ..."
                  value={pkgName}
                  onChange={(e) => setPkgName(e.target.value)}
                  autoComplete="off"
                />
              </div>
            </div>
          )}

          {/* 生成的命令 */}
          <div className="tool-section">
            <div className="tool-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>{needsPkgName ? '04' : '03'}. 生成的命令</span>
              <span className="cmd-output-pfs">
                适用平台：
                {PKG_MANAGERS.find((m) => m.key === pkgManager)?.platforms.map((p) => (
                  <span key={p} className={`pf-tag pf-${p === 'windows' ? 'win' : p === 'macos' ? 'mac' : 'linux'}`}>
                    {p === 'windows' ? 'Windows' : p === 'macos' ? 'macOS' : 'Linux'}
                  </span>
                ))}
              </span>
            </div>
            <SectionExplainer>
              <b>怎么用？</b>点「复制」按钮，在项目根目录打开终端粘贴执行即可。「+ 记录」会保存命令到下方历史，方便下次复用。
            </SectionExplainer>
            <div className="cmd-output">
              <code className="cmd-text">{generatedCmd}</code>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  className="btn btn-cyan btn-sm"
                  onClick={() => handleCopyCmd(generatedCmd)}
                  title="记录命令到历史"
                >
                  + 记录
                </button>
                <CopyButton text={generatedCmd} />
              </div>
            </div>
          </div>

          {/* 命令历史 */}
          {cmdHistory.length > 0 && (
            <div className="tool-section">
              <div className="tool-label">历史记录</div>
              <div className="cmd-history">
                {cmdHistory.map((cmd, i) => (
                  <div key={i} className="cmd-history-item">
                    <span className="cmd-history-idx">{String(i + 1).padStart(2, '0')}</span>
                    <code className="cmd-history-text">{cmd}</code>
                    <CopyButton text={cmd} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============ 2. 环境变量配置 ============ */}
      {activeTab === 'env' && (
        <div className="tool-panel reveal">
          <Explainer
            variant="info"
            title="为什么需要配环境变量？"
            noMargin
          >
            安装完 Python / Node.js / Go / Rust / Java 后，终端可能提示「命令找不到」，就是因为 <b>PATH 环境变量</b>没配好。
            环境变量告诉系统「去哪找可执行文件」，配好后终端就能识别 <b>python / node / go / cargo / java</b> 等命令。
          </Explainer>

          <div className="tool-section">
            <div className="tool-label">01. 选择软件</div>
            <SectionExplainer>
              选择你刚装好但终端无法识别的软件。如果不确定，去软件安装目录看一下。
            </SectionExplainer>
            <div className="pkg-manager-grid">
              {ENV_SOFTWARE.map((sw) => (
                <button
                  key={sw.key}
                  className={`pkg-mgr-chip ${envSoftware === sw.key ? 'active' : ''}`}
                  onClick={() => setEnvSoftware(sw.key)}
                >
                  <span className="pkg-mgr-name">{sw.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="tool-section">
            <div className="tool-label">02. 选择操作系统</div>
            <SectionExplainer>
              不同系统配置方式不同：Windows 用 <b>setx</b> 永久写入注册表；macOS/Linux 改 <b>.zshrc / .bashrc</b> 文件。
            </SectionExplainer>
            <div className="pkg-action-row">
              {PLATFORMS.map((pf) => (
                <button
                  key={pf.key}
                  className={`pkg-action-chip ${envPlatform === pf.key ? 'active' : ''}`}
                  onClick={() => {
                    setEnvPlatform(pf.key);
                    rememberPlatform(pf.key);
                  }}
                >
                  {pf.label}
                </button>
              ))}
            </div>
            <PlatformAutoHint />
          </div>

          <div className="tool-section">
            <div className="tool-label">03. 配置命令</div>
            <SectionExplainer>
              <b>怎么用？</b>逐条复制命令到对应系统的终端执行。<b># 开头的是说明</b>，不是命令。Windows 用 PowerShell，macOS/Linux 用终端。
            </SectionExplainer>
            <div className="env-commands">
              {envCommands.map((cmd, i) => {
                const isComment = cmd.trim().startsWith('#');
                return (
                  <div key={i} className="cmd-output">
                    <code className={`cmd-text ${isComment ? 'cmd-comment' : ''}`}>{cmd}</code>
                    {!isComment && <CopyButton text={cmd} />}
                  </div>
                );
              })}
            </div>
            <div className="env-hint">
              <span className="prompt">{'>'}</span>
              配置完成后请<b>重启终端</b>或在当前终端执行 <code>source ~/.zshrc</code>（macOS）/ <code>source ~/.bashrc</code>（Linux）使其生效。
              验证：<code>{envSoftware === 'python' ? 'python --version' : envSoftware === 'node' ? 'node --version' : envSoftware === 'go' ? 'go version' : envSoftware === 'rust' ? 'cargo --version' : 'java -version'}</code>
            </div>
          </div>
        </div>
      )}

      {/* ============ 3. 镜像测速 ============ */}
      {activeTab === 'mirror' && (
        <div className="tool-panel reveal">
          <Explainer
            variant="info"
            title="测速原理与怎么用结果？"
            noMargin
          >
            对每个镜像源发起一个<b>极小请求</b>测往返耗时（毫秒），数字越小越快。
            <b>绿色</b>{'< 100ms 极快'} · <b>青色</b>{'< 300ms 较快'} · <b>黄色</b>{'< 800ms 一般'} · <b>粉色</b>{'> 800ms 或超时'}。
            测完后点「前往换源」即可使用最快镜像。
          </Explainer>

          {loadingManagers ? (
            <div className="state">
              <div className="scanner" aria-hidden="true" />
              <div className="scan-lines" aria-live="polite">
                <div className="ln">{'>'} 加载镜像列表中...</div>
              </div>
            </div>
          ) : managers.length === 0 ? (
            <div className="state">
              <div className="empty-mark">[!]</div>
              <h3>暂无镜像数据</h3>
              <p>无法从后端加载镜像列表，请确认后端服务已启动。</p>
            </div>
          ) : (
            <>
              {/* 包管理器选择 */}
              <div className="tool-section">
                <div className="tool-label">01. 选择包管理器</div>
                <SectionExplainer>
                  选择你要测的包管理器，不同包管理器对应的镜像源不同。
                </SectionExplainer>
                <div className="mirror-mgr-list">
                  {managers.map((m) => (
                    <button
                      key={m.manager}
                      className={`mirror-mgr-chip ${selectedManager === m.manager ? 'active' : ''}`}
                      onClick={() => setSelectedManager(m.manager)}
                    >
                      {m.manager}
                      {m.mirrorsCount != null && m.mirrorsCount > 0 && (
                        <span className="pm-badge">{m.mirrorsCount}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* 镜像列表 + 测速 */}
              {mirrorUrls.length > 0 && (
                <>
                  <div className="tool-section">
                    <div className="tool-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>02. 镜像源列表 ({mirrorUrls.length})</span>
                      <button
                        className="btn btn-cyan btn-sm"
                        onClick={testAll}
                        disabled={testingAll}
                      >
                        {testingAll ? '测速中...' : '⚡ 全部测速'}
                      </button>
                    </div>
                    <SectionExplainer>
                      <b>怎么用？</b>点「全部测速」一次性测所有镜像，测完后自动按速度排序，最快的会标 <b>★</b>。
                    </SectionExplainer>
                    <div className="mirror-test-list">
                      {sortedMirrorUrls.map((m, i) => {
                        const latency = latencies[m.originalIdx] ?? 'idle';
                        const isFastest = m.originalIdx === fastestIdx;
                        const color = latencyColor(latency);
                        return (
                          <div
                            key={m.originalIdx}
                            className={`mirror-test-item ${isFastest ? 'fastest' : ''}`}
                          >
                            <span className="mirror-test-idx">
                              {isFastest ? '★' : String(i + 1).padStart(2, '0')}
                            </span>
                            <div className="mirror-test-info">
                              <div className="mirror-test-name">{m.name}</div>
                              <div className="mirror-test-url">{m.url}</div>
                            </div>
                            <span className="mirror-test-latency" style={{ color }}>
                              <span
                                className="mirror-test-dot"
                                style={{ background: color }}
                                aria-hidden="true"
                              />
                              {latencyText(latency)}
                            </span>
                            <button
                              className="btn btn-ghost btn-sm"
                              onClick={() => testOne(m.originalIdx, m.url)}
                              disabled={latency === 'testing'}
                            >
                              测速
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {fastestIdx >= 0 && (
                    <div className="env-hint">
                      <span className="prompt">{'>'}</span>
                      推荐使用 <b style={{ color: 'var(--neon-green)' }}>
                        {mirrorUrls[fastestIdx].name}
                      </b>（{latencies[fastestIdx]}ms），延迟最低。
                      {' '}
                      <Link to="/guides" className="link-cyan">前往换源 →</Link>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* ============ 4. 一键安装脚本 ============ */}
      {activeTab === 'script' && (
        <div className="tool-panel reveal">
          <Explainer
            variant="info"
            title="这是什么？怎么用？"
            noMargin
          >
            一键安装某开发环境的<b>完整脚本</b>，包含：下载软件 + 配置环境变量 + 配置镜像源 + 安装常用工具。
            <b>版本号自动从官方源获取</b>，永远是最新稳定版。
            复制脚本保存为文件，<b>Windows 用 PowerShell（管理员）</b>，<b>Linux/macOS 用 bash</b> 执行即可。
          </Explainer>
          <Explainer variant="warn" title="注意事项">
            需要<b>管理员/root 权限</b>运行。脚本会修改系统环境变量与配置文件，<b>请在干净环境或新机器执行</b>。已安装的同款软件会被覆盖。
          </Explainer>

          <div className="tool-section">
            <div className="tool-label">01. 选择开发环境</div>
            <SectionExplainer>
              选择你要搭建的开发栈。每个脚本包含该栈完整工具链。
            </SectionExplainer>
            <div className="script-presets">
              {SCRIPT_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  className={`script-preset ${scriptPreset === preset.key ? 'active' : ''}`}
                  onClick={() => setScriptPreset(preset.key)}
                >
                  <span className="script-preset-icon">{preset.icon}</span>
                  <span className="script-preset-info">
                    <span className="script-preset-name">{preset.label}</span>
                    <span className="script-preset-desc">{preset.desc}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="tool-section">
            <div className="tool-label">02. 选择操作系统</div>
            <SectionExplainer>
              脚本语法因系统而异。Windows 用 <b>PowerShell</b>，Linux/macOS 用 <b>Bash</b>。
            </SectionExplainer>
            <div className="platform-toggle">
              <button
                className={`platform-btn ${scriptPlatform === 'windows' ? 'active' : ''}`}
                onClick={() => {
                  setScriptPlatform('windows');
                  rememberPlatform('windows');
                }}
              >
                Windows (PowerShell)
              </button>
              <button
                className={`platform-btn ${scriptPlatform === 'unix' ? 'active' : ''}`}
                onClick={() => {
                  setScriptPlatform('unix');
                  // Unix 含 macOS / Linux，按实际识别结果记忆，避免把 macOS 用户记成 Linux
                  rememberPlatform(detectPlatform().platform === 'macos' ? 'macos' : 'linux');
                }}
              >
                Linux / macOS (Bash)
              </button>
            </div>
            <PlatformAutoHint />
          </div>

          <div className="tool-section">
            <div className="tool-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>03. 生成的安装脚本</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    const blob = new Blob([generatedScript], { type: 'text/plain' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `install-${scriptPreset}-${scriptPlatform}.${scriptPlatform === 'windows' ? 'ps1' : 'sh'}`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  下载脚本
                </button>
                <CopyButton text={generatedScript} />
              </div>
            </div>
            <SectionExplainer>
              <b>怎么用？</b>① 复制脚本 → ② 保存为 <code>install.sh</code> 或 <code>install.ps1</code> → ③ 以管理员身份运行。
              <b># 开头的行是注释</b>，脚本会先打印检测到的版本号，确认无误后会下载安装。
            </SectionExplainer>
            <div className="script-output">
              <pre className="script-code">
                {generatedScript.split('\n').map((line, i) => (
                  <span key={i} className="script-line">
                    <span className="script-line-no">{i + 1}</span>
                    {renderScriptLine(line)}
                  </span>
                ))}
              </pre>
            </div>
            <div className="env-hint">
              <span className="prompt">{'>'}</span>
              脚本运行时自动从官方源获取最新版本号，并使用<b>华为云镜像</b>加速下载。请以管理员/root 权限运行。
              {' '}
              <Link to="/" className="link-cyan">浏览更多软件 →</Link>
            </div>
          </div>
        </div>
      )}

      {/* ============ 5. 文件校验 ============ */}
      {activeTab === 'verify' && (
        <div className="tool-panel reveal">
          <ChecksumVerifier />
        </div>
      )}
    </>
  );
}
