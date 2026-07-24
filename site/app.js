/* ============================================================
   镜像下载站 — 首页逻辑 (app.js)
   - 内置软件数据（10 个软件 + 1 个换源工具入口卡片）
   - 卡片渲染、搜索过滤、分类切换、收藏
   - 终端打字机效果
   ============================================================ */

// ============ 软件数据（前端内置，与后端 mirrors.ts 保持一致） ============
// 后端 /api/software-list 不可用时使用此数据 fallback
const SOFTWARE_DATA = [
  {
    id: 'python',
    name: 'Python',
    description: '简洁优雅的通用编程语言，广泛用于数据科学、Web 开发、自动化脚本。',
    category: 'language',
    icon: '🐍',
    homepage: 'https://www.python.org/',
    mirrors: [
      { id: 'huawei', name: '华为云' },
      { id: 'tuna', name: '清华大学' },
      { id: 'ustc', name: '中国科学技术大学' },
      { id: 'nju', name: '南京大学' },
      { id: 'bfsu', name: '北京外国语大学' },
    ],
  },
  {
    id: 'node',
    name: 'Node.js',
    description: '基于 V8 引擎的 JavaScript 运行时，用于构建高性能服务端应用。',
    category: 'language',
    icon: '🟢',
    homepage: 'https://nodejs.org/',
    mirrors: [
      { id: 'npmmirror', name: 'npmmirror' },
      { id: 'huawei', name: '华为云' },
      { id: 'tuna', name: '清华大学' },
    ],
  },
  {
    id: 'go',
    name: 'Go',
    description: 'Google 出品的高效、简洁、并发友好的编译型语言。',
    category: 'language',
    icon: '🐹',
    homepage: 'https://go.dev/',
    mirrors: [
      { id: 'golangcn', name: 'Go 语言中国' },
      { id: 'aliyun', name: '阿里云' },
      { id: 'ustc', name: '中国科学技术大学' },
    ],
  },
  {
    id: 'rust',
    name: 'Rust',
    description: '注重安全、并发与性能的系统编程语言，无 GC 内存安全。',
    category: 'language',
    icon: '🦀',
    homepage: 'https://www.rust-lang.org/',
    mirrors: [
      { id: 'ustc', name: '中国科学技术大学' },
      { id: 'tuna', name: '清华大学' },
      { id: 'rsproxy', name: '字节跳动 rsproxy' },
    ],
  },
  {
    id: 'openjdk',
    name: 'OpenJDK',
    description: 'Java 平台开源实现，通过 Adoptium 提供 LTS 和最新版本构建。',
    category: 'language',
    icon: '☕',
    homepage: 'https://adoptium.net/',
    mirrors: [
      { id: 'huawei', name: '华为云' },
      { id: 'tuna', name: '清华大学' },
      { id: 'aliyun', name: '阿里云' },
    ],
  },
  {
    id: 'dotnet',
    name: '.NET',
    description: '微软跨平台开发平台，支持构建云、桌面、移动和 IoT 应用。',
    category: 'language',
    icon: '🔵',
    homepage: 'https://dotnet.microsoft.com/',
    mirrors: [
      { id: 'microsoft', name: '微软官方 CDN' },
    ],
  },
  {
    id: 'chrome',
    name: 'Chrome',
    description: 'Chrome for Testing，用于自动化测试的 Chrome 独立版本。',
    category: 'tool',
    icon: '🌍',
    homepage: 'https://googlechromelabs.github.io/chrome-for-testing/',
    mirrors: [
      { id: 'cft', name: 'Chrome for Testing' },
    ],
  },
  {
    id: 'vscode',
    name: 'VS Code',
    description: '微软出品的轻量级、可扩展的跨平台代码编辑器。',
    category: 'tool',
    icon: '📝',
    homepage: 'https://code.visualstudio.com/',
    mirrors: [
      { id: 'microsoft', name: '微软官方 CDN' },
    ],
  },
  {
    id: 'git',
    name: 'Git for Windows',
    description: 'Windows 平台的 Git 版本控制工具，含 Git Bash 和 GUI。',
    category: 'tool',
    icon: '🔀',
    homepage: 'https://git-scm.com/',
    mirrors: [
      { id: 'huawei', name: '华为云' },
      { id: 'tuna', name: '清华大学' },
      { id: 'aliyun', name: '阿里云' },
    ],
  },
  {
    id: 'docker',
    name: 'Docker',
    description: '容器化开发与部署工具，包含 Docker Desktop 和 Docker CE。',
    category: 'tool',
    icon: '🐳',
    homepage: 'https://www.docker.com/',
    mirrors: [
      { id: 'aliyun', name: '阿里云' },
      { id: 'ustc', name: '中国科学技术大学' },
    ],
  },
];

