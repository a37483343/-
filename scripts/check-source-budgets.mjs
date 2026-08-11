import { readdirSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const repoRoot = resolve(import.meta.dirname, '..');

const sourceLineBudgets = {
  'src/App.tsx': 160,
  'src/app/AppScreenRouter.tsx': 180,
  'src/components/WorkflowCanvas.tsx': 180,
  'src/app/useAppController.ts': 380,
  'src/app/WorkspaceRoutes.tsx': 250,
  'src/store/workflowStore.ts': 80,
  'src/store/workflow/workflowGraphSlice.ts': 230,
  'src/store/workflow/workflowProviderSlice.ts': 190,
  'src/canvas/workflow/useWorkflowCanvasPresentationController.ts': 450,
  'src/canvas/workflow/useWorkflowCanvasInteractionController.ts': 320,
  'src/canvas/workflow/useWorkflowCanvasExecutionController.ts': 250,
};

// The current stylesheet migration baseline is intentionally a no-regression cap.
// Lower it after each isolated visual-regression-backed CSS cleanup pass.
const maxCssTotalLines = Number(process.env.MAX_CSS_TOTAL_LINES || 99_500);
const defaultMaxCssFileLines = Number(process.env.MAX_CSS_FILE_LINES || 4_000);
const cssFileLineBudgets = {
  'src/styles/theme.css': 20,
  'src/styles/daylightBlue.css': 15,
  'src/styles/appModes.css': 4_120,
  'src/styles/canvas/canvasImageSkillWorkbench.css': 4_100,
  'src/styles/canvas/imageSkillConversationalWorkbench.css': 6_710,
  'src/styles/projectHubAppleRestraintFinal.css': 4_410,
};

function lineCount(path) {
  const source = readFileSync(resolve(repoRoot, path), 'utf8').trimEnd();
  return source ? source.split(/\r?\n/).length : 0;
}

function listFiles(directory, extension) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) return listFiles(path, extension);
    return entry.isFile() && entry.name.endsWith(extension) ? [path] : [];
  });
}

const failures = [];
const sourceResults = Object.entries(sourceLineBudgets).map(([path, budget]) => {
  const lines = lineCount(path);
  if (lines > budget) failures.push(`${path}: ${lines} lines exceeds ${budget}`);
  return { path, lines, budget };
});

const cssFiles = listFiles(resolve(repoRoot, 'src/styles'), '.css');
const cssResults = cssFiles.map((absolutePath) => {
  const path = relative(repoRoot, absolutePath).replaceAll('\\', '/');
  const lines = lineCount(path);
  const budget = cssFileLineBudgets[path] ?? defaultMaxCssFileLines;
  if (lines > budget) failures.push(`${path}: ${lines} lines exceeds ${budget}`);
  return { path, lines, budget };
});
const cssTotalLines = cssResults.reduce((total, item) => total + item.lines, 0);
if (cssTotalLines > maxCssTotalLines) {
  failures.push(`src/styles: ${cssTotalLines} total lines exceeds ${maxCssTotalLines}`);
}

const mainSource = readFileSync(resolve(repoRoot, 'src/main.tsx'), 'utf8');
const stylesheetImports = [...mainSource.matchAll(/import ['"](.+?\.css)['"];?/g)].map((match) => match[1]);
if (stylesheetImports.length !== 1 || stylesheetImports[0] !== './styles/index.css') {
  failures.push('src/main.tsx must import only ./styles/index.css for deterministic cascade order');
}

const workflowCanvasSource = readFileSync(resolve(repoRoot, 'src/components/WorkflowCanvas.tsx'), 'utf8');
for (const forbiddenDependency of [
  "../store/",
  "../services/",
  "../utils/",
]) {
  if (workflowCanvasSource.includes(`from '${forbiddenDependency}`) || workflowCanvasSource.includes(`from \"${forbiddenDependency}`)) {
    failures.push(`src/components/WorkflowCanvas.tsx must remain an assembly layer without direct ${forbiddenDependency} dependencies`);
  }
}
if (!workflowCanvasSource.includes('WorkflowCanvasRootView')) {
  failures.push('src/components/WorkflowCanvas.tsx must delegate rendering to WorkflowCanvasRootView');
}
for (const controller of [
  'useWorkflowCanvasWorkspaceController',
  'useWorkflowCanvasModelController',
  'useWorkflowCanvasViewportDomainController',
  'useWorkflowCanvasInteractionController',
  'useWorkflowCanvasExecutionController',
  'useWorkflowCanvasPresentationController',
]) {
  if (!workflowCanvasSource.includes(controller)) {
    failures.push(`src/components/WorkflowCanvas.tsx assembly is missing ${controller}`);
  }
}

console.log(JSON.stringify({
  sourceResults,
  css: {
    files: cssResults.length,
    totalLines: cssTotalLines,
    totalBudget: maxCssTotalLines,
    largestFiles: cssResults.sort((left, right) => right.lines - left.lines).slice(0, 8),
  },
  stylesheetEntry: stylesheetImports,
  ok: failures.length === 0,
}, null, 2));

if (failures.length) {
  console.error(`\nSource budget failures:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
