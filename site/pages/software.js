/* ============================================================
   镜像下载站 — 软件详情页逻辑 (software.js)
   - 通过 URL ?id=<software_id> 定位软件
   - 调用后端 API 获取镜像源、版本列表、测速结果
   - API 不可用时回退到前端内置数据
   - 下载记录写入 localStorage['download-history']
   ============================================================ */

// ============ API 基地址配置 ============
// 同域部署时为空字符串；若 Workers 在其他端口（如 localhost:8787），
// 在引入本脚本前设置 window.API_BASE = 'http://localhost:8787'
const API_BASE = window.API_BASE || '';

// 控制台说明如何切换 API 地址
// eslint-disable-next-line no-console
console.log(
  '%c[MDS] software.js loaded. API_BASE = ' + (API_BASE || '(same-origin)'),
  'color:#00E5FF;font-family:monospace;'
);
// eslint-disable-next-line no-console
console.log(
  '%c→ 若 Workers 部署在其它端口（如 localhost:8787），在引入 software.js 之前执行：\n  window.API_BASE = "http://localhost:8787";',
  'color:#7A8499;font-family:monospace;'
);

// ============ 前端内置软件数据（fallback） ============
// 与后端 mirrors.ts 保持一致；API 不可用时使用
const SOFTWARE_DATA_FALLBACK = [
  {
    id: 'python', name: 'Python', category: 'language', icon: '🐍',
    description: '简洁优雅的通用编程语言，广泛用于数据科学、Web 开发、自动化脚本。',
    homepage: 'https://www.python.org/',
    mirrors: [
      { id: 'huawei', name: '华为云', baseUrl: 'https://mirrors.huaweicloud.com/python/', region: '国内-华为云' },
      { id: 'tuna', name: '清华大学', baseUrl: 'https://mirrors.tuna.tsinghua.edu.cn/python/', region: '国内-清华' },
      { id: 'ustc', name: '中国科学技术大学', baseUrl: 'https://mirrors.ustc.edu.cn/python/', region: '国内-中科大' },
      { id: 'nju', name: '南京大学', baseUrl: 'https://mirrors.nju.edu.cn/python/', region: '国内-南大' },
      { id: 'bfsu', name: '北京外国语大学', baseUrl: 'https://mirrors.bfsu.edu.cn/python/', region: '国内-北外' },
    ],
  },
  {
    id: 'node', name: 'Node.js', category: 'language', icon: '🟢',
    description: '基于 V8 引擎的 JavaScript 运行时，用于构建高性能服务端应用。',
    homepage: 'https://nodejs.org/',
    mirrors: [
      { id: 'npmmirror', name: 'npmmirror', baseUrl: 'https://npmmirror.com/mirrors/node/', region: '国内-阿里' },
      { id: 'huawei', name: '华为云', baseUrl: 'https://mirrors.huaweicloud.com/nodejs/', region: '国内-华为云' },
      { id: 'tuna', name: '清华大学', baseUrl: 'https://mirrors.tuna.tsinghua.edu.cn/nodejs-release/', region: '国内-清华' },
    ],
  },
  {
    id: 'go', name: 'Go', category: 'language', icon: '🐹',
    description: 'Google 出品的高效、简洁、并发友好的编译型语言。',
    homepage: 'https://go.dev/',
    mirrors: [
      { id: 'golangcn', name: 'Go 语言中国', baseUrl: 'https://golang.google.cn/dl/', region: '国内-Google中国' },
      { id: 'aliyun', name: '阿里云', baseUrl: 'https://mirrors.aliyun.com/golang/', region: '国内-阿里云' },
      { id: 'ustc', name: '中国科学技术大学', baseUrl: 'https://mirrors.ustc.edu.cn/golang/', region: '国内-中科大' },
    ],
  },
  {
    id: 'rust', name: 'Rust', category: 'language', icon: '🦀',
    description: '注重安全、并发与性能的系统编程语言，无 GC 内存安全。',
    homepage: 'https://www.rust-lang.org/',
    mirrors: [
      { id: 'ustc', name: '中国科学技术大学', baseUrl: 'https://mirrors.ustc.edu.cn/rust-static/dist/', region: '国内-中科大' },
      { id: 'tuna', name: '清华大学', baseUrl: 'https://mirrors.tuna.tsinghua.edu.cn/rust-dist/', region: '国内-清华' },
      { id: 'rsproxy', name: '字节跳动 rsproxy', baseUrl: 'https://rsproxy.cn/dist/', region: '国内-字节' },
    ],
  },
  {
    id: 'openjdk', name: 'OpenJDK', category: 'language', icon: '☕',
    description: 'Java 平台开源实现，通过 Adoptium 提供 LTS 和最新版本构建。',
    homepage: 'https://adoptium.net/',
    mirrors: [
      { id: 'huawei', name: '华为云', baseUrl: 'https://mirrors.huaweicloud.com/openjdk/', region: '国内-华为云' },
      { id: 'tuna', name: '清华大学', baseUrl: 'https://mirrors.tuna.tsinghua.edu.cn/Adoptium/', region: '国内-清华' },
      { id: 'aliyun', name: '阿里云', baseUrl: 'https://mirrors.aliyun.com/adoptium/', region: '国内-阿里云' },
    ],
  },
  {
    id: 'dotnet', name: '.NET', category: 'language', icon: '🔵',
    description: '微软跨平台开发平台，支持构建云、桌面、移动和 IoT 应用。',
    homepage: 'https://dotnet.microsoft.com/',
    mirrors: [
      { id: 'microsoft', name: '微软官方 CDN', baseUrl: 'https://dotnetcli.azureedge.net/dotnet/Runtime/', region: '官方-微软' },
    ],
  },
  {
    id: 'chrome', name: 'Chrome', category: 'tool', icon: '🌍',
    description: 'Chrome for Testing，用于自动化测试的 Chrome 独立版本。',
    homepage: 'https://googlechromelabs.github.io/chrome-for-testing/',
    mirrors: [
      { id: 'cft', name: 'Chrome for Testing', baseUrl: 'https://googlechromelabs.github.io/chrome-for-testing/known-good-versions-with-downloads.json', region: '官方-Google' },
    ],
  },
  {
    id: 'vscode', name: 'VS Code', category: 'tool', icon: '📝',
    description: '微软出品的轻量级、可扩展的跨平台代码编辑器。',
    homepage: 'https://code.visualstudio.com/',
    mirrors: [
      { id: 'microsoft', name: '微软官方 CDN', baseUrl: 'https://update.code.visualstudio.com/api/releases/stable', region: '官方-微软' },
    ],
  },
  {
    id: 'git', name: 'Git for Windows', category: 'tool', icon: '🔀',
    description: 'Windows 平台的 Git 版本控制工具，含 Git Bash 和 GUI。',
    homepage: 'https://git-scm.com/',
    mirrors: [
      { id: 'huawei', name: '华为云', baseUrl: 'https://mirrors.huaweicloud.com/git-for-windows/', region: '国内-华为云' },
      { id: 'tuna', name: '清华大学', baseUrl: 'https://mirrors.tuna.tsinghua.edu.cn/git-for-windows/', region: '国内-清华' },
      { id: 'aliyun', name: '阿里云', baseUrl: 'https://mirrors.aliyun.com/git-for-windows/', region: '国内-阿里云' },
    ],
  },
  {
    id: 'docker', name: 'Docker', category: 'tool', icon: '🐳',
    description: '容器化开发与部署工具，包含 Docker Desktop 和 Docker CE。',
    homepage: 'https://www.docker.com/',
    mirrors: [
      { id: 'aliyun', name: '阿里云', baseUrl: 'https://mirrors.aliyun.com/docker-toolbox/', region: '国内-阿里云' },
      { id: 'ustc', name: '中国科学技术大学', baseUrl: 'https://mirrors.ustc.edu.cn/docker-ce/', region: '国内-中科大' },
    ],
  },
];

