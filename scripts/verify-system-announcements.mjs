import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, 'src', 'system-announcements', 'releases.json');
const packagePath = path.join(root, 'package.json');
const allowedKinds = new Set(['feature', 'major', 'optimization', 'fix']);
const errors = [];

function readJson(targetPath, label) {
  try {
    return JSON.parse(fs.readFileSync(targetPath, 'utf8'));
  } catch (error) {
    errors.push(`${label} 无法读取：${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validateTags(tags, location) {
  if (!Array.isArray(tags) || tags.length === 0) {
    errors.push(`${location}.tags 必须至少包含一个标签。`);
    return;
  }
  const normalized = tags.map((tag) => typeof tag === 'string' ? tag.trim() : '');
  if (normalized.some((tag) => !tag)) {
    errors.push(`${location}.tags 只能包含非空字符串。`);
  }
  if (new Set(normalized).size !== normalized.length) {
    errors.push(`${location}.tags 包含重复标签。`);
  }
}

const packageJson = readJson(packagePath, 'package.json');
const manifest = readJson(manifestPath, '公告清单');

if (manifest) {
  if (manifest.schemaVersion !== 1) {
    errors.push('公告清单 schemaVersion 必须为 1。');
  }
  if (!Array.isArray(manifest.releases) || manifest.releases.length === 0) {
    errors.push('公告清单必须至少包含一个发布批次。');
  } else {
    const releaseIds = new Set();
    const updateIds = new Set();
    let previousDate = '';

    manifest.releases.forEach((release, releaseIndex) => {
      const location = `releases[${releaseIndex}]`;
      if (!release || typeof release !== 'object') {
        errors.push(`${location} 必须是对象。`);
        return;
      }
      if (!isNonEmptyString(release.releaseId)) {
        errors.push(`${location}.releaseId 不能为空。`);
      } else if (releaseIds.has(release.releaseId)) {
        errors.push(`发布版本 ${release.releaseId} 重复。`);
      } else {
        releaseIds.add(release.releaseId);
      }
      if (!isIsoDate(release.publishedAt)) {
        errors.push(`${location}.publishedAt 必须是有效的 YYYY-MM-DD 日期。`);
      }
      if (previousDate && release.publishedAt > previousDate) {
        errors.push(`${location} 的日期晚于前一个批次；发布批次必须按日期倒序排列。`);
      }
      previousDate = release.publishedAt;
      if (!isNonEmptyString(release.title)) {
        errors.push(`${location}.title 不能为空。`);
      }
      if (!isNonEmptyString(release.summary)) {
        errors.push(`${location}.summary 不能为空。`);
      }
      if (!Array.isArray(release.updates) || release.updates.length === 0) {
        errors.push(`${location}.updates 必须至少包含一项更新。`);
        return;
      }

      release.updates.forEach((update, updateIndex) => {
        const updateLocation = `${location}.updates[${updateIndex}]`;
        if (!update || typeof update !== 'object') {
          errors.push(`${updateLocation} 必须是对象。`);
          return;
        }
        if (!isNonEmptyString(update.id)) {
          errors.push(`${updateLocation}.id 不能为空。`);
        } else if (updateIds.has(update.id)) {
          errors.push(`公告更新 ID ${update.id} 重复。`);
        } else {
          updateIds.add(update.id);
        }
        if (!allowedKinds.has(update.kind)) {
          errors.push(`${updateLocation}.kind 必须是 feature、major、optimization 或 fix。`);
        }
        for (const field of ['area', 'title', 'summary']) {
          if (!isNonEmptyString(update[field])) {
            errors.push(`${updateLocation}.${field} 不能为空。`);
          }
        }
        if (update.important !== undefined && typeof update.important !== 'boolean') {
          errors.push(`${updateLocation}.important 必须是布尔值。`);
        }
        if (update.publishedTime !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(update.publishedTime)) {
          errors.push(`${updateLocation}.publishedTime 必须是 HH:mm 格式。`);
        }
        validateTags(update.tags, updateLocation);
      });
    });

    const latestRelease = manifest.releases[0];
    if (packageJson && latestRelease?.releaseId !== packageJson.version) {
      errors.push(`最新公告版本 ${latestRelease?.releaseId ?? '缺失'} 必须与 package.json 版本 ${packageJson.version} 一致。`);
    }
  }
}

if (errors.length > 0) {
  console.error('公告发布校验失败：');
  errors.forEach((error) => console.error(`- ${error}`));
  process.exit(1);
}

console.log(`公告发布校验通过：${manifest.releases[0].releaseId}，共 ${manifest.releases[0].updates.length} 项更新。`);
