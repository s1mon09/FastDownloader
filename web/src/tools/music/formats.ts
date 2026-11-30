/**
 * 音乐加密文件格式常量与识别
 *
 * 单独放在轻量模块中：工具页只需要扩展名白名单做上传提示，
 * 不应因此把 NCM/QMC 解密算法与 crypto-js 打进首屏 chunk。
 */

import { fileBaseName } from '../file';

export const NCM_MAGIC = 'CTENFDAM';

/** QMC 扩展名 → 预期音频格式（无法从文件头识别时兜底） */
export const QMC_HANDLERS: Record<string, string> = {
  mgg: 'ogg',
  mgg0: 'ogg',
  mggl: 'ogg',
  mgg1: 'ogg',
  mflac: 'flac',
  mflac0: 'flac',
  mmp4: 'm4a',
  qmcflac: 'flac',
  qmcogg: 'ogg',
  qmc0: 'mp3',
  qmc2: 'ogg',
  qmc3: 'mp3',
  qmc4: 'ogg',
  qmc6: 'ogg',
  qmc8: 'ogg',
  bkcmp3: 'mp3',
  bkcm4a: 'm4a',
  bkcflac: 'flac',
  bkcwav: 'wav',
  bkcape: 'ape',
  bkcogg: 'ogg',
  bkcwma: 'wma',
  tkm: 'm4a',
  '666c6163': 'flac',
  '6d7033': 'mp3',
  '6f6767': 'ogg',
  '6d3461': 'm4a',
  '776176': 'wav',
};

export type MusicFormat = 'ncm' | 'qmc';

/** 仅按扩展名判断是否为支持的音乐加密文件（用于文件选择提示） */
export function isSupportedMusicFileName(name: string): boolean {
  const { ext } = fileBaseName(name);
  return ext === 'ncm' || ext in QMC_HANDLERS;
}

/** 根据文件头与扩展名识别格式；无法识别返回 null */
export function detectMusicFormat(fileName: string, head: Uint8Array): MusicFormat | null {
  if (head.length >= 8) {
    let magic = '';
    for (let i = 0; i < 8; i++) magic += String.fromCharCode(head[i]);
    if (magic === NCM_MAGIC) return 'ncm';
  }
  const { ext } = fileBaseName(fileName);
  return ext in QMC_HANDLERS ? 'qmc' : null;
}

export const AUDIO_MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  wma: 'audio/x-ms-wma',
  ape: 'audio/x-ape',
  aac: 'audio/aac',
  dff: 'audio/x-dff',
};

const AUDIO_HEADERS: Array<{ ext: string; header: number[]; offset?: number }> = [
  { ext: 'mp3', header: [0x49, 0x44, 0x33] },
  { ext: 'flac', header: [0x66, 0x4c, 0x61, 0x43] },
  { ext: 'ogg', header: [0x4f, 0x67, 0x67, 0x53] },
  { ext: 'm4a', header: [0x66, 0x74, 0x79, 0x70], offset: 4 },
  { ext: 'wav', header: [0x52, 0x49, 0x46, 0x46] },
  { ext: 'aac', header: [0xff, 0xf1] },
  { ext: 'dff', header: [0x46, 0x52, 0x4d, 0x38] },
];

/** 从文件头识别音频格式，识别失败时按 fallback 处理 */
export function sniffAudioExt(data: Uint8Array, fallback = 'mp3'): string {
  for (const { ext, header, offset = 0 } of AUDIO_HEADERS) {
    if (data.length < offset + header.length) continue;
    if (header.every((value, index) => data[offset + index] === value)) return ext;
  }
  return fallback;
}
