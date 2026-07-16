import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const repoRoot = resolve(import.meta.dirname, '..');
const assetsDir = resolve(repoRoot, 'dist', 'assets');
const maxJsChunkBytes = Number(process.env.MAX_JS_CHUNK_BYTES || 500_000);
const maxEntryJsBytes = Number(process.env.MAX_ENTRY_JS_BYTES || 475_000);
const maxEntryJsGzipBytes = Number(process.env.MAX_ENTRY_JS_GZIP_BYTES || 145_000);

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

const oversized = chunks.filter((chunk) => chunk.rawBytes > maxJsChunkBytes);
const indexHtml = readFileSync(resolve(repoRoot, 'dist', 'index.html'), 'utf8');
const entryName = indexHtml.match(/<script[^>]+src=["'][^"']*\/([^/"']+\.js)["']/)?.[1];
const entryChunk = chunks.find((chunk) => chunk.name === entryName);
const modulePreloadNames = [...indexHtml.matchAll(/<link[^>]+rel=["']modulepreload["'][^>]+href=["'][^"']*\/([^/"']+\.js)["']/g)]
  .map((match) => match[1]);
const forbiddenEagerFeatureFragments = [
  'three-',
  'react-three-vendor',
  'scene3d-workspace',
  'ShotblockWorkspace',
  'GenerationStudio',
  'KnowledgeBasePanel',
  'ImageEditWorkspace',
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

console.log(`\nAll JavaScript chunks are within the ${formatKb(maxJsChunkBytes)} budget.`);
