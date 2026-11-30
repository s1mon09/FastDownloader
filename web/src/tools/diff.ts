/**
 * 在线工具：按行文本对比（LCS）
 *
 * 使用最长公共子序列找出增删行；为控制内存，单个文本最多 1200 行。
 */

export type DiffType = 'same' | 'add' | 'del';

export interface DiffLine {
  type: DiffType;
  text: string;
}

export interface DiffStats {
  added: number;
  removed: number;
  unchanged: number;
}

export const DIFF_MAX_LINES = 1200;

export function diffLines(left: string, right: string): DiffLine[] {
  const a = left.split(/\r?\n/);
  const b = right.split(/\r?\n/);
  if (a.length > DIFF_MAX_LINES || b.length > DIFF_MAX_LINES) {
    throw new Error(`单个文本最多 ${DIFF_MAX_LINES} 行，请先精简后再对比`);
  }

  const n = a.length;
  const m = b.length;
  const width = m + 1;
  const dp = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * width + j] =
        a[i] === b[j]
          ? dp[(i + 1) * width + j + 1] + 1
          : Math.max(dp[(i + 1) * width + j], dp[i * width + j + 1]);
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      result.push({ type: 'same', text: a[i] });
      i++;
      j++;
    } else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) {
      result.push({ type: 'del', text: a[i] });
      i++;
    } else {
      result.push({ type: 'add', text: b[j] });
      j++;
    }
  }
  while (i < n) {
    result.push({ type: 'del', text: a[i++] });
  }
  while (j < m) {
    result.push({ type: 'add', text: b[j++] });
  }
  return result;
}

export function diffStats(lines: DiffLine[]): DiffStats {
  return lines.reduce<DiffStats>(
    (stats, line) => {
      if (line.type === 'add') stats.added++;
      else if (line.type === 'del') stats.removed++;
      else stats.unchanged++;
      return stats;
    },
    { added: 0, removed: 0, unchanged: 0 },
  );
}
