const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const releaseRoot = path.join(root, 'release');
const packageDir = path.join(releaseRoot, 'ai-canvas-codex-portable');
const runtimeDir = path.join(packageDir, 'runtime');
const scriptsDir = path.join(packageDir, 'scripts');

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    windowsHide: true,
  });
  if (result.error) {
    console.error(result.error.message);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function copyFile(source, target) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
}

function copyDir(source, target) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.cpSync(source, target, { recursive: true });
}

function findNpmRuntime() {
  const nodeDir = path.dirname(process.execPath);
  const parentDir = path.dirname(nodeDir);
  const candidates = [
    path.join(nodeDir, 'node_modules', 'npm'),
    path.join(nodeDir, 'bin', 'node_modules', 'npm'),
    path.join(nodeDir, 'lib', 'node_modules', 'npm'),
    path.join(parentDir, 'node_modules', 'npm'),
    path.join(parentDir, 'lib', 'node_modules', 'npm'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || '';
}

function copyBundledNpm() {
  const npmSource = findNpmRuntime();
  if (!npmSource) {
    console.warn('npm runtime not found beside the build Node executable; portable package will still use system npm/npx if available.');
    return;
  }
  copyDir(npmSource, path.join(runtimeDir, 'node_modules', 'npm'));
}

function writeReadme() {
  fs.writeFileSync(
    path.join(packageDir, 'README.txt'),
    [
      'AI Canvas Codex Portable',
      '',
      'Open start-canvas.cmd to launch the canvas.',
      '',
      'The launcher starts:',
      '- a local static canvas server',
      '- the local Codex Sidecar',
      '- the browser page',
      '',
      'Codex is detected automatically on this computer.',
      'If Codex is not connected, sign in to Codex on this computer, then reopen start-canvas.cmd.',
      'If this computer has no Codex CLI, the package can use bundled npm/npx to run @openai/codex automatically when network access is available.',
      '',
      'Keep the launcher window open while using the canvas.',
      '',
    ].join('\r\n'),
    'utf8',
  );
}

function main() {
  const npmRuntime = findNpmRuntime();
  const npmCli = npmRuntime ? path.join(npmRuntime, 'bin', 'npm-cli.js') : '';
  if (fs.existsSync(npmCli)) {
    run(process.execPath, [npmCli, 'run', 'build']);
  } else {
    run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build']);
  }

  fs.rmSync(packageDir, { recursive: true, force: true });
  fs.mkdirSync(scriptsDir, { recursive: true });
  fs.mkdirSync(runtimeDir, { recursive: true });

  copyDir(path.join(root, 'dist'), path.join(packageDir, 'dist'));
  copyFile(path.join(root, 'start-canvas.cmd'), path.join(packageDir, 'start-canvas.cmd'));
  copyFile(path.join(root, 'scripts', 'launch-canvas.cjs'), path.join(scriptsDir, 'launch-canvas.cjs'));
  copyFile(path.join(root, 'scripts', 'codex-sidecar.cjs'), path.join(scriptsDir, 'codex-sidecar.cjs'));
  copyFile(path.join(root, 'scripts', 'video-adapters.cjs'), path.join(scriptsDir, 'video-adapters.cjs'));
  copyFile(path.join(root, 'scripts', 'video-job-manager.cjs'), path.join(scriptsDir, 'video-job-manager.cjs'));
  copyFile(path.join(root, 'scripts', 'video-media-upload.cjs'), path.join(scriptsDir, 'video-media-upload.cjs'));
  copyFile(path.join(root, 'scripts', 'video-url-utils.cjs'), path.join(scriptsDir, 'video-url-utils.cjs'));
  copyDir(path.join(root, 'scripts', 'video-adapters'), path.join(scriptsDir, 'video-adapters'));
  copyFile(process.execPath, path.join(runtimeDir, process.platform === 'win32' ? 'node.exe' : 'node'));
  copyBundledNpm();
  writeReadme();

  console.log(`Portable canvas package written to: ${packageDir}`);
}

main();
