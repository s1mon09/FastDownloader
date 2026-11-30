import { useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { MUSIC_ACCEPT, formatBytes, readFileBuffer } from '../../tools/file';
import { isSupportedMusicFileName } from '../../tools/music/formats';

interface QueueItem {
  id: number;
  file: File;
  status: 'pending' | 'working' | 'done' | 'error';
  message?: string;
  outputName?: string;
  url?: string;
}

interface WorkerSuccess {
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

interface WorkerFailure {
  id: number;
  ok: false;
  error: string;
}

type WorkerResponse = WorkerSuccess | WorkerFailure;

interface PendingTask {
  resolve: (value: WorkerSuccess) => void;
  reject: (error: Error) => void;
}

/** NCM / QMC 音乐解密：Worker 中执行，避免大文件异或运算卡住页面 */
export default function MusicUnlockPanel() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef(new Map<number, PendingTask>());
  const nextIdRef = useRef(1);
  const urlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
      for (const task of pendingRef.current.values()) {
        task.reject(new Error('页面已关闭，解密已取消'));
      }
      pendingRef.current.clear();
      for (const url of urlsRef.current) URL.revokeObjectURL(url);
      urlsRef.current = [];
    };
  }, []);

  const getWorker = (): Worker => {
    if (!workerRef.current) {
      const worker = new Worker(new URL('../../tools/music/decrypt.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const data = event.data;
        const task = pendingRef.current.get(data.id);
        if (!task) return;
        pendingRef.current.delete(data.id);
        if (data.ok) task.resolve(data);
        else task.reject(new Error(data.error));
      };
      worker.onerror = (event) => {
        const message = event.message || '解密线程异常';
        for (const task of pendingRef.current.values()) task.reject(new Error(message));
        pendingRef.current.clear();
      };
      workerRef.current = worker;
    }
    return workerRef.current;
  };

  const decryptInWorker = (name: string, buffer: ArrayBuffer): Promise<WorkerSuccess> => {
    const worker = getWorker();
    const id = nextIdRef.current++;
    return new Promise<WorkerSuccess>((resolve, reject) => {
      pendingRef.current.set(id, { resolve, reject });
      worker.postMessage({ id, name, buffer }, [buffer]);
    });
  };

  const patchItem = (id: number, patch: Partial<QueueItem>) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const addFiles = (files: FileList | File[]) => {
    const incoming = Array.from(files).filter((file) => isSupportedMusicFileName(file.name));
    const rejected = Array.from(files).length - incoming.length;
    setNotice(rejected > 0 ? `已忽略 ${rejected} 个不支持的文件（仅支持 NCM / QMC）` : null);
    if (incoming.length === 0) return;
    setItems((current) => [
      ...current,
      ...incoming.map((file) => ({ id: nextIdRef.current++, file, status: 'pending' as const })),
    ]);
  };

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    if (event.dataTransfer.files.length > 0) addFiles(event.dataTransfer.files);
  };

  const start = async () => {
    if (running) return;
    const targets = items.filter((item) => item.status === 'pending' || item.status === 'error');
    if (targets.length === 0) return;
    setRunning(true);
    setNotice(null);
    for (const item of targets) {
      patchItem(item.id, { status: 'working', message: undefined });
      try {
        const buffer = await readFileBuffer(item.file);
        const result = await decryptInWorker(item.file.name, buffer);
        const blob = new Blob([result.buffer], { type: result.mime });
        const url = URL.createObjectURL(blob);
        urlsRef.current.push(url);
        const detail = [result.artist, result.album].filter(Boolean).join(' · ');
        patchItem(item.id, {
          status: 'done',
          url,
          outputName: result.fileName,
          message: detail || `输出 ${result.format.toUpperCase()}`,
        });
      } catch (err) {
        patchItem(item.id, {
          status: 'error',
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
    setRunning(false);
  };

  const clearAll = () => {
    if (running) return;
    for (const url of urlsRef.current) URL.revokeObjectURL(url);
    urlsRef.current = [];
    setItems([]);
    setNotice(null);
  };

  const pendingCount = items.filter((item) => item.status === 'pending' || item.status === 'error').length;

  return (
    <div className="tool-panel">
      <label
        className="tool-drop"
        onDragOver={(event) => event.preventDefault()}
        onDrop={onDrop}
      >
        <input
          type="file"
          multiple
          accept={MUSIC_ACCEPT}
          disabled={running}
          onChange={(event) => {
            if (event.target.files) addFiles(event.target.files);
            event.target.value = '';
          }}
        />
        <strong>选择或拖入加密音乐文件</strong>
        <span>支持 NCM、QMC（qmc0 / qmc3 / qmcflac / qmcogg / mflac / mgg 等）</span>
      </label>

      {notice && <p className="tool-note" role="status">{notice}</p>}

      {items.length > 0 && (
        <ul className="tool-file-list">
          {items.map((item) => (
            <li key={item.id} data-status={item.status}>
              <div className="tool-file-main">
                <strong>{item.file.name}</strong>
                <span>{formatBytes(item.file.size)}</span>
              </div>
              <div className="tool-file-side">
                {item.status === 'pending' && <span className="tool-state">待解锁</span>}
                {item.status === 'working' && <span className="tool-state working">解锁中…</span>}
                {item.status === 'error' && <span className="tool-state error" title={item.message}>{item.message}</span>}
                {item.status === 'done' && item.url && (
                  <a className="btn btn-primary" href={item.url} download={item.outputName}>
                    下载
                  </a>
                )}
              </div>
              {item.status === 'done' && item.message && <span className="tool-file-meta">{item.message}</span>}
            </li>
          ))}
        </ul>
      )}

      <div className="tool-actions">
        <button type="button" className="btn btn-primary" onClick={start} disabled={running || pendingCount === 0}>
          {running ? '正在解锁…' : `开始解锁${pendingCount > 0 ? `（${pendingCount}）` : ''}`}
        </button>
        <button type="button" className="btn" onClick={clearAll} disabled={running || items.length === 0}>
          清空列表
        </button>
      </div>

      <p className="tool-note">
        解密在本地浏览器完成，文件不会上传。请仅处理你自己合法获取的音乐文件；
        版权归原作者及平台所有，解密结果请勿用于传播或商业用途。
      </p>
    </div>
  );
}