// ============ 下载历史 localStorage ============
const HISTORY_KEY = 'download-history';
const MAX_HISTORY = 200;

function getHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function appendHistory(record) {
  try {
    const list = getHistory();
    list.unshift({ ...record, time: Date.now() });
    while (list.length > MAX_HISTORY) list.pop();
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch { /* 静默失败 */ }
}

// ============ 状态 ============
const state = {
  softwareId: null,
  software: null,        // 当前软件对象
  selectedMirror: null,  // 当前选中的镜像源
  versions: [],          // 已加载的版本列表
  filteredVersions: [],  // 经过搜索过滤的版本列表
  keyword: '',
  speedResults: {},      // { mirrorId: { latencyMs, ok } }
  loadingVersions: false,
  speedtestRunning: false,
};

// ============ DOM ============
const $eyebrow = document.getElementById('page-eyebrow');
const $titleIcon = document.getElementById('page-title-icon');
const $titleName = document.getElementById('page-title-name');
const $desc = document.getElementById('page-desc');
const $homepageLink = document.getElementById('homepage-link');
const $mirrorGrid = document.getElementById('mirror-grid');
const $versionSearch = document.getElementById('version-search');
const $versionTbody = document.getElementById('version-tbody');
const $versionCount = document.getElementById('version-count');
const $tableStatus = document.getElementById('table-status');
const $speedtestAllBtn = document.getElementById('speedtest-all-btn');
const $statusMirror = document.getElementById('status-mirror');
const $statusVersions = document.getElementById('status-versions');
const $statusHistory = document.getElementById('status-history');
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

function getQueryParam(name) {
  const params = new URLSearchParams(window.location.search);
  return params.get(name);
}

/** 调用 API，失败时返回 null（不抛错）
 *  后端响应统一为 { data: [...] } 或 { source, data: [...] }，
 *  本函数自动解包，直接返回 data 字段（数组）。
 */
async function apiGet(path, query) {
  const url = new URL(API_BASE + path, window.location.href);
  if (query) {
    Object.entries(query).forEach(([k, v]) => {
      if (v != null) url.searchParams.set(k, v);
    });
  }
  try {
    const res = await fetch(url.toString(), { method: 'GET' });
    if (!res.ok) return null;
    const body = await res.json();
    if (body && body.error) return null;
    // 解包 { data: [...] } / { source, data: [...] } 格式
    if (body && Object.prototype.hasOwnProperty.call(body, 'data')) {
      return body.data;
    }
    return body;
  } catch {
    return null;
  }
}

let toastTimer = null;
function showToast(msg, type = 'info') {
  $toast.textContent = msg;
  $toast.className = 'toast is-visible' + (type !== 'info' ? ` toast--${type}` : '');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $toast.classList.remove('is-visible');
  }, 2600);
}

