import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, 'src', 'system-announcements', 'releases.json');
const packagePath = path.join(root, 'package.json');
const verifyScript = path.join(root, 'scripts', 'verify-system-announcements.mjs');
const allowedKinds = new Set(['feature', 'major', 'optimization', 'fix']);

function usage() {
  console.log([
    '用法：',
    '  npm run announcement:add -- --kind feature --area 画布 --title "标题" --summary "摘要" --tags "标签一,标签二"',
    '',
    '可选参数：',
    '  --version <版本>             默认读取 package.json version',
    '  --date <YYYY-MM-DD>          新发布批次日期，默认今天',
    '  --id <唯一 ID>               默认根据版本和内容生成',
    '  --time <HH:mm>               本条更新登记时间',
    '  --important                  标记为重点更新',
    '  --release-title <标题>       创建新发布批次时使用',
    '  --release-summary <摘要>     创建新发布批次时使用',
  ].join('\n'));
}

function parseArgs(values) {
  const parsed = {};
  for (let index = 0; index < values.length; index += 1) {
    const current = values[index];
    if (!current.startsWith('--')) {
      throw new Error(`无法识别参数：${current}`);
    }
    const equalsIndex = current.indexOf('=');
    const key = current.slice(2, equalsIndex >= 0 ? equalsIndex : undefined);
    if (key === 'important' || key === 'help') {
      parsed[key] = true;
      continue;
    }
    const value = equalsIndex >= 0 ? current.slice(equalsIndex + 1) : values[++index];
    if (!value || value.startsWith('--')) {
      throw new Error(`参数 --${key} 缺少值。`);
    }
    parsed[key] = value;
  }
  return parsed;
}

function localDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).slice(0, 7);
}

let options;
try {
  options = parseArgs(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  usage();
  process.exit(1);
}

if (options.help) {
  usage();
  process.exit(0);
}

for (const required of ['kind', 'area', 'title', 'summary', 'tags']) {
  if (!options[required]?.trim()) {
    console.error(`缺少必填参数 --${required}。`);
    usage();
    process.exit(1);
  }
}
if (!allowedKinds.has(options.kind)) {
  console.error('--kind 必须是 feature、major、optimization 或 fix。');
  process.exit(1);
}

const packageJson = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
const originalManifestText = fs.readFileSync(manifestPath, 'utf8');
const manifest = JSON.parse(originalManifestText);
const releaseId = options.version ?? packageJson.version;
const publishedAt = options.date ?? localDate();
let release = manifest.releases.find((candidate) => candidate.releaseId === releaseId);

if (!release) {
  release = {
    releaseId,
    publishedAt,
    title: options['release-title'] ?? `AI 牛肉丸画布 ${releaseId} 更新`,
    summary: options['release-summary'] ?? '本版本包含新的画布功能、问题修复与体验优化。',
    updates: [],
  };
  manifest.releases.unshift(release);
} else {
  release.publishedAt = publishedAt;
}

const id = options.id ?? `${releaseId}-${options.kind}-${hashString(`${options.area}:${options.title}:${options.summary}`)}`;
if (manifest.releases.some((candidate) => candidate.updates.some((update) => update.id === id))) {
  console.error(`公告更新 ID 已存在：${id}`);
  process.exit(1);
}

const update = {
  id,
  kind: options.kind,
  area: options.area.trim(),
  title: options.title.trim(),
  summary: options.summary.trim(),
  tags: Array.from(new Set(options.tags.split(',').map((tag) => tag.trim()).filter(Boolean))),
};
if (options.time) {
  update.publishedTime = options.time;
}
if (options.important) {
  update.important = true;
}

if (update.important) {
  release.updates.unshift(update);
} else {
  release.updates.push(update);
}

fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
const verification = spawnSync(process.execPath, [verifyScript], {
  cwd: root,
  stdio: 'inherit',
  windowsHide: true,
});
if (verification.status !== 0) {
  fs.writeFileSync(manifestPath, originalManifestText, 'utf8');
  console.error('公告登记未通过校验，已恢复原公告清单。');
  process.exit(verification.status ?? 1);
}

console.log(`已登记公告：${releaseId} / ${id}`);
