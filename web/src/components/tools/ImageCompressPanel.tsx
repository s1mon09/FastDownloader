import { useEffect, useRef, useState } from 'react';
import { downloadBlob, fileBaseName, formatBytes } from '../../tools/file';

type Format = 'image/jpeg' | 'image/webp' | 'image/png';

const FORMATS: Array<{ id: Format; label: string; ext: string }> = [
  { id: 'image/jpeg', label: 'JPEG', ext: 'jpg' },
  { id: 'image/webp', label: 'WebP', ext: 'webp' },
  { id: 'image/png', label: 'PNG', ext: 'png' },
];

const WIDTHS = [
  { value: 0, label: '保持原尺寸' },
  { value: 3840, label: '最大 3840px' },
  { value: 2560, label: '最大 2560px' },
  { value: 1920, label: '最大 1920px' },
  { value: 1280, label: '最大 1280px' },
  { value: 800, label: '最大 800px' },
];

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片加载失败，请确认文件格式'));
    image.src = url;
  });
}

interface Result {
  blob: Blob;
  url: string;
  width: number;
  height: number;
  name: string;
}

/** 图片本地压缩与格式转换（canvas，不上传） */
export default function ImageCompressPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [format, setFormat] = useState<Format>('image/webp');
  const [quality, setQuality] = useState(0.82);
  const [maxWidth, setMaxWidth] = useState(1920);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const resultUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    };
  }, []);

  const clearResult = () => {
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    setResult(null);
  };

  const run = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    clearResult();
    const sourceUrl = URL.createObjectURL(file);
    try {
      const image = await loadImage(sourceUrl);
      const scale = maxWidth > 0 ? Math.min(1, maxWidth / image.naturalWidth) : 1;
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('当前浏览器无法使用 canvas 压缩');
      if (format === 'image/jpeg') {
        // JPEG 不支持透明，先铺白底避免透明区域变黑
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, width, height);
      }
      context.drawImage(image, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, format, quality);
      });
      if (!blob) throw new Error('图片编码失败，请尝试其他格式');
      const url = URL.createObjectURL(blob);
      resultUrlRef.current = url;
      const { base } = fileBaseName(file.name);
      const ext = FORMATS.find((item) => item.id === format)?.ext ?? 'bin';
      setResult({ blob, url, width, height, name: `${base}.${ext}` });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      URL.revokeObjectURL(sourceUrl);
      setBusy(false);
    }
  };

  const saved = result && file ? 1 - result.blob.size / file.size : 0;

  return (
    <div className="tool-panel">
      <label className="tool-label" htmlFor="image-file">选择图片</label>
      <input
        id="image-file"
        className="tool-input"
        type="file"
        accept="image/*"
        disabled={busy}
        onChange={(event) => {
          setFile(event.target.files?.[0] ?? null);
          clearResult();
          setError(null);
        }}
      />
      {file && <p className="tool-note">{file.name} · {formatBytes(file.size)}</p>}

      <div className="tool-inline-fields">
        <label className="tool-inline-label">
          输出格式
          <select className="tool-input tool-input-inline" value={format} onChange={(event) => setFormat(event.target.value as Format)}>
            {FORMATS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="tool-inline-label">
          尺寸
          <select className="tool-input tool-input-inline" value={maxWidth} onChange={(event) => setMaxWidth(Number(event.target.value))}>
            {WIDTHS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
      </div>

      <label className="tool-label" htmlFor="image-quality">
        质量：{Math.round(quality * 100)}%（PNG 会忽略此选项）
      </label>
      <input
        id="image-quality"
        className="tool-range"
        type="range"
        min={40}
        max={100}
        value={Math.round(quality * 100)}
        onChange={(event) => setQuality(Number(event.target.value) / 100)}
      />

      <div className="tool-actions">
        <button type="button" className="btn btn-primary" onClick={run} disabled={busy || !file}>
          {busy ? '压缩中…' : '压缩并预览'}
        </button>
        {result && (
          <button type="button" className="btn" onClick={() => downloadBlob(result.blob, result.name)}>
            下载 {result.name}
          </button>
        )}
      </div>

      {error && <p className="tool-error" role="alert">{error}</p>}

      {result && file && (
        <>
          <p className="tool-note">
            {result.width}×{result.height} · {formatBytes(result.blob.size)}
            {saved > 0 ? ` · 比原图小 ${Math.round(saved * 100)}%` : ' · 体积未减少，可降低质量或换 WebP'}
          </p>
          <div className="tool-image-preview">
            <img src={result.url} alt="压缩预览" />
          </div>
        </>
      )}

      <p className="tool-note">
        使用浏览器 canvas 在本地压缩，图片不会上传。GIF 只会保留第一帧；需要透明背景请选择 PNG 或 WebP。
      </p>
    </div>
  );
}