/** 状态栏时钟 */
function updateClock() {
  if (!$statusClock) return;
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  $statusClock.textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** 刷新底部状态栏 */
function refreshStatus() {
  if ($statusMirror) $statusMirror.textContent = state.selectedMirror ? state.selectedMirror.id : '—';
  if ($statusVersions) $statusVersions.textContent = state.versions.length;
  if ($statusHistory) $statusHistory.textContent = getHistory().length;
}

// ============ 软件信息加载 ============
async function loadSoftwareInfo(id) {
  // 先尝试 API
  let list = await apiGet('/api/software-list');
  if (Array.isArray(list) && list.length > 0) {
    const found = list.find((s) => s.id === id);
    if (found) return found;
  }
  // fallback 到内置数据
  return SOFTWARE_DATA_FALLBACK.find((s) => s.id === id) || null;
}

// ============ 渲染：页面头部 ============
function renderHeader() {
  const s = state.software;
  if (!s) {
    $eyebrow.textContent = 'NOT_FOUND';
    $titleName.textContent = '404';
    $desc.textContent = `未找到 ID 为 "${state.softwareId}" 的软件，请返回首页重新选择。`;
    $homepageLink.style.display = 'none';
    return;
  }
  $eyebrow.textContent = `SOFTWARE_DETAIL // ${s.category.toUpperCase()} // ${s.id}`;
  $titleIcon.textContent = s.icon || '▚';
  $titleName.textContent = s.name;
  $desc.textContent = s.description || '';
  if (s.homepage) {
    $homepageLink.href = s.homepage;
    $homepageLink.style.display = '';
  } else {
    $homepageLink.style.display = 'none';
  }
  document.title = `${s.name} // MDS`;
}

// ============ 渲染：镜像源卡片 ============
function renderMirrorGrid() {
  const s = state.software;
  if (!s || !s.mirrors || s.mirrors.length === 0) {
    $mirrorGrid.innerHTML = '<div class="empty-state"><p class="empty-line"><span class="empty-prompt">&gt;</span> NO_MIRRORS</p></div>';
    return;
  }
  $mirrorGrid.innerHTML = s.mirrors.map((m) => {
    const sel = state.selectedMirror && state.selectedMirror.id === m.id ? 'is-selected' : '';
    const latency = state.speedResults[m.id];
    let latencyHTML = '<span class="mirror-latency">— ms</span>';
    if (latency) {
      let cls = '';
      if (!latency.ok) cls = 'is-fail';
      else if (latency.latencyMs < 200) cls = 'is-fast';
      else if (latency.latencyMs < 600) cls = 'is-fast';
      else cls = 'is-slow';
      const txt = latency.ok ? `${latency.latencyMs} ms` : 'FAIL';
      latencyHTML = `<span class="mirror-latency ${cls}">${txt}</span>`;
    }
    return `
      <div class="mirror-card ${sel}" data-mirror-id="${escapeHtml(m.id)}" tabindex="0" role="button" aria-label="选择镜像源 ${escapeHtml(m.name)}">
        <div class="mirror-name">${escapeHtml(m.name)}</div>
        <div class="mirror-region">${escapeHtml(m.region || m.id)}</div>
        <div class="mirror-bottom">
          ${latencyHTML}
          <button class="speedtest-btn" data-speed-id="${escapeHtml(m.id)}" aria-label="测速 ${escapeHtml(m.name)}">$ ping</button>
        </div>
      </div>
    `;
  }).join('');
}

// ============ 渲染：版本表格 ============
function renderVersionTable() {
  if (state.loadingVersions) {
    $versionTbody.innerHTML = '';
    $tableStatus.hidden = false;
    $tableStatus.innerHTML = `
      <div class="scan-loader"></div>
      <p><span class="table-status-prompt">&gt;</span> FETCHING_VERSIONS...</p>
    `;
    return;
  }
  if (!state.selectedMirror) {
    $versionTbody.innerHTML = '';
    $tableStatus.hidden = false;
    $tableStatus.innerHTML = `
      <div class="scan-loader"></div>
      <p><span class="table-status-prompt">&gt;</span> 请先选择镜像源</p>
    `;
    return;
  }
  const list = state.filteredVersions;
  if (list.length === 0) {
    $versionTbody.innerHTML = '';
    $tableStatus.hidden = false;
    $tableStatus.innerHTML = state.versions.length === 0
      ? `<p><span class="table-status-prompt">&gt;</span> NO_VERSIONS_RETURNED</p><p style="font-size:11px;color:var(--text-muted);margin-top:8px;">该镜像源未返回任何版本，可尝试切换其它源</p>`
      : `<p><span class="table-status-prompt">&gt;</span> NO_MATCH (尝试其它关键词)</p>`;
    return;
  }
  $tableStatus.hidden = true;
  $versionTbody.innerHTML = list.map((v) => `
    <tr data-url="${escapeHtml(v.url)}" data-version="${escapeHtml(v.version)}" data-file="${escapeHtml(v.fileName)}">
      <td><span class="version-num">${escapeHtml(v.version)}</span></td>
      <td><span class="version-file">${escapeHtml(v.fileName)}</span></td>
      <td><span class="version-size">${escapeHtml(v.sizeDisplay || formatBytes(v.sizeBytes))}</span></td>
      <td><span class="version-platform">${escapeHtml(v.platform || '—')}${v.arch ? '/' + escapeHtml(v.arch) : ''}</span></td>
      <td>
        <div class="version-actions">
          <button class="icon-btn" data-action="download" aria-label="下载 ${escapeHtml(v.fileName)}">$ dl</button>
          <button class="icon-btn icon-btn--cyan" data-action="copy" aria-label="复制链接">⧉ cp</button>
        </div>
      </td>
    </tr>
  `).join('');
  $versionCount.textContent = `${list.length} / ${state.versions.length} 条`;
}

/** 字节数格式化（fallback 用） */
function formatBytes(n) {
  if (!n || n <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(1)} ${units[i]}`;
}

// ============ 版本过滤 ============
function applyVersionFilter() {
  const kw = state.keyword.toLowerCase();
  if (!kw) {
    state.filteredVersions = state.versions.slice();
  } else {
    state.filteredVersions = state.versions.filter((v) =>
      (v.version || '').toLowerCase().includes(kw) ||
      (v.fileName || '').toLowerCase().includes(kw) ||
      (v.platform || '').toLowerCase().includes(kw) ||
      (v.arch || '').toLowerCase().includes(kw)
    );
  }
  renderVersionTable();
}

// ============ 加载版本列表 ============
async function loadVersions(mirror) {
  state.loadingVersions = true;
  renderVersionTable();
  const data = await apiGet('/api/versions', { software: state.softwareId, mirror: mirror.id });
  state.loadingVersions = false;
  if (!data || !Array.isArray(data)) {
    state.versions = [];
    state.filteredVersions = [];
    renderVersionTable();
    showToast(`获取版本失败：${mirror.name} 不可达或解析失败`, 'error');
    return;
  }
  state.versions = data;
  applyVersionFilter();
  refreshStatus();
  if (data.length === 0) {
    showToast('该镜像源未返回任何版本', 'warn');
  } else {
    showToast(`已加载 ${data.length} 个版本 // ${mirror.name}`);
  }
}

