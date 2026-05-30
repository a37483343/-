#!/usr/bin/env node

const http = require('node:http');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { spawn, execFile } = require('node:child_process');

const HOST = process.env.CODEX_SIDECAR_HOST || '127.0.0.1';
const PORT = Number(process.env.CODEX_SIDECAR_PORT || 17677);
let codexCommand = process.env.CODEX_CLI_PATH || process.env.CODEX_CLI_COMMAND || 'codex';
let codexCommandVerified = false;
const APP_DIR = process.env.CODEX_SIDECAR_HOME ||
  path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'AI Canvas Codex');
const DEFAULT_CODEX_API_BASE_URL = 'https://api.openai.com/v1';
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const CODEX_DETECT_COMMAND_TIMEOUT_MS = Number(process.env.CODEX_DETECT_COMMAND_TIMEOUT_MS || 5000);
const CODEX_DETECT_TOTAL_TIMEOUT_MS = Number(process.env.CODEX_DETECT_TOTAL_TIMEOUT_MS || 14000);

const sessions = new Map();

const CODEX_MODEL_ALIASES = new Map([
  ['gpt-5.5', 'gpt-5.5'],
  ['gpt-5.4', 'gpt-5.4'],
  ['gpt-5.4-mini', 'gpt-5.4-mini'],
  ['gpt-5.3-codex', 'gpt-5.3-codex'],
  ['gpt-5.2', 'gpt-5.2'],
]);

function normalizeCodexModel(model) {
  const clean = String(model || '').trim();
  if (!clean) return 'gpt-5.5';
  return CODEX_MODEL_ALIASES.get(clean.toLowerCase()) || clean;
}

function normalizeCodexAuthMode(authMode) {
  return authMode === 'independent' ? 'independent' : 'default';
}

function normalizeCodexApiBaseUrl(apiBaseUrl) {
  return String(apiBaseUrl || DEFAULT_CODEX_API_BASE_URL).trim().replace(/\/+$/, '') || DEFAULT_CODEX_API_BASE_URL;
}

function shortHash(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex').slice(0, 16);
}

function tomlString(value) {
  return JSON.stringify(String(value || ''));
}

function independentProfileId(runtime) {
  return `independent-${shortHash(`${runtime.apiBaseUrl}\n${runtime.apiKey}`)}`;
}

function independentCodexHome(runtime) {
  const home = path.join(APP_DIR, 'codex-profiles', independentProfileId(runtime));
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(
    path.join(home, 'config.toml'),
    [
      'model_provider = "canvas-independent"',
      'cli_auth_credentials_store = "file"',
      '',
      '[model_providers.canvas-independent]',
      'name = "Canvas Independent"',
      `base_url = ${tomlString(runtime.apiBaseUrl)}`,
      'env_key = "OPENAI_API_KEY"',
      'wire_api = "responses"',
      '',
    ].join('\n'),
    'utf8',
  );
  fs.writeFileSync(
    path.join(home, 'auth.json'),
    JSON.stringify({
      auth_mode: 'apikey',
      OPENAI_API_KEY: runtime.apiKey,
    }, null, 2),
    'utf8',
  );
  return home;
}

function normalizeCodexRuntime(settings = {}) {
  const authMode = normalizeCodexAuthMode(settings.authMode);
  const model = normalizeCodexModel(settings.model);
  const reasoningEffort = settings.reasoningEffort || 'high';
  if (authMode !== 'independent') {
    return {
      authMode: 'default',
      model,
      reasoningEffort,
      quotaLabel: '',
      key: 'default',
    };
  }

  const apiBaseUrl = normalizeCodexApiBaseUrl(settings.apiBaseUrl);
  const apiKey = String(settings.apiKey || '').trim();
  if (!apiKey) {
    throw new Error('Independent Codex mode requires an API Key.');
  }

  const quotaLabel = String(settings.quotaLabel || '').trim();
  return {
    authMode: 'independent',
    apiBaseUrl,
    apiKey,
    quotaLabel,
    model,
    reasoningEffort,
    key: `independent:${apiBaseUrl}:${shortHash(apiKey)}`,
  };
}

function envForCodexRuntime(runtime) {
  if (runtime.authMode !== 'independent') {
    return process.env;
  }

  const codexHome = independentCodexHome(runtime);
  return {
    ...process.env,
    CODEX_HOME: codexHome,
    OPENAI_API_KEY: runtime.apiKey,
    OPENAI_BASE_URL: runtime.apiBaseUrl,
    CODEX_API_BASE_URL: runtime.apiBaseUrl,
  };
}

