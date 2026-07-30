import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const normalizeModuleId = (id: string) => id.replace(/\\/g, '/');
const CODEX_SIDECAR_DEV_START_PATH = '/__canvas/codex-sidecar/start';

function codexSidecarDevStarter(): Plugin {
  const host = process.env.CODEX_SIDECAR_HOST || '127.0.0.1';
  const port = Number(process.env.CODEX_SIDECAR_PORT || 17677);
  const sidecarUrl = `http://${host}:${port}`;
  const sidecarScript = path.resolve(process.cwd(), 'scripts', 'codex-sidecar.cjs');
  let sidecarChild: ChildProcess | undefined;
  let startPromise: Promise<boolean> | undefined;

  function sidecarHealth(timeoutMs = 1200) {
    return new Promise<boolean>((resolve) => {
      const request = http.request({
        host,
        port,
        path: '/health',
        method: 'GET',
        timeout: timeoutMs,
      }, (response) => {
        let body = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => {
          body += chunk;
        });
        response.on('end', () => {
          resolve(
            response.statusCode === 200 &&
            body.includes('ai-canvas-codex-sidecar'),
          );
        });
      });
      request.on('timeout', () => {
        request.destroy();
        resolve(false);
      });
      request.on('error', () => resolve(false));
      request.end();
    });
  }

  async function waitForSidecar(timeoutMs = 12000) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      if (await sidecarHealth(1200)) {
        return true;
      }
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
    return false;
  }

  async function startSidecar() {
    if (await sidecarHealth()) {
      return true;
    }
    if (startPromise) {
      return startPromise;
    }
    startPromise = (async () => {
      if (!sidecarChild || sidecarChild.killed || sidecarChild.exitCode !== null) {
        const child = spawn(process.execPath, [sidecarScript], {
          cwd: process.cwd(),
          detached: true,
          env: {
            ...process.env,
            CODEX_SIDECAR_HOST: host,
            CODEX_SIDECAR_PORT: String(port),
          },
          stdio: 'ignore',
          windowsHide: true,
        });
        child.once('exit', () => {
          if (sidecarChild === child) {
            sidecarChild = undefined;
          }
        });
        child.once('error', () => {
          if (sidecarChild === child) {
            sidecarChild = undefined;
          }
        });
        sidecarChild = child;
        child.unref();
      }
      return waitForSidecar();
    })().finally(() => {
      startPromise = undefined;
    });
    return startPromise;
  }

  return {
    name: 'ai-canvas-codex-sidecar-dev-starter',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(CODEX_SIDECAR_DEV_START_PATH, async (req, res) => {
        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed.' }));
          return;
        }
        try {
          const alreadyReady = await sidecarHealth();
          const ok = alreadyReady || await startSidecar();
          res.statusCode = ok ? 200 : 503;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({
            ok,
            started: !alreadyReady && ok,
            url: sidecarUrl,
            error: ok ? undefined : 'Codex Sidecar did not become healthy before timeout.',
          }));
        } catch (error) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({
            ok: false,
            url: sidecarUrl,
            error: error instanceof Error ? error.message : String(error),
          }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), codexSidecarDevStarter()],
  resolve: {
    alias: [
      {
        find: /^three$/,
        replacement: path.resolve(process.cwd(), 'node_modules', 'three', 'src', 'Three.js'),
      },
    ],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const moduleId = normalizeModuleId(id);

          if (
            moduleId.includes('/node_modules/react') ||
            moduleId.includes('/node_modules/react-dom') ||
            moduleId.includes('/node_modules/scheduler')
          ) {
            return 'react-vendor';
          }

          if (moduleId.includes('/node_modules/zustand')) {
            return 'state-vendor';
          }

          if (moduleId.includes('/node_modules/three/examples/jsm/loaders/')) {
            return 'three-loaders';
          }

          if (moduleId.includes('/node_modules/three/examples/jsm/')) {
            return 'three-extras';
          }

          if (moduleId.includes('/node_modules/three/src/')) {
            if (
              moduleId.endsWith('/Three.js') ||
              moduleId.endsWith('/Three.Core.js') ||
              moduleId.endsWith('/Three.Legacy.js')
            ) {
              return 'three-namespace';
            }
            if (
              moduleId.endsWith('/renderers/shaders/UniformsUtils.js') ||
              moduleId.endsWith('/renderers/shaders/ShaderChunk/default_vertex.glsl.js') ||
              moduleId.endsWith('/renderers/shaders/ShaderChunk/default_fragment.glsl.js') ||
              moduleId.endsWith('/extras/DataUtils.js') ||
              moduleId.endsWith('/extras/ImageUtils.js')
            ) {
              return 'three-core';
            }
            if (
              moduleId.includes('/renderers/') ||
              moduleId.endsWith('/extras/PMREMGenerator.js')
            ) {
              return 'three-renderer';
            }
            if (
              moduleId.includes('/animation/') ||
              moduleId.includes('/audio/') ||
              moduleId.includes('/loaders/')
            ) {
              return 'three-runtime';
            }
            if (
              moduleId.includes('/geometries/') ||
              moduleId.includes('/extras/')
            ) {
              return 'three-geometry';
            }
            if (moduleId.includes('/helpers/')) {
              return 'three-helpers';
            }
            return 'three-core';
          }

          if (moduleId.includes('/node_modules/three/')) {
            return 'three-core';
          }

          if (moduleId.includes('/node_modules/@react-three/')) {
            return 'react-three-vendor';
          }

          if (
            moduleId.includes('/src/components/canvas/nodes/api/') &&
            !moduleId.endsWith('/src/components/canvas/nodes/api/ApiCanvasNodeCard.tsx')
          ) {
            return 'api-settings-panel';
          }

          if (
            moduleId.includes('/src/canvas/workflow/codex-image/') ||
            moduleId.includes('/src/canvas/workflow/useWorkflowCanvasCodexImageWorkflow')
          ) {
            return 'codex-image-workflow';
          }

          if (
            moduleId.endsWith('/src/components/CodexSidecarPanel.tsx') ||
            moduleId.includes('/src/components/codex/')
          ) {
            return 'codex-sidecar-ui';
          }

          if (moduleId.includes('/src/canvas/layers/NodeLayer')) {
            return 'canvas-node-layer';
          }

          if (
            moduleId.includes('/src/components/canvas/CanvasNodeCard') ||
            moduleId.includes('/src/components/canvas/nodes/views/') ||
            moduleId.includes('/src/components/canvas/nodes/hooks/')
          ) {
            return 'canvas-node-card';
          }

          if (
            moduleId.includes('/src/services/llm/') ||
            moduleId.endsWith('/src/services/imageGeneration.ts')
          ) {
            return 'ai-services';
          }
        },
      },
    },
  },
  server: {
    watch: {
      ignored: [
        '**/.git/**',
        '**/node_modules/**',
        '**/dist/**',
        '**/artifacts/**',
        '**/output/**',
        '**/.npm-cache/**',
        '**/_codex_git_repo/**',
      ],
    },
    proxy: {
      '/__gemini': {
        target: 'https://generativelanguage.googleapis.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/__gemini/, ''),
      },
      '/__geeknow': {
        target: 'https://www.geeknow.top',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/__geeknow/, ''),
      },
      '/__zhcn-aoke-vip': {
        target: 'https://aii.zhcn-vip-aoke.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/__zhcn-aoke-vip/, ''),
      },
      '/__zhcn-aoke': {
        target: 'https://ai.zhcn-vip-aoke.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/__zhcn-aoke/, ''),
      },
    },
  },
});
