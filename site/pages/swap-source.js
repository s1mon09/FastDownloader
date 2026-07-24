/* ============================================================
   镜像下载站 — 包管理器换源工具 (swap-source.js)
   - 支持 pip / npm / go / cargo / maven / composer
   - 选择镜像源后实时生成命令行命令 + 配置文件内容
   - 终端样式输出 + 复制 / 还原默认
   ============================================================ */

// ============ 包管理器配置 ============
const PKG_MANAGERS = {
  pip: {
    name: 'pip',
    docUrl: 'https://pip.pypa.io/en/stable/topics/configuration/',
    configFileSuffix: 'pip/pip.ini (Win) 或 ~/.pip/pip.conf (Unix)',
    sources: [
      { id: 'tsinghua', name: '清华源', url: 'https://pypi.tuna.tsinghua.edu.cn/simple' },
      { id: 'aliyun', name: '阿里源', url: 'https://mirrors.aliyun.com/pypi/simple/' },
      { id: 'ustc', name: '中科大', url: 'https://pypi.mirrors.ustc.edu.cn/simple/' },
      { id: 'tencent', name: '腾讯云', url: 'https://mirrors.cloud.tencent.com/pypi/simple/' },
      { id: 'huawei', name: '华为云', url: 'https://repo.huaweicloud.com/repository/pypi/simple/' },
    ],
    defaultUrl: 'https://pypi.org/simple',
    commands: (url) => [`pip config set global.index-url ${url}`],
    configFile: (url) => `[global]\nindex-url = ${url}`,
  },
  npm: {
    name: 'npm',
    docUrl: 'https://docs.npmjs.com/cli/v10/configuring-npm/npmrc',
    configFileSuffix: '~/.npmrc',
    sources: [
      { id: 'npmmirror', name: 'npmmirror', url: 'https://registry.npmmirror.com' },
      { id: 'cnpm', name: 'cnpm', url: 'https://r.cnpmjs.org' },
      { id: 'tencent', name: '腾讯云', url: 'https://mirrors.cloud.tencent.com/npm/' },
      { id: 'huawei', name: '华为云', url: 'https://repo.huaweicloud.com/repository/npm/' },
    ],
    defaultUrl: 'https://registry.npmjs.org',
    commands: (url) => [`npm config set registry ${url}`],
    configFile: (url) => `registry=${url}`,
  },
  go: {
    name: 'go',
    docUrl: 'https://go.dev/ref/mod#module-proxy',
    configFileSuffix: 'go env -w (无配置文件)',
    sources: [
      { id: 'goproxy', name: 'goproxy.cn', url: 'https://goproxy.cn' },
      { id: 'aliyun', name: '阿里云', url: 'https://mirrors.aliyun.com/goproxy/' },
      { id: 'qiniu', name: '七牛云', url: 'https://goproxy.cn' },
      { id: 'tencent', name: '腾讯云', url: 'https://mirrors.cloud.tencent.com/goproxy/' },
    ],
    defaultUrl: 'https://proxy.golang.org',
    commands: (url) => [`go env -w GO111MODULE=on`, `go env -w GOPROXY=${url},direct`],
    configFile: null,
  },
  cargo: {
    name: 'cargo',
    docUrl: 'https://doc.rust-lang.org/cargo/reference/config.html',
    configFileSuffix: '~/.cargo/config.toml',
    sources: [
      { id: 'ustc', name: '中科大', url: 'https://mirrors.ustc.edu.cn/crates.io-index' },
      { id: 'tuna', name: '清华', url: 'https://mirrors.tuna.tsinghua.edu.cn/crates.io-index' },
      { id: 'rsproxy', name: '字节跳动', url: 'https://rsproxy.cn/index' },
    ],
    defaultUrl: 'https://github.com/rust-lang/crates.io-index',
    commands: () => [],
    configFile: (url) =>
      `[source.crates-io]\nreplace-with = 'mirror'\n\n[source.mirror]\nregistry = "${url}"`,
  },
  maven: {
    name: 'maven',
    docUrl: 'https://maven.apache.org/guides/mini/guide-mirror-settings.html',
    configFileSuffix: '~/.m2/settings.xml',
    sources: [
      { id: 'aliyun', name: '阿里云', url: 'https://maven.aliyun.com/repository/public' },
      { id: 'huawei', name: '华为云', url: 'https://mirrors.huaweicloud.com/repository/maven/public/' },
      { id: 'tencent', name: '腾讯云', url: 'https://mirrors.cloud.tencent.com/nexus/repository/maven-public/' },
    ],
    defaultUrl: 'https://repo.maven.apache.org/maven2',
    commands: () => [],
    configFile: (url) =>
      `<mirrors>\n  <mirror>\n    <id>mirror</id>\n    <mirrorOf>central</mirrorOf>\n    <url>${url}</url>\n  </mirror>\n</mirrors>`,
  },
  composer: {
    name: 'composer',
    docUrl: 'https://getcomposer.org/doc/03-cli.md#composer-config',
    configFileSuffix: 'composer global config',
    sources: [
      { id: 'aliyun', name: '阿里云', url: 'https://mirrors.aliyun.com/composer/' },
      { id: 'tencent', name: '腾讯云', url: 'https://mirrors.cloud.tencent.com/composer/' },
      { id: 'huawei', name: '华为云', url: 'https://repo.huaweicloud.com/repository/php/' },
    ],
    defaultUrl: 'https://packagist.org',
    commands: (url) => [`composer config -g repo.packagist composer ${url}`],
    configFile: null,
  },
};

