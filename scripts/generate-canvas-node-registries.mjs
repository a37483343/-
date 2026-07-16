import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(resolve(repoRoot, 'src/canvas/nodes/nodePluginManifest.json'), 'utf8'));
const write = process.argv.includes('--write');
const check = process.argv.includes('--check');

if (write === check) {
  throw new Error('Use exactly one of --write or --check.');
}

function moduleImportPath(path, prefix) {
  if (!path.startsWith(prefix) || path.includes('..')) {
    throw new Error(`Invalid generated registry module path: ${path}`);
  }
  return `./${path.slice(prefix.length).replace(/\.[cm]?[jt]sx?$/, '')}`;
}

function groupedImports(entries, moduleKey, exportKey, prefix) {
  const groups = new Map();
  for (const entry of entries) {
    const path = moduleImportPath(entry[moduleKey], prefix);
    const exports = groups.get(path) ?? [];
    if (!exports.includes(entry[exportKey])) exports.push(entry[exportKey]);
    groups.set(path, exports);
  }
  return [...groups.entries()]
    .map(([path, exports]) => `import { ${exports.join(', ')} } from '${path}';`)
    .join('\n');
}

function generatedHeader() {
  return '// Generated from nodePluginManifest.json by scripts/generate-canvas-node-registries.mjs.\n// Do not edit by hand.\n';
}

function runtimeRegistrySource() {
  const entries = manifest.nodes;
  const imports = groupedImports(entries, 'runtimeModule', 'runtimeExport', 'src/canvas/nodes/');
  const registrations = entries
    .map((entry) => `  [${entry.runtimeExport}.type]: ${entry.runtimeExport},`)
    .join('\n');
  return `${generatedHeader()}import type { CanvasNodeType } from '../../types';\n${imports}\nimport type { CanvasNodeModule } from './types';\n\nexport const generatedCanvasNodeModules = {\n${registrations}\n} satisfies Record<CanvasNodeType, CanvasNodeModule>;\n`;
}

function viewRegistrySource() {
  const entries = manifest.nodes.filter((entry) => entry.viewStatus === 'registered');
  const imports = groupedImports(
    entries,
    'viewModule',
    'viewExport',
    'src/components/canvas/nodes/views/',
  );
  const registrations = entries
    .map((entry) => `  [${entry.viewExport}.type]: ${entry.viewExport},`)
    .join('\n');
  return `${generatedHeader()}import type { CanvasNodeType } from '../../../../types';\n${imports}\nimport type { CanvasNodeViewModule } from './types';\n\nexport const generatedCanvasNodeViews = {\n${registrations}\n} satisfies Partial<Record<CanvasNodeType, CanvasNodeViewModule>>;\n`;
}

const outputs = [
  ['src/canvas/nodes/generatedRuntimeRegistry.ts', runtimeRegistrySource()],
  ['src/components/canvas/nodes/views/generatedViewRegistry.ts', viewRegistrySource()],
];

let stale = false;
for (const [path, expected] of outputs) {
  const absolutePath = resolve(repoRoot, path);
  if (write) {
    writeFileSync(absolutePath, expected, 'utf8');
    console.log(`Generated ${path}`);
    continue;
  }
  const actual = existsSync(absolutePath) ? readFileSync(absolutePath, 'utf8').replaceAll('\r\n', '\n') : '';
  if (actual !== expected) {
    stale = true;
    console.error(`${path} is stale. Run npm run generate:node-plugins.`);
  }
}

if (stale) process.exit(1);
if (check) console.log('Generated node registries are current.');
