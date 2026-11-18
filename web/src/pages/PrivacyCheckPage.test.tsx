import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import PrivacyCheckPage from './PrivacyCheckPage';
import { buildPrivacyReport, type PrivacySignal, type WebRtcProbeResult } from '../privacyAudit';

const auditMocks = vi.hoisted(() => ({
  collectAdvancedSignals: vi.fn(),
  collectEnvironmentSignals: vi.fn(),
  runWebRtcExposureCheck: vi.fn(),
}));

vi.mock('../privacyAudit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../privacyAudit')>();
  return {
    ...actual,
    collectAdvancedSignals: auditMocks.collectAdvancedSignals,
    collectEnvironmentSignals: auditMocks.collectEnvironmentSignals,
    runWebRtcExposureCheck: auditMocks.runWebRtcExposureCheck,
  };
});

const testSignals: PrivacySignal[] = [{
  id: 'browser',
  label: '浏览器家族与主版本',
  group: '浏览器标识',
  value: 'Example 1',
  sensitivity: '常见信息',
  explanation: '仅用于测试。',
}];

const testNetwork: WebRtcProbeResult = {
  status: 'complete',
  server: 'stun:stun.l.google.com:19302',
  candidates: [{ address: '203.0.113.8', type: 'srflx', protocol: 'udp' }],
  message: 'ICE 收集完成。',
};

function makeJsonFile(name: string, content: string): File {
  const file = new File([content], name, { type: 'application/json' });
  Object.defineProperty(file, 'text', { value: async () => content });
  return file;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('隐私自查页', () => {
  it('初始不自动进行本机扫描或 STUN 网络请求', () => {
    render(<PrivacyCheckPage />);
    expect(auditMocks.collectEnvironmentSignals).not.toHaveBeenCalled();
    expect(auditMocks.collectAdvancedSignals).not.toHaveBeenCalled();
    expect(auditMocks.runWebRtcExposureCheck).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '开始 WebRTC 网络检测' }).hasAttribute('disabled')).toBe(true);
  });

  it('勾选明确披露后才开始 STUN 检测', async () => {
    auditMocks.runWebRtcExposureCheck.mockResolvedValue(testNetwork);
    render(<PrivacyCheckPage />);

    fireEvent.click(screen.getByLabelText(/允许浏览器连接上述 STUN 服务/));
    fireEvent.click(screen.getByRole('button', { name: '开始 WebRTC 网络检测' }));

    await waitFor(() => expect(auditMocks.runWebRtcExposureCheck).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('203.0.113.8')).toBeTruthy();
  });

  it('说明普通环境检测与站内失效反馈标识的边界', () => {
    render(<PrivacyCheckPage />);
    expect(screen.getByText(/不会向 FastDownloader API 发送检测字段/)).toBeTruthy();
    expect(screen.getByText(/只有在用户主动点击“反馈失效”时/)).toBeTruthy();
    expect(screen.getByText(/fd:device:v1/)).toBeTruthy();
  });

  it('扫描结果展示本地信号，不会触发可选 STUN 检测', async () => {
    auditMocks.collectEnvironmentSignals.mockResolvedValue(testSignals);
    render(<PrivacyCheckPage />);

    fireEvent.click(screen.getByRole('button', { name: '开始本机检测' }));
    expect(await screen.findByText('Example 1')).toBeTruthy();
    expect(auditMocks.collectEnvironmentSignals).toHaveBeenCalledTimes(1);
    expect(auditMocks.runWebRtcExposureCheck).not.toHaveBeenCalled();
  });

  it('高级扫描默认关闭，需单独同意并点击才运行', async () => {
    auditMocks.collectEnvironmentSignals.mockResolvedValue(testSignals);
    auditMocks.collectAdvancedSignals.mockResolvedValue([{
      id: 'web_audio_hash',
      label: 'Web Audio 离线渲染摘要',
      group: '高级渲染特征',
      value: 'local-test-hash',
      sensitivity: '可组合识别特征',
      explanation: '测试摘要只在本机生成。',
    }]);
    render(<PrivacyCheckPage />);

    const advancedButton = screen.getByRole('button', { name: '运行高级本地检测' });
    expect(advancedButton.hasAttribute('disabled')).toBe(true);
    expect(auditMocks.collectAdvancedSignals).not.toHaveBeenCalled();
    const advancedConsent = screen.getByLabelText(/我了解高级检测可能显示设备型号/);
    expect(advancedConsent.hasAttribute('disabled')).toBe(true);
    fireEvent.click(advancedConsent);
    expect(advancedButton.hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '开始本机检测' }));
    expect(await screen.findByText('Example 1')).toBeTruthy();
    await waitFor(() => expect(advancedConsent.hasAttribute('disabled')).toBe(false));
    fireEvent.click(advancedConsent);
    await waitFor(() => expect(advancedButton.hasAttribute('disabled')).toBe(false));
    fireEvent.click(advancedButton);

    expect(await screen.findByText('local-test-hash')).toBeTruthy();
    expect(auditMocks.collectAdvancedSignals).toHaveBeenCalledTimes(1);
  });

  it('逐一比较多份旧报告并显示一致与变化字段', async () => {
    auditMocks.collectEnvironmentSignals.mockResolvedValue(testSignals);
    const changedSignals = [{ ...testSignals[0], value: 'Example 2' }];
    const firstFile = makeJsonFile(
      'same-device.json',
      JSON.stringify(buildPrivacyReport(testSignals, '2026-11-18T00:00:00.000Z')),
    );
    const secondFile = makeJsonFile(
      'different-device.json',
      JSON.stringify(buildPrivacyReport(changedSignals, '2026-11-17T00:00:00.000Z')),
    );
    render(<PrivacyCheckPage />);

    fireEvent.change(screen.getByLabelText('选择此前导出的隐私检测报告'), {
      target: { files: [firstFile, secondFile] },
    });
    expect(await screen.findByText('已在本机载入 2 份报告；文件未上传。')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '开始本机检测' }));

    expect(await screen.findByText('1 / 1 个共同字段完全相同')).toBeTruthy();
    expect(screen.getByText('一致：浏览器家族与版本')).toBeTruthy();
    expect(screen.getByText('0 / 1 个共同字段完全相同')).toBeTruthy();
    expect(screen.getByText('浏览器家族与版本：两次检测不同')).toBeTruthy();
    expect(auditMocks.collectEnvironmentSignals).toHaveBeenCalledTimes(1);
    expect(auditMocks.runWebRtcExposureCheck).not.toHaveBeenCalled();
  });
});
