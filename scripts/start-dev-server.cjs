const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const supervisorScript = path.join(root, 'scripts', 'dev-server.cjs');
const pidFile = path.join(root, '.dev-server.pid');
const url = 'http://127.0.0.1:5175/';

function isDevServerReachable() {
  return new Promise((resolve) => {
    const request = http.request(url, { method: 'HEAD', timeout: 1500 }, (response) => {
      response.resume();
      resolve(response.statusCode >= 200 && response.statusCode < 500);
    });

    request.on('timeout', () => {
      request.destroy();
      resolve(false);
    });
    request.on('error', () => resolve(false));
    request.end();
  });
}

function writePid(pid) {
  fs.writeFileSync(pidFile, String(pid), 'ascii');
}

async function main() {
  if (await isDevServerReachable()) {
    console.log(`Dev server is already reachable at ${url}`);
    return;
  }

  const child = spawn(process.execPath, [supervisorScript], {
    cwd: root,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });

  writePid(child.pid);
  child.unref();
  console.log(`Started hidden dev server supervisor PID ${child.pid}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
