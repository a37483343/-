import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = 'src/canvas/nodes/nodePluginManifest.json';
const expectedVersion = 'canvas-node-plugins-v2';
const allowedFamilies = new Set(['agent', 'generator', 'image', 'media', 'meta', 'result', 'system', 'text', 'tool']);
const allowedViewStatuses = new Set(['registered', 'card-fallback']);
const allowedExecutions = new Set(['none', 'planned-placeholder', 'provider-backed', 'ui-inline']);
const allowedExecutorKeys = new Set([
  'agent',
  'generator',
  'material',
  'meta-instruction',
  'smart-layer',
  'video',
]);
const expectedCapabilityKeys = [
  'graphExecutor',
  'providerBacked',
  'inlineAction',
  'planned',
  'passive',
  'registeredView',
  'cardFallbackView',
];

function repoPath(path) {
  return resolve(repoRoot, path);
}

function readRepo(path) {
  return readFileSync(repoPath(path), 'utf8');
}

function unique(values) {
  return [...new Set(values)];
}

function sorted(values) {
  return [...values].sort((a, b) => a.localeCompare(b));
}

function setDifference(left, right) {
  return sorted([...left].filter((value) => !right.has(value)));
}

function parseCanvasNodeTypes() {
  const source = readRepo('src/types.ts');
  const match = source.match(/export type CanvasNodeType =([\s\S]*?);/);
  if (!match) {
    throw new Error('Could not find CanvasNodeType in src/types.ts.');
  }
  return unique([...match[1].matchAll(/'([^']+)'/g)].map((item) => item[1]));
}

function requireSourceIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`${label} is missing ${expected}.`);
  }
}

function assertEntryShape(entry) {
  if (!entry || typeof entry !== 'object') {
    throw new Error('Node plugin manifest contains a non-object entry.');
  }
  for (const key of ['type', 'family', 'runtimeModule', 'runtimeExport', 'viewStatus', 'execution']) {
    if (typeof entry[key] !== 'string' || !entry[key].trim()) {
      throw new Error(`Node plugin manifest entry is missing string field ${key}: ${JSON.stringify(entry)}`);
    }
  }
  if (!allowedFamilies.has(entry.family)) {
    throw new Error(`${entry.type} has invalid family ${entry.family}.`);
  }
  if (!allowedViewStatuses.has(entry.viewStatus)) {
    throw new Error(`${entry.type} has invalid viewStatus ${entry.viewStatus}.`);
  }
  if (!allowedExecutions.has(entry.execution)) {
    throw new Error(`${entry.type} has invalid execution ${entry.execution}.`);
  }
  if (!entry.runtimeModule.startsWith('src/canvas/nodes/') || entry.runtimeModule.includes('..')) {
    throw new Error(`${entry.type} has invalid runtimeModule ${entry.runtimeModule}.`);
  }
  if (entry.viewStatus === 'registered') {
    if (typeof entry.viewModule !== 'string' || typeof entry.viewExport !== 'string') {
      throw new Error(`${entry.type} is registered but does not declare viewModule and viewExport.`);
    }
    if (!entry.viewModule.startsWith('src/components/canvas/nodes/views/') || entry.viewModule.includes('..')) {
      throw new Error(`${entry.type} has invalid viewModule ${entry.viewModule}.`);
    }
  }
  if (entry.viewStatus === 'card-fallback' && (entry.viewModule || entry.viewExport)) {
    throw new Error(`${entry.type} uses card-fallback but still declares a registered view module.`);
  }
  if (!entry.capabilities || typeof entry.capabilities !== 'object') {
    throw new Error(`${entry.type} is missing capabilities.`);
  }
  for (const key of expectedCapabilityKeys) {
    if (typeof entry.capabilities[key] !== 'boolean') {
      throw new Error(`${entry.type} capability ${key} must be boolean.`);
    }
  }
  if (entry.capabilities.registeredView !== (entry.viewStatus === 'registered')) {
    throw new Error(`${entry.type} registeredView capability does not match viewStatus.`);
  }
  if (entry.capabilities.cardFallbackView !== (entry.viewStatus === 'card-fallback')) {
    throw new Error(`${entry.type} cardFallbackView capability does not match viewStatus.`);
  }
  if (entry.viewStatus === 'card-fallback') {
    if (!entry.viewFallback?.owner || !entry.viewFallback?.reason) {
      throw new Error(`${entry.type} card-fallback entry must document owner and reason.`);
    }
  }
  if (entry.execution === 'provider-backed' && !entry.capabilities.providerBacked) {
    throw new Error(`${entry.type} provider-backed execution must set providerBacked capability.`);
  }
  if (entry.execution === 'planned-placeholder' && !entry.capabilities.planned) {
    throw new Error(`${entry.type} planned-placeholder execution must set planned capability.`);
  }
  if (entry.execution === 'ui-inline' && !entry.capabilities.inlineAction) {
    throw new Error(`${entry.type} ui-inline execution must set inlineAction capability.`);
  }
  if (entry.capabilities.graphExecutor && !allowedExecutorKeys.has(entry.executorKey)) {
    throw new Error(`${entry.type} graph executor must declare a valid executorKey.`);
  }
  if (!entry.capabilities.graphExecutor && entry.executorKey !== undefined) {
    throw new Error(`${entry.type} declares executorKey without graphExecutor capability.`);
  }
}