// 换源工具入口卡片（特殊卡片，不属于真实软件数据）
const SWAP_TOOL_CARD = {
  id: 'swap-source',
  name: '包管理器换源工具',
  description: '一键生成 pip / npm / go / cargo / maven / composer 国内镜像源切换命令与配置文件。',
  category: 'swap',
  icon: '⚙️',
  homepage: '',
  mirrors: [
    { id: 'pip', name: 'pip' },
    { id: 'npm', name: 'npm' },
    { id: 'go', name: 'go' },
    { id: 'cargo', name: 'cargo' },
    { id: 'maven', name: 'maven' },
    { id: 'composer', name: 'composer' },
  ],
};

// ============ localStorage 收藏管理 ============
const FAV_KEY = 'favorites';

/** 读取已收藏软件 id 数组 */
function getFavorites() {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

/** 写入收藏列表 */
function setFavorites(list) {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(list));
  } catch {
    /* localStorage 不可用时静默失败 */
  }
}

/** 切换某软件收藏状态，返回新状态 */
function toggleFavorite(id) {
  const favs = getFavorites();
  const idx = favs.indexOf(id);
  let isFav;
  if (idx >= 0) {
    favs.splice(idx, 1);
    isFav = false;
  } else {
    favs.push(id);
    isFav = true;
  }
  setFavorites(favs);
  return isFav;
}

/** 判断是否已收藏 */
function isFavorited(id) {
  return getFavorites().includes(id);
}

// ============ 状态 ============
const state = {
  filter: 'all',        // 当前分类: all / language / tool / swap / favorite
  keyword: '',          // 当前搜索关键字
  favorites: getFavorites(),
};

// ============ DOM 引用 ============
const $grid = document.getElementById('software-grid');
const $empty = document.getElementById('empty-state');
const $search = document.getElementById('search-input');
const $filterBar = document.getElementById('filter-bar');
const $loadingBar = document.getElementById('loading-bar');
const $statusCount = document.getElementById('status-count');
const $statusFav = document.getElementById('status-fav');
const $statusClock = document.getElementById('status-clock');
const $hamburger = document.getElementById('hamburger');
const $mobileMenu = document.getElementById('mobile-menu');

// ============ 工具函数 ============

/** HTML 转义，避免数据中的特殊字符破坏 DOM */
function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 根据当前过滤 + 关键词，返回要展示的卡片列表 */
function getVisibleCards() {
  let list = SOFTWARE_DATA.slice();

  // 分类过滤
  if (state.filter === 'language') {
    list = list.filter((s) => s.category === 'language');
  } else if (state.filter === 'tool') {
    list = list.filter((s) => s.category === 'tool');
  } else if (state.filter === 'swap') {
    list = [SWAP_TOOL_CARD];
  } else if (state.filter === 'favorite') {
    list = list.filter((s) => state.favorites.includes(s.id));
  } else {
    // all —— 软件列表后追加换源工具卡片
    list = list.concat([SWAP_TOOL_CARD]);
  }

  // 关键词过滤（换源卡片在搜索时不参与匹配，除非关键词命中其字段）
  if (state.keyword) {
    const kw = state.keyword.toLowerCase();
    list = list.filter((s) =>
      s.name.toLowerCase().includes(kw) ||
      s.description.toLowerCase().includes(kw) ||
      s.id.toLowerCase().includes(kw)
    );
  }

  return list;
}

