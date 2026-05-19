const { spawnSync } = require('node:child_process');

const taskName = 'DarkAIWorkflowCanvas5175';

const result = spawnSync('schtasks.exe', [
  '/Delete',
  '/TN',
  taskName,
  '/F',
], {
  stdio: 'inherit',
  windowsHide: true,
});

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

console.log(`Removed scheduled task '${taskName}'.`);
