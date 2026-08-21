const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const logFile = path.join(root, 'bg5175.log');
const errFile = path.join(root, 'bg5175.err.log');
const pidFile = path.join(root, '.dev-server.pid');
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const tsxBin = path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const businessServerEntry = path.join(root, 'server', 'src', 'index.ts');
const sidecarScript = path.join(root, 'scripts', 'codex-sidecar.cjs');
const SIDECAR_RESTART_DEBOUNCE_MS = 500;

const out = fs.openSync(logFile, 'a');
const err = fs.openSync(errFile, 'a');
let currentViteChild = null;
let currentBusinessServerChild = null;
let currentSidecarChild = null;
let sidecarRestartTimer = null;
let stopping = false;

function stamp(message) {
  fs.writeSync(out, `\n[${new Date().toISOString()}] ${message}\n`);
}

function writePid() {
  try {
    fs.writeFileSync(pidFile, String(process.pid), 'ascii');
  } catch (error) {
    stamp(`Failed to write PID file: ${error.message}`);
  }
}

function isPortReachable(port) {
  return new Promise((resolve) => {
    const net = require('node:net');
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const done = (reachable) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(reachable);
    };
    socket.setTimeout(1000);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function startVite() {
  if (await isPortReachable(5175)) {
    stamp('Port 5175 is already reachable; Vite supervisor stays idle.');
    return;
  }

  stamp('Starting Vite on http://127.0.0.1:5175/');
  currentViteChild = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', '5175', '--strictPort'], {
    cwd: root,
    stdio: ['ignore', out, err],
    windowsHide: true,
  });

  currentViteChild.on('error', (error) => {
    stamp(`Failed to start Vite: ${error.message}`);
  });

  currentViteChild.on('exit', (code, signal) => {
    if (stopping) {
      return;
    }
    stamp(`Vite exited with code=${code} signal=${signal}. Restarting in 1500ms.`);
    currentViteChild = null;
    setTimeout(startVite, 1500);
  });
}

async function startBusinessServer() {
  if (await isPortReachable(8788)) {
    stamp('Port 8788 is already reachable; business server supervisor stays idle.');
    return;
  }

  stamp('Starting business account server on http://127.0.0.1:8788/');
  currentBusinessServerChild = spawn(
    process.execPath,
    [tsxBin, 'watch', businessServerEntry],
    {
      cwd: root,
      stdio: ['ignore', out, err],
      windowsHide: true,
    },
  );

  currentBusinessServerChild.on('error', (error) => {
    stamp(`Failed to start business server: ${error.message}`);
  });

  currentBusinessServerChild.on('exit', (code, signal) => {
    if (stopping) {
      return;
    }
    stamp(`Business server exited with code=${code} signal=${signal}. Restarting in 1500ms.`);
    currentBusinessServerChild = null;
    setTimeout(startBusinessServer, 1500);
  });
}

async function startSidecar() {
  if (await isPortReachable(17677)) {
    stamp('Port 17677 is already reachable; Codex Sidecar supervisor stays idle.');
    return;
  }

  stamp('Starting Codex Sidecar on http://127.0.0.1:17677/');
  currentSidecarChild = spawn(process.execPath, [sidecarScript], {
    cwd: root,
    stdio: ['ignore', out, err],
    windowsHide: true,
  });

  currentSidecarChild.on('error', (error) => {
    stamp(`Failed to start Codex Sidecar: ${error.message}`);
  });

  currentSidecarChild.on('exit', (code, signal) => {
    if (stopping) {
      return;
    }
    stamp(`Codex Sidecar exited with code=${code} signal=${signal}. Restarting in 1500ms.`);
    currentSidecarChild = null;
    setTimeout(startSidecar, 1500);
  });
}

function scheduleSidecarRestart(reason) {
  if (stopping) {
    return;
  }
  if (sidecarRestartTimer) {
    clearTimeout(sidecarRestartTimer);
  }
  sidecarRestartTimer = setTimeout(() => {
    sidecarRestartTimer = null;
    restartSidecar(reason);
  }, SIDECAR_RESTART_DEBOUNCE_MS);
}

function restartSidecar(reason) {
  if (stopping) {
    return;
  }
  stamp(`${reason}. Restarting Codex Sidecar.`);
  if (currentSidecarChild && !currentSidecarChild.killed) {
    currentSidecarChild.kill();
    return;
  }
  currentSidecarChild = null;
  void startSidecar();
}

function watchSidecarSources() {
  fs.watchFile(sidecarScript, { interval: 1000 }, (current, previous) => {
    if (current.mtimeMs === previous.mtimeMs && current.size === previous.size) {
      return;
    }
    scheduleSidecarRestart('Codex Sidecar source changed');
  });
  stamp('Watching Codex Sidecar source for automatic restarts.');
}

function start() {
  void startVite();
  void startBusinessServer();
  void startSidecar();
  watchSidecarSources();
}

function shutdown() {
  stopping = true;
  if (currentViteChild) {
    currentViteChild.kill();
  }
  if (currentBusinessServerChild) {
    currentBusinessServerChild.kill();
  }
  if (currentSidecarChild) {
    currentSidecarChild.kill();
  }
  if (sidecarRestartTimer) {
    clearTimeout(sidecarRestartTimer);
  }
  fs.unwatchFile(sidecarScript);
  try {
    fs.unlinkSync(pidFile);
  } catch {
    // ignore cleanup errors
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

writePid();
start();
setInterval(() => {}, 60 * 60 * 1000);
