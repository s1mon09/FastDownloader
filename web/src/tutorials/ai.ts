import type { SoftwareTutorial } from './types';

const TUTORIALS: Record<string, SoftwareTutorial> = {
  'ollama-0.35.0': {
    installSteps: [
      {
        title: '下载对应系统的安装包',
        desc: 'Windows 下载 OllamaSetup.exe；macOS 下载 Ollama-darwin.zip（内含 Ollama.app）；Linux 下载 ollama-linux-amd64.tar.zst。',
      },
      {
        title: '安装（Windows / macOS）',
        desc: 'Windows 双击 OllamaSetup.exe，按提示点「下一步」即可；macOS 解压 Ollama-darwin.zip，把里面的 Ollama.app 拖入「应用程序」。安装后命令名为 ollama，会自动常驻后台运行。',
      },
      {
        title: '安装（Linux 解压方式）',
        desc: 'Linux 用 tar 解压 ollama-linux-amd64.tar.zst 并释放到 /usr/local，包内的 bin/ollama 会落到 /usr/local/bin/ollama，随后可直接调用。',
        command: 'sudo tar -C /usr/local -xf ollama-linux-amd64.tar.zst',
      },
      {
        title: '验证安装',
        desc: '重新打开终端运行下面命令，能显示版本号即安装成功。',
        command: 'ollama --version',
      },
    ],
    swapCommands: [],
    firstRun: [
      {
        title: '首次拉取并运行一个模型',
        desc: '安装后直接执行下面命令，Ollama 会自动从官方模型库拉取 llama3 模型（体积约数 GB，首次下载较慢），下载完成后即可在终端与模型对话，输入 /bye 退出。',
        command: 'ollama run llama3',
      },
      {
        title: '查看已下载模型',
        desc: '运行下面命令，列出本机已安装的模型及其大小，确认模型是否下载完成。',
        command: 'ollama list',
      },
    ],
    tips: [
      '磁盘占用较大：单个模型通常数 GB（llama3 约 4GB 起），请预留充足磁盘空间。',
      '模型存储位置：Windows 默认在 %USERPROFILE%\\.ollama\\models；macOS / Linux 在 ~/.ollama/models；如需改盘可用环境变量 OLLAMA_MODELS 指定新目录。',
      '模型下载慢的说明：模型从 Ollama 官方模型库拉取，国内下载可能较慢，镜像站只加速安装包、不加速模型，请耐心等待或改用体量更小的模型。',
      '常用命令：ollama run 模型名（拉取并对话）、ollama pull 模型名（只下载）、ollama list（查看已装模型）、ollama rm 模型名（删除模型）、ollama serve（手动启动服务）。',
    ],
  },
};

export default TUTORIALS;
