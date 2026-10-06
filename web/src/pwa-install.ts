/**
 * PWA 应用安装引导状态管理。
 *
 * 浏览器（Chrome / Edge 等）在站点满足安装条件（有效的 manifest + 已注册 Service Worker +
 * 用户交互）后触发 beforeinstallprompt。该事件在页面加载过程中随时可能触发，且每次加载只触发一次，
 * 因此在应用启动最早期（main.tsx 顶部）调用 initInstallPrompt() 捕获并暂存事件，
 * 再由 <InstallPrompt /> 组件订阅状态，决定是否展示顶栏的「安装应用」入口。
 */

/** beforeinstallprompt 事件（TS 标准库未内置，补一个最小类型） */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** localStorage 存储键：用户关闭安装引导 / 已安装后不再提示 */
const DISMISS_KEY = 'ms_install_dismissed';

/** 暂存的安装事件（prompt() 只能调用一次，调用后置空） */
let deferred: BeforeInstallPromptEvent | null = null;
/** 是否已安装（appinstalled 事件置位） */
let installed = false;

const listeners = new Set<() => void>();
function emit(): void {
  for (const cb of listeners) cb();
}

/** 在应用启动最早期调用，注册全局事件监听（仅需调用一次） */
export function initInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    // 阻止浏览器默认的迷你信息栏，改由站点内的安装入口触发
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferred = null;
    dismissInstallPrompt();
    emit();
  });
}

/** 订阅安装状态变化，返回取消订阅函数 */
export function subscribeInstall(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** 当前是否应展示安装入口 */
export function canInstall(): boolean {
  if (installed || !deferred) return false;
  try {
    if (localStorage.getItem(DISMISS_KEY) === '1') return false;
  } catch {
    // localStorage 不可用时按「未关闭」处理
  }
  return true;
}

/**
 * 触发原生安装弹窗。
 * 返回用户选择结果；'unavailable' 表示当前没有可用的安装事件。
 */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const evt = deferred;
  if (!evt) return 'unavailable';
  // 事件只能使用一次，调用后立即清除并通知订阅者
  deferred = null;
  emit();
  await evt.prompt();
  const { outcome } = await evt.userChoice;
  emit();
  return outcome;
}

/** 用户主动关闭安装引导：本机后续不再提示 */
export function dismissInstallPrompt(): void {
  try {
    localStorage.setItem(DISMISS_KEY, '1');
  } catch {
    // 无法持久化时忽略
  }
  emit();
}