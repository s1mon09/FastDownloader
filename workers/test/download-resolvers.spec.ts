import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearDownloadResolverCache,
  isTechPowerUpFileHost,
  resolveTechPowerUpGpuZ,
} from '../src/downloadResolvers';

/** 下载页片段：标准版与易混淆的 ASUS ROG 变体，两者之间有校验和区块 */
const PAGE_HTML = `
<ul class="files">
  <li class="file clearfix expanded">
    <div class="filesize">12.4 MB</div>
    <h4 class="title">Standard Version</h4>
    <div class="filename" title="File Name">GPU-Z.2.72.0.exe</div>
    <div class="hashes">
      <div class="hash-entry"><div class="hash-name">MD5:</div><div class="hash-value">BD9E8C0C5B5DDB6E69C053F02C749A42</div></div>
      <div class="hash-entry"><div class="hash-name">SHA1:</div><div class="hash-value">01783C692D9C2D5FEFDFAB0019F1E6BB6F289B98</div></div>
      <div class="hash-entry"><div class="hash-name">SHA256:</div><div class="hash-value">3B15545F3EDF7F2C714A32C7EE2BEDD9823FEE7D23A20E15F2E29CD2FEE25323</div></div>
    </div>
    <form action="/download/techpowerup-gpu-z/" method="POST" class="download-version-form">
      <input type="hidden" name="id" value="3319" />
      <input type="submit" class="button startbutton" value="Download" />
    </form>
  </li>
  <li class="file clearfix compact">
    <h4 class="title">ASUS ROG Themed</h4>
    <div class="filename" title="File Name">GPU-Z_ASUS_ROG_2.72.0.exe</div>
    <form action="/download/techpowerup-gpu-z/" method="POST" class="download-version-form">
      <input type="hidden" name="id" value="3320" />
    </form>
  </li>
</ul>
`;

const SERVER_HTML = `
<form action="/download/techpowerup-gpu-z/" method="POST">
  <input type="hidden" name="id" value="3319" />
  <button type="submit" name="server_id" value="15"></button>
  <button type="submit" name="server_id" value="24"></button>
</form>
`;

const FILE_URL = 'https://us6-dl.techpowerup.com/files/TOKEN/1795986509/GPU-Z.2.72.0.exe';

/** 按请求阶段返回固定响应；callBodies 记录 POST 表单，便于断言两步流程 */
function mockFetch(location: string | null = FILE_URL) {
  const callBodies: string[] = [];
  const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      callBodies.push(String(init.body ?? ''));
      if (String(init.body).includes('server_id')) {
        // 只有 24 号镜像可用，验证会跳过无 Location 的服务器继续尝试
        const hasFile = String(init.body).includes('server_id=24') && Boolean(location);
        return new Response(null, {
          status: hasFile ? 302 : 200,
          headers: hasFile ? { Location: location as string } : {},
        });
      }
      return new Response(SERVER_HTML, { status: 200 });
    }
    return new Response(PAGE_HTML, { status: 200 });
  });
  return { fetchImpl: fetchImpl as unknown as typeof fetch, callBodies };
}

describe('GPU-Z 一次性直链解析', () => {
  afterEach(() => clearDownloadResolverCache());

  it('按版本找到表单并换取签名直链', async () => {
    const { fetchImpl, callBodies } = mockFetch();
    const url = await resolveTechPowerUpGpuZ('2.72.0', { fetchImpl, now: () => 1000 });
    expect(url).toBe(FILE_URL);
    // 第一步只提交 id，第二步带上可用的 server_id
    expect(callBodies).toEqual(['id=3319', 'id=3319&server_id=15', 'id=3319&server_id=24']);
  });

  it('缓存命中后不再发起请求', async () => {
    const { fetchImpl } = mockFetch();
    await resolveTechPowerUpGpuZ('2.72.0', { fetchImpl, now: () => 1000 });
    const callsAfterFirst = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls.length;
    await resolveTechPowerUpGpuZ('2.72.0', { fetchImpl, now: () => 1000 + 60_000 });
    expect((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callsAfterFirst);
  });

  it('下载页没有该版本时返回 null，不回退到其他版本', async () => {
    const { fetchImpl } = mockFetch();
    await expect(resolveTechPowerUpGpuZ('9.9.9', { fetchImpl })).resolves.toBeNull();
  });

  it('非 TechPowerUp 文件主机的跳转被拒绝', async () => {
    const { fetchImpl } = mockFetch('https://evil.example/files/TOKEN/1/GPU-Z.2.72.0.exe');
    await expect(resolveTechPowerUpGpuZ('2.72.0', { fetchImpl })).resolves.toBeNull();
  });

  it('识别签名文件主机', () => {
    expect(isTechPowerUpFileHost('us6-dl.techpowerup.com')).toBe(true);
    expect(isTechPowerUpFileHost('evil-techpowerup.com')).toBe(false);
    expect(isTechPowerUpFileHost('www.techpowerup.com')).toBe(false);
  });
});
