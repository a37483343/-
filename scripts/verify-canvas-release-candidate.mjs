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
    throw new Error(`Required release-candidate file is missing: ${path}`);
  }
}

function requireIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`${label} is missing ${expected}.`);
  }
}

function requireAllIncludes(source, expected, label) {
  const missing = expected.filter((item) => !source.includes(item));
  if (missing.length) {
    throw new Error(`${label} is missing required release-candidate markers:\n${missing.join('\n')}`);
  }
}

function verifyChecklist() {
  const checklist = readRepo('docs/qa/canvas-release-candidate-checklist.md');
  requireAllIncludes(checklist, [
    'Round 88',
    'Round 89',
    'Round 90',
    'Round 91',
    'Round 92',
    'Round 93',
    'provider-backed',
    'API',
    'fixture',
    'text',
    'image',
    'Codex',
    'Agent',
    'Meta',
    'legacy',
    'localStorage',
    'migration',
    'compatibility',
    'project',
    'large canvas',
    'performance',
    'nodes',
    'edges',
    'spatial index',
    'download',
    'import',
    'export',
    'JSON',
    'file',
    'IndexedDB',
    'asset',
    'cleanup',
    'UI',
    'interaction',
    'overlap',
    'release candidate',
    'build',
    'smoke',
    'package',
  ], 'release candidate checklist');
}

function verifyProjectCompatibilitySources() {
  const projectStorage = readRepo('src/utils/projectStorage.ts');
  requireAllIncludes(projectStorage, [
    'PROJECTS_KEY',
    'CURRENT_PROJECT_KEY',
    'CURRENT_VIEW_KEY',
    'LEGACY_WORKFLOW_KEY',
    'projectWorkflowStorageKey',
    'ensureProjectMigration',
    'deleteProjectData',
    'knowledgeStorageKey',
    'deleteImageAssets',
  ], 'project compatibility source');
}

function verifyImageAssetSources() {
  const imageAssets = readRepo('src/utils/imageAssets.ts');
  const assetRepository = readRepo('src/utils/assetRepository.ts');
  requireAllIncludes(imageAssets, [
    "DB_NAME = 'dark-ai-canvas-assets'",
    'DB_VERSION = 2',
    'STORE_NAME',
    'THUMBNAIL_STORE_NAME',
    'ImageAssetRecord',
    'ensureImageAssetPreview',
    'saveImageAsset',
    'getImageAsset',
    'listImageAssets',
    'deleteImageAssets',
  ], 'image asset source');
  requireAllIncludes(assetRepository, [
    'imageAssetRepository',
    'browserImageAssetRepository',
    'saveImageAsset',
    'getImageAsset',
    'deleteImageAssets',
  ], 'image asset repository facade');
}

function verifyFileChainSources() {
  const projectImport = readRepo('src/canvas/features/import-export/canvasProjectImport.ts');
  const workflowCanvas = readRepo('src/components/WorkflowCanvas.tsx');
  const knowledgePanel = readRepo('src/components/KnowledgeBasePanel.tsx');
  requireAllIncludes(projectImport, [
    'parseCanvasProjectImportFile',
    'JSON.parse',
    'nodes',
    'edges',
    'viewport.zoom',
  ], 'canvas project import source');
  requireAllIncludes(workflowCanvas, [
    'parseCanvasProjectImportFile',
    'canvasImportRef',
    'downloadImageAsset',
    'link.download',
    'getImageAsset',
  ], 'workflow file/download chain');
  requireAllIncludes(knowledgePanel, [
    'exportKnowledgePanelJson',
    'importKnowledgePanelJson',
    'knowledge-panel-export-json',
    'knowledge-panel-import-json',
  ], 'knowledge import/export chain');
}

function verifyCleanupSources() {
  const cleanup = readRepo('src/canvas/canvasCleanup.ts');
  requireAllIncludes(cleanup, [
    'cleanupCanvasStorage',
    'readProjects',
    'readWorkflowAssetIds',
    'readStudioAssetIds',
    'imageEditAssetIds',
    'retainedAssetIds',
    'orphanAssetIds',
    'deleteImageAssets',
  ], 'canvas cleanup source');
}

