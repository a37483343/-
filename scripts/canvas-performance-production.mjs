import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getFreePort, wait, waitForProcessExit } from './canvas-smoke/smokeBrowser.mjs';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const nodeExecutable = process.execPath;
const tscBin = resolve(repoRoot, 'node_modules/typescript/bin/tsc');
const viteBin = resolve(repoRoot, 'node_modules/vite/bin/vite.js');
const benchmarkScript = resolve(repoRoot, 'scripts/canvas-performance-benchmark.mjs');
const budgetScript = resolve(repoRoot, 'scripts/check-canvas-performance-budgets.mjs');
const bundleBudgetScript = resolve(repoRoot, 'scripts/check-build-budgets.mjs');

function runNode(args, options = {}) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(nodeExecutable, args, {
      cwd: repoRoot,
      env: { ...process.env, ...options.env },
      stdio: 'inherit',
      windowsHide: true,
    });
    child.once('error', rejectRun);
    child.once('exit', (code, signal) => {
      if (code === 0) {
        resolveRun();
        return;
      }
      rejectRun(new Error(`${args.join(' ')} exited with code=${code} signal=${signal ?? 'none'}`));
    });
  });
}

async function waitForPreview(url) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const response = await fetch(url, { method: 'HEAD' });
      if (response.ok) {
        return;
      }
    } catch {
      // Preview is still starting.
    }
    await wait(250);
  }
  throw new Error(`Timed out waiting for production preview at ${url}`);
}

async function run() {
  const perfBuildEnv = { VITE_CANVAS_PERF: '1' };
  if (process.env.CANVAS_PERF_SKIP_TYPECHECK === '1') {
    console.log('Skipped TypeScript only for this filtered performance diagnostic.');
  } else {
    await runNode([tscBin, '-b'], { env: perfBuildEnv });
  }
  await runNode([viteBin, 'build'], { env: perfBuildEnv });
  await runNode([bundleBudgetScript], { env: perfBuildEnv });

  const port = await getFreePort();
  const url = `http://127.0.0.1:${port}/`;
  const preview = spawn(nodeExecutable, [
    viteBin,
    'preview',
    '--host',
    '127.0.0.1',
    '--port',
    String(port),
    '--strictPort',
  ], {
    cwd: repoRoot,
    env: { ...process.env, ...perfBuildEnv },
    stdio: ['ignore', 'inherit', 'inherit'],
    windowsHide: true,
  });

  try {
    await waitForPreview(url);
    await runNode([benchmarkScript], {
      env: {
        CANVAS_PERF_URL: url,
        CANVAS_PERF_RUNTIME: 'production',
        CANVAS_PERF_SHOW_MINIMAP: process.env.CANVAS_PERF_SHOW_MINIMAP ?? '1',
        CANVAS_PERF_REDUCE_TRANSPARENCY: process.env.CANVAS_PERF_REDUCE_TRANSPARENCY ?? '0',
      },
    });
    if (process.env.CANVAS_PERF_SCENARIOS) {
      console.log(
        `Skipped the full performance budget for the filtered scenario set: ${process.env.CANVAS_PERF_SCENARIOS}`,
      );
    } else {
      await runNode([budgetScript], {
        env: { CANVAS_PERF_REQUIRE_PRODUCTION: '1' },
      });
    }
  } finally {
    if (!preview.killed) {
      preview.kill();
    }
    await waitForProcessExit(preview);
  }
}

run().catch((error) => {
  console.error(error.stack || String(error));
  process.exitCode = 1;
});
