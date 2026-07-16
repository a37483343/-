import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const repoRoot = resolve(import.meta.dirname, '..');
const artifactPath = resolve(
  repoRoot,
  process.env.CANVAS_PERF_OUTPUT || 'artifacts/canvas-performance-benchmark.json',
);
const expectedNodeCounts = (process.env.CANVAS_PERF_NODE_COUNTS || '100,500,1000')
  .split(',')
  .map((value) => Number.parseInt(value.trim(), 10))
  .filter(Number.isFinite);
const maxFrameMs = Number(process.env.MAX_CANVAS_FRAME_MS || 16.7);
const maxP95FrameMs = Number(process.env.MAX_CANVAS_P95_FRAME_MS || 65);
const maxP95FrameOverIdleMs = Number(process.env.MAX_CANVAS_P95_FRAME_OVER_IDLE_MS || 36);
const maxDroppedFrameRate = Number(process.env.MAX_CANVAS_DROPPED_FRAME_RATE || 0.30);
const maxInputToFirstFrameMs = Number(process.env.MAX_CANVAS_INPUT_TO_FIRST_FRAME_MS || 100);
const maxActiveLongTasksPerInteraction = Number(process.env.MAX_CANVAS_ACTIVE_LONG_TASKS || 2);
const maxActiveLongTaskMs = Number(process.env.MAX_CANVAS_ACTIVE_LONG_TASK_MS || 75);
const maxReleaseLongTasksPerInteraction = Number(process.env.MAX_CANVAS_RELEASE_LONG_TASKS || 2);
const requireProduction = process.env.CANVAS_PERF_REQUIRE_PRODUCTION === '1';
const scenarios = ['drag', 'selectedDrag', 'multiSelectedDrag', 'pan', 'wheelZoom'];
const measures = ['nodeDragFrame', 'edgeSync', 'visibleNodes', 'applyViewport', 'rasterDraw'];
const nodeFrameCommitMaximums = {
  drag: 4,
  selectedDrag: 4,
  multiSelectedDrag: 8,
  wheelZoom: 2,
};

const report = JSON.parse(readFileSync(artifactPath, 'utf8'));
const failures = [];
const resultByCount = new Map((report.results ?? []).map((result) => [result.nodeCount, result]));

if (requireProduction && report.profile?.runtime !== 'production') {
  failures.push(`benchmark runtime=${report.profile?.runtime ?? 'unknown'}; production required`);
}

