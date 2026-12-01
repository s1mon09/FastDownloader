#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const catalogPath = path.join(root, 'workers/src/data/catalog.json');
const sharedCatalogPath = path.join(root, 'shared/catalog.json');
const allowedPlatforms = new Set(['windows', 'macos', 'linux']);
const allowedArchitectures = new Set(['x64', 'arm64', 'x86', 'universal']);
const allowedPlaceholders = new Set([
  'version',
  'version_v',
  'version_no_v',
  'version_no_v_dot',
  'version_major_minor',
]);
const errors = [];

function error(id, field, message) {
  errors.push(`${id || '<catalog>'}.${field}: ${message}`);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function validateHttpsUrl(value, id, field) {
  if (!isNonEmptyString(value)) {
    error(id, field, 'must be a non-empty URL string');
    return;
  }
  for (const [, placeholder] of value.matchAll(/\{([^{}]+)\}/g)) {
    if (!allowedPlaceholders.has(placeholder)) {
      error(id, field, `unsupported URL placeholder {${placeholder}}`);
    }
  }
  const candidate = value.replace(/\{[^{}]+\}/g, '1.2.3');
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:') error(id, field, 'must use HTTPS');
    if (url.username || url.password) error(id, field, 'must not contain URL credentials');
    if (!url.hostname || url.hostname.includes(' ')) error(id, field, 'must have a valid hostname');
  } catch {
    error(id, field, 'must be a valid absolute URL (templates may use supported placeholders)');
  }
}

