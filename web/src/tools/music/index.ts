/**
 * 音乐加密文件解密的统一入口
 *
 * 根据文件头与扩展名自动识别 NCM / QMC，解密结果包含可直接下载的音频字节。
 * 该模块同时被 Web Worker 与单元测试引用，避免把算法散落在 UI 组件里。
 */

import { fileBaseName, sanitizeFileName } from '../file';
import { AUDIO_MIME, QMC_HANDLERS, detectMusicFormat, sniffAudioExt } from './formats';
import { decryptNcm } from './ncm';
import { QmcDecoder } from './qmc';

export { detectMusicFormat, isSupportedMusicFileName, NCM_MAGIC } from './formats';
export type { MusicFormat } from './formats';

export interface MusicDecryptResult {
  /** 解密后的文件名（含正确扩展名） */
  fileName: string;
  /** 解密后的音频数据 */
  bytes: Uint8Array;
  /** MIME 类型 */
  mime: string;
  /** 实际音频格式 */
  format: string;
  title?: string;
  artist?: string;
  album?: string;
}

function buildFileName(
  originalName: string,
  format: string,
  title?: string,
  artist?: string,
): string {
  const { base } = fileBaseName(originalName);
  const composed = title ? `${artist ? `${artist} - ` : ''}${title}` : base;
  return `${sanitizeFileName(composed, 'music')}.${format}`;
}

export async function decryptMusicBuffer(
  fileName: string,
  buffer: ArrayBuffer,
): Promise<MusicDecryptResult> {
  const head = new Uint8Array(buffer, 0, Math.min(8, buffer.byteLength));
  const kind = detectMusicFormat(fileName, head);
  if (kind === 'ncm') {
    const { audio, metadata } = decryptNcm(buffer);
    const format = metadata.format || sniffAudioExt(audio);
    return {
      fileName: buildFileName(fileName, format, metadata.title, metadata.artist),
      bytes: audio,
      mime: AUDIO_MIME[format] ?? 'application/octet-stream',
      format,
      title: metadata.title,
      artist: metadata.artist,
      album: metadata.album,
    };
  }
  if (kind === 'qmc') {
    const { ext } = fileBaseName(fileName);
    const expected = QMC_HANDLERS[ext];
    const decoder = new QmcDecoder(new Uint8Array(buffer));
    const audio = decoder.decrypt();
    const format = sniffAudioExt(audio, expected);
    return {
      fileName: buildFileName(fileName, format),
      bytes: audio,
      mime: AUDIO_MIME[format] ?? 'application/octet-stream',
      format,
    };
  }
  const { ext } = fileBaseName(fileName);
  throw new Error(`暂不支持 .${ext || '未知'} 格式，请选择 NCM 或 QMC 加密音乐文件`);
}
