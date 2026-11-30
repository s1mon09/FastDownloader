/**
 * 音乐解密 Worker
 *
 * 解密大文件时逐字节异或会占用主线程，放到 Worker 里执行，
 * 页面滚动、按钮反馈不受影响；结果通过 transferable 零拷贝回传。
 */

import { decryptMusicBuffer } from './index';

interface DecryptRequest {
  id: number;
  name: string;
  buffer: ArrayBuffer;
}

interface DecryptSuccess {
  id: number;
  ok: true;
  fileName: string;
  mime: string;
  format: string;
  title?: string;
  artist?: string;
  album?: string;
  buffer: ArrayBuffer;
}

interface DecryptFailure {
  id: number;
  ok: false;
  error: string;
}

type DecryptResponse = DecryptSuccess | DecryptFailure;

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<DecryptRequest>) => void) | null;
  postMessage: (message: DecryptResponse, transfer?: Transferable[]) => void;
};

scope.onmessage = async (event: MessageEvent<DecryptRequest>) => {
  const { id, name, buffer } = event.data;
  try {
    const result = await decryptMusicBuffer(name, buffer);
    // 拷贝到独立的 ArrayBuffer，避免把原文件缓冲一并转移
    const copy = result.bytes.slice().buffer;
    scope.postMessage(
      {
        id,
        ok: true,
        fileName: result.fileName,
        mime: result.mime,
        format: result.format,
        title: result.title,
        artist: result.artist,
        album: result.album,
        buffer: copy,
      },
      [copy],
    );
  } catch (error) {
    scope.postMessage({
      id,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
