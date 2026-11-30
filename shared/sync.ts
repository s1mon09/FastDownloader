export interface JsonVersionOptions {
  extract?: string;
  versionJoin?: string;
}

export function normalizeVersion(raw: string): string {
  return raw
    .trim()
    .replace(/^[A-Za-z]+[-_](?=v?\d)/, '')
    .replace(/^v(?=\d)/i, '');
}

export function getByPath(obj: unknown, path: string): unknown {
  if (!path) return undefined;
  let cur: unknown = obj;
  for (const key of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = /^\d+$/.test(key) && Array.isArray(cur)
      ? cur[Number(key)]
      : (cur as Record<string, unknown>)[key];
  }
  return cur;
}

export function findArrayItem(data: unknown, where: Record<string, unknown>): unknown {
  if (!Array.isArray(data)) return undefined;
  const conditions = Object.entries(where);
  return data.find((item) => conditions.every(([key, expected]) => {
    if (item == null || typeof item !== 'object') return false;
    const actual = (item as Record<string, unknown>)[key];
    if (typeof expected === 'string' && expected.startsWith('^')) {
      return typeof actual === 'string' && new RegExp(expected).test(actual);
    }
    return actual === expected;
  }));
}

export function extractJsonVersion(
  root: unknown,
  versionPath: string,
  options: JsonVersionOptions = {},
): string | undefined {
  let version = getByPath(root, versionPath);
  if (Array.isArray(version)) version = version.join(options.versionJoin ?? '.');
  if (typeof version === 'string' && options.extract) {
    const matched = new RegExp(options.extract).exec(version);
    if (!matched) {
      throw new Error(`Version "${version}" did not match extract "${options.extract}"`);
    }
    version = matched[1] ?? matched[0];
  }
  return typeof version === 'string' ? version : undefined;
}
