const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');

const DEFAULT_CLI = process.env.RUNNINGHUB_CLI_PATH || 'rh';
const DEFAULT_PYTHON = process.env.RUNNINGHUB_PYTHON_PATH || (process.platform === 'win32' ? 'python' : 'python3');
const CLI_PROXY = path.join(__dirname, 'runninghub-cli-proxy.py');
const RUNNINGHUB_API_HOSTS = {
  cn: 'https://www.runninghub.cn',
  ai: 'https://www.runninghub.ai',
};

function abortError() {
  return Object.assign(new Error('RunningHub task cancelled.'), { name: 'AbortError' });
}

function parseDataUrl(value) {
  const match = String(value || '').match(/^data:([^;,]+);base64,(.+)$/s);
  if (!match) return undefined;
  return { mimeType: match[1].toLowerCase(), buffer: Buffer.from(match[2], 'base64') };
}

function extensionForMimeType(mimeType) {
  return ({
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/webp': '.webp',
    'video/mp4': '.mp4',
    'video/quicktime': '.mov',
    'video/webm': '.webm',
    'audio/mpeg': '.mp3',
    'audio/wav': '.wav',
    'audio/mp4': '.m4a',
  })[String(mimeType || '').toLowerCase()] || '.bin';
}

function clean(value) {
  return String(value || '').trim();
}

function runningHubApiHost(provider) {
  return provider?.runningHubSite === 'ai' ? RUNNINGHUB_API_HOSTS.ai : RUNNINGHUB_API_HOSTS.cn;
}

function appIdForRequest(provider, request) {
  const apps = provider?.runningHubApps || {};
  const operation = clean(request?.operation || 'text-to-video');
  if (operation === 'first-last-frame') return clean(apps.firstLastFrame);
  if (operation === 'reference-to-video' || operation === 'omni-reference') return clean(apps.omniReference);
  return clean(apps.textToVideo);
}

function nodeMappingForRequest(apps, request) {
  const operation = clean(request?.operation || 'text-to-video');
  const specific = operation === 'first-last-frame'
    ? apps?.firstLastFrameMapping
    : operation === 'reference-to-video' || operation === 'omni-reference'
      ? apps?.omniReferenceMapping
      : apps?.textToVideoMapping;
  return { ...apps, ...(specific || {}) };
}

function configuredNode(apps, key, fallback) {
  return clean(apps?.[key]) || fallback;
}

function nodeArg(nodeId, fieldName, value) {
  if (!clean(nodeId) || !clean(fieldName) || value === undefined || value === null || value === '') return undefined;
  return `${clean(nodeId)}:${clean(fieldName)}=${String(value)}`;
}

function buildNodeArgs(provider, request, files) {
  const apps = nodeMappingForRequest(provider?.runningHubApps || {}, request);
  const operation = clean(request?.operation || 'text-to-video');
  const args = [];
  const promptNode = configuredNode(apps, 'promptNode', '');
  const prompt = clean(request?.prompt);
  const promptArg = nodeArg(promptNode.split(':')[0], promptNode.split(':')[1], prompt);
  if (promptArg) args.push('--node', promptArg);

  const media = Array.isArray(request?.media) ? request.media.filter((item) => item?.url) : [];
  const imageFiles = files.filter((item) => item.kind === 'image');
  const videoFiles = files.filter((item) => item.kind === 'video');
  const audioFiles = files.filter((item) => item.kind === 'audio');
  const first = imageFiles.find((item) => item.role === 'first_frame') || imageFiles[0];
  const last = imageFiles.find((item) => item.role === 'last_frame') || imageFiles[1];
  const addFile = (node, item) => {
    if (!item) return;
    const parts = clean(node).split(':');
    const value = `${parts[0]}:${parts[1]}=${item.filePath}`;
    if (parts.length === 2 && parts[0] && parts[1]) args.push('--file', value);
  };
  const addFiles = (nodes, items) => {
    const mappings = clean(nodes).split(/[;,\n]+/).map(clean).filter(Boolean);
    items.slice(0, mappings.length).forEach((item, index) => addFile(mappings[index], item));
  };

  if (operation === 'first-last-frame') {
    addFile(apps.firstFrameNode, first);
    addFile(apps.lastFrameNode, last);
  } else {
    addFiles(apps.referenceImageNode, imageFiles);
  }
  addFiles(apps.referenceVideoNode, videoFiles);
  addFiles(apps.referenceAudioNode, audioFiles);

  const options = request?.options || {};
  const modelOptions = options.modelOptions || {};
  const scalarNodes = [
    [apps.durationNode, request?.durationSeconds],
    [apps.aspectRatioNode, request?.aspectRatio],
    [apps.resolutionNode, request?.resolution],
  ];
  scalarNodes.forEach(([field, value]) => {
    const parts = clean(field).split(':');
    const valueArg = nodeArg(parts[0], parts[1], value);
    if (valueArg) args.push('--node', valueArg);
  });
  Object.entries(modelOptions).forEach(([field, value]) => {
    if (value === undefined || value === null || value === '') return;
    const parts = clean(field).split(':');
    const valueArg = nodeArg(parts[0], parts[1], value);
    if (valueArg) args.push('--node', valueArg);
  });
  return args;
}