// ============ 测速 ============
async function runSpeedtest(mirrorId) {
  const m = state.software.mirrors.find((x) => x.id === mirrorId);
  if (!m) return;
  // 单源测速：用全量 speed-test 接口（API 仅提供全量测速）
  const data = await apiGet('/api/speed-test', { software: state.softwareId });
  if (Array.isArray(data)) {
    data.forEach((r) => {
      state.speedResults[r.mirrorId] = { latencyMs: r.latencyMs, ok: r.ok };
    });
  } else {
    // API 不可用：标记单个源为未知
    state.speedResults[mirrorId] = { latencyMs: -1, ok: false };
  }
  renderMirrorGrid();
}

async function runSpeedtestAll() {
  if (state.speedtestRunning) return;
  state.speedtestRunning = true;
  $speedtestAllBtn.disabled = true;
  $speedtestAllBtn.textContent = '$ speedtest --running...';
  // 标记所有源为 "测速中"
  state.software.mirrors.forEach((m) => {
    state.speedResults[m.id] = { latencyMs: -1, ok: false, pending: true };
  });
  renderMirrorGrid();

  const data = await apiGet('/api/speed-test', { software: state.softwareId });
  state.speedtestRunning = false;
  $speedtestAllBtn.disabled = false;
  $speedtestAllBtn.textContent = '$ speedtest --all';

  if (Array.isArray(data)) {
    data.forEach((r) => {
      state.speedResults[r.mirrorId] = { latencyMs: r.latencyMs, ok: r.ok };
    });
    const ok = data.filter((r) => r.ok);
    showToast(`测速完成：${ok.length}/${data.length} 个源可用`);
  } else {
    // API 不可用：清除 pending 状态
    state.software.mirrors.forEach((m) => {
      delete state.speedResults[m.id];
    });
    showToast('测速接口不可用，请检查 API_BASE 配置', 'error');
  }
  renderMirrorGrid();
}