function verifyRuntimeEntry(entry, generatedRuntimeRegistrySource, nodeDefinitionRegistrySource) {
  if (!existsSync(repoPath(entry.runtimeModule))) {
    throw new Error(`${entry.type} runtime module does not exist: ${entry.runtimeModule}`);
  }
  const runtimeSource = readRepo(entry.runtimeModule);
  requireSourceIncludes(runtimeSource, `export const ${entry.runtimeExport}`, `${entry.type} runtime module`);
  requireSourceIncludes(runtimeSource, `family: '${entry.family}'`, `${entry.type} runtime family`);
  if (entry.type === 'ecommerce-poster') {
    requireSourceIncludes(runtimeSource, 'ECOMMERCE_POSTER_NODE_TYPE', `${entry.type} runtime type`);
  } else {
    requireSourceIncludes(runtimeSource, `type: '${entry.type}'`, `${entry.type} runtime type`);
  }
  requireSourceIncludes(generatedRuntimeRegistrySource, `[${entry.runtimeExport}.type]: ${entry.runtimeExport}`, `${entry.type} generated runtime registry`);
  requireSourceIncludes(nodeDefinitionRegistrySource, 'getCanvasNodeModules', `${entry.type} node definition registry`);
}

function verifyViewEntry(entry, generatedViewRegistrySource) {
  if (entry.viewStatus !== 'registered') {
    return;
  }
  if (!existsSync(repoPath(entry.viewModule))) {
    throw new Error(`${entry.type} view module does not exist: ${entry.viewModule}`);
  }
  const viewSource = readRepo(entry.viewModule);
  requireSourceIncludes(viewSource, `export const ${entry.viewExport}`, `${entry.type} view module`);
  requireSourceIncludes(viewSource, `type: '${entry.type}'`, `${entry.type} view type`);
  requireSourceIncludes(generatedViewRegistrySource, `[${entry.viewExport}.type]: ${entry.viewExport}`, `${entry.type} generated view registry`);
}