/** 渲染单张卡片 HTML */
function renderCardHTML(item) {
  const isSwap = item.category === 'swap';
  const isFav = !isSwap && state.favorites.includes(item.id);
  const cardClass = isSwap ? 'card card--swap' : 'card';
  const target = isSwap
    ? 'pages/swap-source.html'
    : `pages/software.html?id=${encodeURIComponent(item.id)}`;
  const catLabel = isSwap ? 'UTILITY' : (item.category === 'language' ? 'LANGUAGE' : 'TOOL');
  const countLabel = isSwap
    ? `${item.mirrors.length} 包管理器`
    : `${item.mirrors.length} 镜像源`;

  // 收藏按钮（换源卡片不显示收藏）
  const favBtn = isSwap
    ? ''
    : `<button class="fav-btn ${isFav ? 'is-fav' : ''}" data-fav-id="${escapeHtml(item.id)}" aria-label="${isFav ? '取消收藏' : '收藏'}" title="${isFav ? '取消收藏' : '收藏'}"></button>`;

  return `
    <article class="${cardClass}" data-card-id="${escapeHtml(item.id)}" data-href="${escapeHtml(target)}" tabindex="0" role="link" aria-label="${escapeHtml(item.name)}">
      <span class="card-corner">› ${escapeHtml(item.id)}</span>
      ${favBtn}
      <div class="card-header">
        <div class="card-icon" aria-hidden="true">${item.icon}</div>
        <div class="card-titles">
          <h3 class="card-name">${escapeHtml(item.name)}</h3>
          <span class="card-id">${escapeHtml(item.id)}</span>
        </div>
      </div>
      <p class="card-desc">${escapeHtml(item.description)}</p>
      <div class="card-footer">
        <span class="card-meta">
          <span class="mirror-count">${countLabel}</span>
        </span>
        <span class="card-category">${catLabel}</span>
      </div>
      <span class="card-data-strip" aria-hidden="true"></span>
    </article>
  `;
}

/** 渲染卡片列表到 #software-grid */
function renderSoftwareList(list) {
  if (!list || list.length === 0) {
    $grid.innerHTML = '';
    $empty.hidden = false;
    return;
  }
  $empty.hidden = true;
  $grid.innerHTML = list.map(renderCardHTML).join('');

  // 给每张卡片应用错开的入场动画延迟
  Array.from($grid.children).forEach((card, i) => {
    card.style.animationDelay = `${Math.min(i * 40, 400)}ms`;
  });
}

/** 刷新分类计数 */
function refreshCounts() {
  const counts = {
    all: SOFTWARE_DATA.length + 1, // +1 换源
    language: SOFTWARE_DATA.filter((s) => s.category === 'language').length,
    tool: SOFTWARE_DATA.filter((s) => s.category === 'tool').length,
    swap: 1,
    favorite: state.favorites.length,
  };
  Object.entries(counts).forEach(([key, val]) => {
    const el = document.querySelector(`.filter-count[data-count="${key}"]`);
    if (el) el.textContent = val;
  });
}

/** 刷新底部状态栏 */
function refreshStatus() {
  if ($statusCount) $statusCount.textContent = SOFTWARE_DATA.length;
  if ($statusFav) $statusFav.textContent = state.favorites.length;
}

/** 重新渲染当前视图（列表 + 计数 + 状态） */
function rerender() {
  renderSoftwareList(getVisibleCards());
  refreshCounts();
  refreshStatus();
}

// ============ 事件绑定 ============

