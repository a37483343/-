const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const distDir = path.join(root, 'dist');
const sidecarScript = path.join(root, 'scripts', 'codex-sidecar.cjs');
const webHost = process.env.CANVAS_HOST || '127.0.0.1';
const preferredWebPort = Number(process.env.CANVAS_PORT || 5175);
const sidecarHost = process.env.CODEX_SIDECAR_HOST || '127.0.0.1';
const sidecarPort = Number(process.env.CODEX_SIDECAR_PORT || 17677);
const logFile = path.join(root, 'canvas-launcher.log');
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};
const fixedApiProxies = [
  { prefix: '/__zhcn-aoke-vip', target: 'https://aii.zhcn-vip-aoke.com' },
  { prefix: '/__zhcn-aoke', target: 'https://ai.zhcn-vip-aoke.com' },
];

let sidecarChild = null;
let staticServer = null;
let stopping = false;

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  console.log(line);
  try {
    fs.appendFileSync(logFile, `${line}\n`, 'utf8');
  } catch {
    // Logging must never block startup.
  }
}

function portReachable(host, port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const finish = (reachable) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(reachable);
    };
    socket.setTimeout(900);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

function sidecarReady() {
  return new Promise((resolve) => {
    const request = http.request({
      host: sidecarHost,
      port: sidecarPort,
      path: '/health',
      method: 'GET',
      timeout: 1200,
    }, (response) => {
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

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function waitForSidecarReady(timeoutMs = 8000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await sidecarReady()) {
      return true;
    }
    await sleep(350);
  }
  return false;
}

async function findFreePort(startPort) {
  for (let port = startPort; port < startPort + 20; port += 1) {
    if (!await portReachable(webHost, port)) {
      return port;
    }
  }
  throw new Error(`No free local web port found from ${startPort} to ${startPort + 19}.`);
}

function safeFilePath(urlPath) {
  const cleanPath = decodeURIComponent(urlPath.split('?')[0] || '/');
  const relativePath = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
  const filePath = path.resolve(distDir, relativePath);
  const distRoot = path.resolve(distDir);
  if (!filePath.startsWith(`${distRoot}${path.sep}`) && filePath !== distRoot) {
    return path.join(distDir, 'index.html');
  }
  return filePath;
}

function proxyApiRequest(req, res, proxy) {
  const upstreamUrl = new URL((req.url || '/').replace(proxy.prefix, '') || '/', proxy.target);
  const headers = { ...req.headers, host: upstreamUrl.host };
  delete headers.connection;
  delete headers.origin;
  delete headers.referer;

  const upstreamRequest = https.request(upstreamUrl, {
    method: req.method,
    headers,
  }, (upstreamResponse) => {
    res.writeHead(upstreamResponse.statusCode || 502, upstreamResponse.headers);
    upstreamResponse.pipe(res);
  });
  upstreamRequest.on('error', (error) => {
    if (!res.headersSent) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    res.end(JSON.stringify({ error: `Local API proxy failed: ${error.message}` }));
  });
  req.pipe(upstreamRequest);
}

function startStaticServer(port) {
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error('dist/index.html not found. Run npm run build before sending this canvas package.');
  }

  staticServer = http.createServer((req, res) => {
    const proxy = fixedApiProxies.find(({ prefix }) => (
      req.url === prefix || req.url?.startsWith(`${prefix}/`) || req.url?.startsWith(`${prefix}?`)
    ));
    if (proxy) {
      proxyApiRequest(req, res, proxy);
      return;
    }

    const filePath = safeFilePath(req.url || '/');
    const fallbackPath = path.join(distDir, 'index.html');
    const resolvedPath = fs.existsSync(filePath) && fs.statSync(filePath).isFile()
      ? filePath
      : fallbackPath;
    const ext = path.extname(resolvedPath).toLowerCase();
    res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
    if (ext === '.html') {
      res.setHeader('Cache-Control', 'no-store');
    }
    fs.createReadStream(resolvedPath)
      .on('error', () => {
        res.statusCode = 500;
        res.end('Cannot read canvas asset.');
      })
      .pipe(res);
  });

  return new Promise((resolve, reject) => {
    staticServer.once('error', reject);
    staticServer.listen(port, webHost, () => {
      staticServer.off('error', reject);
      resolve(`http://${webHost}:${port}/`);
    });
  });
}

async function startSidecar() {
  if (await sidecarReady()) {
    log(`Codex Sidecar already ready at http://${sidecarHost}:${sidecarPort}/health`);
    return;
  }
  if (await portReachable(sidecarHost, sidecarPort)) {
    log(`Port ${sidecarPort} is busy but /health is not ready. The canvas will show the connection error.`);
    return;
  }

  log(`Starting Codex Sidecar at http://${sidecarHost}:${sidecarPort}/`);
  sidecarChild = spawn(process.execPath, [sidecarScript], {
    cwd: root,
    env: {
      ...process.env,
      CODEX_SIDECAR_HOST: sidecarHost,
      CODEX_SIDECAR_PORT: String(sidecarPort),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  sidecarChild.stdout.on('data', (chunk) => log(`sidecar: ${chunk.toString('utf8').trim()}`));
  sidecarChild.stderr.on('data', (chunk) => log(`sidecar error: ${chunk.toString('utf8').trim()}`));
  sidecarChild.on('error', (error) => log(`Failed to start Codex Sidecar: ${error.message}`));
  sidecarChild.on('exit', (code, signal) => {
    if (stopping) {
      return;
    }
    log(`Codex Sidecar exited (${code ?? 'no-code'}${signal ? `, ${signal}` : ''}).`);
    sidecarChild = null;
  });
  if (await waitForSidecarReady()) {
    log('Codex Sidecar health check passed.');
  } else {
    log('Codex Sidecar started but did not pass health check before the canvas opened.');
  }
}

function openBrowser(url) {
  const platform = process.platform;
  const command = platform === 'win32'
    ? (process.env.ComSpec || 'cmd.exe')
    : platform === 'darwin'
      ? 'open'
      : 'xdg-open';
  const args = platform === 'win32'
    ? ['/d', '/c', 'start', '""', url]
    : [url];
  const child = spawn(command, args, {
    cwd: root,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
}

function shutdown() {
  stopping = true;
  if (sidecarChild && !sidecarChild.killed) {
    sidecarChild.kill();
  }
  if (staticServer) {
    staticServer.close();
  }
  process.exit(0);
}

async function main() {
  await startSidecar();
  const port = await findFreePort(preferredWebPort);
  const url = await startStaticServer(port);
  log(`Canvas ready at ${url}`);
  openBrowser(url);
  log('Keep this window open while using the canvas.');
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

main().catch((error) => {
  log(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