// ============ 下载 / 复制链接 ============
function downloadVersion(url, version, fileName) {
  if (!url) { showToast('下载链接缺失', 'error'); return; }
  // 记录下载历史
  appendHistory({
    software: state.softwareId,
    softwareName: state.software ? state.software.name : state.softwareId,
    version,
    file: fileName,
    mirror: state.selectedMirror ? state.selectedMirror.id : '',
    mirrorName: state.selectedMirror ? state.selectedMirror.name : '',
    url,
  });
  refreshStatus();
  // 直接打开下载
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || '';
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  showToast(`已开始下载：${fileName || version}`);
}

async function copyLink(url) {
  if (!url) { showToast('链接缺失', 'error'); return; }
  try {
    await navigator.clipboard.writeText(url);
    showToast('链接已复制到剪贴板');
  } catch {
    // 降级方案
    const ta = document.createElement('textarea');
    ta.value = url;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast('链接已复制到剪贴板'); }
    catch { showToast('复制失败，请手动复制', 'error'); }
    document.body.removeChild(ta);
  }
}

// ============ 事件绑定 ============

// 镜像源卡片点击 + 测速按钮
$mirrorGrid.addEventListener('click', async (e) => {
  const speedBtn = e.target.closest('.speedtest-btn');
  if (speedBtn) {
    e.stopPropagation();
    const id = speedBtn.dataset.speedId;
    speedBtn.disabled = true;
    speedBtn.textContent = '$ pinging...';
    await runSpeedtest(id);
    speedBtn.disabled = false;
    speedBtn.textContent = '$ ping';
    return;
  }
  const card = e.target.closest('.mirror-card');
  if (!card) return;
  const id = card.dataset.mirrorId;
  const m = state.software.mirrors.find((x) => x.id === id);
  if (!m) return;
  state.selectedMirror = m;
  renderMirrorGrid();
  refreshStatus();
  await loadVersions(m);
});

