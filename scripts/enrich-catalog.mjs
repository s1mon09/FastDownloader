/**
 * 为 catalog.json 批量补充 platformUrls 与 versionSync 配置
 *
 * 运行：node scripts/enrich-catalog.mjs
 */
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// 后端运行时使用的目录数据
const catalogPath = join(__dirname, '..', 'workers', 'src', 'data', 'catalog.json');
// 字段结构参考副本：需与后端数据保持一致，避免两处漂移
const sharedCatalogPath = join(__dirname, '..', 'shared', 'catalog.json');

/**
 * 每个软件的多平台 URL 模板与版本同步配置。
 *
 * 配置按软件分类拆分到 scripts/enrichments/*.mjs，每个模块 default 导出一份
 * `Record<softwareId, config>`；脚本启动时读取该目录下所有 .mjs 合并。
 * 新增软件：往对应分类模块追加一条即可（找不到合适分类就新建一个文件）。
 */
const ENRICHMENTS = {};
{
  const enrichDir = join(__dirname, 'enrichments');
  const files = readdirSync(enrichDir)
    .filter((f) => f.endsWith('.mjs'))
    .sort();
  for (const file of files) {
    const mod = await import(pathToFileURL(join(enrichDir, file)).href);
    const config = mod.default;
    if (!config || typeof config !== 'object') {
      console.error(`✗ enrichments/${file}: 必须 default 导出一个对象`);
      process.exit(1);
    }
    for (const [id, value] of Object.entries(config)) {
      if (id in ENRICHMENTS) {
        console.error(`✗ enrichments/${file}: id「${id}」已在其他模块中定义，重复`);
        process.exit(1);
      }
      ENRICHMENTS[id] = value;
    }
  }
  console.log(`✓ 已加载 ${files.length} 个 enrich 模块，共 ${Object.keys(ENRICHMENTS).length} 条配置`);
}

const PLATFORMS = ['windows', 'macos', 'linux'];

/**
 * 静态校验 ENRICHMENTS 配置，避免脏配置写进 catalog.json。
 *
 * 同步器直到每日 cron 才会真正解析这些配置，一旦写错（repo 少了 owner、
 * 正则写坏、某平台既没有 assetMatch 也没有 platformUrls），错误链接可能
 * 直接落到线上目录。这里在写文件前一次性校验，发现非法立即退出。
 */
