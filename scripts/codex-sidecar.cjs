#!/usr/bin/env node

const http = require('node:http');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { spawn, execFile, execFileSync } = require('node:child_process');
const {
  buildArkSeedanceVideoBody,
  buildGrokRelayVideoBody,
  buildSeedanceRelayVideoBody,
  generateGoogleVeoVideo,
  generateKlingVideo,
  generateXaiGrpcVideo,
  testGoogleVeoProvider,
  testKlingProvider,
  testXaiGrpcProvider,
} = require('./video-adapters.cjs');
const {
  generateMiniMaxH3Video,
  testMiniMaxH3Provider,
} = require('./video-adapters/minimax-h3.cjs');
const {
  generateGoogleOmniVideo,
  testGoogleOmniProvider,
} = require('./video-adapters/google-omni.cjs');
const {
  discoverRunningHubH3Apps,
  generateRunningHubVideo,
  inspectRunningHubApp,
  testRunningHubProvider,
} = require('./video-adapters/runninghub.cjs');
const { cleanVideoBaseUrl, joinVideoUrl } = require('./video-url-utils.cjs');
const { createVideoJobManager } = require('./video-job-manager.cjs');
const { createVideoMediaUploader } = require('./video-media-upload.cjs');

const HOST = process.env.CODEX_SIDECAR_HOST || '127.0.0.1';
const PORT = Number(process.env.CODEX_SIDECAR_PORT || 17677);
const SIDECAR_VERSION = '0.3.5';
const SIDECAR_STARTED_AT = new Date().toISOString();
let codexCommand = process.env.CODEX_CLI_PATH || process.env.CODEX_CLI_COMMAND || 'codex';
let codexCommandVerified = false;
let codexDetectCache = null;
let codexDetectRefreshPromise = null;
let rejectedCodexCommandKeys = new Set();
const APP_DIR = process.env.CODEX_SIDECAR_HOME ||
  path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'AI Canvas Codex');
const DEFAULT_CODEX_API_BASE_URL = 'https://api.openai.com/v1';
const MAX_BODY_BYTES = Number(process.env.CODEX_SIDECAR_MAX_BODY_BYTES || 2 * 1024 * 1024);
const MAX_REFERENCE_IMAGE_BODY_BYTES = Number(process.env.CODEX_REFERENCE_IMAGE_BODY_MAX_BYTES || 32 * 1024 * 1024);
const MAX_VIDEO_BODY_BYTES = Number(process.env.CANVAS_VIDEO_BODY_MAX_BYTES || 64 * 1024 * 1024);
const MAX_VIDEO_DOWNLOAD_BYTES = Number(process.env.CANVAS_VIDEO_DOWNLOAD_MAX_BYTES || 220 * 1024 * 1024);
const VIDEO_POLL_INTERVAL_MS = Number(process.env.CANVAS_VIDEO_POLL_INTERVAL_MS || 3000);
const VIDEO_POLL_TIMEOUT_MS = Number(process.env.CANVAS_VIDEO_POLL_TIMEOUT_MS || 900000);
const MAX_SKILL_IMPORT_BYTES = Number(process.env.CODEX_SKILL_IMPORT_MAX_BYTES || 8 * 1024 * 1024);
const MAX_SKILL_IMPORT_FILES = Number(process.env.CODEX_SKILL_IMPORT_MAX_FILES || 160);
const CODEX_DETECT_COMMAND_TIMEOUT_MS = Number(process.env.CODEX_DETECT_COMMAND_TIMEOUT_MS || 30000);
const CODEX_DETECT_TOTAL_TIMEOUT_MS = Number(process.env.CODEX_DETECT_TOTAL_TIMEOUT_MS || 90000);
const CODEX_FAST_DETECT_COMMAND_TIMEOUT_MS = Number(process.env.CODEX_FAST_DETECT_COMMAND_TIMEOUT_MS || 4000);
const CODEX_INITIALIZE_TIMEOUT_MS = Number(process.env.CODEX_INITIALIZE_TIMEOUT_MS || 45000);
const SSE_HEARTBEAT_MS = Number(process.env.CODEX_SIDECAR_HEARTBEAT_MS || 15000);
const IMAGE_ARTIFACT_SETTLE_MS = Number(process.env.CODEX_IMAGE_ARTIFACT_SETTLE_MS || 0);
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const SKILL_FILE_NAME = 'SKILL.md';
const SKILL_DISCOVERY_MAX_DEPTH = Number(process.env.CODEX_SKILL_DISCOVERY_MAX_DEPTH || 10);
const SELECTED_SKILL_CONTEXT_CHARS = Number(process.env.CODEX_SELECTED_SKILL_CONTEXT_CHARS || 24000);
const SELECTED_SKILL_WORKSPACE_DIR = '.canvas-codex-skills';
const SKILL_COPY_IGNORED_DIRS = new Set(['.git', '.venv', 'venv', 'node_modules', 'dist', 'build', '__pycache__']);
const SKILL_IMPORT_ROOT_DIR = 'canvas-imports';
const SKILL_CREATE_ROOT_DIR = 'canvas-created';
const SKILL_IMPORT_TEXT_EXTENSIONS = new Set([
  '',
  '.md',
  '.txt',
  '.json',
  '.toml',
  '.yaml',
  '.yml',
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.mjs',
  '.cjs',
  '.py',
  '.ps1',
  '.sh',
  '.bat',
  '.cmd',
  '.html',
  '.css',
]);

const sessions = new Map();

const CODEX_MODEL_ALIASES = new Map([
  ['gpt-5.6', 'gpt-5.6-sol'],
  ['gpt-5.6-sol', 'gpt-5.6-sol'],
  ['gpt-5.6-terra', 'gpt-5.6-terra'],
  ['gpt-5.6-luna', 'gpt-5.6-luna'],
  ['gpt-5.5', 'gpt-5.5'],
  ['gpt-5.4', 'gpt-5.4'],
  ['gpt-5.4-mini', 'gpt-5.4-mini'],
  ['gpt-5.3-codex', 'gpt-5.3-codex'],
  ['gpt-5.2', 'gpt-5.2'],
]);

function normalizeCodexModel(model) {
  const clean = String(model || '').trim();
  if (!clean) return 'gpt-5.6-sol';
  return CODEX_MODEL_ALIASES.get(clean.toLowerCase()) || clean;
}

function codexModelSupportsFastMode(model) {
  const normalized = normalizeCodexModel(model).toLowerCase();
  return normalized.startsWith('gpt-5.6-') || normalized === 'gpt-5.5' || normalized === 'gpt-5.4';
}

function normalizeCodexSpeed(speed) {
  return speed === 'fast' ? 'fast' : 'balanced';
}

function normalizeCodexReasoningEffort(reasoningEffort) {
  return ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].includes(reasoningEffort)
    ? reasoningEffort
    : 'high';
}

function codexServiceTierForRuntime(runtime) {
  if (runtime.authMode !== 'default') {
    return undefined;
  }
  return runtime.speed === 'fast' && codexModelSupportsFastMode(runtime.model)
    ? 'fast'
    : 'standard';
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

function hashFileIfExists(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      return '';
    }
    const content = fs.readFileSync(filePath);
    return `${stat.mtimeMs}:${stat.size}:${shortHash(content)}`;
  } catch {
    return '';
  }
}

function fileFingerprint(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) {
      return `${filePath}:dir:${stat.mtimeMs}`;
    }
    if (stat.isFile()) {
      return `${filePath}:file:${stat.mtimeMs}:${stat.size}:${hashFileIfExists(filePath)}`;
    }
  } catch {
    return `${filePath}:missing`;
  }
  return `${filePath}:unknown`;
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

function codexHomeDir() {
  return process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
}

function defaultCodexAuthFingerprint() {
  const codexHome = codexHomeDir();
  const files = [
    'auth.json',
    'config.toml',
    '.codex-global-state.json',
    '.cockpit_codex_auth.json',
  ].map((name) => path.join(codexHome, name));
  return shortHash([
    `home:${codexHome}`,
    `command:${codexCommand}`,
    ...files.map(fileFingerprint),
  ].join('\n'));
}

function runtimeKeyForSettings({
  authMode,
  model,
  reasoningEffort,
  speed,
  apiBaseUrl,
  apiKey,
}) {
  if (authMode === 'independent') {
    return [
      'independent',
      apiBaseUrl,
      shortHash(apiKey),
      model,
      reasoningEffort,
      speed,
    ].join(':');
  }
  return [
    'default',
    codexCommand,
    codexHomeDir(),
    defaultCodexAuthFingerprint(),
    model,
    reasoningEffort,
    speed,
  ].join(':');
}

function runtimeSummary(runtime) {
  return {
    authMode: runtime.authMode,
    model: runtime.model,
    reasoningEffort: runtime.reasoningEffort,
    speed: runtime.speed,
    serviceTier: codexServiceTierForRuntime(runtime),
    command: codexCommand,
    codexHome: runtime.authMode === 'default' ? codexHomeDir() : independentCodexHome(runtime),
    fingerprint: runtime.fingerprint,
    apiBaseUrl: runtime.authMode === 'independent' ? runtime.apiBaseUrl : undefined,
    quotaLabel: runtime.quotaLabel,
  };
}

