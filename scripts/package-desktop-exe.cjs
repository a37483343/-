const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const buildRoot = path.join(root, 'release', '.desktop-build');
const desktopRoot = path.join(root, 'desktop-dotnet');
const outputDir = path.join(root, 'release');
const outputExe = path.join(outputDir, 'AiCanvasCodex.exe');
const publicZip = path.join(buildRoot, 'ai-canvas-public.zip');
const runtimeZip = path.join(buildRoot, 'ai-canvas-runtime.zip');
const runtimePackage = path.join(buildRoot, 'runtime-package');

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd || root,
    stdio: options.stdio || 'inherit',
    windowsHide: true,
  });
  if (result.error) {
    console.error(result.error.message);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
  return result;
}

function quotePowerShell(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function compressFolderContents(sourceDir, targetZip) {
  fs.rmSync(targetZip, { force: true });
  const command = [
    `$ErrorActionPreference = 'Stop'`,
    `$items = Get-ChildItem -LiteralPath ${quotePowerShell(sourceDir)} -Force`,
    `Compress-Archive -Path $items.FullName -DestinationPath ${quotePowerShell(targetZip)} -Force`,
  ].join('; ');
  run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command]);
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

function buildFrontend() {
  const npmRuntime = findNpmRuntime();
  const npmCli = npmRuntime ? path.join(npmRuntime, 'bin', 'npm-cli.js') : '';
  if (fs.existsSync(npmCli)) {
    run(process.execPath, [npmCli, 'run', 'build']);
  } else {
    run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build']);
  }
}

function prepareArchives() {
  fs.rmSync(buildRoot, { recursive: true, force: true });
  fs.mkdirSync(buildRoot, { recursive: true });

  compressFolderContents(path.join(root, 'dist'), publicZip);

  fs.mkdirSync(path.join(runtimePackage, 'runtime'), { recursive: true });
  fs.mkdirSync(path.join(runtimePackage, 'scripts'), { recursive: true });
  copyFile(process.execPath, path.join(runtimePackage, 'runtime', process.platform === 'win32' ? 'node.exe' : 'node'));
  copyFile(path.join(root, 'scripts', 'codex-sidecar.cjs'), path.join(runtimePackage, 'scripts', 'codex-sidecar.cjs'));
  copyFile(path.join(root, 'scripts', 'video-adapters.cjs'), path.join(runtimePackage, 'scripts', 'video-adapters.cjs'));
  copyFile(path.join(root, 'scripts', 'video-job-manager.cjs'), path.join(runtimePackage, 'scripts', 'video-job-manager.cjs'));
  copyFile(path.join(root, 'scripts', 'video-media-upload.cjs'), path.join(runtimePackage, 'scripts', 'video-media-upload.cjs'));
  copyFile(path.join(root, 'scripts', 'video-url-utils.cjs'), path.join(runtimePackage, 'scripts', 'video-url-utils.cjs'));
  copyDir(path.join(root, 'scripts', 'video-adapters'), path.join(runtimePackage, 'scripts', 'video-adapters'));

  const npmSource = findNpmRuntime();
  if (npmSource) {
    copyDir(npmSource, path.join(runtimePackage, 'runtime', 'node_modules', 'npm'));
  } else {
    console.warn('npm runtime not found beside the build Node executable; EXE will still use system npm/npx if available.');
  }
  compressFolderContents(runtimePackage, runtimeZip);
}

function cscPath() {
  const candidates = [
    path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error('Cannot find .NET Framework csc.exe. Install .NET Framework build tools or use the Electron package path.');
  }
  return found;
}

function buildDesktopExe() {
  fs.mkdirSync(outputDir, { recursive: true });
  const webViewPackage = path.join(desktopRoot, 'packages', 'microsoft.web.webview2.1.0.3967.48');
  const args = [
    '/nologo',
    '/target:winexe',
    '/platform:x64',
    '/optimize+',
    `/out:${outputExe}`,
    '/reference:System.dll',
    '/reference:System.Core.dll',
    '/reference:System.Drawing.dll',
    '/reference:System.Windows.Forms.dll',
    '/reference:System.IO.Compression.dll',
    '/reference:System.IO.Compression.FileSystem.dll',
    `/reference:${path.join(webViewPackage, 'lib', 'net462', 'Microsoft.Web.WebView2.Core.dll')}`,
    `/reference:${path.join(webViewPackage, 'lib', 'net462', 'Microsoft.Web.WebView2.WinForms.dll')}`,
    `/resource:${publicZip},ai-canvas-public.zip`,
    `/resource:${runtimeZip},ai-canvas-runtime.zip`,
    `/resource:${path.join(webViewPackage, 'lib', 'net462', 'Microsoft.Web.WebView2.Core.dll')},Microsoft.Web.WebView2.Core.dll`,
    `/resource:${path.join(webViewPackage, 'lib', 'net462', 'Microsoft.Web.WebView2.WinForms.dll')},Microsoft.Web.WebView2.WinForms.dll`,
    `/resource:${path.join(webViewPackage, 'runtimes', 'win-x64', 'native', 'WebView2Loader.dll')},WebView2Loader.dll`,
    path.join(desktopRoot, 'AiCanvasDesktop.cs'),
  ];
  run(cscPath(), args);
  console.log(`Desktop EXE written to: ${outputExe}`);
}

function main() {
  buildFrontend();
  prepareArchives();
  buildDesktopExe();
}

main();