function validateEnrichments(catalog) {
  const errors = [];
  const entryById = new Map(catalog.map((e) => [e.id, e]));

  /** 断言正则字符串可编译 */
  const checkRegex = (label, value) => {
    if (value === undefined) return;
    if (typeof value !== 'string' || !value) {
      errors.push(`${label}: 必须是非空字符串`);
      return;
    }
    try {
      new RegExp(value);
    } catch (e) {
      errors.push(`${label}: 正则非法（${e.message}）`);
    }
  };

  for (const [id, config] of Object.entries(ENRICHMENTS)) {
    const entry = entryById.get(id);
    if (!entry) {
      errors.push(`${id}: ENRICHMENTS 中的 id 在 catalog 中不存在`);
      continue;
    }
    const vs = config.versionSync ?? {};
    const { platformUrls } = config;

    if (!config.versionSync) {
      errors.push(`${id}: 缺少 versionSync`);
      continue;
    }

    if (vs.type === 'github-releases') {
      if (typeof vs.repo !== 'string' || !/^[^/\s]+\/[^/\s]+$/.test(vs.repo)) {
        errors.push(`${id}: repo 必须为 OWNER/REPO 形式，实际为「${vs.repo}」`);
      }
    } else if (vs.type === 'github-tags') {
      if (typeof vs.repo !== 'string' || !/^[^/\s]+\/[^/\s]+$/.test(vs.repo)) {
        errors.push(`${id}: repo 必须为 OWNER/REPO 形式，实际为「${vs.repo}」`);
      }
      if (typeof vs.tagRegex !== 'string' || !vs.tagRegex) {
        errors.push(`${id}: github-tags 需要 tagRegex（取第 1 个捕获组为版本号）`);
      } else {
        checkRegex(`${id}.tagRegex`, vs.tagRegex);
      }
    } else if (vs.type === 'json-api') {
      if (typeof vs.url !== 'string' || !/^https:\/\//.test(vs.url)) {
        errors.push(`${id}: json-api 需要合法的 https url`);
      }
      if (typeof vs.jsonPath?.version !== 'string' || !vs.jsonPath.version) {
        errors.push(`${id}: json-api 需要 jsonPath.version`);
      }
      if (vs.pick?.from !== undefined && (typeof vs.pick.from !== 'string' || !vs.pick.from)) {
        errors.push(`${id}: json-api pick.from 必须是非空点分路径`);
      }
    } else if (vs.type === 'text') {
      if (typeof vs.url !== 'string' || !/^https:\/\//.test(vs.url)) {
        errors.push(`${id}: text 需要合法的 https url`);
      }
      if (typeof vs.regex !== 'string' || !vs.regex) {
        errors.push(`${id}: text 需要 regex（取第 1 个捕获组为版本号）`);
      }
      if (vs.highest !== undefined && typeof vs.highest !== 'boolean') {
        errors.push(`${id}: text highest 必须为布尔值`);
      }
    } else if (vs.type !== 'static') {
      errors.push(`${id}: 未知 versionSync.type「${vs.type}」`);
    }

    // 每个「声明支持」的平台都必须有 URL 来源（assetMatch 命中或 platformUrls 模板）
    for (const plat of entry.platforms ?? []) {
      const hasTemplate = Boolean(platformUrls?.[plat]);
      const hasAsset = Boolean(vs.assetMatch?.[plat]);
      if (!hasTemplate && !hasAsset) {
        errors.push(`${id}: 平台 ${plat} 既无 platformUrls 也无 assetMatch，无法生成下载链接`);
      }
    }

    // 所有正则字段的可编译性
    for (const plat of PLATFORMS) {
      checkRegex(`${id}.assetMatch.${plat}`, vs.assetMatch?.[plat]);
      checkRegex(`${id}.checksumMatch.${plat}`, vs.checksumMatch?.[plat]);
      checkRegex(`${id}.checksum.fileMatch.${plat}`, vs.checksum?.fileMatch?.[plat]);
      checkRegex(`${id}.checksumJson.match.${plat}`, vs.checksumJson?.match?.[plat]);
    }
    checkRegex(`${id}.pick.extract`, vs.pick?.extract);
    checkRegex(`${id}.regex`, vs.regex);
    checkRegex(`${id}.releaseDateRegex`, vs.releaseDateRegex);
    if (vs.userAgent !== undefined && (typeof vs.userAgent !== 'string' || !vs.userAgent)) {
      errors.push(`${id}: userAgent 必须是非空字符串`);
    }
    for (const [key, value] of Object.entries(vs.pick?.where ?? {})) {
      // 仅以 ^ 开头的字符串会按正则解析，其余为严格相等
      if (typeof value === 'string' && value.startsWith('^')) {
        checkRegex(`${id}.pick.where.${key}`, value);
      }
    }
  }

  if (errors.length > 0) {
    console.error(`✗ 目录配置校验失败（共 ${errors.length} 处）：`);
    for (const msg of errors) console.error(`  - ${msg}`);
    process.exit(1);
  }
}

function enrichCatalog(filePath) {
  const catalog = JSON.parse(readFileSync(filePath, 'utf-8'));
  // 写文件前先校验配置，避免非法配置进入 catalog.json
  validateEnrichments(catalog);
  let enriched = 0;
  for (const entry of catalog) {
    const config = ENRICHMENTS[entry.id];
    if (config) {
      entry.platformUrls = config.platformUrls;
      entry.versionSync = config.versionSync;
      // 初始校验和（同步器每日会用官方校验和文件刷新；此处只做冷启动兜底）
      //
      // 必须只填缺失：配置里的哈希是写死的历史版本，条目升级后早已失效，
      // 无条件覆盖会把同步器/挖掘脚本刚核对的正确哈希打回旧值。
      if (config.checksums && !entry.checksums) {
        entry.checksums = config.checksums;
        // 向后兼容：sha256 等价于 windows 平台
        entry.sha256 = config.checksums.windows ?? '';
      }
      enriched++;
    }
  }
  writeFileSync(filePath, JSON.stringify(catalog, null, 2) + '\n', 'utf-8');
  console.log(`✓ ${filePath.split(/[\\/]/).pop()} enriched: ${enriched}/${catalog.length}`);
}

/**
 * 将后端数据文件整文件复制到 shared/ 参考副本。
 *
 * shared/ 不参与运行时，只是字段结构的参考，因此直接整文件复制即可保证两边一致。
 * 早期按字段合并的写法会让副本逐渐落后（曾落后后端约两年），故改为强制镜像。
 */
function mirrorToShared(sourcePath, targetPath) {
  copyFileSync(sourcePath, targetPath);
  console.log(`✓ mirrored -> ${targetPath}`);
}

enrichCatalog(catalogPath);
mirrorToShared(catalogPath, sharedCatalogPath);
mirrorToShared(
  join(__dirname, '..', 'workers', 'src', 'data', 'guides.json'),
  join(__dirname, '..', 'shared', 'guides.json'),
);
console.log('Done.');
