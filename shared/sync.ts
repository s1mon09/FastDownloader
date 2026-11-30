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

export function compareVersions(a: string, b: string): number {
  const pa = a.split('.');
  const pb = b.split('.');
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const sa = pa[i] ?? '';
    const sb = pb[i] ?? '';
    const na = Number(sa);
    const nb = Number(sb);
    if (sa !== '' && sb !== '' && Number.isFinite(na) && Number.isFinite(nb)) {
      if (na !== nb) return na - nb;
    } else if (sa !== sb) {
      return sa < sb ? -1 : 1;
    }
  }
  return 0;
}

export function comparePlainNumericVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function extractVersionFromText(
  text: string,
  regex: string,
  highest: boolean,
  source: string,
): string {
  let re: RegExp;
  try {
    re = new RegExp(regex, highest ? 'gs' : 's');
  } catch (error) {
    throw new Error(`Invalid text regex "${regex}": ${error instanceof Error ? error.message : error}`);
  }
  if (!highest) {
    const matched = re.exec(text);
    const found = matched?.[1] ?? matched?.[0];
    if (!found) throw new Error(`Text regex "${regex}" did not match any version in ${source}`);
    return found;
  }
  const versions: string[] = [];
  for (const match of text.matchAll(re)) {
    const version = match[1] ?? match[0];
    if (version) versions.push(version);
  }
  if (versions.length === 0) {
    throw new Error(`Text regex "${regex}" did not match any version in ${source}`);
  }
  return versions.reduce((best, current) =>
    compareVersions(normalizeVersion(current), normalizeVersion(best)) > 0 ? current : best,
  );
}
