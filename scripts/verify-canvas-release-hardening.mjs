import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function readText(path) {
  return readFileSync(resolve(repoRoot, path), 'utf8');
}

function assert(condition, message, details) {
  if (!condition) {
    const suffix = details ? `\n${details}` : '';
    throw new Error(`${message}${suffix}`);
  }
}

function missingIncludes(text, required) {
  return required.filter((item) => !text.includes(item));
}

function assertIncludes(text, required, label) {
  const missing = missingIncludes(text, required);
  assert(missing.length === 0, `${label} is missing required release-hardening markers.`, missing.join('\n'));
}

const checklist = readText('docs/qa/canvas-release-hardening-checklist.md');
const smoke = readText('scripts/canvas-smoke/canvasSmokeScenarios.mjs');
const packageJson = JSON.parse(readText('package.json'));
const knowledgePanel = [
  readText('src/components/KnowledgeBasePanel.tsx'),
  readText('src/components/knowledge/KnowledgeAdvancedActions.tsx'),
  readText('src/components/knowledge/KnowledgeFeedSection.tsx'),
  readText('src/components/knowledge/KnowledgeLibraryStatusBar.tsx'),
  readText('src/components/knowledge/KnowledgePrimaryActions.tsx'),
  readText('src/components/knowledge/KnowledgeVectorStatusBar.tsx'),
].join('\n');
const imageEditHeader = readText('src/components/canvas/image-edit/ImageEditWorkspaceHeader.tsx');
const imageEditPromptBar = readText('src/components/canvas/image-edit/ImageEditPromptBar.tsx');
const imageEditMaskManager = readText('src/components/canvas/image-edit/ImageEditMaskManager.tsx');
const imageEditRevisionManager = readText('src/components/canvas/image-edit/ImageEditRevisionManager.tsx');

assertIncludes(checklist, [
  'Round 82',
  'Round 83',
  'Round 84',
  'Round 85',
  'Round 86',
  'Round 87',
], 'Release hardening checklist');

assertIncludes(checklist, [
  'provider-backed',
  'text',
  'image',
  'Codex',
  'Agent',
  'Meta',
  'stop',
  'cancel',
  'failure',
  'download',
  'history',
  'asset',
  'IndexedDB',
  'mask',
  'layer',
  'revision',
  'export',
  'refine',
  'Knowledge Base',
  'import',
  'classification',
  'vector',
  'duplicate',
  'legacy',
  'localStorage',
  'project',
], 'Release hardening checklist categories');

assertIncludes(smoke, [
  'canvas-topbar-run',
  'canvas-topbar-stop',
  'image-preview-toolbar-download',
  'selected-image-preview-download',
  'image-preview-stage-download',
  'image-edit-workspace',
  'image-edit-mask-manager',
  'image-edit-revision-manager',
  'image-edit-download-composition',
  'knowledge-panel',
  'knowledge-panel-vector-rebuild',
  'knowledge-panel-classify-visible',
], 'Canvas smoke release-hardening coverage');

assertIncludes(knowledgePanel, [
  'knowledge-panel-bind-folder',
  'knowledge-panel-export-json',
  'knowledge-panel-import-json',
  'knowledge-panel-advanced-toggle',
  'knowledge-panel-sync-selected',
  'knowledge-panel-sync-all',
  'knowledge-panel-feed-canvas',
  'knowledge-panel-duplicate-audit',
  'knowledge-panel-vector-rebuild',
  'knowledge-panel-classify-visible',
  'knowledge-panel-classify-default',
], 'Knowledge Base panel release-hardening markers');

assertIncludes([
  imageEditHeader,
  imageEditPromptBar,
  imageEditMaskManager,
  imageEditRevisionManager,
].join('\n'), [
  'image-edit-undo',
  'image-edit-redo',
  'image-edit-set-output',
  'image-edit-flatten',
  'image-edit-export-workflow',
  'image-edit-download-composition',
  'image-edit-prompt-bar',
  'image-edit-mode-whole',
  'image-edit-mode-region',
  'image-edit-mode-brush',
  'image-edit-mode-eraser',
  'image-edit-provider-select',
  'image-edit-model-select',
  'image-edit-aspect-ratio-select',
  'image-edit-size-select',
  'image-edit-prompt-input',
  'image-edit-generate',
  'image-edit-mask-manager',
  'image-edit-mask-toggle',
  'image-edit-mask-save',
  'image-edit-mask-invert',
  'image-edit-mask-clear',
  'image-edit-revision-manager',
], 'Image refine release-hardening markers');

assert(
  packageJson.scripts?.['verify:release-hardening'] === 'node scripts/verify-canvas-release-hardening.mjs',
  'package.json must define verify:release-hardening.',
);
assert(
  packageJson.scripts?.['verify:canvas']?.includes('npm run verify:release-hardening'),
  'verify:canvas must include verify:release-hardening.',
);

console.log(JSON.stringify({
  stage: 'phase-11-release-hardening-v1',
  checklist: true,
  smokeCoverage: true,
  knowledgeMarkers: true,
  imageRefineMarkers: true,
  verifyCanvasGate: true,
}, null, 2));