function normalizedNode(node) {
  return {
    nodeId: clean(node?.nodeId),
    fieldName: clean(node?.fieldName),
    fieldType: clean(node?.fieldType).toLowerCase(),
    fieldValue: node?.fieldValue,
  };
}

function nodeRef(node) {
  return node?.nodeId && node?.fieldName ? `${node.nodeId}:${node.fieldName}` : '';
}

function nodeSearchText(node) {
  return `${node.fieldName} ${node.fieldType} ${String(node.fieldValue || '').slice(0, 120)}`.toLowerCase();
}

function firstMatchingNode(nodes, pattern, excluded = new Set()) {
  return nodes.find((node) => !excluded.has(nodeRef(node)) && pattern.test(nodeSearchText(node)));
}

function mediaNodes(nodes, kind) {
  const pattern = kind === 'image'
    ? /image|img|图片|图像|首帧|尾帧/
    : kind === 'video'
      ? /video|视频/
      : /audio|sound|voice|音频|声音/;
  return nodes.filter((node) => pattern.test(nodeSearchText(node)));
}

function inferRunningHubNodeMapping(rawNodes, mode = 'text-to-video') {
  const nodes = Array.isArray(rawNodes) ? rawNodes.map(normalizedNode).filter((node) => node.nodeId && node.fieldName) : [];
  const mapping = {};
  const prompt = firstMatchingNode(nodes, /prompt|positive.?text|description|提示词|正向/);
  if (prompt) mapping.promptNode = nodeRef(prompt);

  const images = mediaNodes(nodes, 'image');
  if (mode === 'first-last-frame') {
    const first = firstMatchingNode(images, /first|start|首帧|起始/);
    const used = new Set(first ? [nodeRef(first)] : []);
    const last = firstMatchingNode(images, /last|end|尾帧|结束/, used);
    mapping.firstFrameNode = nodeRef(first || images[0]);
    mapping.lastFrameNode = nodeRef(last || images.find((node) => nodeRef(node) !== mapping.firstFrameNode));
  } else if (mode === 'omni-reference') {
    mapping.referenceImageNode = images.map(nodeRef).filter(Boolean).join(',');
    mapping.referenceVideoNode = mediaNodes(nodes, 'video').map(nodeRef).filter(Boolean).join(',');
    mapping.referenceAudioNode = mediaNodes(nodes, 'audio').map(nodeRef).filter(Boolean).join(',');
  }

  const duration = firstMatchingNode(nodes, /duration|seconds|时长|秒数/);
  const ratio = firstMatchingNode(nodes, /aspect|ratio|画幅|宽高比|比例/);
  const resolution = firstMatchingNode(nodes, /resolution|quality|分辨率|清晰度/);
  if (duration) mapping.durationNode = nodeRef(duration);
  if (ratio) mapping.aspectRatioNode = nodeRef(ratio);
  if (resolution) mapping.resolutionNode = nodeRef(resolution);

  const warnings = [];
  if (!mapping.promptNode) warnings.push('没有自动识别到提示词节点。');
  if (mode === 'first-last-frame' && (!mapping.firstFrameNode || !mapping.lastFrameNode)) {
    warnings.push('没有自动识别到完整的首帧和尾帧节点。');
  }
  if (mode === 'omni-reference' && !mapping.referenceImageNode && !mapping.referenceVideoNode && !mapping.referenceAudioNode) {
    warnings.push('没有自动识别到参考素材节点。');
  }
  return { mapping, warnings, nodes };
}

