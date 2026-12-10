import { describe, it, expect } from 'vitest';
import { highlight, findSimilarSoftware, clientSearch } from './search';
import { parseKeywords, matchQuality } from '../../shared/search';
import type { SoftwareEntry } from './types';

const items = [
  { id: 'python-3.14.6', name: 'Python' },
  { id: 'node-v24.18.0', name: 'Node.js' },
  { id: 'vscode-1.105.0', name: 'Visual Studio Code' },
  { id: 'git-2.51.0', name: 'Git' },
  { id: 'wechat', name: 'WeChat' },
  { id: 'bandizip', name: 'Bandizip' },
] as SoftwareEntry[];

describe('clientSearch', () => {
  it('拼写错误时直接回退到相近结果（pythn → Python）', () => {
    expect(clientSearch(items, 'pythn').map((i) => i.name)).toEqual(['Python']);
  });

  it('支持中文拼音/俗称别名（weixin → WeChat，解压 → Bandizip）', () => {
    expect(clientSearch(items, 'weixin').map((i) => i.name)).toContain('WeChat');
    expect(clientSearch(items, '解压').map((i) => i.name)).toContain('Bandizip');
  });

  it('完全无关的查询仍返回空数组，交由空状态引导申请收录', () => {
    expect(clientSearch(items, 'zzzzqqqq')).toEqual([]);
  });

  it('中文查询不会靠前缀硬凑相近结果（磁盘分区 ≠ 磁盘空间）', () => {
    const catalog = [
      { id: 'windirstat-1.1.2', name: 'WinDirStat', description: '磁盘占用统计' },
    ] as SoftwareEntry[];
    expect(clientSearch(catalog, '磁盘分区')).toEqual([]);
  });

  it('「压缩图片」通过别名命中 Caesium，而不是压缩包工具', () => {
    const catalog = [
      { id: 'caesium-2.8.5', name: 'Caesium', description: '图片压缩工具' },
      { id: '7zip-1.0.0', name: '7-Zip', description: '压缩解压工具' },
    ] as SoftwareEntry[];
    expect(clientSearch(catalog, '压缩图片').map((i) => i.name)).toEqual(['Caesium']);
  });

  it('在线工具按用途与中文俗称命中（图片加密 / QQ音乐解密 / 在线PS / 二维码）', () => {
    const catalog = [
      { id: 'web-hiddenpix', name: 'hiddenPix 图片加密', description: '把照片打乱或隐藏在普通图片中', category: 'web' },
      { id: 'web-unlock-music', name: 'Unlock Music 音乐解锁', description: '解锁 qmc/ncm 等加密音乐格式', category: 'web' },
      { id: 'web-photopea', name: 'Photopea 在线 PS', description: '浏览器里修图', category: 'web' },
      { id: 'web-cli-im', name: '草料二维码', description: '二维码生成', category: 'web' },
      { id: 'caesium-2.8.5', name: 'Caesium', description: '图片压缩工具' },
    ] as SoftwareEntry[];
    expect(clientSearch(catalog, '图片加密').map((i) => i.name)).toEqual(['hiddenPix 图片加密']);
    expect(clientSearch(catalog, 'qq音乐解密').map((i) => i.name)).toEqual(['Unlock Music 音乐解锁']);
    expect(clientSearch(catalog, '在线ps').map((i) => i.name)).toEqual(['Photopea 在线 PS']);
    expect(clientSearch(catalog, '二维码').map((i) => i.name)).toEqual(['草料二维码']);
  });

  it('「镜像制作」按 ISO 处理，不会被当成镜像站意图词', () => {
    expect(parseKeywords('镜像制作')).toEqual(['iso']);
  });

  it('3 字符以内的短词不做子序列匹配，避免 iso 命中 insomnia', () => {
    expect(matchQuality('Insomnia', 'iso')).toBe(-1);
    expect(matchQuality('windows linux', 'iso')).toBe(-1);
    expect(matchQuality('支持 ISO 镜像写入', 'iso')).toBeGreaterThanOrEqual(0);
  });

  it('3 字符以内的英文词必须落在词首，避免厂商名偶然子串命中', () => {
    expect(matchQuality('Bandisoft', 'iso')).toBe(-1);
    expect(matchQuality('dandavison', 'iso')).toBe(-1);
    expect(matchQuality('ISO 镜像', 'iso')).toBe(1);
  });

  it('中文平台口语归一后参与筛选（电脑 → windows，苹果电脑 → macos）', () => {
    const catalog = [
      { id: 'win-editor-1.0.0', name: 'WinEditor', category: 'editor', description: '视频剪辑 工具', platforms: ['windows'] },
      { id: 'mac-editor-1.0.0', name: 'MacEditor', category: 'editor', description: '视频剪辑 工具', platforms: ['macos'] },
    ] as unknown as SoftwareEntry[];
    expect(clientSearch(catalog, '电脑 视频剪辑').map((i) => i.name)).toEqual(['WinEditor']);
    expect(clientSearch(catalog, '苹果电脑 视频剪辑').map((i) => i.name)).toEqual(['MacEditor']);
    expect(clientSearch(catalog, 'mac版 视频剪辑').map((i) => i.name)).toEqual(['MacEditor']);
  });

  it('按用途/俗称能检索到对应软件（记事本、电报、硬件检测、启动盘）', () => {
    const catalog = [
      { id: 'notepad-plus-plus-8.9.8.1', name: 'Notepad++' },
      { id: 'telegram-desktop', name: 'Telegram Desktop' },
      { id: 'cpu-z', name: 'CPU-Z' },
      { id: 'gpu-z-2.72.0', name: 'GPU-Z' },
      { id: 'rufus-4.15', name: 'Rufus' },
      { id: 'obsidian', name: 'Obsidian' },
      { id: 'drawio-desktop-32.7.4', name: 'draw.io Desktop' },
      { id: 'winmerge-2.16.60.2', name: 'WinMerge' },
      { id: 'trafficmonitor-1.86', name: 'TrafficMonitor' },
      { id: 'quicklook-4.5.0', name: 'QuickLook' },
      { id: 'flow-launcher', name: 'Flow Launcher' },
      { id: 'freecad', name: 'FreeCAD' },
      { id: 'arduino-ide', name: 'Arduino IDE' },
      { id: 'flameshot', name: 'Flameshot' },
      { id: 'bulk-crap-uninstaller', name: 'Bulk Crap Uninstaller' },
    ] as SoftwareEntry[];
    expect(clientSearch(catalog, '记事本').map((i) => i.name)).toContain('Notepad++');
    expect(clientSearch(catalog, '电报').map((i) => i.name)).toContain('Telegram Desktop');
    expect(clientSearch(catalog, '硬件检测').map((i) => i.name)).toContain('CPU-Z');
    expect(clientSearch(catalog, '显卡检测').map((i) => i.name)).toContain('GPU-Z');
    expect(clientSearch(catalog, '启动盘').map((i) => i.name)).toContain('Rufus');
    expect(clientSearch(catalog, '笔记').map((i) => i.name)).toContain('Obsidian');
    expect(clientSearch(catalog, '流程图').map((i) => i.name)).toContain('draw.io Desktop');
    expect(clientSearch(catalog, 'drawio').map((i) => i.name)).toContain('draw.io Desktop');
    expect(clientSearch(catalog, '文件对比').map((i) => i.name)).toContain('WinMerge');
    expect(clientSearch(catalog, '网速').map((i) => i.name)).toContain('TrafficMonitor');
    expect(clientSearch(catalog, '空格预览').map((i) => i.name)).toContain('QuickLook');
    expect(clientSearch(catalog, '启动器').map((i) => i.name)).toContain('Flow Launcher');
    expect(clientSearch(catalog, '3d建模').map((i) => i.name)).toContain('FreeCAD');
    expect(clientSearch(catalog, '单片机').map((i) => i.name)).toContain('Arduino IDE');
    expect(clientSearch(catalog, '火焰截图').map((i) => i.name)).toContain('Flameshot');
    expect(clientSearch(catalog, '批量卸载').map((i) => i.name)).toContain('Bulk Crap Uninstaller');
  });
});

