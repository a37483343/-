const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const startScript = path.join(root, 'scripts', 'start-dev-server.cjs');
const taskName = 'DarkAIWorkflowCanvas5175';
const nodeExe = process.execPath;
const taskCommand = `"${nodeExe}" "${startScript}"`;

const create = spawnSync('schtasks.exe', [
  '/Create',
  '/TN',
  taskName,
  '/SC',
  'MINUTE',
  '/MO',
  '1',
  '/TR',
  taskCommand,
  '/F',
  '/RL',
  'LIMITED',
], {
  stdio: 'inherit',
  windowsHide: true,
});

if (create.status !== 0) {
  process.exit(create.status ?? 1);
}

console.log(`Installed scheduled task '${taskName}' without PowerShell.`);

const start = spawnSync(nodeExe, [startScript], {
  cwd: root,
  stdio: 'inherit',
  windowsHide: true,
});

if (start.status !== 0) {
  process.exit(start.status ?? 1);
}
