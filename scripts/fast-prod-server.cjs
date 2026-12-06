/**
 * fast-prod-server.cjs
 * 极速生产版静态与代理服务（由 蓝帽子工坊 · BeretOS 自动配置）
 * 直接托管编译后的 dist/ 静态包（启用 immutable 强缓存 + gzip 压缩）与 Codex Sidecar，
 * 避免 Vite 开发模式并发 400+ 未合并模块请求，实现 <0.3s 秒开。
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const path = require('node:path');
const zlib = require('node:zlib');

const root = path.resolve(__dirname, '..');
const distDir = path.join(root, 'dist');
const sidecarScript = path.join(root, 'scripts', 'codex-sidecar.cjs');
const host = process.env.CANVAS_HOST || '127.0.0.1';
const port = Number(process.env.CANVAS_PORT || 5175);
const sidecarPort = Number(process.env.CODEX_SIDECAR_PORT || 17677);

const MIME = {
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
  '.woff2': 'font/woff2'
};

const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg']);

const PROXIES = [
  { prefix: '/__zhcn-aoke-vip', target: 'https://aii.zhcn-vip-aoke.com' },
  { prefix: '/__zhcn-aoke', target: 'https://ai.zhcn-vip-aoke.com' },
  { prefix: '/__gemini', target: 'https://generativelanguage.googleapis.com' },
  { prefix: '/api', target: 'http://127.0.0.1:8788', keepPrefix: true }
];

let sidecarChild = null;
let server = null;

function isPortOpen(p) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ host: '127.0.0.1', port: p });
    const done = (ok) => {
      sock.removeAllListeners();
      sock.destroy();
      resolve(ok);
    };
    sock.setTimeout(700);
    sock.once('connect', () => done(true));
    sock.once('timeout', () => done(false));
    sock.once('error', () => done(false));
  });
}

function proxyRequest(req, res, rule) {
  const rawUrl = req.url || '/';
  const upstreamPath = rule.keepPrefix ? rawUrl : (rawUrl.slice(rule.prefix.length) || '/');
  const targetUrl = new URL(upstreamPath, rule.target);
  const client = targetUrl.protocol === 'https:' ? https : http;
  const headers = { ...req.headers, host: targetUrl.host };
  delete headers['content-length'];

  const pReq = client.request(
    {
      protocol: targetUrl.protocol,
      hostname: targetUrl.hostname,
      port: targetUrl.port || (targetUrl.protocol === 'https:' ? 443 : 80),
      method: req.method,
      path: `${targetUrl.pathname}${targetUrl.search}`,
      headers
    },
    (pRes) => {
      res.writeHead(pRes.statusCode || 502, pRes.headers);
      pRes.pipe(res);
    }
  );
  pReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: err.message }));
    }
  });
  req.pipe(pReq);
}

async function main() {
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    console.error('[fast-prod] 缺少 dist/index.html，请先执行 vite build');
    process.exit(1);
  }

  if (fs.existsSync(sidecarScript) && !(await isPortOpen(sidecarPort))) {
    sidecarChild = spawn(process.execPath, [sidecarScript], {
      cwd: root,
      env: { ...process.env, CODEX_SIDECAR_HOST: '127.0.0.1', CODEX_SIDECAR_PORT: String(sidecarPort) },
      stdio: 'ignore',
      windowsHide: true
    });
  }

  server = http.createServer((req, res) => {
    const rawUrl = req.url || '/';
    const matchedProxy = PROXIES.find((r) => rawUrl === r.prefix || rawUrl.startsWith(r.prefix + '/') || rawUrl.startsWith(r.prefix + '?'));
    if (matchedProxy) {
      return proxyRequest(req, res, matchedProxy);
    }

    let pathname = '/';
    try {
      pathname = decodeURIComponent(new URL(rawUrl, `http://${host}:${port}`).pathname);
    } catch {
      res.writeHead(400);
      return res.end('Bad Request');
    }

    if (pathname === '/') pathname = '/index.html';
    const rel = pathname.replace(/^\/+/, '');
    let filePath = path.resolve(distDir, rel);
    if (!filePath.startsWith(distDir + path.sep) && filePath !== distDir) {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      // SPA fallback to index.html for client-side routes
      filePath = path.join(distDir, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const isHashedAsset = pathname.startsWith('/assets/');
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache'
    };

    const acceptEnc = String(req.headers['accept-encoding'] || '');
    if (COMPRESSIBLE.has(ext) && /\bgzip\b/i.test(acceptEnc)) {
      headers['Content-Encoding'] = 'gzip';
      headers['Vary'] = 'Accept-Encoding';
      res.writeHead(200, headers);
      fs.createReadStream(filePath).pipe(zlib.createGzip({ level: 6 })).pipe(res);
    } else {
      res.writeHead(200, headers);
      fs.createReadStream(filePath).pipe(res);
    }
  });

  server.listen(port, host, () => {
    console.log(`[fast-prod] 视觉画布生产极速服务已就绪 -> http://${host}:${port}/`);
  });
}

function shutdown() {
  if (sidecarChild && !sidecarChild.killed) sidecarChild.kill();
  if (server) {
    try { server.closeAllConnections?.(); } catch {}
    server.close(() => process.exit(0));
  } else {
    process.exit(0);
  }
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

main().catch((err) => {
  console.error('[fast-prod] 启动失败:', err?.message || err);
  process.exit(1);
});
