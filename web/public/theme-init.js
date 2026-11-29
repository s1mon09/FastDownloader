/**
 * 主题引导脚本 — 在首屏渲染前尽早为 <html> 设置 data-theme，
 * 避免浅色默认渲染后再切换造成的闪烁（FOUC）。
 *
 * 因站点 CSP 禁止内联脚本，故以独立外链形式在 index.html 的 <head> 中同步加载。
 * 读取 localStorage['ms_theme']（'light' | 'dark' | 'system'，缺省 'system'），
 * 跟随系统时用 prefers-color-scheme 决定实际主题。
 */
(function () {
  try {
    var pref = 'system';
    try {
      var saved = window.localStorage.getItem('ms_theme');
      if (saved === 'light' || saved === 'dark' || saved === 'system') {
        pref = saved;
      }
    } catch (err) {
      // localStorage 不可用（隐私模式等）时保持默认 system
    }

    var resolved = pref;
    if (pref === 'system') {
      resolved =
        window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
    }

    var root = document.documentElement;
    root.dataset.theme = resolved;
    root.style.colorScheme = resolved;
    var themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', resolved === 'dark' ? '#0f172a' : '#f5f7fb');
    }
  } catch (err) {
    // 任何异常都不阻塞页面渲染
  }
})();