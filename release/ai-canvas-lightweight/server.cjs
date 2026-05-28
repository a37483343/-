const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const path = require('node:path');

const root = path.join(__dirname, 'public');
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 5176);
const geminiOrigin = 'https://generativelanguage.googleapis.com';

const mimeTypes = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.webp', 'image/webp'],
]);

function send(response, statusCode, body, headers = {}) {
  response.writeHead(statusCode, {
    'Cache-Control': 'no-store',
    ...headers,
  });
  response.end(body);
}

function resolvePublicFile(urlPath) {
  const decodedPath = decodeURIComponent(urlPath.split('?')[0]);
  const cleanPath = decodedPath === '/' ? '/index.html' : decodedPath;
  const filePath = path.normalize(path.join(root, cleanPath));

  const relativePath = path.relative(root, filePath);
  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    return undefined;
  }

  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    return filePath;
  }

  if (path.extname(cleanPath) === '') {
    return path.join(root, 'index.html');
  }

  return undefined;
}

function proxyGemini(request, response) {
  const targetPath = request.url.replace(/^\/__gemini/, '') || '/';
  const target = new URL(targetPath, geminiOrigin);
  const headers = { ...request.headers, host: target.host };

  delete headers.connection;
  delete headers['accept-encoding'];

  const proxyRequest = https.request(
    target,
    {
      method: request.method,
      headers,
    },
    (proxyResponse) => {
      response.writeHead(proxyResponse.statusCode || 502, {
        ...proxyResponse.headers,
        'access-control-allow-origin': '*',
      });
      proxyResponse.pipe(response);
    },
  );

  proxyRequest.on('error', (error) => {
    send(response, 502, JSON.stringify({ error: error.message }), {
      'Content-Type': 'application/json; charset=utf-8',
    });
  });
  proxyRequest.setTimeout(45000, () => {
    proxyRequest.destroy(new Error('Gemini proxy request timed out.'));
  });

  request.pipe(proxyRequest);
}

function serveFile(request, response) {
  const filePath = resolvePublicFile(request.url);
  if (!filePath) {
    send(response, 404, 'Not found');
    return;
  }

  const extension = path.extname(filePath).toLowerCase();
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => send(response, 404, 'Not found'));
  response.writeHead(200, {
    'Content-Type': mimeTypes.get(extension) || 'application/octet-stream',
    'Cache-Control': extension === '.html' ? 'no-store' : 'public, max-age=31536000, immutable',
  });
  stream.pipe(response);
}

const server = http.createServer((request, response) => {
  if (request.method === 'OPTIONS') {
    send(response, 204, '', {
      'Access-Control-Allow-Headers': request.headers['access-control-request-headers'] || '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'Access-Control-Allow-Origin': '*',
    });
    return;
  }

  if (request.url.startsWith('/__gemini')) {
    proxyGemini(request, response);
    return;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    send(response, 405, 'Method not allowed');
    return;
  }

  serveFile(request, response);
});

server.listen(port, host, () => {
  console.log(`AI canvas is running at http://${host}:${port}/`);
});
