/**
 * 在线工具：文件读写与下载的小工具函数
 */

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exponent = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** exponent;
  return `${value >= 10 || exponent === 0 ? Math.round(value) : value.toFixed(1)} ${units[exponent]}`;
}

/** 读取文件为 ArrayBuffer；File.arrayBuffer 不可用时回退到 FileReader */
export function readFileBuffer(file: Blob): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) resolve(reader.result);
      else reject(new Error('读取文件失败'));
    };
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsArrayBuffer(file);
  });
}

/** 去掉文件名中的版本后缀，得到「主名」 */
export function fileBaseName(name: string): { base: string; ext: string } {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return { base: name, ext: '' };
  return { base: name.slice(0, dot), ext: name.slice(dot + 1).toLowerCase() };
}

/** 清理文件名中的非法字符，避免下载时被浏览器拒绝或覆盖系统路径 */
export function sanitizeFileName(name: string, fallback = 'output'): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/^\.+/, '')
    .trim();
  return cleaned || fallback;
}

/** 触发浏览器下载 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // 延迟释放，避免部分浏览器在点击后立刻回收导致下载中断
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** 拖拽/选择文件的 accept 字符串 */
export const MUSIC_ACCEPT = [
  '.ncm',
  '.qmc0',
  '.qmc2',
  '.qmc3',
  '.qmc4',
  '.qmc6',
  '.qmc8',
  '.qmcflac',
  '.qmcogg',
  '.mflac',
  '.mflac0',
  '.mgg',
  '.mgg0',
  '.mgg1',
  '.mggl',
  '.mmp4',
  '.bkcmp3',
  '.bkcm4a',
  '.bkcflac',
  '.bkcwav',
  '.bkcape',
  '.bkcogg',
  '.bkcwma',
  '.tkm',
].join(',');