function splitCommandLine(command) {
  const text = String(command || '').trim();
  if (!text) {
    return { file: 'codex', args: [] };
  }
  try {
    if (fs.existsSync(text)) {
      return { file: text, args: [] };
    }
  } catch {
    // Fall through to shell-like parsing for commands with arguments.
  }
  const parts = [];
  let current = '';
  let quote = '';
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if ((char === '"' || char === "'") && (!quote || quote === char)) {
      quote = quote ? '' : char;
      continue;
    }
    if (!quote && /\s/.test(char)) {
      if (current) {
        parts.push(current);
        current = '';
      }
      continue;
    }
    current += char;
  }
  if (current) {
    parts.push(current);
  }
  return {
    file: parts[0] || 'codex',
    args: parts.slice(1),
  };
}

function shouldUseShell(command) {
  const parsed = splitCommandLine(command);
  return process.platform === 'win32' && /\.(cmd|bat)$/i.test(parsed.file);
}

function uniqueStrings(items) {
  const seen = new Set();
  return items
    .map((item) => String(item || '').trim())
    .filter(Boolean)
    .filter((item) => {
      const key = process.platform === 'win32' ? item.toLowerCase() : item;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
}

function findExistingCandidate(candidate) {
  if (!candidate || candidate === 'codex') {
    return candidate;
  }
  if (candidate.includes(' @openai/codex') || /\s+-/.test(candidate)) {
    return candidate;
  }
  try {
    return fs.existsSync(candidate) ? candidate : '';
  } catch {
    return '';
  }
}

function commonCodexCandidates() {
  const home = os.homedir();
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  return uniqueStrings([
    codexCommand,
    process.env.CODEX_CLI_PATH,
    process.env.CODEX_CLI_COMMAND,
    process.platform === 'win32' ? 'npx.cmd -y @openai/codex' : 'npx -y @openai/codex',
    'npx -y @openai/codex',
    process.platform === 'win32' ? 'npm.cmd exec --yes @openai/codex --' : 'npm exec --yes @openai/codex --',
    'codex',
    path.join(appData, 'npm', 'codex.cmd'),
    path.join(appData, 'npm', 'codex.ps1'),
    path.join(localAppData, 'Programs', 'codex', 'codex.exe'),
    path.join(localAppData, 'Microsoft', 'WindowsApps', 'codex.exe'),
  ].map(findExistingCandidate));
}

function whereCodexCandidates() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve([]);
      return;
    }
    execFile('where.exe', ['codex'], { windowsHide: true, timeout: 2000 }, (error, stdout) => {
      if (error) {
        resolve([]);
        return;
      }
      resolve(String(stdout || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean));
    });
  });
}

function testCodexCommand(command) {
  return new Promise((resolve) => {
    const parsed = splitCommandLine(command);
    try {
      execFile(
        parsed.file,
        [...parsed.args, '--version'],
        {
          windowsHide: true,
          shell: shouldUseShell(command),
          timeout: CODEX_DETECT_COMMAND_TIMEOUT_MS,
        },
        (error, stdout, stderr) => {
          if (error) {
            resolve({
              available: false,
              command,
              error: `${error.message}${stderr ? `\n${stderr}` : ''}`.trim(),
            });
            return;
          }
          resolve({
            available: true,
            command,
            path: command,
            version: String(stdout || stderr || '').trim(),
          });
        },
      );
    } catch (error) {
      resolve({
        available: false,
        command,
        error: error && error.message ? error.message : String(error),
      });
    }
  });
}

function createId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function now() {
  return new Date().toISOString();
}

function sanitizeProjectId(projectId) {
  return String(projectId || 'default').replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 120) || 'default';
}

function projectWorkspace(projectId) {
  const workspace = path.join(APP_DIR, 'projects', sanitizeProjectId(projectId));
  fs.mkdirSync(path.join(workspace, 'references'), { recursive: true });
  fs.mkdirSync(path.join(workspace, 'outputs'), { recursive: true });
  fs.mkdirSync(path.join(workspace, 'sessions'), { recursive: true });
  return workspace;
}

function jsonResponse(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(payload));
}