function normalizeCodexRuntime(settings = {}) {
  const authMode = normalizeCodexAuthMode(settings.authMode);
  const model = normalizeCodexModel(settings.model);
  const reasoningEffort = normalizeCodexReasoningEffort(settings.reasoningEffort);
  const speed = authMode === 'default' ? normalizeCodexSpeed(settings.speed) : 'balanced';
  if (authMode !== 'independent') {
    const fingerprint = defaultCodexAuthFingerprint();
    return {
      authMode: 'default',
      model,
      reasoningEffort,
      speed,
      quotaLabel: '',
      fingerprint,
      key: runtimeKeyForSettings({ authMode: 'default', model, reasoningEffort, speed }),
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
    speed: 'balanced',
    fingerprint: shortHash(`${apiBaseUrl}\n${apiKey}\n${model}\n${reasoningEffort}`),
    key: runtimeKeyForSettings({
      authMode: 'independent',
      apiBaseUrl,
      apiKey,
      model,
      reasoningEffort,
      speed: 'balanced',
    }),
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

function isWindowsBatchFile(file) {
  return process.platform === 'win32' && /\.(cmd|bat)$/i.test(String(file || ''));
}

function isWindowsPowerShellFile(file) {
  return process.platform === 'win32' && /\.ps1$/i.test(String(file || ''));
}

function quoteCmdArg(value) {
  const text = String(value || '');
  if (!text) {
    return '""';
  }
  return `"${text.replace(/"/g, '\\"')}"`;
}

function quoteCmdCommand(value) {
  const text = String(value || '');
  return /[\s&()^|<>]/.test(text) ? quoteCmdArg(text) : text;
}

function commandInvocation(command, extraArgs = []) {
  const parsed = splitCommandLine(command);
  const args = [...parsed.args, ...extraArgs];
  if (isWindowsBatchFile(parsed.file)) {
    return {
      file: process.env.ComSpec || 'cmd.exe',
      args: ['/d', '/c', ['call', quoteCmdCommand(parsed.file), ...args.map(quoteCmdCommand)].join(' ')],
    };
  }
  if (isWindowsPowerShellFile(parsed.file)) {
    return {
      file: 'powershell.exe',
      args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', parsed.file, ...args],
    };
  }
  return {
    file: parsed.file,
    args,
  };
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

function codexCommandKey(command) {
  const key = String(command || '').trim();
  return process.platform === 'win32' ? key.toLowerCase() : key;
}

function isBareCodexCommand(command) {
  return /^codex(?:\.(?:exe|cmd|bat|ps1))?$/i.test(String(command || '').trim());
}

function isRejectedCodexCommand(command) {
  const key = codexCommandKey(command);
  return Boolean(key && rejectedCodexCommandKeys.has(key));
}

function clearRejectedCodexCommand(command) {
  const key = codexCommandKey(command);
  if (key) {
    rejectedCodexCommandKeys.delete(key);
  }
}

function filterRejectedCodexCandidates(candidates) {
  return candidates.filter((candidate) => !isRejectedCodexCommand(candidate));
}

function markCodexCommandStartFailure(command, error, detectionMode = 'spawn') {
  const failedCommand = String(command || codexCommand || 'codex').trim();
  const message = codexErrorMessage(error) || (error && error.message) || String(error || 'Codex CLI failed to start.');
  const key = codexCommandKey(failedCommand);
  if (key) {
    rejectedCodexCommandKeys.add(key);
  }
  if (key && key === codexCommandKey(codexCommand)) {
    codexCommandVerified = false;
  }
  codexDetectCache = {
    available: false,
    command: failedCommand,
    error: message,
    verified: false,
    detectionMode,
    checkedAt: now(),
  };
}

function shouldSkipCodexCommandAfterStartError(command, error) {
  const message = codexErrorMessage(error) || (error && error.message) || '';
  if (error?.code === 'ENOENT' || /spawn\b.*\bENOENT\b/i.test(message)) {
    return true;
  }
  if (
    /initialize timed out after/i.test(message) ||
    /codex app-server exited/i.test(message)
  ) {
    return isBareCodexCommand(command) || /(?:WindowsApps|OpenAI\.Codex)/i.test(String(command || ''));
  }
  return false;
}

function isRecoverableCodexStartError(error) {
  const message = codexErrorMessage(error) || (error && error.message) || '';
  return Boolean(
    error?.code === 'ENOENT' ||
    error?.code === 'CODEX_RPC_TIMEOUT' ||
    /spawn\b.*\bENOENT\b/i.test(message) ||
    /initialize timed out after/i.test(message) ||
    /codex app-server exited/i.test(message)
  );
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

function quoteCommandPart(value) {
  const text = String(value || '');
  return /[\s"'`]/.test(text) ? `"${text.replace(/"/g, '\\"')}"` : text;
}

function commandBaseName(file) {
  return path.basename(String(file || '')).toLowerCase();
}

function commandHasPathSeparator(file) {
  return /[\\/]/.test(String(file || ''));
}

function isWindowsAppsCodexResource(filePath) {
  if (process.platform !== 'win32') {
    return false;
  }
  const normalized = String(filePath || '').replace(/^"|"$/g, '').replace(/\//g, '\\').toLowerCase();
  return normalized.includes('\\windowsapps\\openai.codex_') &&
    normalized.includes('\\app\\resources\\') &&
    /\\codex(?:\.exe)?$/.test(normalized);
}

function isWindowsAppsCodexPackagePath(filePath) {
  if (process.platform !== 'win32') {
    return false;
  }
  return String(filePath || '').replace(/^"|"$/g, '').replace(/\//g, '\\').toLowerCase()
    .includes('\\windowsapps\\openai.codex_');
}

function windowsAppsCodexResourceMessage(filePath) {
  const location = String(filePath || '').trim();
  return [
    'The Codex Desktop app was found in WindowsApps, but its packaged executable cannot be launched as a CLI from this sidecar process.',
    'Install the standalone Codex CLI, install Node.js/npm so @openai/codex can be launched through npx, or set a CLI command outside WindowsApps in advanced settings.',
    location ? `Blocked path: ${location}.` : '',
  ].filter(Boolean).join(' ');
}

function resolveCommandOnPath(file) {
  const clean = String(file || '').trim().replace(/^"|"$/g, '');
  if (!clean) {
    return '';
  }
  if (path.isAbsolute(clean) || commandHasPathSeparator(clean)) {
    try {
      return fs.existsSync(clean) ? clean : '';
    } catch {
      return '';
    }
  }

  const pathEntries = String(process.env.PATH || '')
    .split(path.delimiter)
    .map((entry) => entry.trim())
    .filter(Boolean);
  const hasExtension = Boolean(path.extname(clean));
  const extensions = process.platform === 'win32'
    ? String(process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD;.PS1')
      .split(';')
      .map((entry) => entry.trim())
      .filter(Boolean)
    : [''];
  const names = hasExtension ? [clean] : extensions.map((extension) => `${clean}${extension}`);

  for (const directory of pathEntries) {
    for (const name of names) {
      const candidate = path.join(directory, name);
      try {
        if (fs.existsSync(candidate)) {
          return candidate;
        }
      } catch {
        // Keep scanning PATH entries that are readable.
      }
    }
  }
  return '';
}

function isNpmLauncherCommand(command) {
  const parsed = splitCommandLine(command);
  const base = commandBaseName(parsed.file).replace(/\.(cmd|bat|ps1|exe)$/i, '');
  const args = parsed.args.join(' ');
  const runsNpxCli = /(?:^|\s|[\\/])npx-cli\.js(?:\s|$)/i.test(args) ||
    /[\\/]npm[\\/]bin[\\/]npx-cli\.js/i.test(args);
  return (base === 'npx' || base === 'npm' || runsNpxCli) &&
    /@openai[\\/]codex|@openai\/codex/i.test(args);
}

function friendlyMissingCommandMessage(command, file) {
  const base = commandBaseName(file).replace(/\.(cmd|bat|ps1|exe)$/i, '');
  if (base === 'npx') {
    return 'npx was not found on PATH. Install Node.js/npm, or set a working Codex CLI command in advanced settings.';
  }
  if (base === 'npm') {
    return 'npm was not found on PATH. Install Node.js/npm, or set a working Codex CLI command in advanced settings.';
  }
  if (base === 'codex') {
    return 'Codex CLI was not found on PATH. Install the Codex CLI, or set its full path in advanced settings.';
  }
  return `Command "${file || command}" was not found on PATH. Set a working Codex CLI command in advanced settings.`;
}

function commandPreflightError(command) {
  const parsed = splitCommandLine(command);
  if (!parsed.file) {
    return 'Codex command is empty.';
  }
  const resolved = resolveCommandOnPath(parsed.file);
  if (!resolved) {
    return friendlyMissingCommandMessage(command, parsed.file);
  }
  if (isWindowsAppsCodexResource(resolved)) {
    return windowsAppsCodexResourceMessage(resolved);
  }
  return '';
}

function friendlyCommandError(error, stderr, command) {
  const parsed = splitCommandLine(command);
  const raw = `${error?.message || ''}${stderr ? `\n${stderr}` : ''}`.trim();
  const resolved = resolveCommandOnPath(parsed.file);
  if (isWindowsAppsCodexResource(resolved || parsed.file)) {
    return windowsAppsCodexResourceMessage(resolved || parsed.file);
  }
  if (error?.code === 'ENOENT' || /spawn\b.*\bENOENT\b/i.test(raw)) {
    return friendlyMissingCommandMessage(command, parsed.file);
  }
  if (error?.code === 'EPERM' || error?.code === 'EACCES' || /access is denied|permission denied|spawn\b.*\bEPERM/i.test(raw)) {
    return `Windows denied access when starting "${parsed.file}". Choose a Codex CLI installed outside WindowsApps, or configure another command.`;
  }
  if (/not recognized as an internal or external command|is not recognized/i.test(raw)) {
    return friendlyMissingCommandMessage(command, parsed.file);
  }
  if (/timed out/i.test(raw)) {
    return `Command "${command}" timed out while checking the Codex CLI.`;
  }
  if (/\uFFFD/.test(raw) && /\b(node|npm|npx|codex)(?:\.cmd|\.exe)?\b/i.test(raw)) {
    return `Command "${command}" failed while starting a helper executable. Check that Node.js/npm and the Codex CLI are installed and reachable.`;
  }
  return raw || 'Codex CLI command failed.';
}

function envWithCommandPath(command, baseEnv = process.env) {
  const parsed = splitCommandLine(command);
  const resolved = resolveCommandOnPath(parsed.file);
  if (!resolved || !path.isAbsolute(resolved) || isWindowsAppsCodexResource(resolved)) {
    return baseEnv;
  }
  const commandDir = path.dirname(resolved);
  const currentPath = baseEnv.PATH || baseEnv.Path || '';
  if (currentPath.split(path.delimiter).some((entry) => entry.toLowerCase() === commandDir.toLowerCase())) {
    return baseEnv;
  }
  const nextPath = [commandDir, currentPath].filter(Boolean).join(path.delimiter);
  return {
    ...baseEnv,
    PATH: nextPath,
    Path: nextPath,
  };
}

function npmCliCandidates(runtimeRoot) {
  const parentRoot = path.dirname(runtimeRoot);
  return uniqueStrings([
    path.join(runtimeRoot, 'node_modules', 'npm', 'bin', 'npx-cli.js'),
    path.join(runtimeRoot, 'bin', 'node_modules', 'npm', 'bin', 'npx-cli.js'),
    path.join(runtimeRoot, 'lib', 'node_modules', 'npm', 'bin', 'npx-cli.js'),
    path.join(parentRoot, 'node_modules', 'npm', 'bin', 'npx-cli.js'),
    path.join(parentRoot, 'lib', 'node_modules', 'npm', 'bin', 'npx-cli.js'),
  ]);
}

function runtimeNodeCandidates(runtimeRoot) {
  const candidates = process.platform === 'win32'
    ? [
      path.join(runtimeRoot, 'node.exe'),
      path.join(runtimeRoot, 'bin', 'node.exe'),
      ...nodeInstallRootsFromDirectory(runtimeRoot).map((root) => path.join(root, 'node.exe')),
      process.execPath,
    ]
    : [
      path.join(runtimeRoot, 'bin', 'node'),
      path.join(runtimeRoot, 'node'),
      process.execPath,
    ];
  if (isWindowsAppsCodexPackagePath(runtimeRoot)) {
    return uniqueStrings([process.execPath, ...candidates]);
  }
  return uniqueStrings(candidates);
}

function nodeInstallRootsFromDirectory(root) {
  if (!root) {
    return [];
  }
  let entries = [];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.isDirectory() && /^node-v/i.test(entry.name))
    .map((entry) => path.join(root, entry.name));
}

function windowsNodeInstallRoots() {
  if (process.platform !== 'win32') {
    return [];
  }
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const wingetPackages = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
  let wingetPackageDirs = [];
  try {
    wingetPackageDirs = fs.readdirSync(wingetPackages, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /nodejs/i.test(entry.name))
      .map((entry) => path.join(wingetPackages, entry.name));
  } catch {
    wingetPackageDirs = [];
  }

  return uniqueStrings([
    path.dirname(process.execPath),
    path.dirname(path.dirname(process.execPath)),
    path.join(process.env.ProgramW6432 || 'C:\\Program Files', 'nodejs'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'nodejs'),
    path.join(localAppData, 'Programs', 'nodejs'),
    ...wingetPackageDirs,
    ...wingetPackageDirs.flatMap(nodeInstallRootsFromDirectory),
  ]).filter((candidate) => {
    try {
      return fs.existsSync(candidate);
    } catch {
      return false;
    }
  });
}

function explicitNpxCommandsFromNodeRoots() {
  if (process.platform !== 'win32') {
    return [];
  }
  return windowsNodeInstallRoots().flatMap((root) => [
    `${quoteCommandPart(path.join(root, 'npx.cmd'))} -y @openai/codex`,
    `${quoteCommandPart(path.join(root, 'npm.cmd'))} exec --yes @openai/codex --`,
  ]).filter((command) => {
    const parsed = splitCommandLine(command);
    try {
      return fs.existsSync(parsed.file);
    } catch {
      return false;
    }
  });
}

function bundledNpxCommand(runtimeRoot) {
  const npxCli = npmCliCandidates(runtimeRoot).find((candidate) => fs.existsSync(candidate));
  if (!npxCli) {
    return '';
  }
  const nodeExecutable = runtimeNodeCandidates(runtimeRoot).find((candidate) => fs.existsSync(candidate)) || process.execPath;
  return `${quoteCommandPart(nodeExecutable)} ${quoteCommandPart(npxCli)} -y @openai/codex`;
}

function bundledNpxCandidates() {
  const bundleRoot = path.resolve(__dirname, '..');
  const processNodeDir = path.dirname(process.execPath);
  return uniqueStrings([
    path.join(bundleRoot, 'runtime'),
    path.join(bundleRoot, 'release', 'ai-canvas-codex-portable', 'runtime'),
    path.join(bundleRoot, 'release', '.desktop-build', 'runtime-package', 'runtime'),
    processNodeDir,
    path.dirname(processNodeDir),
    ...windowsCodexDesktopNodeRuntimeRoots(),
  ].map(bundledNpxCommand));
}

function windowsCodexDesktopNodeRuntimeRoots() {
  if (process.platform !== 'win32') {
    return [];
  }
  const roots = uniqueStrings([
    process.env.ProgramW6432,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    'C:\\Program Files',
  ]);
  const candidates = [];
  for (const root of roots) {
    const windowsApps = path.join(root, 'WindowsApps');
    let entries = [];
    try {
      entries = fs.readdirSync(windowsApps, { withFileTypes: true });
    } catch {
      continue;
    }
    entries
      .filter((entry) => entry.isDirectory() && /^OpenAI\.Codex_/i.test(entry.name))
      .forEach((entry) => {
        candidates.push(path.join(windowsApps, entry.name, 'app', 'resources', 'cua_node'));
      });
  }
  return candidates;
}

function windowsCodexDesktopCandidates() {
  if (process.platform !== 'win32') {
    return [];
  }
  const roots = uniqueStrings([
    process.env.ProgramW6432,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    'C:\\Program Files',
  ]);
  const candidates = [];
  for (const root of roots) {
    const windowsApps = path.join(root, 'WindowsApps');
    let entries = [];
    try {
      entries = fs.readdirSync(windowsApps, { withFileTypes: true });
    } catch {
      continue;
    }
    entries
      .filter((entry) => entry.isDirectory() && /^OpenAI\.Codex_/i.test(entry.name))
      .forEach((entry) => {
        const resources = path.join(windowsApps, entry.name, 'app', 'resources');
        candidates.push(path.join(resources, 'codex.exe'));
        candidates.push(path.join(resources, 'codex'));
      });
  }
  return candidates;
}

function npmCodexCandidates() {
  return [
    ...bundledNpxCandidates(),
    ...explicitNpxCommandsFromNodeRoots(),
    process.platform === 'win32' ? 'npx.cmd -y @openai/codex' : 'npx -y @openai/codex',
    'npx -y @openai/codex',
    process.platform === 'win32' ? 'npm.cmd exec --yes @openai/codex --' : 'npm exec --yes @openai/codex --',
  ];
}

function commonCodexCandidates() {
  const home = os.homedir();
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const bundleRoot = path.resolve(__dirname, '..');
  const configuredCommand = process.env.CODEX_CLI_PATH || process.env.CODEX_CLI_COMMAND;
  const activeCommand = !configuredCommand && !isBareCodexCommand(codexCommand) ? codexCommand : '';
  return uniqueStrings([
    configuredCommand,
    activeCommand,
    path.join(bundleRoot, 'node_modules', '.bin', process.platform === 'win32' ? 'codex.cmd' : 'codex'),
    path.join(bundleRoot, 'node_modules', '.bin', process.platform === 'win32' ? 'codex.ps1' : 'codex'),
    path.join(appData, 'npm', 'codex.cmd'),
    path.join(appData, 'npm', 'codex.ps1'),
    path.join(localAppData, 'Programs', 'codex', 'codex.exe'),
    path.join(localAppData, 'Microsoft', 'WindowsApps', 'codex.exe'),
    ...windowsCodexDesktopCandidates(),
  ].map(findExistingCandidate));
}

function windowsCodexAppxCandidates() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve([]);
      return;
    }
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        "Get-AppxPackage -Name OpenAI.Codex -ErrorAction SilentlyContinue | ForEach-Object { $_.InstallLocation }",
      ],
      { windowsHide: true, timeout: 3000 },
      (error, stdout) => {
        if (error) {
          resolve([]);
          return;
        }
        const installLocations = String(stdout || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
        resolve(installLocations.flatMap((installLocation) => {
          const resources = path.join(installLocation, 'app', 'resources');
          return [
            path.join(resources, 'codex.exe'),
            path.join(resources, 'codex'),
          ];
        }));
      },
    );
  });
}

function windowsCodexAppxNpxCandidates() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve([]);
      return;
    }
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        "Get-AppxPackage -Name OpenAI.Codex -ErrorAction SilentlyContinue | ForEach-Object { $_.InstallLocation }",
      ],
      { windowsHide: true, timeout: 3000 },
      (error, stdout) => {
        if (error) {
          resolve([]);
          return;
        }
        const installLocations = String(stdout || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
        resolve(uniqueStrings(installLocations.map((installLocation) => (
          bundledNpxCommand(path.join(installLocation, 'app', 'resources', 'cua_node'))
        ))));
      },
    );
  });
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

function testCodexCommand(command, timeoutMs = CODEX_DETECT_COMMAND_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const preflightError = commandPreflightError(command);
    if (preflightError) {
      resolve({
        available: false,
        command,
        error: preflightError,
      });
      return;
    }
    const invocation = commandInvocation(command, ['--version']);
    const commandTimeoutMs = isNpmLauncherCommand(command)
      ? Math.max(timeoutMs, 60000)
      : timeoutMs;
    try {
      execFile(
        invocation.file,
        invocation.args,
        {
          windowsHide: true,
          timeout: commandTimeoutMs,
          env: envWithCommandPath(command),
        },
        (error, stdout, stderr) => {
          if (error) {
            resolve({
              available: false,
              command,
              error: friendlyCommandError(error, stderr, command),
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
        error: friendlyCommandError(error, '', command),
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

function isPathInside(parent, child) {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative === '' || (relative && !relative.startsWith('..') && !path.isAbsolute(relative));
}

function isImageFilePath(filePath) {
  return IMAGE_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function mimeTypeForImagePath(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') {
    return 'image/jpeg';
  }
  if (ext === '.webp') {
    return 'image/webp';
  }
  return 'image/png';
}

function localSkillRoots() {
  const codexHome = codexHomeDir();
  const agentsHome = process.env.AGENTS_HOME || path.join(os.homedir(), '.agents');
  return [
    {
      root: path.join(codexHome, 'skills'),
      source: 'codex',
      sourceLabel: 'Codex skills',
    },
    {
      root: path.join(agentsHome, 'skills'),
      source: 'agent',
      sourceLabel: 'Agent skills',
    },
    {
      root: path.join(codexHome, 'plugins', 'cache'),
      source: 'plugin',
      sourceLabel: 'Codex plugin cache',
    },
  ];
}

function readUtf8File(filePath, maxBytes = 256 * 1024) {
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    return '';
  }
  if (stat.size > maxBytes) {
    const fd = fs.openSync(filePath, 'r');
    try {
      const buffer = Buffer.alloc(maxBytes);
      const bytesRead = fs.readSync(fd, buffer, 0, maxBytes, 0);
      return buffer.subarray(0, bytesRead).toString('utf8');
    } finally {
      fs.closeSync(fd);
    }
  }
  return fs.readFileSync(filePath, 'utf8');
}

function stripYamlQuotes(value) {
  const clean = String(value || '').trim();
  if (clean.startsWith('"') && clean.endsWith('"')) {
    try {
      return JSON.parse(clean).trim();
    } catch {
      return clean.slice(1, -1).trim();
    }
  }
  if (clean.startsWith("'") && clean.endsWith("'")) {
    return clean.slice(1, -1).replace(/''/g, "'").trim();
  }
  return clean;
}

function parseSkillFrontmatter(content, fallbackName) {
  const source = String(content || '').replace(/^\uFEFF/, '');
  const result = {
    name: fallbackName,
    description: '',
  };
  const match = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---/);
  if (!match) {
    return result;
  }
  for (const rawLine of match[1].split(/\r?\n/)) {
    const line = rawLine.trim();
    const property = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!property) {
      continue;
    }
    if (property[1] === 'name') {
      result.name = stripYamlQuotes(property[2]) || result.name;
    }
    if (property[1] === 'description') {
      result.description = stripYamlQuotes(property[2]);
    }
  }
  return result;
}

function skillSlug(value) {
  return String(value || 'skill')
    .trim()
    .replace(/[^a-zA-Z0-9_.:-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 52) || 'skill';
}

function skillIdFor(source, name, directory) {
  return `${source}:${skillSlug(name)}:${shortHash(path.resolve(directory).toLowerCase())}`;
}

function findSkillFiles(root, maxDepth = SKILL_DISCOVERY_MAX_DEPTH) {
  const skillFiles = [];

  function visit(directory, depth) {
    if (depth > maxDepth || skillFiles.length >= 500) {
      return;
    }
    let entries = [];
    try {
      entries = fs.readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }

    if (entries.some((entry) => entry.isFile() && entry.name === SKILL_FILE_NAME)) {
      skillFiles.push(path.join(directory, SKILL_FILE_NAME));
      return;
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || SKILL_COPY_IGNORED_DIRS.has(entry.name)) {
        continue;
      }
      visit(path.join(directory, entry.name), depth + 1);
    }
  }

  try {
    if (fs.existsSync(root)) {
      visit(root, 0);
    }
  } catch {
    return [];
  }
  return skillFiles;
}

function listLocalCodexSkills() {
  const skills = [];
  const seen = new Set();
  for (const rootInfo of localSkillRoots()) {
    for (const skillFile of findSkillFiles(rootInfo.root)) {
      const directory = path.dirname(skillFile);
      const resolved = path.resolve(directory);
      const seenKey = resolved.toLowerCase();
      if (seen.has(seenKey)) {
        continue;
      }
      seen.add(seenKey);
      try {
        const content = readUtf8File(skillFile);
        const metadata = parseSkillFrontmatter(content, path.basename(directory));
        const name = metadata.name || path.basename(directory);
        skills.push({
          id: skillIdFor(rootInfo.source, name, directory),
          name,
          description: metadata.description,
          source: rootInfo.source,
          sourceLabel: rootInfo.sourceLabel,
          path: resolved,
        });
      } catch {
        // Ignore unreadable skill folders; they cannot be guaranteed usable.
      }
    }
  }
  return skills.sort((left, right) => {
    const byName = left.name.localeCompare(right.name);
    return byName || left.sourceLabel.localeCompare(right.sourceLabel);
  });
}

function findLocalCodexSkill(skillId) {
  const clean = String(skillId || '').trim();
  if (!clean) {
    return undefined;
  }
  return listLocalCodexSkills().find((skill) => skill.id === clean);
}

function copyDirectory(source, destination) {
  const entries = fs.readdirSync(source, { withFileTypes: true });
  fs.mkdirSync(destination, { recursive: true });
  for (const entry of entries) {
    if (entry.isDirectory() && SKILL_COPY_IGNORED_DIRS.has(entry.name)) {
      continue;
    }
    const sourcePath = path.join(source, entry.name);
    const destinationPath = path.join(destination, entry.name);
    if (entry.isDirectory()) {
      copyDirectory(sourcePath, destinationPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(sourcePath, destinationPath);
    }
  }
}

function materializeSkillForWorkspace(skill, workspace) {
  const skillsRoot = path.join(workspace, SELECTED_SKILL_WORKSPACE_DIR);
  const destination = path.join(skillsRoot, skill.id.replace(/[^a-zA-Z0-9_.-]+/g, '_'));
  if (!isPathInside(workspace, skillsRoot) || !isPathInside(skillsRoot, destination)) {
    throw new Error('Selected skill destination is outside the Codex workspace.');
  }
  fs.mkdirSync(skillsRoot, { recursive: true });
  if (fs.existsSync(destination)) {
    fs.rmSync(destination, { recursive: true, force: true });
  }
  copyDirectory(skill.path, destination);
  return destination;
}

function selectedSkillIdsFromRequest({ selectedSkillId, primarySkillId, supportingSkillIds } = {}) {
  const primary = String(primarySkillId || selectedSkillId || '').trim();
  const supporting = Array.isArray(supportingSkillIds)
    ? supportingSkillIds.map((skillId) => String(skillId || '').trim()).filter(Boolean)
    : [];
  const seen = new Set(primary ? [primary] : []);
  return {
    primarySkillId: primary,
    supportingSkillIds: supporting.filter((skillId) => {
      if (seen.has(skillId)) {
        return false;
      }
      seen.add(skillId);
      return true;
    }).slice(0, 8),
  };
}

function resolveSelectedSkills(selection = {}) {
  const normalized = selectedSkillIdsFromRequest(selection);
  const allSkills = listLocalCodexSkills();
  const byId = new Map(allSkills.map((skill) => [skill.id, skill]));
  const missing = [
    normalized.primarySkillId,
    ...normalized.supportingSkillIds,
  ].filter((skillId) => skillId && !byId.has(skillId));
  if (missing.length) {
    const error = new Error('Selected Codex skill is not available locally. Refresh skills or remove the missing selection.');
    error.code = 'CODEX_SKILL_MISSING';
    error.missingSkillIds = missing;
    throw error;
  }
  return {
    primary: normalized.primarySkillId ? byId.get(normalized.primarySkillId) : undefined,
    supporting: normalized.supportingSkillIds.map((skillId) => byId.get(skillId)).filter(Boolean),
  };
}

function selectedSkillBlock(skill, workspace, roleLabel) {
  const skillDir = materializeSkillForWorkspace(skill, workspace);
  const skillFile = path.join(skillDir, SKILL_FILE_NAME);
  let skillText = readUtf8File(skillFile, 512 * 1024).trim();
  if (skillText.length > SELECTED_SKILL_CONTEXT_CHARS) {
    skillText = `${skillText.slice(0, SELECTED_SKILL_CONTEXT_CHARS)}\n\n[Skill file truncated by canvas sidecar. Read the workspace copy for the rest.]`;
  }

  return [
    `[Canvas selected Codex skill: ${roleLabel}]`,
    `Selected skill: ${skill.name}`,
    `Selected skill role: ${roleLabel}`,
    `Selected skill source: ${skill.sourceLabel}`,
    `Workspace skill directory: ${skillDir}`,
    `Workspace skill file: ${skillFile}`,
    '',
    'The canvas user explicitly selected this local skill for the current turn.',
    'Follow the skill instructions below before answering or taking actions.',
    'Resolve relative files mentioned by the skill against the workspace skill directory above.',
    `If this skill cannot be applied, reply exactly: SKILL_UNAVAILABLE: ${skill.name}`,
    '',
    '```skill-md',
    skillText,
    '```',
  ].join('\n');
}

function selectedSkillsInstruction(selection, workspace) {
  const resolved = resolveSelectedSkills(selection);
  if (!resolved.primary && !resolved.supporting.length) {
    return '';
  }
  const blocks = [];
  if (resolved.primary) {
    blocks.push(selectedSkillBlock(resolved.primary, workspace, 'Primary Skill'));
  }
  for (const skill of resolved.supporting) {
    blocks.push(selectedSkillBlock(skill, workspace, 'Supporting Skill'));
  }
  return [
    '[Canvas Codex skills policy]',
    'The canvas user selected one or more local skills for this turn.',
    'Primary Skill is the main workflow and wins if skill instructions conflict.',
    'Supporting Skills are auxiliary and should be used only when directly relevant.',
    'If a Supporting Skill is irrelevant, ignore it silently.',
    '',
    ...blocks,
    '',
    '[User task]',
  ].join('\n');
}

function promptWithSelectedSkills(prompt, selection, workspace) {
  const prefix = selectedSkillsInstruction(selection, workspace);
  return prefix ? `${prefix}\n${prompt}` : prompt;
}

function promptWithSelectedSkill(prompt, selectedSkillId, workspace) {
  return promptWithSelectedSkills(prompt, { selectedSkillId }, workspace);
}

function normalizeImportFilePath(rawPath) {
  const clean = String(rawPath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/')
    .filter(Boolean)
    .join('/');
  if (!clean || clean.includes('\0')) {
    throw new Error('Imported skill contains an invalid file path.');
  }
  const parts = clean.split('/');
  if (parts.some((part) => part === '..' || part === '.')) {
    throw new Error('Imported skill contains a path traversal entry.');
  }
  return parts.join('/');
}

function commonPathPrefix(paths) {
  if (!paths.length) {
    return '';
  }
  const splitPaths = paths.map((entryPath) => entryPath.split('/'));
  const first = splitPaths[0];
  const prefix = [];
  for (let index = 0; index < first.length; index += 1) {
    const value = first[index];
    if (splitPaths.every((parts) => parts[index] === value)) {
      prefix.push(value);
    } else {
      break;
    }
  }
  return prefix.join('/');
}

function normalizeSkillImportEntries(entries) {
  if (!Array.isArray(entries) || !entries.length) {
    throw new Error('Drop a skill folder, a SKILL.md file, or files from a skill folder.');
  }
  if (entries.length > MAX_SKILL_IMPORT_FILES) {
    throw new Error(`Imported skill has too many files. Limit is ${MAX_SKILL_IMPORT_FILES}.`);
  }

  let totalBytes = 0;
  const files = entries.map((entry) => {
    const relativePath = normalizeImportFilePath(entry.relativePath || entry.path || entry.name);
    const content = String(entry.content || '');
    totalBytes += Buffer.byteLength(content, 'utf8');
    if (totalBytes > MAX_SKILL_IMPORT_BYTES) {
      throw new Error(`Imported skill is too large. Limit is ${Math.round(MAX_SKILL_IMPORT_BYTES / 1024 / 1024)}MB.`);
    }
    return {
      relativePath,
      content,
    };
  });

  const skillFiles = files.filter((file) => path.posix.basename(file.relativePath) === SKILL_FILE_NAME);
  if (!skillFiles.length) {
    throw new Error('Imported skill must include SKILL.md.');
  }
  const selectedSkillFile = skillFiles.sort((left, right) => left.relativePath.length - right.relativePath.length)[0];
  const skillBase = selectedSkillFile.relativePath.endsWith(SKILL_FILE_NAME)
    ? selectedSkillFile.relativePath.slice(0, -SKILL_FILE_NAME.length).replace(/\/$/, '')
    : '';

  let normalizedFiles = files
    .filter((file) => (
      !skillBase ||
      file.relativePath === selectedSkillFile.relativePath ||
      file.relativePath.startsWith(`${skillBase}/`)
    ))
    .map((file) => ({
      relativePath: skillBase
        ? file.relativePath.slice(skillBase.length).replace(/^\//, '')
        : file.relativePath,
      content: file.content,
    }))
    .filter((file) => file.relativePath);

  if (!normalizedFiles.some((file) => file.relativePath === SKILL_FILE_NAME)) {
    const prefix = commonPathPrefix(normalizedFiles.map((file) => file.relativePath));
    if (prefix) {
      normalizedFiles = normalizedFiles.map((file) => ({
        ...file,
        relativePath: file.relativePath.slice(prefix.length).replace(/^\//, ''),
      }));
    }
  }

  if (!normalizedFiles.some((file) => file.relativePath === SKILL_FILE_NAME)) {
    throw new Error('Imported skill must include SKILL.md at the skill root.');
  }
  return normalizedFiles;
}

function collectImportEntriesFromDirectory(root) {
  const files = [];
  function visit(directory) {
    if (files.length > MAX_SKILL_IMPORT_FILES) {
      throw new Error(`Imported skill has too many files. Limit is ${MAX_SKILL_IMPORT_FILES}.`);
    }
    const entries = fs.readdirSync(directory, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory() && SKILL_COPY_IGNORED_DIRS.has(entry.name)) {
        continue;
      }
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        visit(entryPath);
        continue;
      }
      if (!entry.isFile()) {
        continue;
      }
      const relativePath = path.relative(root, entryPath).replace(/\\/g, '/');
      const ext = path.extname(relativePath).toLowerCase();
      if (!SKILL_IMPORT_TEXT_EXTENSIONS.has(ext)) {
        continue;
      }
      files.push({
        relativePath,
        content: readUtf8File(entryPath, 1024 * 1024),
      });
    }
  }
  visit(root);
  return files;
}

function extractSkillArchiveToEntries(archive) {
  const name = String(archive?.name || 'skill.zip');
  const dataBase64 = String(archive?.dataBase64 || '');
  if (!/\.zip$/i.test(name)) {
    throw new Error('Skill archive must be a .zip file.');
  }
  const buffer = Buffer.from(dataBase64, 'base64');
  if (!buffer.length) {
    throw new Error('Skill archive is empty.');
  }
  if (buffer.length > MAX_SKILL_IMPORT_BYTES) {
    throw new Error(`Imported skill is too large. Limit is ${Math.round(MAX_SKILL_IMPORT_BYTES / 1024 / 1024)}MB.`);
  }
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-codex-skill-'));
  const zipPath = path.join(tempRoot, 'skill.zip');
  const extractDir = path.join(tempRoot, 'extract');
  fs.mkdirSync(extractDir, { recursive: true });
  fs.writeFileSync(zipPath, buffer);
  try {
    if (process.platform === 'win32') {
      const expandScript = path.join(tempRoot, 'expand-archive.ps1');
      fs.writeFileSync(
        expandScript,
        'param([string]$ZipPath, [string]$ExtractDir)\nExpand-Archive -LiteralPath $ZipPath -DestinationPath $ExtractDir -Force\n',
        'utf8',
      );
      execFileSync('powershell.exe', [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        expandScript,
        zipPath,
        extractDir,
      ], { windowsHide: true, timeout: 30000 });
    } else {
      execFileSync('unzip', ['-qq', zipPath, '-d', extractDir], { timeout: 30000 });
    }
    return collectImportEntriesFromDirectory(extractDir);
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

function normalizeSkillImportPayload(payload = {}) {
  if (payload.archive) {
    return normalizeSkillImportEntries(extractSkillArchiveToEntries(payload.archive));
  }
  return normalizeSkillImportEntries(payload.files);
}

function importedSkillsRoot() {
  return path.join(codexHomeDir(), 'skills', SKILL_IMPORT_ROOT_DIR);
}

function createdSkillsRoot() {
  return path.join(codexHomeDir(), 'skills', SKILL_CREATE_ROOT_DIR);
}

function singleLine(value, maxLength) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function yamlQuoted(value) {
  return JSON.stringify(singleLine(value, 1200));
}

function createdSkillBaseSlug(name) {
  let base = skillSlug(name)
    .replace(/[:]+/g, '-')
    .replace(/^\.+|\.+$/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (base === 'skill' && /[^\x00-\x7F]/.test(String(name || ''))) {
    base = `skill-${shortHash(name).slice(0, 8)}`;
  }
  if (!base || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(base)) {
    base = `skill-${shortHash(name || 'skill').slice(0, 8)}`;
  }
  return base;
}

function availableCreatedSkillDestination(root, baseSlug) {
  let slug = baseSlug || 'skill';
  let destination = path.join(root, slug);
  let index = 2;
  while (fs.existsSync(destination)) {
    slug = `${baseSlug || 'skill'}-${index}`;
    destination = path.join(root, slug);
    index += 1;
  }
  return { slug, destination };
}

function normalizeSkillCreatePayload(payload = {}) {
  const name = singleLine(payload.name, 80);
  const description = singleLine(payload.description, 420);
  const instructions = String(payload.instructions || '').replace(/\r\n/g, '\n').trim().slice(0, 24000);
  if (!name) {
    throw new Error('Skill name is required.');
  }
  if (!description) {
    throw new Error('Skill description is required.');
  }
  if (!instructions) {
    throw new Error('Skill instructions are required.');
  }
  return { name, description, instructions };
}

function buildCreatedSkillMarkdown({ name, description, instructions }) {
  return [
    '---',
    `name: ${yamlQuoted(name)}`,
    `description: ${yamlQuoted(description)}`,
    'metadata:',
    '  created_by: "ai-canvas"',
    '---',
    '',
    `# ${name}`,
    '',
    '## Purpose',
    '',
    description,
    '',
    '## Instructions',
    '',
    instructions,
    '',
  ].join('\n');
}

function shortOpenAiDescription(description, name) {
  let text = singleLine(description, 64);
  if (text.length < 25) {
    text = singleLine(`${text || name} skill workflow guidance`, 64);
  }
  return text;
}

function buildCreatedSkillOpenAiYaml({ name, description }, slug) {
  const defaultPrompt = `Use $${slug} to ${singleLine(description, 120)}.`;
  return [
    'interface:',
    `  display_name: ${yamlQuoted(name)}`,
    `  short_description: ${yamlQuoted(shortOpenAiDescription(description, name))}`,
    `  default_prompt: ${yamlQuoted(defaultPrompt)}`,
    '',
    'policy:',
    '  allow_implicit_invocation: true',
    '',
  ].join('\n');
}

function skillCreatePreviewFromPayload(payload = {}) {
  const input = normalizeSkillCreatePayload(payload);
  const root = createdSkillsRoot();
  const baseSlug = createdSkillBaseSlug(input.name);
  const baseDestination = path.join(root, baseSlug);
  const { slug, destination } = availableCreatedSkillDestination(root, baseSlug);
  return {
    ok: true,
    name: input.name,
    description: input.description,
    slug,
    destination,
    duplicate: fs.existsSync(baseDestination),
    warnings: [],
  };
}

function installSkillCreatePayload(payload = {}) {
  const input = normalizeSkillCreatePayload(payload);
  const root = createdSkillsRoot();
  const baseSlug = createdSkillBaseSlug(input.name);
  const { slug, destination } = availableCreatedSkillDestination(root, baseSlug);
  if (!isPathInside(root, destination)) {
    throw new Error('Created skill destination is outside the Codex skills folder.');
  }
  const skillMd = buildCreatedSkillMarkdown(input);
  const openAiYaml = buildCreatedSkillOpenAiYaml(input, slug);
  fs.mkdirSync(path.join(destination, 'agents'), { recursive: true });
  fs.writeFileSync(path.join(destination, SKILL_FILE_NAME), skillMd, 'utf8');
  fs.writeFileSync(path.join(destination, 'agents', 'openai.yaml'), openAiYaml, 'utf8');
  const installed = listLocalCodexSkills().find((skill) => path.resolve(skill.path).toLowerCase() === path.resolve(destination).toLowerCase());
  return {
    ok: true,
    name: input.name,
    description: input.description,
    slug,
    fileCount: 2,
    destination,
    duplicate: false,
    warnings: [],
    installed: true,
    skill: installed,
  };
}

function skillImportPreviewFromEntries(entries) {
  const files = normalizeSkillImportPayload(Array.isArray(entries) ? { files: entries } : entries);
  const skillFile = files.find((file) => file.relativePath === SKILL_FILE_NAME);
  const metadata = parseSkillFrontmatter(skillFile.content, 'canvas-skill');
  const name = metadata.name || 'canvas-skill';
  const slug = skillSlug(name);
  const warnings = [];
  if (files.some((file) => /\.(ps1|bat|cmd|sh|exe|dll)$/i.test(file.relativePath))) {
    warnings.push('Skill contains executable/script files. Review before installing.');
  }
  const destination = path.join(importedSkillsRoot(), slug);
  return {
    ok: true,
    name,
    description: metadata.description,
    slug,
    fileCount: files.length,
    destination,
    duplicate: fs.existsSync(destination),
    warnings,
  };
}

function installSkillImportEntries(entries) {
  const files = normalizeSkillImportPayload(Array.isArray(entries) ? { files: entries } : entries);
  const skillFile = files.find((file) => file.relativePath === SKILL_FILE_NAME);
  const metadata = parseSkillFrontmatter(skillFile.content, 'canvas-skill');
  const name = metadata.name || 'canvas-skill';
  const preview = {
    ok: true,
    name,
    description: metadata.description,
    slug: skillSlug(name),
    fileCount: files.length,
    destination: path.join(importedSkillsRoot(), skillSlug(name)),
    duplicate: fs.existsSync(path.join(importedSkillsRoot(), skillSlug(name))),
    warnings: files.some((file) => /\.(ps1|bat|cmd|sh|exe|dll)$/i.test(file.relativePath))
      ? ['Skill contains executable/script files. Review before installing.']
      : [],
  };
  const root = importedSkillsRoot();
  const destination = path.join(root, preview.slug);
  if (!isPathInside(root, destination)) {
    throw new Error('Imported skill destination is outside the Codex skills folder.');
  }
  fs.mkdirSync(root, { recursive: true });
  if (fs.existsSync(destination)) {
    fs.rmSync(destination, { recursive: true, force: true });
  }
  fs.mkdirSync(destination, { recursive: true });
  for (const file of files) {
    const relativePath = normalizeImportFilePath(file.relativePath);
    const outputPath = path.join(destination, relativePath);
    if (!isPathInside(destination, outputPath)) {
      throw new Error('Imported skill contains a file outside the destination.');
    }
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, file.content, 'utf8');
  }
  const installed = listLocalCodexSkills().find((skill) => path.resolve(skill.path).toLowerCase() === path.resolve(destination).toLowerCase());
  return {
    ...preview,
    installed: true,
    skill: installed,
  };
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

class RequestBodyTooLargeError extends Error {
  constructor(maxBytes) {
    super(`Request body is too large. Limit is ${Math.round(maxBytes / 1024 / 1024)}MB.`);
    this.statusCode = 413;
    this.code = 'REQUEST_BODY_TOO_LARGE';
  }
}

function readBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    let tooLarge = false;
    req.on('data', (chunk) => {
      if (tooLarge) {
        return;
      }
      size += chunk.length;
      if (size > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        reject(new RequestBodyTooLargeError(maxBytes));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) {
        return;
      }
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

function readBodyWithLimit(req, maxBytes) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    let tooLarge = false;
    req.on('data', (chunk) => {
      if (tooLarge) {
        return;
      }
      size += chunk.length;
      if (size > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        reject(new RequestBodyTooLargeError(maxBytes));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!tooLarge) {
        resolve(Buffer.concat(chunks));
      }
    });
    req.on('error', reject);
  });
}

function sleep(ms, signal) {
  if (signal?.aborted) {
    return Promise.reject(Object.assign(new Error('Operation aborted.'), { name: 'AbortError' }));
  }
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timeoutId);
      reject(Object.assign(new Error('Operation aborted.'), { name: 'AbortError' }));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function videoBearerHeaders(provider, jsonBody = true) {
  const headers = {
    Accept: 'application/json',
  };
  if (jsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  const apiKey = String(provider?.apiKey || '').trim();
  if (apiKey) {
    headers.Authorization = apiKey.toLowerCase().startsWith('bearer ') ? apiKey : `Bearer ${apiKey}`;
  }
  return headers;
}

function videoProtocol(provider) {
  const protocol = String(provider?.protocol || '').trim();
  if (protocol === 'ark-content-generation' || protocol === 'seedance-relay' || protocol === 'openai-compatible-video' || protocol === 'runninghub-ai-app' || protocol === 'google-genai-video' || protocol === 'google-interactions-video' || protocol === 'minimax-h3-video' || protocol === 'kling-official-video' || protocol === 'xai-grpc-video' || protocol === 'grok-relay-video') {
    return protocol;
  }
  return '';
}

function clampVideoDuration(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 5;
  return Math.max(4, Math.min(15, Math.round(number)));
}

function normalizeVideoAspectRatio(value) {
  const text = String(value || '').trim();
  if (['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9'].includes(text)) {
    return text;
  }
  return '16:9';
}

function normalizeVideoResolution(value) {
  const text = String(value || '').trim().toLowerCase();
  return text === '480p' || text === '720p' || text === '1080p' || text === '4k' ? text : '720p';
}

function normalizeVideoMediaList(request) {
  return Array.isArray(request?.media)
    ? request.media
        .map((item) => ({
          kind: String(item?.kind || '').trim(),
          url: String(item?.url || '').trim(),
          role: String(item?.role || '').trim(),
          name: String(item?.name || '').trim(),
          mimeType: String(item?.mimeType || '').trim(),
        }))
        .filter((item) => item.url && ['image', 'video', 'audio'].includes(item.kind))
    : [];
}

function splitVideoMediaByRole(request) {
  const media = normalizeVideoMediaList(request);
  return {
    images: media.filter((item) => item.kind === 'image'),
    videos: media.filter((item) => item.kind === 'video'),
    audios: media.filter((item) => item.kind === 'audio'),
  };
}

function assertVideoReferenceUrls(items, label) {
  const local = items.find((item) => item.url.startsWith('data:'));
  if (local) {
    throw new Error(`${label} requires a public URL or provider upload support. Local files cannot be sent directly for this Seedance2.0 provider yet.`);
  }
}

function responseTextPreview(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 600);
}

async function fetchVideoJson(url, options = {}) {
  const response = await fetch(url, options);
  const text = await response.text();
  let payload = {};
  if (text.trim()) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { raw: text };
    }
  }
  if (!response.ok) {
    const detail = typeof payload === 'object' && payload
      ? JSON.stringify(payload).slice(0, 600)
      : responseTextPreview(text);
    const error = new Error(`Video API request failed (${response.status}) at ${url}: ${detail}`);
    error.status = response.status;
    error.payload = payload;
    throw error;
  }
  return payload;
}

function isRetryableVideoRouteError(error) {
  return error?.status === 404 || error?.status === 405 || error?.status === 400;
}

async function postFirstVideoJson(urls, body, provider, signal) {
  let lastError;
  for (const url of urls) {
    try {
      return {
        url,
        payload: await fetchVideoJson(url, {
          method: 'POST',
          headers: videoBearerHeaders(provider),
          body: JSON.stringify(body),
          signal,
        }),
      };
    } catch (error) {
      lastError = error;
      if (!isRetryableVideoRouteError(error)) {
        throw error;
      }
    }
  }
  throw lastError || new Error('No video submit endpoint is configured.');
}

async function getFirstVideoJson(urls, provider, signal) {
  let lastError;
  for (const url of urls) {
    try {
      return await fetchVideoJson(url, {
        method: 'GET',
        headers: videoBearerHeaders(provider, false),
        signal,
      });
    } catch (error) {
      lastError = error;
      if (!isRetryableVideoRouteError(error)) {
        throw error;
      }
    }
  }
  throw lastError || new Error('No video task endpoint is configured.');
}

function arkVideoSubmitUrl(baseUrl) {
  const base = cleanVideoBaseUrl(baseUrl);
  if (!base) return '';
  if (/\/contents\/generations\/tasks$/i.test(base)) return base;
  if (/\/api\/v3$/i.test(base)) return `${base}/contents/generations/tasks`;
  return `${base}/api/v3/contents/generations/tasks`;
}

function seedanceRelaySubmitUrls(baseUrl) {
  const base = cleanVideoBaseUrl(baseUrl);
  if (!base) return [];
  return [
    joinVideoUrl(base, '/v1/videos/generations'),
    joinVideoUrl(base, '/videos/generations'),
  ];
}

function openAICompatibleVideoSubmitUrls(baseUrl) {
  const base = cleanVideoBaseUrl(baseUrl);
  if (!base) return [];
  return [
    joinVideoUrl(base, '/v1/videos'),
    joinVideoUrl(base, '/v1/videos/generations'),
    joinVideoUrl(base, '/v1/video/create'),
  ];
}

function seedanceRelayTaskUrls(baseUrl, taskId) {
  const id = encodeURIComponent(String(taskId || ''));
  const base = cleanVideoBaseUrl(baseUrl);
  return [
    joinVideoUrl(base, `/v1/tasks/${id}`),
    joinVideoUrl(base, `/v1/videos/generations/${id}`),
    joinVideoUrl(base, `/v1/videos/${id}`),
    joinVideoUrl(base, `/v1/video/query?id=${id}`),
  ];
}

function openAICompatibleVideoTaskUrls(baseUrl, taskId) {
  const id = encodeURIComponent(String(taskId || ''));
  const base = cleanVideoBaseUrl(baseUrl);
  return [
    joinVideoUrl(base, `/v1/videos/${id}`),
    joinVideoUrl(base, `/v1/videos/generations/${id}`),
    joinVideoUrl(base, `/v1/tasks/${id}`),
    joinVideoUrl(base, `/v1/video/query?id=${id}`),
  ];
}

function grokRelayVideoSubmitUrls(baseUrl, operation = 'text-to-video') {
  const base = cleanVideoBaseUrl(baseUrl);
  if (!base) return [];
  if (operation === 'video-edit') {
    return [joinVideoUrl(base, '/v1/videos/edits')];
  }
  if (operation === 'video-extend') {
    return [joinVideoUrl(base, '/v1/videos/extensions')];
  }
  return [joinVideoUrl(base, '/v1/videos/generations')];
}

function grokRelayVideoTaskUrls(baseUrl, taskId) {
  const id = encodeURIComponent(String(taskId || ''));
  const base = cleanVideoBaseUrl(baseUrl);
  return [joinVideoUrl(base, `/v1/videos/${id}`)];
}

function isVideoUrlString(value) {
  const text = String(value || '').trim();
  if (!text) return false;
  if (text.startsWith('data:video/')) return true;
  if (!/^https?:\/\//i.test(text)) return false;
  const lower = text.toLowerCase();
  return /\.(mp4|mov|webm|m4v)(?:[?#].*)?$/.test(lower) ||
    /(?:video|mp4|m3u8|output|result)/i.test(lower);
}

function absolutizeVideoUrl(value, baseUrl) {
  const text = String(value || '').trim();
  if (!text || text.startsWith('data:')) return text;
  if (/^https?:\/\//i.test(text)) return text;
  try {
    return new URL(text, `${cleanVideoBaseUrl(baseUrl)}/`).toString();
  } catch {
    return text;
  }
}

function collectVideoUrls(value, urls = []) {
  if (!value) return urls;
  if (typeof value === 'string') {
    if (isVideoUrlString(value) && !urls.includes(value)) {
      urls.push(value);
    }
    return urls;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => collectVideoUrls(item, urls));
    return urls;
  }
  if (typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      const lowerKey = key.toLowerCase();
      if (
        lowerKey.includes('video') ||
        lowerKey.includes('url') ||
        lowerKey.includes('output') ||
        lowerKey.includes('result') ||
        lowerKey === 'data' ||
        lowerKey === 'content'
      ) {
        const imageLikeField = /image|last[_-]?frame|thumbnail|poster/.test(lowerKey);
        if (
          typeof item === 'string' &&
          /^(https?:\/\/|data:video\/)/i.test(item.trim()) &&
          !imageLikeField &&
          (lowerKey.includes('video') || lowerKey.includes('url') || isVideoUrlString(item))
        ) {
          const text = item.trim();
          if (!urls.includes(text)) {
            urls.push(text);
          }
        } else {
          collectVideoUrls(item, urls);
        }
      }
    }
  }
  return urls;
}

function extractVideoTaskId(value) {
  if (!value || typeof value !== 'object') return '';
  const directKeys = ['id', 'task_id', 'taskId', 'request_id', 'requestId', 'generation_id', 'generationId'];
  for (const key of directKeys) {
    const text = String(value[key] || '').trim();
    if (text) return text;
  }
  for (const key of ['data', 'result', 'task']) {
    const nested = value[key];
    if (nested && typeof nested === 'object') {
      const id = extractVideoTaskId(nested);
      if (id) return id;
    }
  }
  return '';
}

function videoTaskStatus(value) {
  if (!value || typeof value !== 'object') return '';
  const direct = value.status || value.state || value.task_status || value.taskStatus || value.phase;
  if (direct) return String(direct).trim().toUpperCase();
  for (const key of ['data', 'result', 'task']) {
    const nested = value[key];
    if (nested && typeof nested === 'object') {
      const status = videoTaskStatus(nested);
      if (status) return status;
    }
  }
  return '';
}

function isVideoTaskSuccess(status) {
  return ['SUCCESS', 'SUCCEED', 'SUCCEEDED', 'COMPLETED', 'COMPLETE', 'DONE', 'FINISHED', 'FINISH', 'OK', 'READY'].includes(status);
}

function isVideoTaskFailure(status) {
  return ['FAILURE', 'FAILED', 'FAIL', 'ERROR', 'ERRORED', 'CANCELED', 'CANCELLED', 'TIMEOUT', 'TIMEDOUT', 'REJECTED', 'EXPIRED'].includes(status);
}

function videoFailureReason(value) {
  if (!value || typeof value !== 'object') return '';
  const direct = value.error || value.message || value.msg || value.reason || value.fail_reason || value.failReason;
  if (direct) return typeof direct === 'string' ? direct : JSON.stringify(direct).slice(0, 600);
  for (const key of ['data', 'result', 'task']) {
    const nested = value[key];
    if (nested && typeof nested === 'object') {
      const reason = videoFailureReason(nested);
      if (reason) return reason;
    }
  }
  return '';
}

async function waitForVideoTask({ provider, taskId, submitUrl, signal }) {
  const protocol = videoProtocol(provider);
  const baseUrl = cleanVideoBaseUrl(provider.baseUrl);
  const deadline = Date.now() + VIDEO_POLL_TIMEOUT_MS;
  let lastPayload;
  while (Date.now() < deadline) {
    await sleep(VIDEO_POLL_INTERVAL_MS, signal);
    const urls = protocol === 'ark-content-generation'
      ? [`${submitUrl || arkVideoSubmitUrl(baseUrl)}/${encodeURIComponent(taskId)}`]
      : protocol === 'openai-compatible-video'
        ? openAICompatibleVideoTaskUrls(baseUrl, taskId)
        : protocol === 'grok-relay-video'
          ? grokRelayVideoTaskUrls(baseUrl, taskId)
          : seedanceRelayTaskUrls(baseUrl, taskId);
    const payload = await getFirstVideoJson(urls, provider, signal);
    lastPayload = payload;
    const videoUrls = collectVideoUrls(payload);
    if (videoUrls.length) {
      return payload;
    }
    const status = videoTaskStatus(payload);
    if (isVideoTaskSuccess(status)) {
      return payload;
    }
    if (isVideoTaskFailure(status)) {
      throw new Error(videoFailureReason(payload) || `Video task failed: ${status}`);
    }
  }
  throw new Error(`Video task timed out: ${taskId}. Last response: ${JSON.stringify(lastPayload || {}).slice(0, 600)}`);
}

function arkVideoBody(provider, request) {
  return buildArkSeedanceVideoBody(provider, request);
}

function seedanceRelayVideoBody(provider, request) {
  return buildSeedanceRelayVideoBody(provider, request);
}

function openAICompatibleVideoBody(provider, request) {
  const media = splitVideoMediaByRole(request);
  assertVideoReferenceUrls(media.videos, 'OpenAI-compatible video reference video');
  assertVideoReferenceUrls(media.audios, 'OpenAI-compatible video reference audio');
  const images = media.images.slice(0, 2);
  const body = {
    model: String(request?.model || provider?.model || '').trim(),
    prompt: String(request?.prompt || '').trim(),
    seconds: clampVideoDuration(request?.durationSeconds),
    duration: clampVideoDuration(request?.durationSeconds),
    size: normalizeVideoAspectRatio(request?.aspectRatio),
    aspect_ratio: normalizeVideoAspectRatio(request?.aspectRatio),
    resolution: normalizeVideoResolution(request?.resolution),
  };
  if (images.length) {
    body.image_urls = images.map((item) => item.url);
  }
  const options = request?.options || {};
  if (options.watermark) body.watermark = true;
  if (options.generateAudio) body.generate_audio = true;
  return body;
}

async function downloadVideoAsDataUrl(url, provider, signal) {
  const absoluteUrl = absolutizeVideoUrl(url, provider?.baseUrl);
  if (absoluteUrl.startsWith('data:video/')) {
    const mimeType = absoluteUrl.slice(5, absoluteUrl.indexOf(';')) || 'video/mp4';
    return { url: absoluteUrl, dataUrl: absoluteUrl, mimeType };
  }
  const response = await fetch(absoluteUrl, {
    method: 'GET',
    headers: { Accept: 'video/*,*/*' },
    signal,
  });
  if (!response.ok) {
    throw new Error(`Unable to download generated video (${response.status}): ${absoluteUrl}`);
  }
  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength > MAX_VIDEO_DOWNLOAD_BYTES) {
    throw new Error(`Generated video is too large (${contentLength} bytes).`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_VIDEO_DOWNLOAD_BYTES) {
    throw new Error(`Generated video is too large (${buffer.length} bytes).`);
  }
  const mimeType = (response.headers.get('content-type') || 'video/mp4').split(';')[0].trim() || 'video/mp4';
  return {
    url: absoluteUrl,
    dataUrl: `data:${mimeType};base64,${buffer.toString('base64')}`,
    mimeType,
  };
}

async function generatedVideoPayload(provider, raw, submitUrl, signal) {
  const urls = collectVideoUrls(raw).map((url) => absolutizeVideoUrl(url, provider.baseUrl));
  if (!urls.length) {
    return [];
  }
  const uniqueUrls = Array.from(new Set(urls));
  const videos = [];
  for (const url of uniqueUrls) {
    videos.push(await downloadVideoAsDataUrl(url, provider, signal));
  }
  return videos.map((video, index) => ({
    ...video,
    name: `generated-video-${index + 1}.mp4`,
    submitUrl,
  }));
}

function collectLastFrameUrls(value, urls = [], insideLastFrame = false) {
  if (!value) return urls;
  if (typeof value === 'string') {
    if (insideLastFrame && /^https?:\/\//i.test(value) && !urls.includes(value)) urls.push(value);
    return urls;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => collectLastFrameUrls(item, urls, insideLastFrame));
    return urls;
  }
  if (typeof value === 'object') {
    Object.entries(value).forEach(([key, item]) => {
      collectLastFrameUrls(item, urls, insideLastFrame || /last[_-]?frame/i.test(key));
    });
  }
  return urls;
}

async function generatedLastFramePayload(provider, raw, signal) {
  const urls = Array.from(new Set(collectLastFrameUrls(raw)
    .map((url) => absolutizeVideoUrl(url, provider.baseUrl))));
  const frames = [];
  for (const [index, url] of urls.entries()) {
    const response = await fetch(url, { method: 'GET', headers: { Accept: 'image/*,*/*' }, signal });
    if (!response.ok) throw new Error(`Unable to download generated last frame (${response.status}): ${url}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > MAX_VIDEO_DOWNLOAD_BYTES) throw new Error(`Generated last frame is too large (${buffer.length} bytes).`);
    const mimeType = (response.headers.get('content-type') || 'image/png').split(';')[0].trim() || 'image/png';
    frames.push({
      url,
      dataUrl: `data:${mimeType};base64,${buffer.toString('base64')}`,
      mimeType,
      name: `generated-last-frame-${index + 1}.${mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/webp' ? 'webp' : 'png'}`,
    });
  }
  return frames;
}

async function generateCanvasVideo(payload, options = {}) {
  const provider = payload?.provider || {};
  const request = payload?.request || {};
  const protocol = videoProtocol(provider);
  if (!protocol) {
    return { ok: false, status: 'failed', error: 'Unsupported video provider protocol.' };
  }
  if (protocol === 'google-genai-video') {
    return generateGoogleVeoVideo(provider, request, {
      pollIntervalMs: VIDEO_POLL_INTERVAL_MS,
      timeoutMs: VIDEO_POLL_TIMEOUT_MS,
      signal: options.signal,
    });
  }
  if (protocol === 'google-interactions-video') {
    return generateGoogleOmniVideo(provider, request, {
      pollIntervalMs: VIDEO_POLL_INTERVAL_MS,
      timeoutMs: VIDEO_POLL_TIMEOUT_MS,
      signal: options.signal,
    });
  }
  if (protocol === 'minimax-h3-video') {
    return generateMiniMaxH3Video(provider, request, {
      pollIntervalMs: VIDEO_POLL_INTERVAL_MS,
      timeoutMs: VIDEO_POLL_TIMEOUT_MS,
      signal: options.signal,
    });
  }
  if (protocol === 'runninghub-ai-app') {
    return generateRunningHubVideo(provider, request, {
      timeoutMs: VIDEO_POLL_TIMEOUT_MS,
      signal: options.signal,
    });
  }
  if (protocol === 'kling-official-video') {
    return generateKlingVideo(provider, request, {
      pollIntervalMs: VIDEO_POLL_INTERVAL_MS,
      timeoutMs: VIDEO_POLL_TIMEOUT_MS,
      signal: options.signal,
    });
  }
  if (protocol === 'xai-grpc-video') {
    return generateXaiGrpcVideo(provider, request, {
      pollIntervalMs: VIDEO_POLL_INTERVAL_MS,
      timeoutMs: VIDEO_POLL_TIMEOUT_MS,
      signal: options.signal,
    });
  }
  const baseUrl = cleanVideoBaseUrl(provider.baseUrl);
  if (!baseUrl) {
    return { ok: false, status: 'failed', error: 'Video provider Base URL is required.' };
  }
  if (!String(provider.apiKey || '').trim()) {
    return { ok: false, status: 'failed', error: 'Video provider API Key is required.' };
  }
  const requestMedia = Array.isArray(request.media) ? request.media.filter((item) => item?.url) : [];
  if (!String(request.prompt || '').trim() && (
    String(request.operation || 'text-to-video') === 'text-to-video' ||
    requestMedia.length === 0
  )) {
    return { ok: false, status: 'failed', error: 'Video prompt is required.' };
  }
  const submitUrls = protocol === 'ark-content-generation'
    ? [arkVideoSubmitUrl(baseUrl)]
    : protocol === 'openai-compatible-video'
      ? openAICompatibleVideoSubmitUrls(baseUrl)
      : protocol === 'grok-relay-video'
        ? grokRelayVideoSubmitUrls(baseUrl, String(request.operation || 'text-to-video'))
        : seedanceRelaySubmitUrls(baseUrl);
  const body = protocol === 'ark-content-generation'
    ? arkVideoBody(provider, request)
    : protocol === 'openai-compatible-video'
      ? openAICompatibleVideoBody(provider, request)
      : protocol === 'grok-relay-video'
        ? buildGrokRelayVideoBody(provider, request)
        : seedanceRelayVideoBody(provider, request);
  const submitted = await postFirstVideoJson(submitUrls, body, provider, options.signal);
  let raw = submitted.payload;
  let taskId = extractVideoTaskId(raw);
  if (!collectVideoUrls(raw).length && taskId) {
    raw = await waitForVideoTask({ provider, taskId, submitUrl: submitted.url, signal: options.signal });
  }
  if (!taskId) {
    taskId = extractVideoTaskId(raw);
  }
  const videos = await generatedVideoPayload(provider, raw, submitted.url, options.signal);
  if (!videos.length) {
    return {
      ok: false,
      status: 'failed',
      taskId,
      raw,
      error: `Video generation completed but no video URL was returned: ${JSON.stringify(raw).slice(0, 600)}`,
    };
  }
  const lastFrames = request?.options?.modelOptions?.return_last_frame
    ? await generatedLastFramePayload(provider, raw, options.signal)
    : [];
  return {
    ok: true,
    status: 'succeeded',
    taskId,
    videos,
    lastFrames,
    raw,
  };
}

function videoModelsProbeUrl(provider) {
  const baseUrl = cleanVideoBaseUrl(provider?.baseUrl);
  if (!baseUrl) return '';
  if (videoProtocol(provider) === 'ark-content-generation') {
    if (/\/api\/v3$/i.test(baseUrl)) return `${baseUrl}/models`;
    return `${baseUrl}/api/v3/models`;
  }
  if (/\/v1$/i.test(baseUrl)) return `${baseUrl}/models`;
  return `${baseUrl}/v1/models`;
}

async function probeVideoSubmitRoute(provider) {
  const protocol = videoProtocol(provider);
  const baseUrl = cleanVideoBaseUrl(provider?.baseUrl);
  const urls = protocol === 'grok-relay-video'
    ? grokRelayVideoSubmitUrls(baseUrl)
    : protocol === 'seedance-relay'
      ? seedanceRelaySubmitUrls(baseUrl)
      : [];
  let lastResponse;
  for (const url of urls) {
    const response = await fetch(url, {
      method: 'GET',
      headers: videoBearerHeaders(provider, false),
    });
    const text = await response.text();
    lastResponse = { url, status: response.status, text };
    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        status: 'error',
        message: 'Video provider API Key is invalid or unauthorized.',
        raw: text.slice(0, 600),
      };
    }
    if (response.status !== 404 && response.status < 500) {
      return {
        ok: true,
        status: 'success',
        message: `Video generation endpoint is reachable at ${url}; this provider does not expose a usable model catalog.`,
        raw: text.slice(0, 600),
      };
    }
  }
  return {
    ok: false,
    status: 'error',
    message: lastResponse
      ? `Video generation endpoint is not available at ${lastResponse.url} (HTTP ${lastResponse.status}). Check the Base URL and provider protocol.`
      : 'No non-generation video endpoint is available for this provider protocol.',
    raw: lastResponse?.text?.slice(0, 600),
  };
}

async function testCanvasVideoProvider(payload) {
  const provider = payload?.provider || {};
  const protocol = videoProtocol(provider);
  if (!protocol) {
    return { ok: false, status: 'error', message: 'Unsupported video provider protocol.' };
  }
  if (protocol === 'google-genai-video') {
    return testGoogleVeoProvider(provider);
  }
  if (protocol === 'google-interactions-video') {
    return testGoogleOmniProvider(provider);
  }
  if (protocol === 'minimax-h3-video') {
    return testMiniMaxH3Provider(provider);
  }
  if (protocol === 'runninghub-ai-app') {
    return testRunningHubProvider(provider);
  }
  if (protocol === 'kling-official-video') {
    return testKlingProvider(provider);
  }
  if (protocol === 'xai-grpc-video') {
    return testXaiGrpcProvider(provider);
  }
  if (!cleanVideoBaseUrl(provider.baseUrl)) {
    return { ok: false, status: 'error', message: 'Video provider Base URL is required.' };
  }
  if (!String(provider.apiKey || '').trim()) {
    return { ok: false, status: 'error', message: 'Video provider API Key is required.' };
  }
  const url = videoModelsProbeUrl(provider);
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: videoBearerHeaders(provider, false),
    });
    const text = await response.text();
    if (response.status === 401 || response.status === 403) {
      return { ok: false, status: 'error', message: 'Video provider API Key is invalid or unauthorized.', raw: text.slice(0, 600) };
    }
    if (response.status >= 500) {
      return { ok: false, status: 'error', message: `Video provider returned ${response.status}.`, raw: text.slice(0, 600) };
    }
    if (response.status === 404 || response.status === 405) {
      if (protocol === 'grok-relay-video' || protocol === 'seedance-relay') {
        return probeVideoSubmitRoute(provider);
      }
      return {
        ok: false,
        status: 'error',
        message: `Video model endpoint is not available at ${url} (HTTP ${response.status}). Check the Base URL and provider protocol.`,
        raw: text.slice(0, 600),
      };
    }
    if (response.status < 200 || response.status >= 300) {
      return {
        ok: false,
        status: 'error',
        message: `Video provider returned HTTP ${response.status}.`,
        raw: text.slice(0, 600),
      };
    }
    return {
      ok: true,
      status: 'success',
      message: 'Video provider model endpoint is reachable.',
      raw: text.slice(0, 600),
    };
  } catch (error) {
    return { ok: false, status: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}

function rememberCodexDetection(result, detectionMode) {
  const payload = {
    ...result,
    detectionMode,
    checkedAt: now(),
  };
  codexDetectCache = payload;
  if (payload.available) {
    codexCommand = payload.command || codexCommand;
    codexCommandVerified = true;
    clearRejectedCodexCommand(codexCommand);
  }
  return payload;
}

function configuredCodexCommandIsTrusted() {
  if (isRejectedCodexCommand(codexCommand)) {
    return false;
  }
  if (isBareCodexCommand(codexCommand) || isNpmLauncherCommand(codexCommand)) {
    return false;
  }
  if (commandPreflightError(codexCommand)) {
    return false;
  }
  if (
    codexDetectCache &&
    codexDetectCache.available === false &&
    codexDetectCache.command === codexCommand
  ) {
    return false;
  }
  return Boolean(
    codexCommand &&
    (
      codexCommandVerified ||
      codexDetectCache?.available ||
      process.env.CODEX_CLI_PATH ||
      process.env.CODEX_CLI_COMMAND ||
      !isBareCodexCommand(codexCommand)
    )
  );
}

function cachedCodexDetection() {
  if (!codexDetectCache) {
    return undefined;
  }
  return {
    ...codexDetectCache,
    cached: true,
    verified: Boolean(codexCommandVerified && codexDetectCache.available),
  };
}

function startCodexDetectRefresh() {
  if (codexDetectRefreshPromise) {
    return codexDetectRefreshPromise;
  }
  codexDetectRefreshPromise = detectCodex({ force: true, fast: false })
    .catch((error) => {
      codexDetectCache = {
        available: false,
        command: codexCommand,
        error: error && error.message ? error.message : String(error),
        detectionMode: 'full',
        checkedAt: now(),
      };
      return codexDetectCache;
    })
    .finally(() => {
      codexDetectRefreshPromise = null;
    });
  return codexDetectRefreshPromise;
}

function codexDetectionFailureMessage(checked, timedOut = false) {
  if (timedOut) {
    return 'Codex CLI detection timed out before all candidates were checked.';
  }
  const results = Array.isArray(checked) ? checked : [];
  const messages = results.map((result) => String(result?.error || '')).filter(Boolean);
  const commands = results.map((result) => String(result?.command || '').trim()).filter(Boolean);
  const hasNpmMissing = results.some((result) => (
    isNpmLauncherCommand(result?.command) &&
    /not found on PATH|ENOENT|not recognized/i.test(String(result?.error || ''))
  ));
  const hasCodexMissing = results.some((result) => (
    isBareCodexCommand(result?.command) &&
    /not found on PATH|ENOENT/i.test(String(result?.error || ''))
  ));
  const hasWindowsAppsBlocked = messages.some((message) => /Codex Desktop app was found in WindowsApps|packaged executable cannot be launched as a CLI/i.test(message));
  const hasAccessDenied = messages.some((message) => /Windows denied access|access is denied|permission denied|EPERM|EACCES/i.test(message));
  const hasTimeout = messages.some((message) => /timed out/i.test(message));
  const parts = ['Codex CLI is not available.'];

  if (hasCodexMissing) {
    parts.push('No executable codex command was found on PATH.');
  }
  if (hasNpmMissing) {
    parts.push('npm/npx is not available, so @openai/codex cannot be launched through npx.');
  }
  if (hasWindowsAppsBlocked) {
    parts.push('The Codex Desktop app was found in WindowsApps, but its packaged executable cannot be launched as a CLI from this sidecar process.');
  }
  if (hasAccessDenied) {
    parts.push('A Codex executable was found, but Windows denied access from this sidecar process.');
  }
  if (hasTimeout) {
    parts.push('One or more @openai/codex checks timed out.');
  }
  parts.push('Install a runnable Codex CLI or set its full command in Codex Sidecar advanced settings.');
  if (commands.length) {
    parts.push(`Checked: ${commands.slice(0, 6).join('; ')}${commands.length > 6 ? '; ...' : ''}.`);
  }
  return uniqueStrings(parts).join(' ');
}

async function fastCodexCandidates(failedCommand) {
  const candidates = [
    ...commonCodexCandidates(),
    ...await whereCodexCandidates(),
    ...explicitNpxCommandsFromNodeRoots(),
    'codex',
  ];
  const failedKey = codexCommandKey(failedCommand);
  return filterRejectedCodexCandidates(uniqueStrings(candidates))
    .filter((candidate) => codexCommandKey(candidate) !== failedKey)
    .slice(0, 5);
}

async function detectCodex({ fast = false, force = false } = {}) {
  if (!force && codexCommandVerified && codexDetectCache?.available) {
    return cachedCodexDetection();
  }

  if (!force && fast && configuredCodexCommandIsTrusted()) {
    const result = {
      available: true,
      command: codexCommand,
      path: codexCommand,
      version: codexDetectCache?.version,
      verified: Boolean(codexCommandVerified),
      cached: Boolean(codexDetectCache),
      detectionMode: 'fast',
      checkedAt: now(),
      warning: codexCommandVerified ? undefined : 'Codex command was trusted from configuration; full verification is running in the background.',
    };
    codexDetectCache = {
      ...result,
      cached: false,
    };
    if (!codexCommandVerified) {
      startCodexDetectRefresh();
    }
    return result;
  }

  if (!force && fast) {
    const quickResult = await testCodexCommand(codexCommand || 'codex', CODEX_FAST_DETECT_COMMAND_TIMEOUT_MS);
    if (quickResult.available) {
      return rememberCodexDetection({ ...quickResult, verified: true }, 'fast');
    }
    const checked = [quickResult];
    for (const candidate of await fastCodexCandidates(quickResult.command)) {
      const result = await testCodexCommand(candidate, Math.min(CODEX_FAST_DETECT_COMMAND_TIMEOUT_MS, 1800));
      checked.push(result);
      if (result.available) {
        return rememberCodexDetection({ ...result, verified: true, candidates: checked }, 'fast');
      }
    }
    if (!codexDetectRefreshPromise) {
      startCodexDetectRefresh();
    }
    return {
      ...quickResult,
      available: false,
      verified: false,
      detectionMode: 'fast',
      checkedAt: now(),
      error: codexDetectionFailureMessage(checked),
      warning: 'Fast Codex detection failed. A full command scan is running in the background.',
      candidates: checked,
    };
  }

  const started = Date.now();
  let timedOut = false;
  const explicitCandidates = [
    ...commonCodexCandidates(),
    ...await whereCodexCandidates(),
    ...await windowsCodexAppxCandidates(),
    ...await windowsCodexAppxNpxCandidates(),
  ];
  const fallbackCandidates = process.platform === 'win32'
    ? ['codex', ...npmCodexCandidates()]
    : ['codex', ...npmCodexCandidates()];
  const candidates = filterRejectedCodexCandidates(uniqueStrings([
    ...explicitCandidates,
    ...fallbackCandidates,
  ]));
  const checked = [];
  const candidatesToCheck = candidates.length ? candidates : filterRejectedCodexCandidates(['codex']);
  for (const candidate of candidatesToCheck) {
    if (Date.now() - started > CODEX_DETECT_TOTAL_TIMEOUT_MS) {
      timedOut = true;
      break;
    }
    const result = await testCodexCommand(candidate);
    checked.push(result);
    if (result.available) {
      return rememberCodexDetection({
        ...result,
        verified: true,
        candidates: checked,
      }, 'full');
    }
  }
  const first = checked[0] || { available: false, command: codexCommand, error: 'Codex CLI not found.' };
  const result = {
    ...first,
    available: false,
    verified: false,
    command: codexCommand,
    error: codexDetectionFailureMessage(checked, timedOut),
    candidates: checked,
  };
  codexCommandVerified = false;
  return rememberCodexDetection(result, 'full');
}

async function ensureCodexCommandAvailable({ force = false } = {}) {
  if (!force && codexCommandVerified && !isRejectedCodexCommand(codexCommand)) {
    return;
  }
  const result = await detectCodex({ force, fast: false });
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

function importGeneratedImageFile(rawPath, workspace) {
  const assetPath = path.resolve(String(rawPath || ''));
  const referencesDir = path.join(workspace, 'references');
  const outputsDir = path.join(workspace, 'outputs');

  if (!rawPath) {
    return { error: 'imageGeneration did not include a file path.' };
  }
  if (isPathInside(referencesDir, assetPath)) {
    return { error: `Ignored reference image path from imageGeneration: ${assetPath}` };
  }
  if (!fs.existsSync(assetPath)) {
    return { error: `Generated image path does not exist: ${assetPath}` };
  }
  const stat = fs.statSync(assetPath);
  if (!stat.isFile()) {
    return { error: `Generated image path is not a file: ${assetPath}` };
  }
  if (!isImageFilePath(assetPath)) {
    return { error: `Generated image is not a supported image file: ${assetPath}` };
  }

  if (isPathInside(outputsDir, assetPath)) {
    return { path: assetPath, source: 'outputs' };
  }

  const ext = path.extname(assetPath).toLowerCase() || '.png';
  const outputPath = path.join(outputsDir, `${createId('codex-image')}${ext}`);
  fs.copyFileSync(assetPath, outputPath);
  return { path: outputPath, source: 'savedPath' };
}

function normalizeImageGenerationItem(item, workspace) {
  const savedPath = firstString(item, ['savedPath', 'saved_path']);
  if (savedPath) {
    return importGeneratedImageFile(savedPath, workspace);
  }

  const pathValue = firstString(item, ['path']);
  if (pathValue) {
    return importGeneratedImageFile(pathValue, workspace);
  }

  const imagePath = saveImageResultFromItem(item, workspace);
  if (imagePath) {
    return { path: imagePath, source: 'base64' };
  }

  return { error: 'imageGeneration did not include savedPath, path, or base64 result.' };
}

function createImageDiagnostics() {
  return {
    imageGenerationStarted: 0,
    imageGenerationCompleted: 0,
    generatedArtifacts: 0,
    ignoredImageItems: [],
    errors: [],
  };
}

function pushDiagnostic(list, value, limit = 8) {
  if (!value) {
    return;
  }
  list.push(String(value).slice(0, 700));
  if (list.length > limit) {
    list.splice(0, list.length - limit);
  }
}

function compactDiagnosticText(value, limit = 240) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) {
    return '';
  }
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function imageDiagnosticsSummary(diagnostics = {}) {
  return `imageGeneration started=${Number(diagnostics.imageGenerationStarted || 0)}, completed=${Number(diagnostics.imageGenerationCompleted || 0)}, saved=${Number(diagnostics.generatedArtifacts || 0)}`;
}

function imageGenerationFailureMessage(result) {
  const diagnostics = result?.imageDiagnostics || {};
  const errors = Array.isArray(diagnostics.errors) ? diagnostics.errors.filter(Boolean) : [];
  const summary = imageDiagnosticsSummary(diagnostics);
  const content = String(result?.content || '').trim();
  if (/^IMAGE_GENERATION_UNAVAILABLE\b/i.test(content)) {
    return `当前 Codex 运行时没有可用的原生图片生成能力。请切换到“GPT Image 2 API”，或更新/重启 Codex 后再试。${summary}.`;
  }
  if (errors.length) {
    return `${compactDiagnosticText(errors[errors.length - 1], 420)} (${summary})`;
  }
  const ignored = Array.isArray(diagnostics.ignoredImageItems)
    ? diagnostics.ignoredImageItems.filter(Boolean)
    : [];
  if (!diagnostics.imageGenerationCompleted && ignored.length) {
    return `Codex returned image-like/reference events, but no imageGeneration output artifact was captured. ${summary}. Ignored events: ${ignored.slice(-3).map((item) => compactDiagnosticText(item, 180)).join('; ')}`;
  }
  if (!diagnostics.imageGenerationCompleted) {
    return `Codex completed without an imageGeneration output artifact. ${summary}.`;
  }
  return `Codex imageGeneration completed, but no readable image artifact was saved. ${summary}.`;
}

function imageExtensionForMimeType(mimeType) {
  if (/jpe?g/i.test(mimeType)) {
    return '.jpg';
  }
  if (/webp/i.test(mimeType)) {
    return '.webp';
  }
  return '.png';
}

function safeImageName(name, fallback) {
  const clean = String(name || fallback || 'reference-image')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, '-')
    .slice(0, 80);
  return clean || fallback || 'reference-image';
}

function saveInputImages(images, workspace) {
  if (!Array.isArray(images) || !images.length) {
    return [];
  }

  return images.slice(0, 6).map((image, index) => {
    const dataUrl = typeof image?.dataUrl === 'string' ? image.dataUrl : '';
    const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/);
    if (!match) {
      return undefined;
    }
    const mimeType = match[1].replace('image/jpg', 'image/jpeg');
    const ext = imageExtensionForMimeType(mimeType);
    const baseName = safeImageName(image.name, `reference-${index + 1}`);
    const outputPath = path.join(workspace, 'references', `${createId(baseName)}${ext}`);
    try {
      fs.writeFileSync(outputPath, Buffer.from(match[2], 'base64'));
      return {
        path: outputPath,
        name: image.name || `reference-${index + 1}${ext}`,
        mimeType,
      };
    } catch {
      return undefined;
    }
  }).filter(Boolean);
}

const CODEX_REFERENCE_IMAGE_CHAT_INSTRUCTION = 'Before answering, inspect the reference image files and identify the product/category/subject, packaging text, color, material, shape, and visible details. Use those visual facts as the basis for the conversation.';
const CODEX_REFERENCE_IMAGE_GENERATION_INSTRUCTION = 'Use the reference image files above as visual/product references when the prompt asks for product restoration, packaging, color, LOGO, text, proportions, or image-to-image consistency.';

function promptWithReferenceImages(prompt, referenceImages, workspace, instruction) {
  const inputImages = saveInputImages(referenceImages, workspace);
  const cleanPrompt = String(prompt || '');
  if (!inputImages.length) {
    return { prompt: cleanPrompt, inputImages };
  }

  return {
    inputImages,
    prompt: [
      cleanPrompt,
      '',
      '[Reference image files]',
      ...inputImages.map((image, index) => `${index + 1}. ${image.path} (${image.mimeType})`),
      '',
      instruction,
    ].join('\n'),
  };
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

function isImageGenerationCodexItem(item) {
  return /^(imageGeneration|image_generation_call|image_generation|imageGenerationCall)$/i.test(codexItemLabel(item));
}

function isMessageLikeCodexItem(item) {
  return /^(userMessage|agentMessage|message)$/i.test(codexItemLabel(item));
}

function isUserMessageCodexItem(item) {
  return /^userMessage$/i.test(codexItemLabel(item));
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

function codexErrorMessage(params) {
  if (!params || typeof params !== 'object') {
    return '';
  }
  const direct = firstString(params, ['message', 'error', 'text']);
  if (direct) {
    return direct;
  }
  const error = params.error;
  if (typeof error === 'string') {
    return error;
  }
  if (error && typeof error === 'object') {
    return firstString(error, ['message', 'error', 'text']) || JSON.stringify(error).slice(0, 1000);
  }
  return '';
}

function isAlreadyInitializedCodexError(error) {
  const message = codexErrorMessage(error) || (error && error.message) || String(error || '');
  return /^Already initialized\.?$/i.test(message.trim());
}

function isRetryingCodexStreamError(params) {
  if (!params || typeof params !== 'object') {
    return false;
  }
  if (params.willRetry === true) {
    return true;
  }
  const text = [
    codexErrorMessage(params),
    params.additionalDetails,
    params.error && typeof params.error === 'object' ? JSON.stringify(params.error) : '',
  ].filter(Boolean).join('\n');
  return /Reconnecting|responseStreamDisconnected|stream disconnected|stream closed before response/i.test(text) &&
    params.willRetry !== false;
}

function eventEnvelope(type, session, event) {
  const activeTurn = session.activeTurn;
  const eventTurnId = event.turnId || activeTurn?.id;
  const activeSource = activeTurn && (!eventTurnId || eventTurnId === activeTurn.id)
    ? activeTurn.source
    : undefined;
  return {
    type,
    projectId: session.projectId,
    sessionId: session.sessionId,
    createdAt: now(),
    ...(activeSource ? { source: activeSource } : {}),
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
    this.initializePromise = null;
    this.threadId = undefined;
    this.threadStartPromise = null;
    this.activeTurn = null;
    this.lastSettings = {};
    this.runtimeKey = '';
    this.spawnCommand = '';
    this.clientHeartbeats = new Map();
  }

  broadcast(type, event = {}) {
    const payload = JSON.stringify(eventEnvelope(type, this, event));
    for (const client of this.clients) {
      if (client.destroyed || client.writableEnded) {
        this.removeClient(client);
        continue;
      }
      try {
        client.write(`data: ${payload}\n\n`);
      } catch {
        this.removeClient(client);
      }
    }
  }

  addClient(res) {
    this.clients.add(res);
    res.socket?.setKeepAlive?.(true, SSE_HEARTBEAT_MS);
    res.socket?.setTimeout?.(0);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': '*',
    });
    res.write(': connected\n\n');
    const heartbeat = setInterval(() => {
      if (res.destroyed || res.writableEnded) {
        this.removeClient(res);
        return;
      }
      try {
        res.write(`: heartbeat ${Date.now()}\n\n`);
      } catch {
        this.removeClient(res);
      }
    }, SSE_HEARTBEAT_MS);
    this.clientHeartbeats.set(res, heartbeat);
    this.broadcast('transport', { message: 'SSE connected' });
    res.on('close', () => {
      this.removeClient(res);
    });
  }

  removeClient(res) {
    this.clients.delete(res);
    const heartbeat = this.clientHeartbeats.get(res);
    if (heartbeat) {
      clearInterval(heartbeat);
      this.clientHeartbeats.delete(res);
    }
  }

  resetProcess(reason = 'Codex runtime changed.') {
    if (this.proc && !this.proc.killed) {
      this.proc.removeAllListeners('error');
      this.proc.removeAllListeners('exit');
      this.proc.stdout?.removeAllListeners('data');
      this.proc.stderr?.removeAllListeners('data');
      this.proc.kill();
    }
    this.rejectAll(new Error(reason));
    this.proc = null;
    this.stdoutBuffer = '';
    this.pending.clear();
    this.initialized = false;
    this.initializePromise = null;
    this.threadId = undefined;
    this.threadStartPromise = null;
    this.activeTurn = null;
    this.runtimeKey = '';
    this.spawnCommand = '';
    this.sessionId = createId('session');
  }

  ensureProcess(runtime) {
    if (this.proc && !this.proc.killed && this.runtimeKey && this.runtimeKey !== runtime.key) {
      this.resetProcess('Codex runtime settings changed.');
    }

    if (this.proc && !this.proc.killed) {
      return;
    }

    const spawnCommand = codexCommand;
    const invocation = commandInvocation(spawnCommand, ['app-server']);
    this.spawnCommand = spawnCommand;
    this.proc = spawn(invocation.file, invocation.args, {
      cwd: this.workspace,
      env: envWithCommandPath(spawnCommand, envForCodexRuntime(runtime)),
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.initialized = false;
    this.initializePromise = null;
    this.threadId = undefined;
    this.threadStartPromise = null;
    this.runtimeKey = runtime.key;

    this.proc.stdout.on('data', (chunk) => this.handleStdout(chunk));
    this.proc.stderr.on('data', (chunk) => {
      const message = visibleCodexStderr(chunk.toString('utf8'));
      if (message) {
        this.broadcast('log', { title: 'codex stderr', message: message.slice(0, 4000) });
      }
    });
    this.proc.on('error', (error) => {
      const failedCommand = this.spawnCommand || spawnCommand;
      if (shouldSkipCodexCommandAfterStartError(failedCommand, error)) {
        markCodexCommandStartFailure(failedCommand, error, 'spawn');
      }
      const message = `Unable to start Codex CLI (${failedCommand}): ${error.message}`;
      const wrapped = new Error(message);
      wrapped.code = error.code;
      wrapped.command = failedCommand;
      wrapped.cause = error;
      this.rejectAll(wrapped);
      this.broadcast('error', { message });
      this.proc = null;
      this.initialized = false;
      this.initializePromise = null;
      this.threadStartPromise = null;
      this.runtimeKey = '';
      this.spawnCommand = '';
    });
    this.proc.on('exit', (code, signal) => {
      const message = `codex app-server exited (${code ?? 'no-code'}${signal ? `, ${signal}` : ''})`;
      const failedCommand = this.spawnCommand || spawnCommand;
      const error = new Error(message);
      error.command = failedCommand;
      if (!this.initialized && shouldSkipCodexCommandAfterStartError(failedCommand, error)) {
        markCodexCommandStartFailure(failedCommand, error, 'spawn');
      }
      this.rejectAll(error);
      this.broadcast('error', { message });
      this.proc = null;
      this.initialized = false;
      this.initializePromise = null;
      this.threadId = undefined;
      this.threadStartPromise = null;
      this.runtimeKey = '';
      this.spawnCommand = '';
    });
  }

  rejectAll(error) {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timeout);
      pending.reject(error);
    }
    this.pending.clear();
    if (this.activeTurn) {
      if (this.activeTurn.imageResolveTimer) {
        clearTimeout(this.activeTurn.imageResolveTimer);
      }
      if (this.activeTurn.reject) {
        this.activeTurn.reject(error);
      }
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
        const error = new Error(`${method} timed out after ${timeoutMs}ms`);
        error.code = 'CODEX_RPC_TIMEOUT';
        error.method = method;
        error.command = this.spawnCommand || codexCommand;
        reject(error);
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timeout, method });
      const proc = this.proc;
      if (!proc?.stdin) {
        clearTimeout(timeout);
        this.pending.delete(id);
        const error = new Error('Codex process is not available.');
        error.code = 'CODEX_PROCESS_UNAVAILABLE';
        reject(error);
        return;
      }
      proc.stdin.write(`${JSON.stringify(message)}\n`, 'utf8', (error) => {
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
    if (this.initializePromise) {
      await this.initializePromise;
      return;
    }

    this.initializePromise = (async () => {
      try {
        await this.rpc('initialize', {
          clientInfo: {
            name: 'AI Canvas Codex Sidecar',
            version: '0.1.0',
          },
          capabilities: {
            streaming: true,
            images: true,
          },
        }, CODEX_INITIALIZE_TIMEOUT_MS);
        this.notify('initialized', {});
      } catch (error) {
        if (!isAlreadyInitializedCodexError(error)) {
          throw error;
        }
      }
      this.initialized = true;
    })();

    try {
      await this.initializePromise;
    } finally {
      this.initializePromise = null;
    }
  }

  async ensureThread(runtime) {
    if (this.threadId) {
      return;
    }
    if (this.threadStartPromise) {
      await this.threadStartPromise;
      return;
    }

    this.threadStartPromise = (async () => {
      if (this.threadId) {
        return;
      }
      const result = await this.rpc('thread/start', {
        cwd: this.workspace,
        model: this.lastSettings.model,
        serviceTier: codexServiceTierForRuntime(runtime),
        approvalPolicy: 'never',
        sandbox: 'workspace-write',
        developerInstructions: [
          'You are connected to an infinite AI canvas through a local sidecar.',
          'Use concise responses that can be shown in a canvas side panel or written into a canvas text node.',
          'The browser app passes selected canvas context as text. Do not read outside the workspace unless the user explicitly asks.',
          'When a turn contains [Canvas selected Codex skill], treat it as an explicit request to use that local skill.',
          'When a turn asks you to generate an image artifact for the canvas, call the available image generation tool and return the image artifact. Do not answer with only text for image artifact requests.',
        ].join('\n'),
        ephemeral: false,
      }, 30000, runtime);
      this.threadId = pickThreadId(result) || createId('thread');
    })();

    try {
      await this.threadStartPromise;
    } finally {
      this.threadStartPromise = null;
    }
  }

  async start(settings = {}) {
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
      speed: runtime.speed,
      runtime,
    };
    const maxStartAttempts = 2;
    let lastStartError = null;
    for (let attempt = 0; attempt < maxStartAttempts; attempt += 1) {
      const forceDetect = attempt > 0;
      await ensureCodexCommandAvailable({ force: forceDetect });
      const commandForAttempt = codexCommand;
      try {
        this.ensureProcess(runtime);
        await this.initialize();
        lastStartError = null;
        break;
      } catch (error) {
        lastStartError = error;
        const recoverable = isRecoverableCodexStartError(error);
        const errorText = codexErrorMessage(error) || (error && error.message) || String(error);
        this.resetProcess(`Codex initialization failed: ${errorText}`);
        if (shouldSkipCodexCommandAfterStartError(commandForAttempt, error)) {
          markCodexCommandStartFailure(commandForAttempt, error, 'startup');
        }
        if (!recoverable || attempt === maxStartAttempts - 1) {
          throw error;
        }
      }
    }

    if (lastStartError) {
      throw lastStartError;
    }

    await this.ensureThread(runtime);

    this.broadcast('session', {
      message: 'Codex session ready',
      data: {
        threadId: this.threadId,
        workspace: this.workspace,
        runtime: runtimeSummary(runtime),
      },
    });

    return {
      projectId: this.projectId,
      sessionId: this.sessionId,
      threadId: this.threadId,
      workspace: this.workspace,
      status: 'ready',
      runtime: runtimeSummary(runtime),
    };
  }

  async restart(settings = {}) {
    this.resetProcess('Codex session restarted.');
    return this.start(settings);
  }

  async startTurn({ prompt, model, reasoningEffort, speed, authMode, apiBaseUrl, apiKey, quotaLabel, selectedSkillId, primarySkillId, supportingSkillIds, inputImages = [], wait = false, timeoutMs = 240000, resolveOnImage = false, source = 'sidebar' }) {
    const cleanPrompt = String(prompt || '').trim();
    if (!cleanPrompt) {
      throw new Error('Prompt is required.');
    }
    const preparedPrompt = promptWithSelectedSkills(cleanPrompt, {
      selectedSkillId,
      primarySkillId,
      supportingSkillIds,
    }, this.workspace);

    await this.start({ model, reasoningEffort, speed, authMode, apiBaseUrl, apiKey, quotaLabel });
    const runtime = this.lastSettings.runtime;

    const turnId = createId('turn');
    const turn = {
      id: turnId,
      text: '',
      finalText: '',
      images: [],
      done: false,
      resolve: null,
      reject: null,
      resolveOnImage,
      imageResolveTimer: null,
      imageDiagnostics: createImageDiagnostics(),
      source: source === 'canvas-node' ? 'canvas-node' : 'sidebar',
    };

    if (this.activeTurn && !this.activeTurn.done) {
      const previousTurn = this.activeTurn;
      const message = 'A new Codex turn started before the previous turn completed; the previous turn was cancelled because this sidecar tracks one active turn per project session.';
      if (previousTurn.imageResolveTimer) {
        clearTimeout(previousTurn.imageResolveTimer);
      }
      previousTurn.done = true;
      if (previousTurn.imageDiagnostics) {
        pushDiagnostic(previousTurn.imageDiagnostics.errors, message);
      }
      if (previousTurn.reject) {
        previousTurn.reject(new Error(message));
      }
      this.broadcast('log', {
        turnId: previousTurn.id,
        source: previousTurn.source,
        title: 'Codex turn replaced',
        message,
      });
    }

    this.activeTurn = turn;
    this.broadcast('turnStarted', {
      turnId,
      title: 'Codex turn started',
      message: preparedPrompt.slice(0, 16000),
    });

    try {
      await this.rpc('turn/start', {
        threadId: this.threadId,
        cwd: this.workspace,
        model: normalizeCodexModel(model || this.lastSettings.model),
        serviceTier: codexServiceTierForRuntime(runtime),
        effort: normalizeCodexReasoningEffort(reasoningEffort || this.lastSettings.reasoningEffort),
        summary: 'concise',
        input: [
          {
            type: 'text',
            text: preparedPrompt,
            text_elements: [],
          },
          ...inputImages
            .map((image) => String(image?.path || '').trim())
            .filter(Boolean)
            .map((imagePath) => ({
              type: 'localImage',
              path: imagePath,
            })),
        ],
      }, 30000, runtime);
    } catch (error) {
      if (this.activeTurn === turn) {
        this.activeTurn = null;
      }
      this.broadcast('error', {
        turnId,
        source: turn.source,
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
        if (turn.imageResolveTimer) {
          clearTimeout(turn.imageResolveTimer);
        }
        if (turn.resolveOnImage && turn.images.length) {
          resolve({
            ok: true,
            turnId,
            content: (turn.finalText || turn.text).trim(),
            imagePaths: [...turn.images],
            imageDiagnostics: turn.imageDiagnostics,
          });
          return;
        }
        reject(new Error(`Codex turn timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      turn.resolve = () => {
        clearTimeout(timeout);
        resolve({
          ok: true,
          turnId,
          content: (turn.finalText || turn.text).trim(),
          imagePaths: [...turn.images],
          imageDiagnostics: turn.imageDiagnostics,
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
    turn.done = true;
    if (turn.imageResolveTimer) {
      clearTimeout(turn.imageResolveTimer);
    }
    this.broadcast('turnComplete', {
      turnId: turn.id,
      text: turn.text,
      source: turn.source,
    });
    if (turn.resolve) {
      turn.resolve();
    }
  }

  failTurn(error) {
    if (!this.activeTurn) {
      return;
    }
    const turn = this.activeTurn;
    this.activeTurn = null;
    turn.done = true;
    if (turn.imageResolveTimer) {
      clearTimeout(turn.imageResolveTimer);
    }
    if (turn.reject) {
      turn.reject(error);
    }
  }

  settleImageTurn(turn) {
    if (!turn.resolveOnImage || !turn.images.length || IMAGE_ARTIFACT_SETTLE_MS <= 0) {
      return;
    }
    if (turn.imageResolveTimer) {
      clearTimeout(turn.imageResolveTimer);
    }
    turn.imageResolveTimer = setTimeout(() => {
      if (this.activeTurn === turn && turn.images.length) {
        this.finishTurn();
      }
    }, IMAGE_ARTIFACT_SETTLE_MS);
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
        const error = new Error(message.error.message || JSON.stringify(message.error));
        error.code = message.error.code;
        error.data = message.error.data;
        error.method = pending.method;
        pending.reject(error);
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
      if (isImageGenerationCodexItem(item)) {
        if (this.activeTurn?.imageDiagnostics) {
          this.activeTurn.imageDiagnostics.imageGenerationStarted += 1;
        }
        this.broadcast('toolStart', {
          turnId,
          itemId: item.id,
          title: 'ImageGeneration',
          message: firstString(item, ['prompt', 'revisedPrompt', 'path']),
          data: params,
        });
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
      const itemType = codexItemLabel(item);
      if (isMessageLikeCodexItem(item)) {
        if (isUserMessageCodexItem(item)) {
          return;
        }
        const text = extractTextFromItem(item);
        if (text && this.activeTurn) {
          // A turn may contain multiple assistant messages (commentary followed by
          // the final answer). Keep streaming text for the UI, but return the last
          // completed assistant message to synchronous API callers.
          this.activeTurn.finalText = text;
          if (!this.activeTurn.text) {
            this.activeTurn.text += text;
            this.broadcast('textDelta', { turnId, delta: text, data: params });
          }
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
      if (isImageGenerationCodexItem(item)) {
        if (this.activeTurn?.imageDiagnostics) {
          this.activeTurn.imageDiagnostics.imageGenerationCompleted += 1;
        }
        const artifact = normalizeImageGenerationItem(item, this.workspace);
        if (artifact.path && this.activeTurn && !this.activeTurn.images.includes(artifact.path)) {
          this.activeTurn.images.push(artifact.path);
          if (this.activeTurn.imageDiagnostics) {
            this.activeTurn.imageDiagnostics.generatedArtifacts += 1;
          }
          this.settleImageTurn(this.activeTurn);
        }
        if (artifact.path) {
          this.broadcast('imageGenerated', {
            turnId,
            itemId: item.id,
            title: item.title || 'ImageGeneration',
            message: artifact.source ? `Saved Codex image artifact (${artifact.source}).` : undefined,
            path: artifact.path,
            data: params,
          });
        } else {
          if (this.activeTurn?.imageDiagnostics) {
            pushDiagnostic(this.activeTurn.imageDiagnostics.errors, artifact.error);
          }
          this.broadcast('log', {
            turnId,
            itemId: item.id,
            title: 'Codex imageGeneration ignored',
            message: artifact.error || 'Codex imageGeneration did not contain a readable image artifact.',
            data: params,
          });
        }
        return;
      }
      if (/image/i.test(itemType) && this.activeTurn?.resolveOnImage) {
        pushDiagnostic(
          this.activeTurn.imageDiagnostics.ignoredImageItems,
          `${itemType || 'image item'} ${firstString(item, ['savedPath', 'path', 'summary', 'status', 'message', 'title', 'name'])}`.trim(),
        );
      }
      this.broadcast('toolStop', {
        turnId,
        itemId: item.id,
        title: item.title || item.name || item.type || 'Codex item',
        message: firstString(item, ['summary', 'status', 'message', 'path']),
        data: params,
      });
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
      const message = codexErrorMessage(params) || JSON.stringify(params).slice(0, 1000);
      if (isRetryingCodexStreamError(params)) {
        this.broadcast('connectionRetry', {
          turnId,
          title: method,
          message: message || 'Codex stream interrupted; retrying.',
          data: params,
        });
        return;
      }
      const canCompleteImageTurn = method.includes('error') &&
        this.activeTurn?.id === turnId &&
        this.activeTurn.resolveOnImage &&
        this.activeTurn.images.length;
      this.broadcast(canCompleteImageTurn ? 'log' : method.includes('error') ? 'error' : 'log', {
        turnId,
        title: method,
        message,
        data: params,
      });
      if (method.includes('error') && this.activeTurn?.id === turnId) {
        if (this.activeTurn.resolveOnImage && this.activeTurn.images.length) {
          this.finishTurn();
        } else {
          this.failTurn(new Error(message || 'Codex turn failed.'));
        }
      }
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

function resetAllSessions(reason = 'Codex runtime recovery requested.') {
  for (const session of sessions.values()) {
    session.resetProcess(reason);
  }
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

const videoMediaUploader = createVideoMediaUploader({ appDir: APP_DIR });

const videoJobManager = createVideoJobManager({
  appDir: APP_DIR,
  maxInputBytes: MAX_VIDEO_BODY_BYTES,
  maxResultBytes: MAX_VIDEO_DOWNLOAD_BYTES,
  preparePayload: (payload, options) => videoMediaUploader.preparePayload(payload, options),
  generateVideo: (payload, options) => generateCanvasVideo(payload, options),
});

function routeVideoJob(url) {
  const match = url.pathname.match(/^\/video\/jobs\/([^/]+)(?:\/(cancel|retry))?$/);
  if (!match) return undefined;
  return {
    jobId: decodeURIComponent(match[1]),
    action: match[2],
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
      jsonResponse(res, 200, {
        ok: true,
        status: 'ready',
        port: PORT,
        version: SIDECAR_VERSION,
        managedBy: 'ai-canvas-codex-sidecar',
        pid: process.pid,
        nodePath: process.execPath,
        startedAt: SIDECAR_STARTED_AT,
        appDir: APP_DIR,
        codexCommand,
        codexCommandVerified,
        codexHome: codexHomeDir(),
        activeSessions: sessions.size,
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/codex/detect') {
      const mode = url.searchParams.get('mode');
      jsonResponse(res, 200, await detectCodex({ fast: mode !== 'full' }));
      return;
    }

    if (req.method === 'GET' && url.pathname === '/codex/skills') {
      jsonResponse(res, 200, {
        ok: true,
        skills: listLocalCodexSkills(),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/codex/skills/import-preview') {
      const body = await readBodyWithLimit(req, MAX_SKILL_IMPORT_BYTES + 1024 * 1024);
      const payload = body.length ? JSON.parse(body.toString('utf8')) : {};
      jsonResponse(res, 200, skillImportPreviewFromEntries(payload));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/codex/skills/import') {
      const body = await readBodyWithLimit(req, MAX_SKILL_IMPORT_BYTES + 1024 * 1024);
      const payload = body.length ? JSON.parse(body.toString('utf8')) : {};
      jsonResponse(res, 200, installSkillImportEntries(payload));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/codex/skills/create-preview') {
      const payload = await readBody(req);
      jsonResponse(res, 200, skillCreatePreviewFromPayload(payload));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/codex/skills/create') {
      const payload = await readBody(req);
      jsonResponse(res, 200, installSkillCreatePayload(payload));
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
      codexDetectCache = null;
      rejectedCodexCommandKeys.clear();
      resetAllSessions('Codex command changed.');
      const result = await detectCodex({ force: true, fast: false });
      jsonResponse(res, 200, { ok: true, ...result });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/codex/recover') {
      codexCommandVerified = false;
      codexDetectCache = null;
      rejectedCodexCommandKeys.clear();
      resetAllSessions('Codex runtime recovery requested.');
      const result = await detectCodex({ force: true, fast: false });
      jsonResponse(res, 200, {
        ok: result.available,
        recovered: result.available,
        ...result,
        runtime: {
          command: codexCommand,
          codexHome: codexHomeDir(),
          defaultFingerprint: defaultCodexAuthFingerprint(),
        },
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/assets') {
      const rawPath = url.searchParams.get('path') || '';
      const assetPath = path.resolve(rawPath);
      const appRoot = path.resolve(APP_DIR);
      if (!rawPath || !isPathInside(appRoot, assetPath) || !fs.existsSync(assetPath)) {
        jsonResponse(res, 404, { ok: false, error: 'Asset not found.' });
        return;
      }
      const mimeType = mimeTypeForImagePath(assetPath);
      res.writeHead(200, {
        'Content-Type': mimeType,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(assetPath).pipe(res);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/video/generate') {
      const body = await readBody(req, MAX_VIDEO_BODY_BYTES);
      jsonResponse(res, 200, await generateCanvasVideo(body));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/video/jobs') {
      const body = await readBody(req, MAX_VIDEO_BODY_BYTES);
      jsonResponse(res, 202, { ok: true, job: videoJobManager.submit(body) });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/video/jobs') {
      jsonResponse(res, 200, {
        ok: true,
        jobs: videoJobManager.list({
          projectId: url.searchParams.get('projectId') || undefined,
          nodeId: url.searchParams.get('nodeId') || undefined,
          limit: url.searchParams.get('limit') || undefined,
        }),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/video/jobs/cleanup') {
      const body = await readBody(req, MAX_BODY_BYTES);
      jsonResponse(res, 200, {
        ok: true,
        ...videoJobManager.cleanup({ olderThanMs: body.olderThanMs }),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/video/media/cleanup') {
      const body = await readBody(req, MAX_BODY_BYTES);
      jsonResponse(res, 200, {
        ok: true,
        ...(await videoMediaUploader.cleanup({
          provider: body.provider,
          olderThanMs: body.olderThanMs,
        })),
      });
      return;
    }

    const videoJobRoute = routeVideoJob(url);
    if (videoJobRoute && req.method === 'GET' && !videoJobRoute.action) {
      const job = videoJobManager.get(videoJobRoute.jobId, {
        includeResult: url.searchParams.get('includeResult') === '1',
      });
      jsonResponse(res, job ? 200 : 404, job ? { ok: true, job } : { ok: false, error: 'Video job not found.' });
      return;
    }

    if (videoJobRoute && req.method === 'POST' && videoJobRoute.action === 'cancel') {
      const job = videoJobManager.cancel(videoJobRoute.jobId);
      jsonResponse(res, job ? 200 : 404, job ? { ok: true, job } : { ok: false, error: 'Video job not found.' });
      return;
    }

    if (videoJobRoute && req.method === 'POST' && videoJobRoute.action === 'retry') {
      const body = await readBody(req, MAX_VIDEO_BODY_BYTES);
      const job = videoJobManager.retry(videoJobRoute.jobId, body);
      jsonResponse(res, job ? 202 : 404, job ? { ok: true, job } : { ok: false, error: 'Video job not found.' });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/video/test') {
      const body = await readBody(req, MAX_BODY_BYTES);
      jsonResponse(res, 200, await testCanvasVideoProvider(body));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/runninghub/apps/discover') {
      const body = await readBody(req, MAX_BODY_BYTES);
      jsonResponse(res, 200, await discoverRunningHubH3Apps(body.provider));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/runninghub/apps/inspect') {
      const body = await readBody(req, MAX_BODY_BYTES);
      jsonResponse(res, 200, await inspectRunningHubApp(body.provider, body.webapp, body.mode));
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

    const bodyLimit = projectRoute.suffix === '/message'
      || projectRoute.suffix === '/turn'
      || projectRoute.suffix === '/image'
      ? MAX_REFERENCE_IMAGE_BODY_BYTES
      : MAX_BODY_BYTES;
    const body = await readBody(req, bodyLimit);

    if (projectRoute.suffix === '/session/start') {
      const result = await session.start(body);
      jsonResponse(res, 200, result);
      return;
    }

    if (projectRoute.suffix === '/session/restart') {
      const result = await session.restart(body);
      jsonResponse(res, 200, result);
      return;
    }

    if (projectRoute.suffix === '/message') {
      const referencePrompt = promptWithReferenceImages(
        body.prompt,
        body.referenceImages,
        session.workspace,
        CODEX_REFERENCE_IMAGE_CHAT_INSTRUCTION,
      );
      const result = await session.startTurn({
        prompt: referencePrompt.prompt,
        model: body.model,
        reasoningEffort: body.reasoningEffort,
        speed: body.speed,
        authMode: body.authMode,
        apiBaseUrl: body.apiBaseUrl,
        apiKey: body.apiKey,
        quotaLabel: body.quotaLabel,
        selectedSkillId: body.selectedSkillId,
        primarySkillId: body.primarySkillId,
        supportingSkillIds: body.supportingSkillIds,
        inputImages: referencePrompt.inputImages,
        wait: false,
        source: body.source || 'sidebar',
      });
      jsonResponse(res, 200, {
        ...result,
        referencePaths: referencePrompt.inputImages.map((image) => image.path),
      });
      return;
    }

    if (projectRoute.suffix === '/turn') {
      const referencePrompt = promptWithReferenceImages(
        body.prompt,
        body.referenceImages,
        session.workspace,
        CODEX_REFERENCE_IMAGE_CHAT_INSTRUCTION,
      );
      const result = await session.startTurn({
        prompt: referencePrompt.prompt,
        model: body.model,
        reasoningEffort: body.reasoningEffort,
        speed: body.speed,
        authMode: body.authMode,
        apiBaseUrl: body.apiBaseUrl,
        apiKey: body.apiKey,
        quotaLabel: body.quotaLabel,
        selectedSkillId: body.selectedSkillId,
        primarySkillId: body.primarySkillId,
        supportingSkillIds: body.supportingSkillIds,
        inputImages: referencePrompt.inputImages,
        wait: true,
        timeoutMs: Number(body.timeoutMs || 240000),
        source: body.source || 'canvas-node',
      });
      jsonResponse(res, 200, {
        ...result,
        referencePaths: referencePrompt.inputImages.map((image) => image.path),
      });
      return;
    }

    if (projectRoute.suffix === '/image') {
      const referencePrompt = promptWithReferenceImages(
        body.prompt,
        body.referenceImages,
        session.workspace,
        CODEX_REFERENCE_IMAGE_GENERATION_INSTRUCTION,
      );
      const result = await session.startTurn({
        prompt: referencePrompt.prompt,
        model: body.model,
        reasoningEffort: body.reasoningEffort,
        speed: body.speed,
        authMode: body.authMode,
        apiBaseUrl: body.apiBaseUrl,
        apiKey: body.apiKey,
        quotaLabel: body.quotaLabel,
        selectedSkillId: body.selectedSkillId,
        primarySkillId: body.primarySkillId,
        supportingSkillIds: body.supportingSkillIds,
        inputImages: referencePrompt.inputImages,
        wait: true,
        timeoutMs: Number(body.timeoutMs || 360000),
        resolveOnImage: true,
        source: body.source || 'canvas-node',
      });
      const imagePaths = Array.isArray(result.imagePaths) ? result.imagePaths.filter(Boolean) : [];
      jsonResponse(res, 200, {
        ...result,
        ok: Boolean(result.ok && imagePaths.length),
        imagePaths,
        referencePaths: referencePrompt.inputImages.map((image) => image.path),
        error: imagePaths.length ? undefined : imageGenerationFailureMessage(result),
      });
      return;
    }

    if (projectRoute.suffix === '/interrupt') {
      jsonResponse(res, 200, session.interrupt());
      return;
    }

    notFound(res);
  } catch (error) {
    jsonResponse(res, error && error.statusCode ? error.statusCode : 500, {
      ok: false,
      error: error && error.message ? error.message : String(error),
      code: error && error.code ? error.code : undefined,
      missingSkillIds: error && Array.isArray(error.missingSkillIds) ? error.missingSkillIds : undefined,
    });
  }
});

server.keepAliveTimeout = Number(process.env.CODEX_SIDECAR_KEEP_ALIVE_TIMEOUT_MS || 75000);
server.headersTimeout = Number(process.env.CODEX_SIDECAR_HEADERS_TIMEOUT_MS || 76000);
server.requestTimeout = Number(process.env.CODEX_SIDECAR_REQUEST_TIMEOUT_MS || 0);
server.timeout = Number(process.env.CODEX_SIDECAR_SOCKET_TIMEOUT_MS || 0);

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
