import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const repoRoot = resolve(import.meta.dirname, '..');
const assetsDir = resolve(repoRoot, 'dist', 'assets');
const maxJsChunkBytes = Number(process.env.MAX_JS_CHUNK_BYTES || 500_000);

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
if (oversized.length) {
  console.error(`\n${oversized.length} JavaScript chunk(s) exceed the ${formatKb(maxJsChunkBytes)} budget:`);
  for (const chunk of oversized) {
    console.error(`- ${chunk.name}: ${formatKb(chunk.rawBytes)}`);
  }
  process.exit(1);
}

console.log(`\nAll JavaScript chunks are within the ${formatKb(maxJsChunkBytes)} budget.`);
