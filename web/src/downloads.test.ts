import { beforeEach, describe, expect, it } from 'vitest';
import { clearDownloadHistory, getDownloadedVersion, recordDownload } from './downloads';

function record(version: string, id = 'vscode-1.127.0', name = 'Visual Studio Code') {
  recordDownload({ id, name, category: 'editor', version, platform: 'macos', source: '本平台镜像' });
}

describe('getDownloadedVersion', () => {
  beforeEach(() => {
    clearDownloadHistory();
  });

  it('returns the version recorded for the same id', () => {
    record('1.127.0');
    expect(getDownloadedVersion('vscode-1.127.0')).toBe('1.127.0');
  });

  it('falls back to the software name when the catalog id changed with a new release', () => {
    record('1.127.0');
    expect(getDownloadedVersion('vscode-1.150.0', 'Visual Studio Code')).toBe('1.127.0');
  });

  it('does not borrow another software history entry', () => {
    record('1.127.0');
    expect(getDownloadedVersion('7zip-26.02', '7-Zip')).toBeNull();
  });
});
