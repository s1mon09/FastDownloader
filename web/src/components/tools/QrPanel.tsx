import { useRef, useState } from 'react';
import CopyButton from '../CopyButton';
import { downloadBlob } from '../../tools/file';

/** 二维码生成与图片识别（生成与识别库均按需动态加载） */
export default function QrPanel() {
  const generateCanvasRef = useRef<HTMLCanvasElement>(null);
  const decodeCanvasRef = useRef<HTMLCanvasElement>(null);
  const [text, setText] = useState('');
  const [size, setSize] = useState(280);
  const [generated, setGenerated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [decoded, setDecoded] = useState('');
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const generate = async () => {
    if (!text.trim() || !generateCanvasRef.current) return;
    setBusy(true);
    setError(null);
    try {
      const { toCanvas } = await import('qrcode');
      await toCanvas(generateCanvasRef.current, text, {
        width: size,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#172033', light: '#ffffff' },
      });
      setGenerated(true);
    } catch (err) {
      setGenerated(false);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const download = () => {
    const canvas = generateCanvasRef.current;
    if (!canvas || !generated) return;
    canvas.toBlob((blob) => {
      if (blob) downloadBlob(blob, 'qrcode.png');
    }, 'image/png');
  };

  const decodeFile = async (file: File) => {
    setDecodeError(null);
    setDecoded('');
    const canvas = decodeCanvasRef.current;
    if (!canvas) return;
    setBusy(true);
    const url = URL.createObjectURL(file);
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('图片加载失败'));
        img.src = url;
      });
      const maxSide = 1600;
      const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('当前浏览器无法读取图片像素');
      context.drawImage(image, 0, 0, width, height);
      const imageData = context.getImageData(0, 0, width, height);
      const { default: jsQR } = await import('jsqr');
      const code = jsQR(imageData.data, width, height, { inversionAttempts: 'attemptBoth' });
      if (!code?.data) throw new Error('没有在图片中识别到二维码');
      setDecoded(code.data);
    } catch (err) {
      setDecodeError(err instanceof Error ? err.message : String(err));
    } finally {
      URL.revokeObjectURL(url);
      setBusy(false);
    }
  };

  return (
    <div className="tool-panel">
      <section className="tool-subsection">
        <h3>生成二维码</h3>
        <label className="tool-label" htmlFor="qr-text">文本 / 链接</label>
        <textarea
          id="qr-text"
          className="tool-textarea"
          rows={4}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="输入网址或任意文本…"
        />
        <label className="tool-label" htmlFor="qr-size">尺寸：{size}px</label>
        <input
          id="qr-size"
          className="tool-range"
          type="range"
          min={160}
          max={480}
          step={20}
          value={size}
          onChange={(event) => setSize(Number(event.target.value))}
        />
        <div className="tool-actions">
          <button type="button" className="btn btn-primary" onClick={generate} disabled={busy || !text.trim()}>
            {busy ? '处理中…' : '生成二维码'}
          </button>
          <button type="button" className="btn" onClick={download} disabled={!generated}>
            下载 PNG
          </button>
        </div>
        {error && <p className="tool-error" role="alert">{error}</p>}
        <div className="tool-qr-canvas">
          <canvas ref={generateCanvasRef} aria-label="生成的二维码" />
        </div>
      </section>

      <section className="tool-subsection">
        <h3>识别图片二维码</h3>
        <label className="tool-label" htmlFor="qr-file">选择二维码图片</label>
        <input
          id="qr-file"
          className="tool-input"
          type="file"
          accept="image/*"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void decodeFile(file);
          }}
        />
        {decodeError && <p className="tool-error" role="alert">{decodeError}</p>}
        <canvas ref={decodeCanvasRef} className="tool-qr-preview" aria-label="二维码图片预览" />
        {decoded && (
          <>
            <div className="tool-result-head">
              <span>识别结果</span>
              <CopyButton text={decoded} />
            </div>
            <textarea className="tool-textarea" rows={3} value={decoded} readOnly />
          </>
        )}
      </section>

      <p className="tool-note">二维码生成与识别都在本地浏览器完成，图片不会上传。</p>
    </div>
  );
}
