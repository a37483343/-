import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function repoPath(path) {
  return resolve(repoRoot, path);
}

function readRepo(path) {
  return readFileSync(repoPath(path), 'utf8');
}

function requireFile(path) {
  if (!existsSync(repoPath(path))) {
    throw new Error(`Required run-engine file is missing: ${path}`);
  }
}

function requireIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`${label} is missing ${expected}.`);
  }
}

function forbidIncludes(source, forbidden, label) {
  if (source.includes(forbidden)) {
    throw new Error(`${label} must not include ${forbidden}.`);
  }
}

function verifyRunnerBoundary() {
  const source = readRepo('src/canvas/execution/canvasRunner.ts');
  for (const expected of [
    './planExecutor',
    './runContextFactory',
    './runLifecycle',
    'executeCanvasRunPlan',
    'createStoreBackedCanvasRunContext',
    'failCanvasRunNode',
    'pushCanvasRunCompletionToast',
    'commitMetaInstructionBranchRunResult',
  ]) {
    requireIncludes(source, expected, 'canvas runner boundary');
  }

  for (const forbidden of [
    'useApiStore',
    'useToastStore',
    'getNodeDefinition',
    'createCanvasNodeSuccessPatch',
    'createCanvasNodeFailurePatch',
    'mergeCanvasGenerationHistory',
    'attachCanvasRunCancellationNode',
  ]) {
    forbidIncludes(source, forbidden, 'canvas runner boundary');
  }
}

function verifyExecutionModules() {
  const planExecutor = readRepo('src/canvas/execution/planExecutor.ts');
  const contextFactory = readRepo('src/canvas/execution/runContextFactory.ts');
  const lifecycle = readRepo('src/canvas/execution/runLifecycle.ts');

  for (const expected of [
    'getNodeDefinition',
    'attachCanvasRunCancellationNode',
    'commitCanvasNodeRunSuccess',
    'failCanvasRunNode',
  ]) {
    requireIncludes(planExecutor, expected, 'plan executor');
  }

  for (const expected of [
    'getProviderRuntimeSnapshot',
    'useToastStore',
    'useWorkflowStore',
    'createStoreBackedCanvasRunContext',
    'textProviders: providers.textProviders',
    'imageProviders: providers.imageProviders',
    'videoProviders: providers.videoProviders',
    "persist: patch.status === 'running' ? false : undefined",
  ]) {
    requireIncludes(contextFactory, expected, 'store-backed run context factory');
  }

  for (const expected of [
    'failCanvasRunNode',
    'commitCanvasNodeRunSuccess',
    'pushCanvasRunCompletionToast',
    'commitMetaInstructionBranchRunResult',
    'createCanvasNodeFailurePatch',
    'createCanvasNodeSuccessPatch',
    'mergeCanvasGenerationHistory',
  ]) {
    requireIncludes(lifecycle, expected, 'run lifecycle');
  }
}

function verifyProviderAdapters() {
  const adapter = readRepo('src/canvas/runtime/providerAdapters.ts');
  const runtimeIndex = readRepo('src/canvas/runtime/index.ts');
  const generator = readRepo('src/canvas/nodes/generator/generatorNodeExecutor.ts');
  const agent = readRepo('src/canvas/nodes/agent/agentNodeExecutor.ts');
  const meta = readRepo('src/canvas/metaInstructionNode.ts');

  for (const expected of [
    'resolveCanvasTextProvider',
    'resolveCanvasTextProviderForNode',
    'resolveCanvasImageProvider',
    'resolveCanvasCodexOpenAIImageProvider',
    'resolveCanvasImageProviderFromSettings',
    'canvasImageProviderSupportsModel',
  ]) {
    requireIncludes(adapter, `function ${expected}`, 'provider adapters');
    requireIncludes(runtimeIndex, expected, 'runtime public exports');
  }

  for (const expected of [
    'resolveCanvasTextProvider',
    'resolveCanvasImageProvider',
    'resolveCanvasCodexOpenAIImageProvider',
  ]) {
    requireIncludes(generator, expected, 'generator provider adapter usage');
  }
  forbidIncludes(generator, 'resolveTextProviderAndModel', 'generator provider adapter usage');
  forbidIncludes(generator, 'canonicalOpenAIImageModel', 'generator provider adapter usage');
  forbidIncludes(generator, 'function resolveImageProviderForConfig', 'generator provider adapter usage');

  requireIncludes(agent, 'resolveCanvasTextProvider', 'agent provider adapter usage');
  forbidIncludes(agent, 'resolveTextProviderAndModel', 'agent provider adapter usage');

  requireIncludes(meta, 'resolveCanvasTextProviderForNode', 'meta provider adapter usage');
  requireIncludes(meta, 'resolveCanvasImageProviderFromSettings', 'meta provider adapter usage');
  forbidIncludes(meta, 'resolveTextProviderAndModel', 'meta provider adapter usage');
  forbidIncludes(meta, 'canonicalOpenAIImageModel', 'meta provider adapter usage');
  forbidIncludes(meta, 'function resolveImageProvider(', 'meta provider adapter usage');
}

function verifyPackageGate() {
  const pkg = JSON.parse(readRepo('package.json'));
  if (pkg.scripts?.['verify:run-engine'] !== 'node scripts/verify-canvas-run-engine.mjs') {
    throw new Error('package.json must define verify:run-engine.');
  }
  if (!pkg.scripts?.['verify:canvas']?.includes('npm run verify:run-engine')) {
    throw new Error('verify:canvas must include verify:run-engine.');
  }
}

function run() {
  for (const path of [
    'src/canvas/execution/planExecutor.ts',
    'src/canvas/execution/runContextFactory.ts',
    'src/canvas/execution/runLifecycle.ts',
    'src/canvas/runtime/providerAdapters.ts',
  ]) {
    requireFile(path);
  }

  verifyRunnerBoundary();
  verifyExecutionModules();
  verifyProviderAdapters();
  verifyPackageGate();

  console.log(JSON.stringify({
    ok: true,
    stage: 'phase-10-run-engine-v1',
    executionModules: 3,
    providerAdapter: true,
    verifyCanvasGate: true,
  }, null, 2));
}

run();