// ============ 状态 ============
const state = {
  pkg: 'pip',
  source: null,  // 当前选中的镜像源对象
};

// ============ DOM ============
const $pkgTabs = document.getElementById('pkg-tabs');
const $sources = document.getElementById('swap-sources');
const $cmdOutput = document.getElementById('cmd-output');
const $cfgOutput = document.getElementById('cfg-output');
const $copyCmdBtn = document.getElementById('copy-cmd-btn');
const $copyCfgBtn = document.getElementById('copy-cfg-btn');
const $resetBtn = document.getElementById('reset-btn');
const $docLink = document.getElementById('doc-link');
const $configTitle = document.getElementById('config-title');
const $configFileName = document.getElementById('config-file-name');
const $statusPkg = document.getElementById('status-pkg');
const $statusSource = document.getElementById('status-source');
const $statusClock = document.getElementById('status-clock');
const $toast = document.getElementById('toast');
const $hamburger = document.getElementById('hamburger');
const $mobileMenu = document.getElementById('mobile-menu');

// ============ 工具函数 ============
function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

let toastTimer = null;
function showToast(msg, type = 'info') {
  $toast.textContent = msg;
  $toast.className = 'toast is-visible' + (type !== 'info' ? ` toast--${type}` : '');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $toast.classList.remove('is-visible'), 2400);
}

function updateClock() {
  if (!$statusClock) return;
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  $statusClock.textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// ============ 渲染：镜像源列表 ============
function renderSources() {
  const cfg = PKG_MANAGERS[state.pkg];
  $sources.innerHTML = cfg.sources.map((s) => {
    const active = state.source && state.source.id === s.id ? 'is-active' : '';
    return `
      <div class="swap-source-item ${active}" data-source-id="${escapeHtml(s.id)}" tabindex="0" role="button" aria-label="选择 ${escapeHtml(s.name)}">
        <span class="swap-source-name">${escapeHtml(s.name)}</span>
        <span class="swap-source-url" title="${escapeHtml(s.url)}">${escapeHtml(s.url)}</span>
      </div>
    `;
  }).join('');
  // 默认源项
  const defaultActive = state.source && state.source.id === '__default__' ? 'is-active' : '';
  $sources.insertAdjacentHTML('beforeend', `
    <div class="swap-source-item ${defaultActive}" data-source-id="__default__" tabindex="0" role="button" aria-label="还原默认源">
      <span class="swap-source-name" style="color:var(--warning-orange);">↺ 默认源</span>
      <span class="swap-source-url" title="${escapeHtml(cfg.defaultUrl)}">${escapeHtml(cfg.defaultUrl)}</span>
    </div>
  `);
}

// ============ 渲染：命令 / 配置输出 ============
function renderOutput() {
  const cfg = PKG_MANAGERS[state.pkg];
  const url = state.source ? state.source.url : cfg.defaultUrl;
  const isDefault = !state.source || state.source.id === '__default__';

  // ----- 命令区 -----
  const cmds = cfg.commands(url);
  if (cmds.length === 0) {
    $cmdOutput.innerHTML = `
      <span class="terminal-line"><span class="terminal-comment"># ${cfg.name} 没有命令行换源方式</span></span>
      <span class="terminal-line"><span class="terminal-comment"># 请使用下方配置文件</span></span>
      <span class="terminal-line"><span class="terminal-empty">— no commands —</span></span>
    `;
  } else {
    $cmdOutput.innerHTML = [
      `<span class="terminal-line"><span class="terminal-comment"># ${cfg.name} 换源命令 ${isDefault ? '（默认源）' : ''}</span></span>`,
      ...cmds.map((c) =>
        `<span class="terminal-line"><span class="terminal-prompt">$</span>${escapeHtml(c)}</span></span>`
      ),
    ].join('');
  }

  // ----- 配置文件区 -----
  if (typeof cfg.configFile !== 'function') {
    $cfgOutput.innerHTML = `
      <span class="terminal-line"><span class="terminal-comment"># ${cfg.name} 无配置文件方式</span></span>
      <span class="terminal-line"><span class="terminal-comment"># 请使用上方命令行命令</span></span>
      <span class="terminal-line"><span class="terminal-empty">— no config file —</span></span>
    `;
    $configTitle.textContent = 'config — N/A';
    $configFileName.textContent = '';
  } else {
    const content = cfg.configFile(url);
    $cfgOutput.innerHTML = [
      `<span class="terminal-line"><span class="terminal-comment"># ${cfg.configFileSuffix}</span></span>`,
      ...content.split('\n').map((line) =>
        `<span class="terminal-line">${line.trim() === '' ? '&nbsp;' : escapeHtml(line)}</span>`
      ),
    ].join('');
    $configTitle.textContent = `config — ${cfg.name}`;
    $configFileName.textContent = cfg.configFileSuffix;
  }

  // 状态栏
  $statusPkg.textContent = cfg.name;
  $statusSource.textContent = state.source ? state.source.name : '默认源';
}

// ============ 切换包管理器 ============
function switchPkg(pkgId) {
  if (!PKG_MANAGERS[pkgId]) return;
  state.pkg = pkgId;
  state.source = PKG_MANAGERS[pkgId].sources[0] || null;  // 默认选第一个
  // 切换 tab 激活态
  $pkgTabs.querySelectorAll('.pkg-tab').forEach((t) => {
    const active = t.dataset.pkg === pkgId;
    t.classList.toggle('is-active', active);
    t.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  // 更新文档链接
  $docLink.href = PKG_MANAGERS[pkgId].docUrl || '#';
  renderSources();
  renderOutput();
}

// ============ 选择镜像源 ============
function selectSource(sourceId) {
  const cfg = PKG_MANAGERS[state.pkg];
  if (sourceId === '__default__') {
    state.source = null;
  } else {
    state.source = cfg.sources.find((s) => s.id === sourceId) || null;
  }
  renderSources();
  renderOutput();
}

// ============ 复制 ============
async function copyToClipboard(text, btn) {
  if (!text) { showToast('没有可复制内容', 'warn'); return; }
  try {
    await navigator.clipboard.writeText(text);
    showToast('已复制到剪贴板');
    if (btn) {
      btn.classList.add('is-copied');
      setTimeout(() => btn.classList.remove('is-copied'), 1200);
    }
  } catch {
    // 降级方案
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast('已复制到剪贴板');
      if (btn) {
        btn.classList.add('is-copied');
        setTimeout(() => btn.classList.remove('is-copied'), 1200);
      }
    } catch {
      showToast('复制失败，请手动复制', 'error');
    }
    document.body.removeChild(ta);
  }
}

/** 拼接命令文本（去除 $ 提示符，便于直接粘贴执行） */
function getCmdText() {
  const cfg = PKG_MANAGERS[state.pkg];
  const url = state.source ? state.source.url : cfg.defaultUrl;
  return cfg.commands(url).join('\n');
}

/** 拼接配置文件文本 */
function getCfgText() {
  const cfg = PKG_MANAGERS[state.pkg];
  const url = state.source ? state.source.url : cfg.defaultUrl;
  if (typeof cfg.configFile !== 'function') return '';
  return cfg.configFile(url);
}

// ============ 事件绑定 ============

// 包管理器 tab
$pkgTabs.addEventListener('click', (e) => {
  const tab = e.target.closest('.pkg-tab');
  if (!tab) return;
  switchPkg(tab.dataset.pkg);
});

// 镜像源选择
$sources.addEventListener('click', (e) => {
  const item = e.target.closest('.swap-source-item');
  if (!item) return;
  selectSource(item.dataset.sourceId);
});

// 键盘可访问
$sources.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const item = e.target.closest('.swap-source-item');
  if (!item) return;
  e.preventDefault();
  selectSource(item.dataset.sourceId);
});