function validateRegex(value, id, field) {
  if (!isNonEmptyString(value)) {
    error(id, field, 'must be a non-empty regular expression');
    return;
  }
  try {
    // Keep parity with Worker text-source parsing, which uses dotAll.
    new RegExp(value, 's');
  } catch (cause) {
    error(id, field, `invalid regular expression: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
}

function validateReleaseDate(value, id, field) {
  if (typeof value !== 'string') {
    error(id, field, 'must be an ISO date/time string');
    return;
  }
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) {
    const [year, month, day] = dateOnly.slice(1).map(Number);
    const parsed = new Date(0);
    parsed.setUTCHours(0, 0, 0, 0);
    parsed.setUTCFullYear(year, month - 1, day);
    if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
      error(id, field, 'must be a real calendar date');
    }
    return;
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)
    || !Number.isFinite(Date.parse(value))) {
    error(id, field, 'must be a valid ISO 8601 date or RFC 3339 timestamp');
  }
}

function validateSync(entry) {
  const { id, versionSync: sync } = entry;
  if (sync === undefined) return;
  if (!sync || typeof sync !== 'object' || Array.isArray(sync)) {
    error(id, 'versionSync', 'must be an object');
    return;
  }
  if (!['static', 'github-releases', 'github-tags', 'json-api', 'text', 'html-assets', 'redirect'].includes(sync.type)) {
    error(id, 'versionSync.type', 'must be static, github-releases, github-tags, json-api, text, html-assets, or redirect');
    return;
  }
  if (sync.type === 'static') return;
  if (sync.type === 'github-tags') {
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(sync.repo || '')) {
      error(id, 'versionSync.repo', 'must be an owner/repository pair');
    }
    validateRegex(sync.tagRegex, id, 'versionSync.tagRegex');
    return;
  }
  if (sync.type === 'github-releases') {
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(sync.repo || '')) {
      error(id, 'versionSync.repo', 'must be an owner/repository pair');
    }
    if (sync.assetMatch !== undefined) {
      if (!sync.assetMatch || typeof sync.assetMatch !== 'object' || Array.isArray(sync.assetMatch)) {
        error(id, 'versionSync.assetMatch', 'must be an object of platform regular expressions');
      } else {
        for (const [platform, regex] of Object.entries(sync.assetMatch)) {
          if (!allowedPlatforms.has(platform)) error(id, `versionSync.assetMatch.${platform}`, 'unknown platform');
          validateRegex(regex, id, `versionSync.assetMatch.${platform}`);
        }
      }
    }
    if (sync.versionRegex !== undefined) {
      validateRegex(sync.versionRegex, id, 'versionSync.versionRegex');
    }
  } else {
    validateHttpsUrl(sync.url, id, 'versionSync.url');
    if (sync.type === 'json-api') {
      if (!isNonEmptyString(sync.jsonPath?.version)) error(id, 'versionSync.jsonPath.version', 'is required for json-api');
      if (sync.releaseDatePath !== undefined && !isNonEmptyString(sync.releaseDatePath)) {
        error(id, 'versionSync.releaseDatePath', 'must be a non-empty JSON path');
      }
      if (sync.pick !== undefined && (!sync.pick || typeof sync.pick !== 'object' || Array.isArray(sync.pick))) {
        error(id, 'versionSync.pick', 'must be an object');
      }
      if (sync.pick?.where !== undefined && (!sync.pick.where || typeof sync.pick.where !== 'object' || Array.isArray(sync.pick.where))) {
        error(id, 'versionSync.pick.where', 'must be an object');
      }
      if (sync.versionJoin !== undefined && !isNonEmptyString(sync.versionJoin)) {
        error(id, 'versionSync.versionJoin', 'must be a non-empty string');
      }
      if (sync.platformPick !== undefined) {
        if (!sync.platformPick || typeof sync.platformPick !== 'object' || Array.isArray(sync.platformPick)) {
          error(id, 'versionSync.platformPick', 'must be an object of platform rules');
        } else {
          for (const [platform, rule] of Object.entries(sync.platformPick)) {
            if (!allowedPlatforms.has(platform)) error(id, `versionSync.platformPick.${platform}`, 'unknown platform');
            if (!rule || typeof rule !== 'object' || Array.isArray(rule)) {
              error(id, `versionSync.platformPick.${platform}`, 'must be an object');
              continue;
            }
            if (!rule.where || typeof rule.where !== 'object' || Array.isArray(rule.where)) {
              error(id, `versionSync.platformPick.${platform}.where`, 'must be an object');
            }
            if (!isNonEmptyString(rule.urlPath)) {
              error(id, `versionSync.platformPick.${platform}.urlPath`, 'must be a non-empty JSON path');
            }
          }
        }
      }
    } else if (sync.type === 'redirect') {
      validateHttpsUrl(sync.url, id, 'versionSync.url');
      validateRegex(sync.versionRegex, id, 'versionSync.versionRegex');
    } else if (sync.type === 'html-assets') {
      validateHttpsUrl(sync.url, id, 'versionSync.url');
      validateRegex(sync.versionRegex, id, 'versionSync.versionRegex');
      if (!sync.assets || typeof sync.assets !== 'object' || Array.isArray(sync.assets)
        || Object.keys(sync.assets).length === 0) {
        error(id, 'versionSync.assets', 'must define at least one platform asset rule');
      } else {
        for (const [platform, rule] of Object.entries(sync.assets)) {
          if (!allowedPlatforms.has(platform)) error(id, `versionSync.assets.${platform}`, 'unknown platform');
          if (!rule || typeof rule !== 'object' || Array.isArray(rule)) {
            error(id, `versionSync.assets.${platform}`, 'must be an object');
            continue;
          }
          validateRegex(rule.regex, id, `versionSync.assets.${platform}.regex`);
          if (rule.url !== undefined) validateHttpsUrl(rule.url, id, `versionSync.assets.${platform}.url`);
        }
      }
    } else {
      validateHttpsUrl(sync.url, id, 'versionSync.url');
      validateRegex(sync.regex, id, 'versionSync.regex');
      if (sync.releaseDateRegex !== undefined) validateRegex(sync.releaseDateRegex, id, 'versionSync.releaseDateRegex');
      if (sync.userAgent !== undefined && !isNonEmptyString(sync.userAgent)) {
        error(id, 'versionSync.userAgent', 'must be a non-empty string');
      }
    }
  }
}

let catalog;
try {
  catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
} catch (cause) {
  console.error(`Catalog JSON could not be read: ${cause instanceof Error ? cause.message : String(cause)}`);
  process.exit(1);
}

if (!Array.isArray(catalog) || catalog.length === 0) {
  console.error('Catalog must be a non-empty JSON array.');
  process.exit(1);
}

let sharedCatalog;
try {
  sharedCatalog = JSON.parse(fs.readFileSync(sharedCatalogPath, 'utf8'));
} catch (cause) {
  console.error(`Shared catalog JSON could not be read: ${cause instanceof Error ? cause.message : String(cause)}`);
  process.exit(1);
}

if (!isDeepStrictEqual(sharedCatalog, catalog)) {
  console.error('Catalog copies are inconsistent: workers/src/data/catalog.json must match shared/catalog.json.');
  process.exit(1);
}

const ids = new Set();
for (const [index, entry] of catalog.entries()) {
  const label = entry && typeof entry === 'object' && isNonEmptyString(entry.id) ? entry.id : `entry[${index}]`;
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    error(label, 'entry', 'must be an object');
    continue;
  }
  for (const field of ['id', 'name', 'description', 'category', 'version', 'vendor']) {
    if (!isNonEmptyString(entry[field])) error(label, field, 'must be a non-empty string');
  }
  if (isNonEmptyString(entry.id)) {
    if (ids.has(entry.id)) error(label, 'id', 'must be unique');
    ids.add(entry.id);
  }
  if (!Number.isFinite(entry.size) || entry.size < 0) error(label, 'size', 'must be a finite non-negative byte count');
  validateHttpsUrl(entry.originalUrl, label, 'originalUrl');
  validateHttpsUrl(entry.homepage, label, 'homepage');

  if (!Array.isArray(entry.platforms) || entry.platforms.length === 0) {
    error(label, 'platforms', 'must be a non-empty array');
  } else {
    const seen = new Set();
    for (const platform of entry.platforms) {
      if (!allowedPlatforms.has(platform)) error(label, 'platforms', `unknown platform ${String(platform)}`);
      if (seen.has(platform)) error(label, 'platforms', `duplicate platform ${String(platform)}`);
      seen.add(platform);
    }
  }

  if (entry.platformUrls !== undefined) {
    if (!entry.platformUrls || typeof entry.platformUrls !== 'object' || Array.isArray(entry.platformUrls)) {
      error(label, 'platformUrls', 'must be an object keyed by supported platform');
    } else {
      for (const [platform, url] of Object.entries(entry.platformUrls)) {
        if (!allowedPlatforms.has(platform)) error(label, `platformUrls.${platform}`, 'unknown platform');
        if (Array.isArray(entry.platforms) && !entry.platforms.includes(platform)) {
          error(label, `platformUrls.${platform}`, 'platform is absent from platforms');
        }
        validateHttpsUrl(url, label, `platformUrls.${platform}`);
      }
    }
  }

  if (entry.architectureUrls !== undefined) {
    if (!entry.architectureUrls || typeof entry.architectureUrls !== 'object' || Array.isArray(entry.architectureUrls)) {
      error(label, 'architectureUrls', 'must be an object keyed by platform');
    } else {
      for (const [platform, assets] of Object.entries(entry.architectureUrls)) {
        if (!allowedPlatforms.has(platform)) error(label, `architectureUrls.${platform}`, 'unknown platform');
        if (Array.isArray(entry.platforms) && !entry.platforms.includes(platform)) {
          error(label, `architectureUrls.${platform}`, 'platform is absent from platforms');
        }
        if (!assets || typeof assets !== 'object' || Array.isArray(assets) || Object.keys(assets).length === 0) {
          error(label, `architectureUrls.${platform}`, 'must contain at least one architecture URL');
          continue;
        }
        for (const [architecture, url] of Object.entries(assets)) {
          if (!allowedArchitectures.has(architecture)) error(label, `architectureUrls.${platform}.${architecture}`, 'unknown architecture');
          validateHttpsUrl(url, label, `architectureUrls.${platform}.${architecture}`);
        }
      }
    }
  }

  if (entry.releaseDate !== undefined) validateReleaseDate(entry.releaseDate, label, 'releaseDate');
  validateSync(entry);
}

if (errors.length > 0) {
  console.error(`Catalog validation failed with ${errors.length} issue(s):`);
  for (const item of errors) console.error(`- ${item}`);
  process.exit(1);
}

console.log(`Catalog validation passed: ${catalog.length} unique entries; shared/worker copies match; platform, architecture, URL, version-sync, and date fields are valid.`);