function notFound(res) {
  jsonResponse(res, 404, { ok: false, error: 'Not found' });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request body is too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body.'));
      }
    });
    req.on('error', reject);
  });
}

async function detectCodex() {
  const started = Date.now();
  let timedOut = false;
  const candidates = uniqueStrings([
    ...commonCodexCandidates(),
    ...await whereCodexCandidates(),
  ]);
  const checked = [];
  for (const candidate of candidates.length ? candidates : ['codex']) {
    if (Date.now() - started > CODEX_DETECT_TOTAL_TIMEOUT_MS) {
      timedOut = true;
      break;
    }
    const result = await testCodexCommand(candidate);
    checked.push(result);
    if (result.available) {
      codexCommand = result.command;
      codexCommandVerified = true;
      return {
        ...result,
        candidates: checked,
      };
    }
  }
  const first = checked[0] || { available: false, command: codexCommand, error: 'Codex CLI not found.' };
  return {
    ...first,
    available: false,
    command: codexCommand,
    error: timedOut ? 'Codex CLI detection timed out before all candidates were checked.' : first.error,
    candidates: checked,
  };
}

async function ensureCodexCommandAvailable() {
  if (codexCommandVerified) {
    return;
  }
  const result = await detectCodex();
  if (!result.available) {
    throw new Error(result.error || 'Codex CLI is not available.');
  }
}

function pickThreadId(result) {
  if (!result || typeof result !== 'object') {
    return undefined;
  }
  return result.threadId ||
    result.thread_id ||
    result.id ||
    result.thread?.id ||
    result.session?.threadId;
}

function firstString(value, keys) {
  if (!value || typeof value !== 'object') {
    return '';
  }
  for (const key of keys) {
    const candidate = value[key];
    if (typeof candidate === 'string' && candidate) {
      return candidate;
    }
  }
  return '';
}

function extractTextFromItem(item) {
  if (!item || typeof item !== 'object') {
    return '';
  }
  const direct = firstString(item, ['text', 'content', 'message']);
  if (direct) {
    return direct;
  }
  const content = Array.isArray(item.content) ? item.content : Array.isArray(item.parts) ? item.parts : [];
  return content
    .map((part) => (
      typeof part === 'string'
        ? part
        : firstString(part, ['text', 'content', 'message'])
    ))
    .filter(Boolean)
    .join('');
}

function saveImageResultFromItem(item, workspace) {
  const raw = item && typeof item === 'object'
    ? item.result || item.image || item.data || item.base64
    : undefined;
  if (typeof raw !== 'string' || !raw.trim()) {
    return '';
  }
  const match = raw.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
  const mimeType = match ? match[1] : 'image/png';
  const base64 = match ? match[2] : raw;
  const ext = mimeType === 'image/jpeg' ? '.jpg' : mimeType === 'image/webp' ? '.webp' : '.png';
  const outputPath = path.join(workspace, 'outputs', `${createId('codex-image')}${ext}`);
  try {
    fs.writeFileSync(outputPath, Buffer.from(base64, 'base64'));
    return outputPath;
  } catch {
    return '';
  }
}

function isIgnorableCodexStderr(message) {
  const text = String(message || '');
  return (
    text.includes('failed to warm featured plugin ids cache') ||
    text.includes('remote plugin sync request to https://chatgpt.com/backend-api/plugins/featured failed') ||
    text.includes('remote installed plugin bundle sync failed') ||
    text.includes('chatgpt authentication required for remote plugin catalog') ||
    text.includes('failed to load skill ') ||
    text.includes('Failed to create shell snapshot for powershell') ||
    text.includes('Shell snapshot not supported yet for PowerShell')
  );
}

function visibleCodexStderr(message) {
  return String(message || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !isIgnorableCodexStderr(line))
    .join('\n');
}

function codexItemLabel(item) {
  return String(item?.type || item?.kind || item?.title || item?.name || '').trim();
}

function isMessageLikeCodexItem(item) {
  return /^(userMessage|agentMessage|message)$/i.test(codexItemLabel(item));
}

function isReasoningCodexItem(item) {
  return /reasoning|plan/i.test(codexItemLabel(item));
}

function isInternalCodexNotification(method) {
  return (
    method === 'remoteControl/status/changed' ||
    method === 'thread/started' ||
    method === 'thread/updated' ||
    method === 'session/configured' ||
    method.startsWith('mcpServer/startupStatus/')
  );
}