describe('findSimilarSoftware', () => {
  it('拼写有误时仍能推荐相近软件（pythn → Python）', () => {
    expect(findSimilarSoftware(items, 'pythn').map((i) => i.name)).toEqual(['Python']);
  });

  it('多关键词部分命中即可推荐（vs code → Visual Studio Code）', () => {
    const names = findSimilarSoftware(items, 'vs code').map((i) => i.name);
    expect(names).toContain('Visual Studio Code');
  });

  it('完全无关的查询不给出误导性推荐', () => {
    expect(findSimilarSoftware(items, 'zzzzqqqq')).toEqual([]);
  });

  it('中文查询无对应软件时，不把 go/uv 这类短名称误判为相近结果', () => {
    const catalog = [
      ...items,
      { id: 'go-1.24.4', name: 'Go' },
      { id: 'uv-0.10.0', name: 'uv' },
    ] as SoftwareEntry[];
    expect(findSimilarSoftware(catalog, '卸载')).toEqual([]);
    expect(findSimilarSoftware(catalog, '杀毒')).toEqual([]);
    // 中文子串命中仍然保留，避免误伤正常检索
    expect(findSimilarSoftware(catalog, '解压').map((i) => i.name)).toContain('Bandizip');
  });

  it('空查询返回空数组', () => {
    expect(findSimilarSoftware(items, '   ')).toEqual([]);
  });
});