function verifyLargeCanvasSources() {
  const spatialIndex = readRepo('src/canvas/canvasSpatialIndex.ts');
  const edgeIndex = readRepo('src/canvas/canvasEdgeIndex.ts');
  const workflowCanvas = readRepo('src/components/WorkflowCanvas.tsx');
  requireAllIncludes(spatialIndex, [
    'buildCanvasSpatialIndex',
    'DEFAULT_BUCKET_SIZE',
    'queryRect',
    'queryNear',
  ], 'large canvas spatial index');
  requireAllIncludes(edgeIndex, [
    'buildCanvasEdgeIndex',
    'connectedEdgeIdsForNodes',
  ], 'large canvas edge index');
  requireAllIncludes(workflowCanvas, [
    'buildCanvasSpatialIndex',
    'timeCanvasPerf',
    'visibleNodes',
    'minimapNodes',
    '[canvas-perf] culling',
  ], 'large canvas workflow integration');
}

function verifySmokeAndPackageGate() {
  const pkg = JSON.parse(readRepo('package.json'));
  const smokeCheck = readRepo('scripts/canvas-smoke-check.mjs');
  const smokeScenarios = readRepo('scripts/canvas-smoke/canvasSmokeScenarios.mjs');

  if (pkg.scripts?.['verify:release-candidate'] !== 'node scripts/verify-canvas-release-candidate.mjs') {
    throw new Error('package.json must define verify:release-candidate.');
  }
  for (const expected of [
    'start:canvas',
    'package:canvas',
    'smoke:canvas',
    'verify:release-hardening',
  ]) {
    if (!pkg.scripts?.[expected]) {
      throw new Error(`package.json must keep ${expected}.`);
    }
  }
  for (const expected of [
    'npm run verify:release-hardening',
    'npm run verify:release-candidate',
    'npm run smoke:canvas',
  ]) {
    if (!pkg.scripts?.['verify:canvas']?.includes(expected)) {
      throw new Error(`verify:canvas must include ${expected}.`);
    }
  }

  requireAllIncludes(smokeCheck, [
    'PROJECT_ID',
    'LEGACY_WORKFLOW_KEY',
    'SMOKE_ASSET_ID',
    'screenshotPath',
    'runCanvasSmokeScenarios',
  ], 'canvas smoke release candidate seed');
  requireAllIncludes(smokeScenarios, [
    'canvas-topbar-run',
    'canvas-topbar-stop',
    'image-preview-stage-download',
    'knowledge-panel-vector-rebuild',
    'image-edit-workspace',
    'missingControls',
  ], 'canvas smoke release candidate scenarios');
}

function run() {
  for (const path of [
    'docs/qa/canvas-release-candidate-checklist.md',
    'docs/qa/canvas-release-hardening-checklist.md',
    'scripts/verify-canvas-release-hardening.mjs',
    'scripts/canvas-smoke-check.mjs',
    'scripts/canvas-smoke/canvasSmokeScenarios.mjs',
    'src/utils/projectStorage.ts',
    'src/utils/imageAssets.ts',
    'src/utils/assetRepository.ts',
    'src/canvas/features/import-export/canvasProjectImport.ts',
    'src/canvas/canvasCleanup.ts',
    'src/canvas/canvasSpatialIndex.ts',
    'src/canvas/canvasEdgeIndex.ts',
  ]) {
    requireFile(path);
  }

  verifyChecklist();
  verifyProjectCompatibilitySources();
  verifyImageAssetSources();
  verifyFileChainSources();
  verifyCleanupSources();
  verifyLargeCanvasSources();
  verifySmokeAndPackageGate();

  console.log(JSON.stringify({
    ok: true,
    stage: 'phase-12-release-candidate-v1',
    checklist: true,
    legacyCompatibility: true,
    imageAssets: true,
    fileChains: true,
    cleanup: true,
    largeCanvas: true,
    verifyCanvasGate: true,
  }, null, 2));
}

run();