function modeHintForApp(app) {
  const text = `${app?.title || ''} ${app?.description || ''}`.toLowerCase();
  if (/multi.?ref|omni|多参|多模态|multiref/.test(text)) return 'omni-reference';
  if (/first.?last|首尾帧|首帧.*尾帧/.test(text)) return 'first-last-frame';
  if (/文生视频|text.?to.?video|t2v/.test(text)) return 'text-to-video';
  return undefined;
}

function isH3App(app) {
  return /(?:minimax\s*)?h3|海螺\s*h3/.test(`${app?.title || ''} ${app?.description || ''}`.toLowerCase());
}

function runningHubH3Candidates(rawApps) {
  return (Array.isArray(rawApps) ? rawApps : [])
    .filter(isH3App)
    .map((app) => ({
      webappId: clean(app.webappId),
      title: clean(app.title) || 'MiniMax H3 AI App',
      description: clean(app.description),
      modeHint: modeHintForApp(app),
    }))
    .filter((app) => app.webappId && app.modeHint);
}

async function inspectRunningHubApp(provider, webapp, mode = 'text-to-video') {
  const apiKey = clean(provider?.apiKey);
  if (!apiKey) throw new Error('请先填写 RunningHub API Key。');
  if (!clean(webapp)) throw new Error('请粘贴 RunningHub AI App 链接或 WebApp ID。');
  const result = await execRunningHub(['--json', 'app', 'info', clean(webapp)], {
    apiKey,
    apiHost: runningHubApiHost(provider),
    timeoutMs: 30000,
  });
  const inferred = inferRunningHubNodeMapping(result?.nodes, mode);
  return {
    ok: true,
    webappId: clean(result?.webAppId || result?.webappId),
    mode,
    nodeCount: inferred.nodes.length,
    mapping: inferred.mapping,
    warnings: inferred.warnings,
  };
}

async function discoverRunningHubH3Apps(provider) {
  const apiKey = clean(provider?.apiKey);
  if (!apiKey) throw new Error('请先填写 RunningHub API Key。');
  const result = await execRunningHub(['--json', 'app', 'list', '--sort', 'RECOMMEND', '--size', '50', '--page', '1'], {
    apiKey,
    apiHost: runningHubApiHost(provider),
    timeoutMs: 30000,
  });
  const apps = runningHubH3Candidates(result?.apps);
  return { ok: true, apps };
}

function buildRunArgs(provider, request, files, webapp, outputDir) {
  return [
    '--json',
    'app',
    'run',
    webapp,
    ...buildNodeArgs(provider, request, files),
    '--instance-type',
    provider?.runningHubApps?.instanceType === 'plus' ? 'plus' : 'default',
    '--output',
    outputDir,
  ];
}