// 复制命令
$copyCmdBtn.addEventListener('click', () => {
  const text = getCmdText();
  if (!text) { showToast('当前包管理器无命令行命令', 'warn'); return; }
  copyToClipboard(text, $copyCmdBtn);
});

// 复制配置
$copyCfgBtn.addEventListener('click', () => {
  const text = getCfgText();
  if (!text) { showToast('当前包管理器无配置文件', 'warn'); return; }
  copyToClipboard(text, $copyCfgBtn);
});

// 还原默认
$resetBtn.addEventListener('click', () => {
  state.source = null;
  renderSources();
  renderOutput();
  showToast(`已切换到默认源 // ${PKG_MANAGERS[state.pkg].defaultUrl}`);
});

// 汉堡菜单
$hamburger.addEventListener('click', () => {
  const open = $hamburger.classList.toggle('is-open');
  $mobileMenu.classList.toggle('is-open', open);
  $mobileMenu.setAttribute('aria-hidden', open ? 'false' : 'true');
  $hamburger.setAttribute('aria-expanded', open ? 'true' : 'false');
});
$mobileMenu.addEventListener('click', (e) => {
  if (e.target.tagName === 'A') {
    $hamburger.classList.remove('is-open');
    $mobileMenu.classList.remove('is-open');
  }
});

// ============ 启动 ============
function init() {
  updateClock();
  setInterval(updateClock, 1000);
  switchPkg('pip');  // 默认 pip

  // 控制台说明
  // eslint-disable-next-line no-console
  console.log(
    '%c[MDS] swap-source.js loaded. 支持: pip / npm / go / cargo / maven / composer',
    'color:#00E5FF;font-family:monospace;'
  );
}

document.addEventListener('DOMContentLoaded', init);

// 暴露给外部调试
window.MDS_SWAP = { PKG_MANAGERS, state, switchPkg, selectSource };