for (const nodeCount of expectedNodeCounts) {
  const result = resultByCount.get(nodeCount);
  if (!result) {
    failures.push(`missing ${nodeCount}-node benchmark result`);
    continue;
  }

  const issues = result.runtimeIssues ?? {};
  for (const field of ['consoleErrorCount', 'exceptionCount', 'logErrorCount']) {
    if ((issues[field] ?? 0) !== 0) failures.push(`${nodeCount} nodes: ${field}=${issues[field]}`);
  }
  const idleP95 = result.idle?.frames?.p95;
  if (typeof idleP95 !== 'number') {
    failures.push(`${nodeCount} nodes: missing idle frame cadence`);
  }

  for (const scenarioName of scenarios) {
    const scenario = result[scenarioName];
    if (!scenario) {
      failures.push(`${nodeCount} nodes: missing ${scenarioName}`);
      continue;
    }
    for (const measureName of measures) {
      const max = scenario.activeMeasures?.[measureName]?.max ?? scenario.measures?.[measureName]?.max;
      if (typeof max === 'number' && max > maxFrameMs) {
        failures.push(`${nodeCount} nodes ${scenarioName}.${measureName}: ${max.toFixed(2)}ms exceeds ${maxFrameMs}ms`);
      }
    }
    const interaction = scenario.interaction;
    const activeInteraction = interaction?.active ?? interaction;
    if (!activeInteraction?.frames) {
      failures.push(`${nodeCount} nodes ${scenarioName}: missing frame cadence probe`);
    } else {
      if (activeInteraction.frames.count < 8) {
        failures.push(`${nodeCount} nodes ${scenarioName}: only ${activeInteraction.frames.count} active frame samples`);
      }
      const allowedP95FrameMs = Math.max(
        maxP95FrameMs,
        (typeof idleP95 === 'number' ? idleP95 : 0) + maxP95FrameOverIdleMs,
      );
      if (activeInteraction.frames.p95 > allowedP95FrameMs) {
        failures.push(
          `${nodeCount} nodes ${scenarioName}: active p95 frame ${activeInteraction.frames.p95.toFixed(2)}ms exceeds ${allowedP95FrameMs.toFixed(2)}ms`,
        );
      }
      if (activeInteraction.frames.droppedFrameRate > maxDroppedFrameRate) {
        failures.push(
          `${nodeCount} nodes ${scenarioName}: active dropped frame rate ${(activeInteraction.frames.droppedFrameRate * 100).toFixed(2)}% exceeds ${(maxDroppedFrameRate * 100).toFixed(2)}%`,
        );
      }
    }
    const activeLongTaskCount = activeInteraction?.longTasks?.count;
    if (typeof activeLongTaskCount === 'number' && activeLongTaskCount > maxActiveLongTasksPerInteraction) {
      failures.push(
        `${nodeCount} nodes ${scenarioName}: active long tasks=${activeLongTaskCount} exceeds ${maxActiveLongTasksPerInteraction}`,
      );
    }
    const activeLongTaskMax = activeInteraction?.longTasks?.max;
    if (typeof activeLongTaskMax === 'number' && activeLongTaskMax > maxActiveLongTaskMs) {
      failures.push(
        `${nodeCount} nodes ${scenarioName}: active long task max=${activeLongTaskMax.toFixed(2)}ms exceeds ${maxActiveLongTaskMs}ms`,
      );
    }
    const totalLongTaskCount = interaction?.longTasks?.count;
    if (typeof totalLongTaskCount === 'number' && typeof activeLongTaskCount === 'number') {
      const releaseLongTaskCount = Math.max(0, totalLongTaskCount - activeLongTaskCount);
      if (releaseLongTaskCount > maxReleaseLongTasksPerInteraction) {
        failures.push(
          `${nodeCount} nodes ${scenarioName}: release long tasks=${releaseLongTaskCount} exceeds ${maxReleaseLongTasksPerInteraction}`,
        );
      }
    }
    const inputToFirstFrame = scenario.measures?.inputToFirstFrame?.max;
    if (typeof inputToFirstFrame === 'number' && inputToFirstFrame > maxInputToFirstFrameMs) {
      failures.push(
        `${nodeCount} nodes ${scenarioName}: input-to-first-frame ${inputToFirstFrame.toFixed(2)}ms exceeds ${maxInputToFirstFrameMs}ms`,
      );
    }
    const nodeFrameCommitMaximum = nodeFrameCommitMaximums[scenarioName];
    if (typeof nodeFrameCommitMaximum === 'number') {
      const nodeFrameCommits = scenario.topCommits?.find((entry) => entry.name === 'NodeFrame')?.count ?? 0;
      if (nodeFrameCommits > nodeFrameCommitMaximum) {
        failures.push(
          `${nodeCount} nodes ${scenarioName}: NodeFrame commits=${nodeFrameCommits} exceeds ${nodeFrameCommitMaximum}`,
        );
      }
    }
  }
}

console.log(JSON.stringify({
  ok: failures.length === 0,
  artifactPath,
  generatedAt: report.generatedAt,
  expectedNodeCounts,
  maxFrameMs,
  maxP95FrameMs,
  maxP95FrameOverIdleMs,
  maxDroppedFrameRate,
  maxInputToFirstFrameMs,
  maxActiveLongTasksPerInteraction,
  maxActiveLongTaskMs,
  maxReleaseLongTasksPerInteraction,
  nodeFrameCommitMaximums,
  requireProduction,
}, null, 2));

if (failures.length) {
  console.error(`\nCanvas performance budget failures:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