describe('highlight', () => {
  it('剔除意图词后按关键词高亮（python 下载 → Python）', () => {
    expect(highlight('Python', 'python 下载')).toBe('<mark class="hl">Python</mark>');
    expect(highlight('Python', 'python下载')).toBe('<mark class="hl">Python</mark>');
  });

  it('别名文本同样高亮（vscode → Visual Studio Code）', () => {
    expect(highlight('Visual Studio Code', 'vscode')).toBe(
      '<mark class="hl">Visual Studio Code</mark>',
    );
  });

  it('只标记命中的片段且保留原文大小写', () => {
    expect(highlight('Python 3.14', 'python')).toBe(
      '<mark class="hl">Python</mark> 3.14',
    );
  });

  it('别名整体命中时整段高亮（chrome → Google Chrome）', () => {
    expect(highlight('Google Chrome', 'chrome')).toBe(
      '<mark class="hl">Google Chrome</mark>',
    );
  });

  it('对原文做 HTML 转义，避免注入', () => {
    expect(highlight('<Python>', 'python')).toBe(
      '&lt;<mark class="hl">Python</mark>&gt;',
    );
  });

  it('空查询原样返回（仅转义）', () => {
    expect(highlight('C&C', '  ')).toBe('C&amp;C');
  });
});

describe('搜索排序：品类词与多词查询', () => {
  const catalog = [
    { id: 'chrome', name: 'Google Chrome', category: 'browser', description: 'Google Chrome 浏览器独立安装包。' },
    { id: 'firefox', name: 'Mozilla Firefox', category: 'browser', description: 'Mozilla Firefox 浏览器离线安装包。' },
    { id: 'chromedriver', name: 'ChromeDriver', category: 'tool', description: 'Chrome 浏览器自动化驱动，供 Selenium 控制浏览器。' },
    { id: 'onlyoffice', name: 'ONLYOFFICE 桌面编辑器', category: 'office', description: '办公套件，可查看与编辑 PDF。' },
    { id: 'sumatra', name: 'SumatraPDF', category: 'tool', description: '轻量 PDF 阅读器，启动快、占用小。' },
    { id: 'vscode', name: 'Visual Studio Code', category: 'editor', description: '代码编辑器。' },
  ] as SoftwareEntry[];

  it('搜「浏览器」时主产品排在驱动之前', () => {
    const result = clientSearch(catalog, '浏览器');
    expect(result[0].id).toBe('chrome');
    expect(result.map((s) => s.id).indexOf('chromedriver')).toBeGreaterThan(1);
  });

  it('直接搜 chromedriver 时仍然是它自己第一', () => {
    expect(clientSearch(catalog, 'chromedriver')[0].id).toBe('chromedriver');
  });

  it('多词查询结果过少时，补充只命中其中一个词的条目（pdf 编辑器 → SumatraPDF）', () => {
    const result = clientSearch(catalog, 'pdf 编辑器');
    expect(result[0].id).toBe('onlyoffice');
    expect(result.map((s) => s.id)).toContain('sumatra');
    // 只有「编辑器」这个类别词命中、与 pdf 无关的 VS Code 不应被补进来
    expect(result.map((s) => s.id)).not.toContain('vscode');
  });
});
