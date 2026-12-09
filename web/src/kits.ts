/**
 * 装机清单
 *
 * 「按场景打包」的软件组合：用户不必先想清楚要装哪些工具，
 * 选一套清单即可把它们一次性放进批量下载队列。
 *
 * 清单只记录软件名（目录里的 name），不写 id —— id 带版本号（如 `node-v24.18.0`），
 * 每次上游发版都会变；name 才是稳定的锚点。解析时按 name 不区分大小写匹配，
 * 目录里暂时没有的条目会被跳过并在页面上标注，不会让整张清单失效。
 */

import type { Platform, SoftwareEntry } from './types';
import { formatFileSize } from './utils';

export interface KitDefinition {
  /** 清单标识，用于 DOM id 与埋点 */
  id: string;
  /** 清单名称 */
  name: string;
  /** 一句话说明这套清单解决什么问题 */
  tagline: string;
  /** 按重要性排序的软件名（与目录中的 name 对应） */
  items: string[];
}

/**
 * 预设清单。
 *
 * 挑选标准：同一场景里「装完就能开工」的最小集合，能少不多。
 * 体积特别大的条目（如 Blender、Ollama）保留，因为它们在对应场景里不可替代，
 * 卡片底部会显示合计体积，让用户对下载量有预期。
 */
export const KITS: KitDefinition[] = [
  {
    id: 'web-frontend',
    name: '前端开发起步',
    tagline: '从拉下代码到跑起 dev server，一次配齐',
    items: ['Node.js', 'Visual Studio Code', 'Git', 'Google Chrome', 'Postman', 'Windows Terminal'],
  },
  {
    id: 'python-ai',
    name: 'Python · 数据与 AI',
    tagline: '解释器、环境隔离、编辑器与本地模型运行环境',
    items: ['Python', 'Miniconda', 'uv', 'Visual Studio Code', 'DBeaver', 'Ollama'],
  },
  {
    id: 'windows-essential',
    name: 'Windows 新机必备',
    tagline: '重装系统后第一批要装的小工具，合计不到 60 MB',
    items: ['7-Zip', 'Everything', 'Bandizip', 'Notepad++', 'ShareX', 'Snipaste', 'Geek Uninstaller'],
  },
  {
    id: 'design-media',
    name: '设计 · 音视频',
    tagline: '图像、矢量、三维与剪辑录音，开源方案全覆盖',
    items: ['GIMP', 'Krita', 'Inkscape', 'Blender', 'OBS Studio', 'HandBrake', 'Audacity', 'LosslessCut'],
  },
  {
    id: 'terminal-kit',
    name: '终端工具箱',
    tagline: '让命令行变得可读、可搜、可跳转的一组小工具',
    items: ['PowerShell', 'ripgrep', 'fzf', 'bat', 'fd', 'jq', 'delta', 'Starship', 'zoxide'],
  },
];

/** 一张清单在当前设备上的解析结果 */
export interface ResolvedKit {
  definition: KitDefinition;
  /** 当前平台可下载的软件，保持清单中的顺序 */
  available: SoftwareEntry[];
  /** 清单里有、但当前平台没有对应安装包的软件 */
  unsupported: SoftwareEntry[];
  /** 清单里有、但镜像侧标记为不可用的软件（不放进队列，避免点了下不下来） */
  unavailable: SoftwareEntry[];
  /** 目录里尚未收录的软件名 */
  missing: string[];
  /** 可下载条目的体积合计（字节） */
  totalSize: number;
}

/**
 * 把清单定义解析成具体的软件条目。
 *
 * @param definition 清单定义
 * @param catalog 目录全量数据
 * @param platform 当前设备平台
 */
export function resolveKit(
  definition: KitDefinition,
  catalog: SoftwareEntry[],
  platform: Platform,
): ResolvedKit {
  const byName = new Map(catalog.map((software) => [normalizeName(software.name), software]));
  const available: SoftwareEntry[] = [];
  const unsupported: SoftwareEntry[] = [];
  const unavailable: SoftwareEntry[] = [];
  const missing: string[] = [];

  for (const name of definition.items) {
    const software = byName.get(normalizeName(name));
    if (!software) {
      missing.push(name);
      continue;
    }
    if (software.unavailable) unavailable.push(software);
    else if (software.platforms.includes(platform)) available.push(software);
    else unsupported.push(software);
  }

  return {
    definition,
    available,
    unsupported,
    unavailable,
    missing,
    totalSize: available.reduce((sum, software) => sum + (software.size || 0), 0),
  };
}

const PLATFORM_TEXT: Record<Platform, string> = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
};

/** 清单默认站点，复制出去的文本里用它拼可回访的链接 */
export const KITS_ORIGIN = 'https://kodao.site';

/**
 * 把清单拼成一段可以直接发给朋友的纯文本。
 *
 * 只写名称与体积，不逐条写链接：一条长 URL 会让整段文本在聊天窗口里散成乱码，
 * 末尾给一个带平台参数的清单页链接，对方点开就能按同一平台重新取一遍。
 */
export function buildKitShareText(
  kit: ResolvedKit,
  platform: Platform,
  origin: string = KITS_ORIGIN,
): string {
  const lines = [
    `${kit.definition.name} · ${PLATFORM_TEXT[platform]} · ${kit.available.length} 款 ≈ ${formatFileSize(kit.totalSize)}`,
  ];
  kit.available.forEach((software, index) => {
    lines.push(`${index + 1}. ${software.name}  ${formatFileSize(software.size)}`);
  });
  if (kit.unsupported.length > 0) {
    lines.push(`（另有 ${kit.unsupported.length} 款仅提供其他平台版本）`);
  }
  lines.push('', `来自 MIRROR_STATION 装机清单：${origin}/kits/?p=${platform}`);
  return lines.join('\n');
}

/** 名称归一化：忽略大小写与首尾空白，避免清单与目录因排版差异匹配不上 */
function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}
