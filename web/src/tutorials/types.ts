/**
 * 软件专题教程 — 数据结构定义
 *
 * 教程按 software.id 匹配，在详情页「安装指南」「插件推荐」等 tab 展示。
 */

/** 安装步骤 */
export interface InstallStep {
  /** 步骤标题 */
  title: string;
  /** 步骤说明 */
  desc: string;
  /** 可选的命令行（如有） */
  command?: string;
}

/** 换源命令项 */
export interface SwapCommand {
  /** 命令标题 */
  title: string;
  /** 命令内容（通用，跨平台） */
  command: string;
  /** 命令说明 */
  desc?: string;
  /** 适用平台标签，缺省=全平台 */
  platforms?: ('windows' | 'macos' | 'linux')[];
  /** Windows 专用命令（覆盖 command） */
  winCmd?: string;
  /** macOS 专用命令（覆盖 command） */
  macCmd?: string;
  /** Linux 专用命令（覆盖 command） */
  linuxCmd?: string;
}

/** 插件与扩展推荐项 */
export interface TutorialPlugin {
  /** 插件/扩展名称 */
  name: string;
  /** 用途说明 */
  purpose: string;
  /** 安装命令 */
  installCmd: string;
}

/** 软件专题教程 */
export interface SoftwareTutorial {
  /** 安装指南步骤 */
  installSteps: InstallStep[];
  /** 换源命令列表 */
  swapCommands: SwapCommand[];
  /** 插件与扩展推荐列表 */
  plugins?: TutorialPlugin[];
  /** 首次启动 / 必要设置 */
  firstRun?: InstallStep[];
  /** 安全与使用提示 */
  tips?: string[];
}