function verifyPluginFacadeSources() {
  const pluginRegistrySource = readRepo('src/canvas/nodes/pluginRegistry.ts');
  const nodeIndexSource = readRepo('src/canvas/nodes/index.ts');
  const viewFacadeSource = readRepo('src/components/canvas/nodes/views/pluginViewRegistry.ts');
  const viewIndexSource = readRepo('src/components/canvas/nodes/views/index.ts');
  const canvasNodeCardSource = [
    readRepo('src/components/canvas/CanvasNodeCard.tsx'),
    readRepo('src/components/canvas/nodes/CanvasNodeCardShell.tsx'),
  ].join('\n');
  const smokeScenarioSource = readRepo('scripts/canvas-smoke/canvasSmokeScenarios.mjs');

  for (const expected of [
    'getCanvasNodePlugin',
    'getCanvasNodePlugins',
    'getCanvasNodePluginEntry',
    'getCanvasNodeFallbackPluginEntries',
    'getCanvasNodeExecutablePluginEntries',
    'getCanvasNodePluginSummary',
  ]) {
    requireSourceIncludes(pluginRegistrySource, `function ${expected}`, 'node plugin registry facade');
    requireSourceIncludes(nodeIndexSource, expected, 'node plugin public exports');
  }

  requireSourceIncludes(pluginRegistrySource, 'generatedRuntimeRegistry', 'node plugin registry facade');

  requireSourceIncludes(viewFacadeSource, 'getCanvasNodePluginView', 'node view plugin facade');
  if (viewFacadeSource.includes('canvas/nodes/pluginRegistry')) {
    throw new Error('Node view plugin facade must not import the runtime plugin registry.');
  }
  requireSourceIncludes(viewFacadeSource, 'canvas/nodes/pluginManifest', 'node view plugin facade');
  requireSourceIncludes(viewIndexSource, 'getCanvasNodePluginView', 'node view public exports');
  requireSourceIncludes(canvasNodeCardSource, 'data-canvas-node-plugin-version', 'node card plugin metadata');
  requireSourceIncludes(canvasNodeCardSource, 'data-canvas-node-view-status', 'node card plugin metadata');
  requireSourceIncludes(canvasNodeCardSource, 'data-canvas-node-execution', 'node card plugin metadata');
  requireSourceIncludes(smokeScenarioSource, 'pluginVersionCount', 'canvas smoke plugin metadata checks');

  return pluginRegistrySource;
}

function run() {
  const manifest = JSON.parse(readRepo(manifestPath));
  if (manifest.version !== expectedVersion) {
    throw new Error(`Unexpected node plugin manifest version: ${manifest.version}`);
  }
  if (!Array.isArray(manifest.nodes) || !manifest.nodes.length) {
    throw new Error('Node plugin manifest has no nodes.');
  }

  const canvasNodeTypes = parseCanvasNodeTypes();
  const manifestTypes = manifest.nodes.map((entry) => entry.type);
  const duplicateTypes = manifestTypes.filter((type, index) => manifestTypes.indexOf(type) !== index);
  if (duplicateTypes.length) {
    throw new Error(`Duplicate node plugin entries: ${unique(duplicateTypes).join(', ')}`);
  }

  const typeSet = new Set(canvasNodeTypes);
  const manifestTypeSet = new Set(manifestTypes);
  if (typeSet.has('director') || manifestTypeSet.has('director')) {
    throw new Error('The retired director node must remain outside the canvas runtime model.');
  }
  const missing = setDifference(typeSet, manifestTypeSet);
  const unknown = setDifference(manifestTypeSet, typeSet);
  if (missing.length || unknown.length) {
    throw new Error(`Node plugin manifest mismatch: ${JSON.stringify({ missing, unknown })}`);
  }

  verifyPluginFacadeSources();
  const nodeDefinitionRegistrySource = readRepo('src/canvas/nodes/registry.ts');
  const generatedRuntimeRegistrySource = readRepo('src/canvas/nodes/generatedRuntimeRegistry.ts');
  const generatedViewRegistrySource = readRepo('src/components/canvas/nodes/views/generatedViewRegistry.ts');

  for (const entry of manifest.nodes) {
    assertEntryShape(entry);
    verifyRuntimeEntry(entry, generatedRuntimeRegistrySource, nodeDefinitionRegistrySource);
    verifyViewEntry(entry, generatedViewRegistrySource);
  }

  const registeredViews = manifest.nodes.filter((entry) => entry.viewStatus === 'registered').length;
  const fallbackViews = manifest.nodes.length - registeredViews;
  const graphExecutorCount = manifest.nodes.filter((entry) => entry.capabilities.graphExecutor).length;
  const inlineActionCount = manifest.nodes.filter((entry) => entry.capabilities.inlineAction).length;
  const plannedPlaceholderCount = manifest.nodes.filter((entry) => entry.capabilities.planned).length;
  console.log(JSON.stringify({
    ok: true,
    version: manifest.version,
    nodeCount: manifest.nodes.length,
    registeredViews,
    fallbackViews,
    graphExecutorCount,
    inlineActionCount,
    plannedPlaceholderCount,
    families: sorted(unique(manifest.nodes.map((entry) => entry.family))),
  }, null, 2));
}

run();
