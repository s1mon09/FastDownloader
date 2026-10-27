import { describe, expect, it } from 'vitest';
import {
  resolveVersionedArchitectureUrl,
  resolveVersionedPlatformUrl,
} from '../../shared/constants';
import { supportsVersionedDownload } from './mirrors';
import type { SoftwareEntry } from './types';

/**
 * 回归测试：同步快照里的 platformUrls 可能暂时落后于目录版本号
 * （例如版本已升到 3.15.1，链接仍指向 3.15.0）。
 * 历史版本重建应优先使用同步器留存的原始模板，而不是要求成品链接里
 * 必须包含当前版本号，否则版本下拉会被误判为「不可用」而消失。
 */

const staleEntry = {
  version: '3.15.1',
  originalUrl: 'https://www.python.org/ftp/python/3.15.0/python-3.15.0-amd64.exe',
  platformUrls: {
    windows: 'https://www.python.org/ftp/python/3.15.0/python-3.15.0-amd64.exe',
  },
  urlTemplates: {
    windows: 'https://www.python.org/ftp/python/{version}/python-{version}-amd64.exe',
  },
};

describe('历史版本 URL 重建', () => {
  it('链接陈旧时仍能按模板重建历史版本', () => {
    expect(resolveVersionedPlatformUrl(staleEntry, 'windows', '3.14.9')).toBe(
      'https://www.python.org/ftp/python/3.14.9/python-3.14.9-amd64.exe',
    );
    expect(resolveVersionedPlatformUrl(staleEntry, 'windows', '')).toBe(
      'https://www.python.org/ftp/python/3.15.1/python-3.15.1-amd64.exe',
    );
  });

  it('没有原始模板时保持原有安全判断（无法重建返回 null）', () => {
    const noTemplate = { ...staleEntry, urlTemplates: undefined };
    expect(resolveVersionedPlatformUrl(noTemplate, 'windows', '3.14.9')).toBeNull();
  });

  it('架构模板优先于平台模板，避免拼出错误架构包', () => {
    const withArch = {
      ...staleEntry,
      architectureUrls: {
        windows: { arm64: 'https://dl.example/{version}/tool-arm64.zip' },
      },
    };
    expect(resolveVersionedArchitectureUrl(withArch, 'windows', 'arm64', '3.14.9')).toBe(
      'https://dl.example/3.14.9/tool-arm64.zip',
    );
  });

  it('陈旧链接不再让历史版本入口被隐藏', () => {
    const software = {
      ...staleEntry,
      id: 'python-3.14.6',
      name: 'Python',
      description: '',
      category: 'language',
      mirrorUrl: '',
      size: 0,
      sha256: '',
      platforms: ['windows'],
      vendor: 'PSF',
      homepage: 'https://www.python.org/',
    } as unknown as SoftwareEntry;
    expect(supportsVersionedDownload(software, 'windows', '3.15.0')).toBe(true);
  });
});

/**
 * GitHub Release 资产（OpenJDK 等）没有版本占位符模板，且链接里的版本
 * 与目录版本可能不同步、版本在路径/文件名里有多种编码形式。
 * 重建时应按 URL 内自带的版本替换，保留 tag 前缀与资产命名规则。
 */
describe('GitHub 资产历史版本重建', () => {
  const jdk21 = {
    version: '21.0.13+9',
    originalUrl:
      'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.12.1%2B1/OpenJDK21U-jdk_x64_windows_hotspot_21.0.12.1_1.zip',
    platformUrls: {
      windows:
        'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.12.1%2B1/OpenJDK21U-jdk_x64_windows_hotspot_21.0.12.1_1.zip',
    },
  };

  it('JDK 21：同时替换 tag 编码与文件名下划线版本', () => {
    expect(resolveVersionedPlatformUrl(jdk21, 'windows', '21.0.9+7')).toBe(
      'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.9%2B7/OpenJDK21U-jdk_x64_windows_hotspot_21.0.9_7.zip',
    );
  });

  it('JDK 8：保留 jdk 前缀并处理去连字符的文件名', () => {
    const jdk8 = {
      version: '8u504-b01',
      originalUrl:
        'https://github.com/adoptium/temurin8-binaries/releases/download/jdk8u504-b01/OpenJDK8U-jdk_x64_windows_hotspot_8u504b01.zip',
      platformUrls: {
        windows:
          'https://github.com/adoptium/temurin8-binaries/releases/download/jdk8u504-b01/OpenJDK8U-jdk_x64_windows_hotspot_8u504b01.zip',
      },
    };
    expect(resolveVersionedPlatformUrl(jdk8, 'windows', '8u502-b03')).toBe(
      'https://github.com/adoptium/temurin8-binaries/releases/download/jdk8u502-b03/OpenJDK8U-jdk_x64_windows_hotspot_8u502b03.zip',
    );
  });

  it('非 GitHub 资产且链接不含版本时仍返回 null', () => {
    const staticUrl = {
      version: '1.0.0',
      originalUrl: 'https://example.com/latest/tool.exe',
      platformUrls: { windows: 'https://example.com/latest/tool.exe' },
    };
    expect(resolveVersionedPlatformUrl(staticUrl, 'windows', '0.9.0')).toBeNull();
  });
});