function eventEnvelope(type, session, event) {
  return {
    type,
    projectId: session.projectId,
    sessionId: session.sessionId,
    createdAt: now(),
    ...event,
  };
}

class CodexProjectSession {
  constructor(projectId) {
    this.projectId = projectId;
    this.sessionId = createId('session');
    this.workspace = projectWorkspace(projectId);
    this.proc = null;
    this.stdoutBuffer = '';
    this.pending = new Map();
    this.clients = new Set();
    this.nextRpcId = 1;
    this.initialized = false;
    this.threadId = undefined;
    this.activeTurn = null;
    this.lastSettings = {};
    this.runtimeKey = '';
  }

  broadcast(type, event = {}) {
    const payload = JSON.stringify(eventEnvelope(type, this, event));
    for (const client of this.clients) {
      client.write(`data: ${payload}\n\n`);
    }
  }

  addClient(res) {
    this.clients.add(res);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    res.write(': connected\n\n');
    this.broadcast('transport', { message: 'SSE connected' });
    res.on('close', () => {
      this.clients.delete(res);
    });
  }

  ensureProcess(runtime) {
    if (this.proc && !this.proc.killed && this.runtimeKey && this.runtimeKey !== runtime.key) {
      this.proc.removeAllListeners('error');
      this.proc.removeAllListeners('exit');
      this.proc.stdout?.removeAllListeners('data');
      this.proc.stderr?.removeAllListeners('data');
      this.proc.kill();
      this.proc = null;
      this.initialized = false;
      this.threadId = undefined;
      this.runtimeKey = '';
    }

    if (this.proc && !this.proc.killed) {
      return;
    }

    const parsed = splitCommandLine(codexCommand);
    this.proc = spawn(parsed.file, [...parsed.args, 'app-server'], {
      cwd: this.workspace,
      env: envForCodexRuntime(runtime),
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      shell: shouldUseShell(codexCommand),
    });
    this.initialized = false;
    this.threadId = undefined;
    this.runtimeKey = runtime.key;

    this.proc.stdout.on('data', (chunk) => this.handleStdout(chunk));
    this.proc.stderr.on('data', (chunk) => {
      const message = visibleCodexStderr(chunk.toString('utf8'));
      if (message) {
        this.broadcast('log', { title: 'codex stderr', message: message.slice(0, 4000) });
      }
    });
    this.proc.on('error', (error) => {
      this.rejectAll(error);
      this.broadcast('error', { message: error.message });
      this.proc = null;
      this.initialized = false;
      this.runtimeKey = '';
    });
    this.proc.on('exit', (code, signal) => {
      const message = `codex app-server exited (${code ?? 'no-code'}${signal ? `, ${signal}` : ''})`;
      this.rejectAll(new Error(message));
      this.broadcast('error', { message });
      this.proc = null;
      this.initialized = false;
      this.threadId = undefined;
      this.runtimeKey = '';
    });
  }

