import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const repoRoot = resolve(import.meta.dirname, '..');
const assetsDir = resolve(repoRoot, 'dist', 'assets');
const maxJsChunkBytes = Number(process.env.MAX_JS_CHUNK_BYTES || 500_000);
const maxEntryJsBytes = Number(process.env.MAX_ENTRY_JS_BYTES || 475_000);
const maxEntryJsGzipBytes = Number(process.env.MAX_ENTRY_JS_GZIP_BYTES || 145_000);
const optionalChunkBudgets = [
  {
    fragment: 'heic-to-',
    label: 'HEIC decoder',
    maxRawBytes: Number(process.env.MAX_HEIC_DECODER_BYTES || 3_100_000),
    maxGzipBytes: Number(process.env.MAX_HEIC_DECODER_GZIP_BYTES || 780_000),
  },
];

const chunks = readdirSync(assetsDir)
  .filter((name) => name.endsWith('.js'))
  .map((name) => {
    const content = readFileSync(resolve(assetsDir, name));
    return {
      name,
      rawBytes: content.byteLength,
      gzipBytes: gzipSync(content).byteLength,
    };
  })
  .sort((left, right) => right.rawBytes - left.rawBytes);

const formatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const formatKb = (bytes) => `${formatter.format(bytes / 1000)} kB`;

console.log('JavaScript chunk budget:');
for (const chunk of chunks.slice(0, 12)) {
  console.log(`- ${chunk.name}: ${formatKb(chunk.rawBytes)} raw / ${formatKb(chunk.gzipBytes)} gzip`);
}

const optionalBudgetFor = (chunk) => optionalChunkBudgets.find((budget) => chunk.name.includes(budget.fragment));
const oversized = chunks.filter((chunk) => !optionalBudgetFor(chunk) && chunk.rawBytes > maxJsChunkBytes);
const oversizedOptional = chunks
  .map((chunk) => ({ chunk, budget: optionalBudgetFor(chunk) }))
  .filter(({ chunk, budget }) => (
    budget && (chunk.rawBytes > budget.maxRawBytes || chunk.gzipBytes > budget.maxGzipBytes)
  ));
const indexHtml = readFileSync(resolve(repoRoot, 'dist', 'index.html'), 'utf8');
const entryName = indexHtml.match(/<script[^>]+src=["'][^"']*\/([^/"']+\.js)["']/)?.[1];
const entryChunk = chunks.find((chunk) => chunk.name === entryName);
const modulePreloadNames = [...indexHtml.matchAll(/<link[^>]+rel=["']modulepreload["'][^>]+href=["'][^"']*\/([^/"']+\.js)["']/g)]
  .map((match) => match[1]);
const forbiddenEagerFeatureFragments = [
  'three-',
  'react-three-vendor',
  'ShotblockWorkspace',
  'GenerationStudio',
  'KnowledgeBasePanel',
  'ImageEditWorkspace',
  'heic-to-',
];
const eagerFeatureChunks = modulePreloadNames.filter((name) => (
  forbiddenEagerFeatureFragments.some((fragment) => name.includes(fragment))
));
const failures = [];

if (oversized.length) {
  failures.push(`${oversized.length} JavaScript chunk(s) exceed the ${formatKb(maxJsChunkBytes)} budget:`);
  for (const chunk of oversized) {
    failures.push(`- ${chunk.name}: ${formatKb(chunk.rawBytes)}`);
  }
}

for (const { chunk, budget } of oversizedOptional) {
  failures.push(
    `${budget.label} chunk ${chunk.name} exceeds its optional-feature budget: ` +
    `${formatKb(chunk.rawBytes)} raw / ${formatKb(chunk.gzipBytes)} gzip ` +
    `(limits ${formatKb(budget.maxRawBytes)} raw / ${formatKb(budget.maxGzipBytes)} gzip).`,
  );
}

if (!entryChunk) {
  failures.push('Unable to resolve the production entry chunk from dist/index.html.');
} else if (entryChunk.rawBytes > maxEntryJsBytes || entryChunk.gzipBytes > maxEntryJsGzipBytes) {
  failures.push(
    `Entry chunk ${entryChunk.name} exceeds its budget: ` +
    `${formatKb(entryChunk.rawBytes)} raw / ${formatKb(entryChunk.gzipBytes)} gzip ` +
    `(limits ${formatKb(maxEntryJsBytes)} raw / ${formatKb(maxEntryJsGzipBytes)} gzip).`,
  );
}

if (eagerFeatureChunks.length) {
  failures.push(`Optional feature chunks must not be module-preloaded: ${eagerFeatureChunks.join(', ')}`);
}

console.log(`Entry chunk: ${entryChunk ? `${entryChunk.name}, ${formatKb(entryChunk.rawBytes)} raw / ${formatKb(entryChunk.gzipBytes)} gzip` : 'unresolved'}`);
console.log(`Initial module preloads: ${modulePreloadNames.length}`);

if (failures.length) {
  console.error(`\nBundle budget failures:\n${failures.join('\n')}`);
  process.exit(1);
}

console.log(`\nAll JavaScript chunks are within their configured budgets.`);
