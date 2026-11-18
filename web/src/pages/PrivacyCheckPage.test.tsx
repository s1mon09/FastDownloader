import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import PrivacyCheckPage from './PrivacyCheckPage';
import type { PrivacySignal, WebRtcProbeResult } from '../privacyAudit';

const auditMocks = vi.hoisted(() => ({
  collectEnvironmentSignals: vi.fn(),
  runWebRtcExposureCheck: vi.fn(),
}));

vi.mock('../privacyAudit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../privacyAudit')>();
  return {
    ...actual,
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

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('隐私自查页', () => {
  it('初始不自动进行本机扫描或 STUN 网络请求', () => {
    render(<PrivacyCheckPage />);
    expect(auditMocks.collectEnvironmentSignals).not.toHaveBeenCalled();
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
});