  rejectAll(error) {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timeout);
      pending.reject(error);
    }
    this.pending.clear();
    if (this.activeTurn?.reject) {
      this.activeTurn.reject(error);
      this.activeTurn = null;
    }
  }

  rpc(method, params = {}, timeoutMs = 30000, runtime = this.lastSettings.runtime) {
    this.ensureProcess(runtime || normalizeCodexRuntime(this.lastSettings));
    const id = this.nextRpcId++;
    const message = { jsonrpc: '2.0', id, method, params };

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timeout, method });
      this.proc.stdin.write(`${JSON.stringify(message)}\n`, 'utf8', (error) => {
        if (error) {
          clearTimeout(timeout);
          this.pending.delete(id);
          reject(error);
        }
      });
    });
  }

  notify(method, params = {}, runtime = this.lastSettings.runtime) {
    this.ensureProcess(runtime || normalizeCodexRuntime(this.lastSettings));
    this.proc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  }

  async initialize() {
    if (this.initialized) {
      return;
    }
    await this.rpc('initialize', {
      clientInfo: {
        name: 'AI Canvas Codex Sidecar',
        version: '0.1.0',
      },
      capabilities: {
        streaming: true,
        images: true,
      },
    }, 20000);
    this.notify('initialized', {});
    this.initialized = true;
  }

  async start(settings = {}) {
    await ensureCodexCommandAvailable();
    const runtime = normalizeCodexRuntime({
      ...this.lastSettings,
      ...settings,
    });
    this.lastSettings = {
      authMode: runtime.authMode,
      apiBaseUrl: runtime.apiBaseUrl,
      apiKey: runtime.apiKey,
      quotaLabel: runtime.quotaLabel,
      model: runtime.model,
      reasoningEffort: runtime.reasoningEffort,
      runtime,
    };
    this.ensureProcess(runtime);
    await this.initialize();

    if (!this.threadId) {
      const result = await this.rpc('thread/start', {
        cwd: this.workspace,
        model: this.lastSettings.model,
        approvalPolicy: 'never',
        sandbox: 'workspace-write',
        developerInstructions: [
          'You are connected to an infinite AI canvas through a local sidecar.',
          'Use concise responses that can be shown in a canvas side panel or written into a canvas text node.',
          'The browser app passes selected canvas context as text. Do not read outside the workspace unless the user explicitly asks.',
        ].join('\n'),
        ephemeral: false,
      }, 30000, runtime);
      this.threadId = pickThreadId(result) || createId('thread');
    }

    this.broadcast('session', {
      message: 'Codex session ready',
      data: {
        threadId: this.threadId,
        workspace: this.workspace,
        authMode: runtime.authMode,
        apiBaseUrl: runtime.authMode === 'independent' ? runtime.apiBaseUrl : undefined,
        quotaLabel: runtime.quotaLabel,
      },
    });

    return {
      projectId: this.projectId,
      sessionId: this.sessionId,
      threadId: this.threadId,
      workspace: this.workspace,
      status: 'ready',
    };
  }

  async startTurn({ prompt, model, reasoningEffort, authMode, apiBaseUrl, apiKey, quotaLabel, wait = false, timeoutMs = 240000 }) {
    const cleanPrompt = String(prompt || '').trim();
    if (!cleanPrompt) {
      throw new Error('Prompt is required.');
    }

    await this.start({ model, reasoningEffort, authMode, apiBaseUrl, apiKey, quotaLabel });
    const runtime = this.lastSettings.runtime;

    const turnId = createId('turn');
    const turn = {
      id: turnId,
      text: '',
      done: false,
      resolve: null,
      reject: null,
    };
    this.activeTurn = turn;
    this.broadcast('turnStarted', {
      turnId,
      title: 'Codex turn started',
    });

    try {
      await this.rpc('turn/start', {
        threadId: this.threadId,
        cwd: this.workspace,
        model: normalizeCodexModel(model || this.lastSettings.model),
        reasoningEffort: reasoningEffort || this.lastSettings.reasoningEffort,
        summary: 'concise',
        input: [
          {
            type: 'text',
            text: cleanPrompt,
            text_elements: [],
          },
        ],
      }, 30000, runtime);
    } catch (error) {
      if (this.activeTurn === turn) {
        this.activeTurn = null;
      }
      this.broadcast('error', {
        turnId,
        message: error && error.message ? error.message : String(error),
      });
      throw error;
    }

    if (!wait) {
      return { ok: true, turnId };
    }

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        if (this.activeTurn === turn) {
          this.activeTurn = null;
        }
        reject(new Error(`Codex turn timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      turn.resolve = () => {
        clearTimeout(timeout);
        resolve({
          ok: true,
          turnId,
          content: turn.text.trim(),
        });
      };
      turn.reject = (error) => {
        clearTimeout(timeout);
        reject(error);
      };
    });
  }

  interrupt() {
    if (!this.proc || !this.threadId) {
      return { ok: true };
    }
    try {
      this.notify('turn/interrupt', {
        threadId: this.threadId,
        turnId: this.activeTurn?.id,
      });
      this.finishTurn();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  }

  finishTurn() {
    if (!this.activeTurn) {
      return;
    }
    const turn = this.activeTurn;
    this.activeTurn = null;
    this.broadcast('turnComplete', {
      turnId: turn.id,
      text: turn.text,
    });
    if (turn.resolve) {
      turn.resolve();
    }
  }

  handleStdout(chunk) {
    this.stdoutBuffer += chunk.toString('utf8');
    let newlineIndex = this.stdoutBuffer.indexOf('\n');
    while (newlineIndex >= 0) {
      const line = this.stdoutBuffer.slice(0, newlineIndex).trim();
      this.stdoutBuffer = this.stdoutBuffer.slice(newlineIndex + 1);
      if (line) {
        this.handleLine(line);
      }
      newlineIndex = this.stdoutBuffer.indexOf('\n');
    }
  }

  handleLine(line) {
    if (!line.startsWith('{')) {
      this.broadcast('log', { title: 'codex stdout', message: line.slice(0, 4000) });
      return;
    }

    let message;
    try {
      message = JSON.parse(line);
    } catch {
      this.broadcast('log', { title: 'codex stdout', message: line.slice(0, 4000) });
      return;
    }

    if (message.id !== undefined && !message.method) {
      const pending = this.pending.get(message.id);
      if (!pending) {
        return;
      }
      clearTimeout(pending.timeout);
      this.pending.delete(message.id);
      if (message.error) {
        pending.reject(new Error(message.error.message || JSON.stringify(message.error)));
      } else {
        pending.resolve(message.result);
      }
      return;
    }

    if (message.method) {
      this.handleNotification(message.method, message.params || {});
    }
  }

  handleNotification(method, params) {
    const turnId = this.activeTurn?.id || params.turnId || params.turn_id;

    if (isInternalCodexNotification(method)) {
      return;
    }

    if (method === 'turn/started') {
      this.broadcast('turnStarted', { turnId, data: params });
      return;
    }

    if (
      method === 'item/agentMessage/delta' ||
      method === 'item/message/delta' ||
      method.endsWith('/agentMessage/delta')
    ) {
      const delta = firstString(params, ['delta', 'text', 'content']) ||
        firstString(params.item || {}, ['delta', 'text', 'content']);
      if (delta) {
        if (this.activeTurn) {
          this.activeTurn.text += delta;
        }
        this.broadcast('textDelta', { turnId, delta, data: params });
      }
      return;
    }

    if (
      method === 'item/reasoning/summaryTextDelta' ||
      method === 'item/reasoning/textDelta' ||
      method === 'item/plan/delta' ||
      method.includes('/reasoning/')
    ) {
      const delta = firstString(params, ['delta', 'text', 'content']) ||
        firstString(params.item || {}, ['delta', 'text', 'content']);
      if (delta) {
        this.broadcast('thinkingDelta', { turnId, delta, data: params });
      }
      return;
    }

    if (method === 'item/started') {
      const item = params.item || params;
      if (isMessageLikeCodexItem(item) || isReasoningCodexItem(item)) {
        return;
      }
      this.broadcast('toolStart', {
        turnId,
        itemId: item.id,
        title: item.title || item.name || item.type || 'Codex item',
        message: item.command || item.path,
        data: params,
      });
      return;
    }

    if (method === 'item/completed') {
      const item = params.item || params;
      const itemType = String(item.type || item.kind || '');
      if (isMessageLikeCodexItem(item)) {
        const text = extractTextFromItem(item);
        if (text && this.activeTurn && !this.activeTurn.text) {
          this.activeTurn.text += text;
          this.broadcast('textDelta', { turnId, delta: text, data: params });
        }
        return;
      }
      if (isReasoningCodexItem(item)) {
        const text = extractTextFromItem(item);
        if (text) {
          this.broadcast('thinkingDelta', { turnId, delta: text, data: params });
        }
        return;
      }
      if (/image/i.test(itemType)) {
        const imagePath = item.savedPath || item.path || saveImageResultFromItem(item, this.workspace);
        this.broadcast('imageGenerated', {
          turnId,
          itemId: item.id,
          title: item.title || 'Image generated',
          path: imagePath,
          data: params,
        });
      } else {
        this.broadcast('toolStop', {
          turnId,
          itemId: item.id,
          title: item.title || item.name || item.type || 'Codex item',
          message: firstString(item, ['summary', 'status', 'message']),
          data: params,
        });
      }
      return;
    }

    if (method === 'turn/completed' || method === 'turn/complete') {
      this.finishTurn();
      return;
    }

    if (method === 'turn/plan/updated') {
      this.broadcast('thinkingDelta', {
        turnId,
        delta: firstString(params, ['text', 'message']) || '',
        data: params,
      });
      return;
    }

    if (method === 'account/rateLimits/updated' || method === 'thread/tokenUsage/updated') {
      this.broadcast('rateLimits', { turnId, data: params });
      return;
    }

    if (/error|warning/i.test(method)) {
      this.broadcast(method.includes('error') ? 'error' : 'log', {
        turnId,
        title: method,
        message: firstString(params, ['message', 'error', 'text']) || JSON.stringify(params).slice(0, 1000),
        data: params,
      });
      return;
    }

    this.broadcast('log', {
      turnId,
      title: method,
      message: firstString(params, ['message', 'text']) || '',
      data: params,
    });
  }
}

function sessionFor(projectId) {
  const normalizedProjectId = sanitizeProjectId(projectId);
  let session = sessions.get(normalizedProjectId);
  if (!session) {
    session = new CodexProjectSession(normalizedProjectId);
    sessions.set(normalizedProjectId, session);
  }
  return session;
}

function routeProject(url) {
  const match = url.pathname.match(/^\/projects\/([^/]+)(\/.*)$/);
  if (!match) {
    return undefined;
  }
  return {
    projectId: decodeURIComponent(match[1]),
    suffix: match[2],
  };
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url, `http://${HOST}:${PORT}`);

  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      jsonResponse(res, 200, { ok: true, status: 'ready', port: PORT });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/codex/detect') {
      jsonResponse(res, 200, await detectCodex());
      return;
    }

    if (req.method === 'POST' && url.pathname === '/codex/config') {
      const body = await readBody(req);
      const command = String(body.command || '').trim();
      if (!command) {
        jsonResponse(res, 400, { ok: false, error: 'Codex command is required.' });
        return;
      }
      codexCommand = command;
      codexCommandVerified = false;
      for (const session of sessions.values()) {
        if (session.proc && !session.proc.killed) {
          session.proc.kill();
        }
      }
      const result = await detectCodex();
      jsonResponse(res, 200, { ok: true, ...result });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/assets') {
      const rawPath = url.searchParams.get('path') || '';
      const assetPath = path.resolve(rawPath);
      const appRoot = path.resolve(APP_DIR);
      if (!rawPath || !assetPath.startsWith(appRoot) || !fs.existsSync(assetPath)) {
        jsonResponse(res, 404, { ok: false, error: 'Asset not found.' });
        return;
      }
      const ext = path.extname(assetPath).toLowerCase();
      const mimeType = ext === '.jpg' || ext === '.jpeg'
        ? 'image/jpeg'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/png';
      res.writeHead(200, {
        'Content-Type': mimeType,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(assetPath).pipe(res);
      return;
    }

    const projectRoute = routeProject(url);
    if (!projectRoute) {
      notFound(res);
      return;
    }

    const session = sessionFor(projectRoute.projectId);

    if (req.method === 'GET' && projectRoute.suffix === '/events') {
      session.addClient(res);
      return;
    }

    if (req.method !== 'POST') {
      notFound(res);
      return;
    }

    const body = await readBody(req);

    if (projectRoute.suffix === '/session/start') {
      const result = await session.start(body);
      jsonResponse(res, 200, result);
      return;
    }

    if (projectRoute.suffix === '/message') {
      const result = await session.startTurn({
        prompt: body.prompt,
        model: body.model,
        reasoningEffort: body.reasoningEffort,
        authMode: body.authMode,
        apiBaseUrl: body.apiBaseUrl,
        apiKey: body.apiKey,
        quotaLabel: body.quotaLabel,
        wait: false,
      });
      jsonResponse(res, 200, result);
      return;
    }

    if (projectRoute.suffix === '/turn') {
      const result = await session.startTurn({
        prompt: body.prompt,
        model: body.model,
        reasoningEffort: body.reasoningEffort,
        authMode: body.authMode,
        apiBaseUrl: body.apiBaseUrl,
        apiKey: body.apiKey,
        quotaLabel: body.quotaLabel,
        wait: true,
        timeoutMs: Number(body.timeoutMs || 240000),
      });
      jsonResponse(res, 200, result);
      return;
    }

    if (projectRoute.suffix === '/interrupt') {
      jsonResponse(res, 200, session.interrupt());
      return;
    }

    notFound(res);
  } catch (error) {
    jsonResponse(res, 500, {
      ok: false,
      error: error && error.message ? error.message : String(error),
    });
  }
});

server.listen(PORT, HOST, () => {
  fs.mkdirSync(APP_DIR, { recursive: true });
  console.log(`Codex Sidecar listening on http://${HOST}:${PORT}`);
  console.log(`Codex command: ${codexCommand}`);
  console.log(`Workspace root: ${APP_DIR}`);
});

function shutdown() {
  for (const session of sessions.values()) {
    if (session.proc && !session.proc.killed) {
      session.proc.kill();
    }
  }
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