// 镜像源卡片键盘可访问
$mirrorGrid.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const card = e.target.closest('.mirror-card');
  if (!card) return;
  e.preventDefault();
  card.click();
});

// 全部测速按钮
$speedtestAllBtn.addEventListener('click', runSpeedtestAll);

// 版本搜索框
let searchTimer = null;
$versionSearch.addEventListener('input', (e) => {
  state.keyword = (e.target.value || '').trim();
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(applyVersionFilter, 80);
});

// 版本表格操作（下载 / 复制）
$versionTbody.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const tr = btn.closest('tr');
  if (!tr) return;
  const url = tr.dataset.url;
  const version = tr.dataset.version;
  const file = tr.dataset.file;
  const action = btn.dataset.action;
  if (action === 'download') {
    downloadVersion(url, version, file);
  } else if (action === 'copy') {
    copyLink(url).then(() => {
      btn.classList.add('is-copied');
      setTimeout(() => btn.classList.remove('is-copied'), 1200);
    });
  }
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
async function init() {
  updateClock();
  setInterval(updateClock, 1000);

  const id = getQueryParam('id');
  state.softwareId = id;

  if (!id) {
    $eyebrow.textContent = 'ERROR';
    $titleName.textContent = 'Missing id';
    $desc.textContent = 'URL 缺少 ?id=<software_id> 参数。示例：software.html?id=python';
    return;
  }

  // 加载软件信息
  state.software = await loadSoftwareInfo(id);
  renderHeader();
  refreshStatus();

  if (!state.software) {
    $mirrorGrid.innerHTML = `<div class="empty-state">
      <div class="empty-glyph">▒▓▒</div>
      <p class="empty-line"><span class="empty-prompt">&gt;</span> SOFTWARE_NOT_FOUND</p>
      <p class="empty-hint">未找到 ID 为 "${escapeHtml(id)}" 的软件</p>
    </div>`;
    return;
  }

  renderMirrorGrid();

  // 如果只有一个镜像源，自动选中
  if (state.software.mirrors.length === 1) {
    state.selectedMirror = state.software.mirrors[0];
    renderMirrorGrid();
    refreshStatus();
    await loadVersions(state.selectedMirror);
  }
}

document.addEventListener('DOMContentLoaded', init);
