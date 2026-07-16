import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';

export function wait(ms) {
  return new Promise((resolveWait) => setTimeout(resolveWait, ms));
}

export function findBrowser() {
  const candidates = [
    process.env.CANVAS_SMOKE_BROWSER,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);

  return candidates.find((candidate) => existsSync(candidate));
}

export function getFreePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => {
        if (!address || typeof address === 'string') {
          reject(new Error('Could not allocate a smoke browser port.'));
          return;
        }
        resolvePort(address.port);
      });
    });
  });
}

export async function fetchJson(url, options = {}, timeout = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, {
      ...options,
      signal: options.signal ?? controller.signal,
    });
    if (!response.ok) {
      throw new Error(`${url} returned ${response.status}`);
    }
    return response.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function waitForCdp(port) {
  const versionUrl = `http://127.0.0.1:${port}/json/version`;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      await fetchJson(versionUrl, {}, 500);
      return;
    } catch {
      await wait(250);
    }
  }
  throw new Error('Timed out waiting for the smoke browser DevTools endpoint.');
}

export function launchSmokeBrowser(browser, port, profileDir, options = {}) {
  const browserArguments = [
    '--headless=new',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-default-apps',
    '--disable-sync',
    '--hide-scrollbars',
    '--no-first-run',
    '--window-size=1440,1000',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profileDir}`,
    'about:blank',
  ];
  if (options.disableGpu !== false) {
    browserArguments.splice(1, 0, '--disable-gpu');
  }
  const browserProcess = spawn(browser, browserArguments, {
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
  });

  const browserErrors = [];
  browserProcess.stderr.on('data', (chunk) => {
    const text = String(chunk).trim();
    if (text) {
      browserErrors.push(text);
    }
  });

  return { browserProcess, browserErrors };
}

export function waitForProcessExit(childProcess, timeout = 5000) {
  if (childProcess.exitCode !== null || childProcess.signalCode) {
    return Promise.resolve();
  }
  return new Promise((resolveWait) => {
    const timer = setTimeout(resolveWait, timeout);
    childProcess.once('exit', () => {
      clearTimeout(timer);
      resolveWait();
    });
  });
}

export async function removeProfileDir(profileDir, { artifactsDir, keepProfile }) {
  if (keepProfile || !profileDir.startsWith(artifactsDir)) {
    return;
  }
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      rmSync(profileDir, { recursive: true, force: true });
      return;
    } catch (error) {
      if (attempt === 4) {
        console.warn(`Could not remove smoke browser profile: ${error.message}`);
        return;
      }
      await wait(300);
    }
  }
}