// 搜索框实时过滤
let searchTimer = null;
$search.addEventListener('input', (e) => {
  const val = e.target.value || '';
  state.keyword = val.trim();
  // 轻量防抖，避免输入过快时频繁重渲染
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(rerender, 80);
});

// 分类标签点击
$filterBar.addEventListener('click', (e) => {
  const btn = e.target.closest('.filter-tab');
  if (!btn) return;
  const filter = btn.dataset.filter;
  if (!filter || filter === state.filter) return;

  state.filter = filter;
  // 切换激活态
  $filterBar.querySelectorAll('.filter-tab').forEach((t) => {
    const active = t === btn;
    t.classList.toggle('is-active', active);
    t.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  rerender();
});

// 卡片网格事件代理：点击卡片跳转 / 点击收藏按钮切换
$grid.addEventListener('click', (e) => {
  const favBtn = e.target.closest('.fav-btn');
  if (favBtn) {
    e.stopPropagation();
    const id = favBtn.dataset.favId;
    if (!id) return;
    const nowFav = toggleFavorite(id);
    state.favorites = getFavorites();
    favBtn.classList.toggle('is-fav', nowFav);
    favBtn.setAttribute('aria-label', nowFav ? '取消收藏' : '收藏');
    favBtn.title = nowFav ? '取消收藏' : '收藏';
    refreshCounts();
    refreshStatus();
    // 如果当前在收藏分类下，需要重新过滤
    if (state.filter === 'favorite') {
      rerender();
    }
    return;
  }

  const card = e.target.closest('.card');
  if (card) {
    const href = card.dataset.href;
    if (href) window.location.href = href;
  }
});

// 键盘可访问性：卡片 Enter / Space 跳转
$grid.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const card = e.target.closest('.card');
  if (!card) return;
  e.preventDefault();
  const href = card.dataset.href;
  if (href) window.location.href = href;
});

// "/" 快捷键聚焦搜索框
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement !== $search) {
    e.preventDefault();
    $search.focus();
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
    $mobileMenu.setAttribute('aria-hidden', 'true');
    $hamburger.setAttribute('aria-expanded', 'false');
  }
});

// ============ 终端打字机效果（副标题） ============
function typeWriter(el, text, speed = 45, onDone) {
  if (!el) return;
  el.textContent = '';
  let i = 0;
  const tick = () => {
    if (i >= text.length) {
      if (typeof onDone === 'function') onDone();
      return;
    }
    el.textContent += text.charAt(i);
    i++;
    setTimeout(tick, speed);
  };
  tick();
}

// ============ 状态栏时钟 ============
function updateClock() {
  if (!$statusClock) return;
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  $statusClock.textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// ============ 启动 ============
function init() {
  // 短暂展示加载条以呼应终端美学
  $loadingBar.classList.add('is-active');
  setTimeout(() => $loadingBar.classList.remove('is-active'), 600);

  // 首次渲染
  rerender();

  // 时钟
  updateClock();
  setInterval(updateClock, 1000);

  // 打字机效果：副标题
  const subtitleText = '多语言镜像源聚合 // 实时测速 // 一键换源 // 高速下载';
  typeWriter(document.getElementById('hero-subtitle-text'), subtitleText, 38);

  // 控制台欢迎信息
  // eslint-disable-next-line no-console
  console.log(
    '%c MDS> 镜像下载站已就绪 ',
    'background:#00FF9C;color:#050810;font-weight:700;padding:4px 8px;border-radius:2px;font-family:monospace;'
  );
  // eslint-disable-next-line no-console
  console.log(
    '%c→ 软件详情页通过 pages/software.html?id=<software_id> 访问\n→ 换源工具：pages/swap-source.html\n→ 收藏数据存储于 localStorage[favorites]',
    'color:#00E5FF;font-family:monospace;'
  );
}

document.addEventListener('DOMContentLoaded', init);

// 暴露给外部调试用（可选）
window.MDS = { SOFTWARE_DATA, SWAP_TOOL_CARD, getFavorites, rerender };