function execRunningHub(args, options = {}) {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(abortError());
      return;
    }
    const apiHost = clean(options.apiHost);
    const command = apiHost ? DEFAULT_PYTHON : DEFAULT_CLI;
    const commandArgs = apiHost ? [CLI_PROXY, ...args] : args;
    const child = execFile(command, commandArgs, {
      windowsHide: true,
      timeout: Number(options.timeoutMs || 20 * 60 * 1000),
      maxBuffer: 4 * 1024 * 1024,
      env: {
        ...process.env,
        RUNNINGHUB_API_KEY: clean(options.apiKey),
        RUNNINGHUB_API_HOST: clean(options.apiHost) || RUNNINGHUB_API_HOSTS.cn,
      },
    }, (error, stdout, stderr) => {
      if (error) {
        if (options.signal?.aborted) reject(abortError());
        else reject(new Error(String(stderr || stdout || error.message).slice(0, 1600)));
        return;
      }
      try {
        resolve(JSON.parse(String(stdout || '').trim()));
      } catch {
        reject(new Error(`RunningHub CLI returned invalid JSON: ${String(stdout || stderr || '').slice(0, 800)}`));
      }
    });
    options.signal?.addEventListener('abort', () => {
      child.kill();
      reject(abortError());
    }, { once: true });
  });
}

async function generateRunningHubVideo(provider, request, options = {}) {
  const apiKey = clean(provider?.apiKey);
  if (!apiKey) return { ok: false, status: 'failed', error: 'RunningHub API Key is required.' };
  const webapp = appIdForRequest(provider, request);
  if (!webapp) {
    return { ok: false, status: 'failed', error: 'Configure the RunningHub H3 WebApp ID for this video mode before generating.' };
  }
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-runninghub-'));
  const files = [];
  try {
    for (const [index, media] of (Array.isArray(request?.media) ? request.media : []).entries()) {
      const parsed = parseDataUrl(media?.url);
      if (!parsed) continue;
      const filePath = path.join(tempDir, `${index}-${crypto.randomUUID()}${extensionForMimeType(media.mimeType || parsed.mimeType)}`);
      fs.writeFileSync(filePath, parsed.buffer);
      files.push({ ...media, filePath });
    }
    const outputDir = path.join(tempDir, 'output');
    fs.mkdirSync(outputDir, { recursive: true });
    const args = buildRunArgs(provider, request, files, webapp, outputDir);
    const result = await execRunningHub(args, {
      apiKey,
      apiHost: runningHubApiHost(provider),
      signal: options.signal,
      timeoutMs: options.timeoutMs,
    });
    const videos = [];
    for (const file of Array.isArray(result?.files) ? result.files : []) {
      if (!fs.existsSync(file)) continue;
      const mimeType = String(path.extname(file).toLowerCase() === '.mov' ? 'video/quicktime' : 'video/mp4');
      const buffer = fs.readFileSync(file);
      videos.push({ dataUrl: `data:${mimeType};base64,${buffer.toString('base64')}`, mimeType, name: path.basename(file) });
    }
    if (!videos.length) return { ok: false, status: 'failed', taskId: result?.task_id, error: 'RunningHub completed without a video output.', raw: result };
    return { ok: true, status: 'succeeded', taskId: result?.task_id, videos, raw: result };
  } catch (error) {
    return { ok: false, status: error?.name === 'AbortError' ? 'cancelled' : 'failed', error: error instanceof Error ? error.message : String(error) };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

async function testRunningHubProvider(provider) {
  const apiKey = clean(provider?.apiKey);
  if (!apiKey) return { ok: false, status: 'error', message: 'RunningHub API Key is required.' };
  try {
    const result = await execRunningHub(['--json', 'check'], {
      apiKey,
      apiHost: runningHubApiHost(provider),
      timeoutMs: 30000,
    });
    const ready = result?.status === 'ready' || result?.status === 'no_balance';
    const siteLabel = provider?.runningHubSite === 'ai' ? '国际站' : '国内站';
    return {
      ok: ready,
      status: ready ? 'success' : 'error',
      message: ready
        ? `${siteLabel}连接成功；H 币余额 ${result.coins ?? result.balance ?? '未知'}。`
        : String(result?.message || `${siteLabel}连接检查失败。`),
      raw: result,
    };
  } catch (error) {
    return { ok: false, status: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}

module.exports = {
  generateRunningHubVideo,
  testRunningHubProvider,
  buildNodeArgs,
  buildRunArgs,
  inferRunningHubNodeMapping,
  runningHubH3Candidates,
  inspectRunningHubApp,
  discoverRunningHubH3Apps,
  runningHubApiHost,
};
