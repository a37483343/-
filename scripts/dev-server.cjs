const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const logFile = path.join(root, 'bg5175.log');
const errFile = path.join(root, 'bg5175.err.log');
const pidFile = path.join(root, '.dev-server.pid');
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');

const out = fs.openSync(logFile, 'a');
const err = fs.openSync(errFile, 'a');
let currentChild = null;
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

function isPortReachable() {
  return new Promise((resolve) => {
    const net = require('node:net');
    const socket = net.createConnection({ host: '127.0.0.1', port: 5175 });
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

async function start() {
  if (await isPortReachable()) {
    stamp('Port 5175 is already reachable; supervisor will check again in 5000ms.');
    setTimeout(start, 5000);
    return;
  }

  stamp('Starting Vite on http://127.0.0.1:5175/');
  currentChild = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', '5175', '--strictPort'], {
    cwd: root,
    stdio: ['ignore', out, err],
    windowsHide: true,
  });

  currentChild.on('error', (error) => {
    stamp(`Failed to start Vite: ${error.message}`);
  });

  currentChild.on('exit', (code, signal) => {
    if (stopping) {
      return;
    }
    stamp(`Vite exited with code=${code} signal=${signal}. Restarting in 1500ms.`);
    currentChild = null;
    setTimeout(start, 1500);
  });
}

function shutdown() {
  stopping = true;
  if (currentChild) {
    currentChild.kill();
  }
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
