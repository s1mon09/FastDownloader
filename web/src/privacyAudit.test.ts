import { describe, expect, it, vi } from 'vitest';
import {
  buildPrivacyReport,
  collectAdvancedSignals,
  collectPermissionSignals,
  compareSignalMaps,
  parsePrivacyReport,
  type PrivacySignal,
  type WebRtcProbeResult,
} from './privacyAudit';

const signals: PrivacySignal[] = [
  {
    id: 'browser',
    label: '浏览器',
    group: '浏览器标识',
    value: 'Example 1',
    sensitivity: '常见信息',
    explanation: '测试',
  },
  {
    id: 'canvas_hash',
    label: 'Canvas',
    group: '渲染特征',
    value: 'abc123',
    sensitivity: '可组合识别特征',
    explanation: '测试',
  },
];

const network: WebRtcProbeResult = {
  status: 'complete',
  server: 'stun:stun.example.test:3478',
  candidates: [{ address: '203.0.113.8', type: 'srflx', protocol: 'udp' }],
  message: '完成',
};

describe('本地隐私报告', () => {
  it('只查询权限状态，不读取定位坐标或打开媒体设备', async () => {
    const query = async ({ name }: PermissionDescriptor) => ({
      state: name === 'geolocation' ? 'granted' : name === 'notifications' ? 'denied' : 'prompt',
    }) as PermissionStatus;
    const getCurrentPosition = vi.fn();
    const getUserMedia = vi.fn();
    const scope = {
      navigator: {
        permissions: { query },
        geolocation: { getCurrentPosition },
        mediaDevices: { getUserMedia },
      },
    } as unknown as Window;

    const permissions = await collectPermissionSignals(scope);
    const values = Object.fromEntries(permissions.map(({ id, value }) => [id, value]));
    expect(values.geolocation_permission).toBe('已允许');
    expect(values.camera_permission).toBe('尚未决定');
    expect(values.microphone_permission).toBe('尚未决定');
    expect(values.notifications_permission).toBe('已拒绝');
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('权限 API 不支持或拒绝查询时以明确状态降级', async () => {
    const unsupported = await collectPermissionSignals({ navigator: {} } as unknown as Window);
    expect(unsupported.every(({ value }) => value === 'Permissions API 不支持')).toBe(true);

    const deniedQuery = await collectPermissionSignals({
      navigator: { permissions: { query: async () => { throw new Error('unsupported descriptor'); } } },
    } as unknown as Window);
    expect(deniedQuery.every(({ value }) => value === '浏览器未提供或无法读取')).toBe(true);
  });

  it('高级检测只请求 UA-CH 字段，不调用麦克风；未支持的音频接口会降级', async () => {
    const getHighEntropyValues = async (requested: string[]) => {
      expect(requested).toContain('model');
      return { architecture: 'x86', bitness: '64', model: 'Example device' };
    };
    Object.defineProperty(navigator, 'userAgentData', {
      configurable: true,
      value: { getHighEntropyValues },
    });

    const advanced = await collectAdvancedSignals(window);
    const values = Object.fromEntries(advanced.map(({ id, value }) => [id, value]));
    expect(values.ua_ch_architecture).toBe('x86');
    expect(values.ua_ch_model).toBe('Example device');
    expect(values.web_audio_hash).toContain('浏览器未提供');
    expect(navigator.mediaDevices?.getUserMedia).toBeUndefined();

    delete (navigator as Navigator & { userAgentData?: unknown }).userAgentData;
  });

  it('默认导出不包含 WebRTC 候选地址，并可在本机验证导入', () => {
    const report = buildPrivacyReport(signals, '2026-11-19T00:00:00.000Z', network);
    expect(report.network).toBeUndefined();
    const imported = parsePrivacyReport(JSON.stringify(report));
    expect(imported.signals.browser).toBe('Example 1');
    expect(imported.network).toBeUndefined();
  });

  it('只有用户显式要求时才将网络地址放入报告', () => {
    const report = buildPrivacyReport(signals, '2026-11-19T00:00:00.000Z', network, true);
    expect(parsePrivacyReport(JSON.stringify(report)).network?.candidates[0].address).toBe('203.0.113.8');
  });

  it('拒绝其他应用、未知字段、过长字段或非 JSON 文件', () => {
    expect(() => parsePrivacyReport('not json')).toThrow(/JSON/);
    expect(() => parsePrivacyReport(JSON.stringify({ ...buildPrivacyReport(signals), format: 'other' }))).toThrow(/不是 FastDownloader/);
    expect(() => parsePrivacyReport(JSON.stringify({ ...buildPrivacyReport(signals), signals: { unknown: 'x' } }))).toThrow(/未知/);
    expect(() => parsePrivacyReport('x'.repeat(70 * 1024))).toThrow(/64 KiB/);
  });

  it('不会把本站失效反馈标记读取的原始标识写入报告', () => {
    const report = buildPrivacyReport(signals);
    expect(JSON.stringify(report)).not.toContain('fd:device:v1');
    expect(JSON.stringify(report)).not.toContain('raw-device-id');
  });

  it('比较字段完全相同、变化与缺失情况，不推断身份', () => {
    expect(compareSignalMaps(
      { browser: 'Example 2', canvas_hash: 'abc123', timezone: 'Asia/Shanghai' },
      { browser: 'Example 1', canvas_hash: 'abc123', color_depth: '24 bit' },
    )).toEqual({
      compared: 2,
      matched: 1,
      changed: ['browser'],
      onlyCurrent: ['timezone'],
      onlyPrevious: ['color_depth'],
    });
  });
});
