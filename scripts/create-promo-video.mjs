import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'promo-video');
const FRAMES_DIR = path.join(OUT_DIR, 'frames');
const STAGE_PATH = path.join(OUT_DIR, 'stage.html');
const PROJECT_SCREENSHOT = path.join(OUT_DIR, 'project-workspace.png');
const CANVAS_SCREENSHOT = path.join(OUT_DIR, 'canvas-overview.png');
const DETAIL_SCREENSHOT = path.join(OUT_DIR, 'canvas-context.png');
const NARRATION_TEXT_PATH = path.join(OUT_DIR, 'narration-zh.txt');
const NARRATION_WAV_PATH = path.join(OUT_DIR, 'narration-zh.wav');
const OUTPUT_VIDEO = path.join(OUT_DIR, 'ai-canvas-promo-v2.mp4');
const CONTACT_SHEET = path.join(OUT_DIR, 'ai-canvas-promo-v2-contact.jpg');

const APP_URL = 'http://127.0.0.1:5175/';
const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 24;
const DURATION_SECONDS = 60;
const TOTAL_FRAMES = Math.round(FPS * DURATION_SECONDS);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const NARRATION_LINES = [
  {
    start: 0.6,
    end: 6.2,
    text: '这是一个本地运行的 AI 节点画布，把创作过程从文档和文件夹，变成一张可以操作的工作台。',
  },
  {
    start: 6.6,
    end: 13.7,
    text: '先创建项目。每个项目都有独立的画布、图片资产、运行历史和知识库，后续可以随时回来继续创作。',
  },
  {
    start: 14.0,
    end: 22.7,
    text: '进入画布后，你可以自由缩放、拖拽节点、框选整理。Prompt、参考图、模型调用和结果，都在同一个空间里流动。',
  },
  {
    start: 23.0,
    end: 31.8,
    text: '节点之间通过类型化端口连接。文本走文本通道，图片走图片通道，复杂流程也能保持清晰、可追踪。',
  },
  {
    start: 32.1,
    end: 41.4,
    text: '选中模型节点，配置文本或图片服务，一键运行。生成结果会自动回到画布，成为下一轮创作的素材。',
  },
  {
    start: 41.8,
    end: 51.2,
    text: '知识库和 AI 助手会读取项目资料、选中节点和上下文，帮你整理脚本、优化提示词，并沉淀可复用经验。',
  },
  {
    start: 51.6,
    end: 58.8,
    text: '从灵感、素材、模型到结果，全部留在画布上。AI 节点画布，让创作流程真正可视、可运行、可复用。',
  },
];

const NARRATION_TEXT = NARRATION_LINES.map((line) => line.text).join('\n');

async function chromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // Try the next browser path.
    }
  }
  throw new Error('Chrome or Edge was not found. Set CHROME_PATH to the browser executable.');
}

async function waitForHttp(url, timeoutMs = 12000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return response;
      }
    } catch {
      // Keep polling until the server is ready or the timeout expires.
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function ensureDevServer() {
  try {
    await waitForHttp(APP_URL, 1500);
    return undefined;
  } catch {
    const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const child = spawn(npmCommand, ['run', 'dev'], {
      cwd: ROOT,
      stdio: 'ignore',
      windowsHide: true,
    });
    await waitForHttp(APP_URL, 20000);
    return child;
  }
}

class CdpClient {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();

    socket.addEventListener('message', (event) => {
      const data = typeof event.data === 'string' ? event.data : event.data.toString();
      const message = JSON.parse(data);
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) {
          return;
        }
        this.pending.delete(message.id);
        if (message.error) {
          pending.reject(new Error(`${message.error.message ?? 'CDP error'} ${message.error.data ?? ''}`.trim()));
        } else {
          pending.resolve(message.result);
        }
        return;
      }

      const listeners = this.listeners.get(message.method) ?? [];
      listeners.forEach((listener) => listener(message.params));
      if (listeners.length) {
        this.listeners.set(message.method, listeners.filter((listener) => !listener.once));
      }
    });

    socket.addEventListener('close', () => {
      this.pending.forEach(({ reject }) => reject(new Error('CDP socket closed')));
      this.pending.clear();
    });
  }

  static connect(url) {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      socket.addEventListener('open', () => resolve(new CdpClient(socket)), { once: true });
      socket.addEventListener('error', () => reject(new Error(`Unable to connect to ${url}`)), { once: true });
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    const payload = JSON.stringify({ id, method, params });
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(payload);
    });
  }

  waitFor(method, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const listeners = this.listeners.get(method) ?? [];
        this.listeners.set(method, listeners.filter((listener) => listener.resolve !== resolve));
        reject(new Error(`Timed out waiting for CDP event ${method}`));
      }, timeoutMs);
      const listener = (params) => {
        clearTimeout(timer);
        resolve(params);
      };
      listener.once = true;
      listener.resolve = resolve;
      this.listeners.set(method, [...(this.listeners.get(method) ?? []), listener]);
    });
  }

  close() {
    this.socket.close();
  }
}

async function launchChrome() {
  const port = 9300 + Math.floor(Math.random() * 300);
  const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-promo-chrome-'));
  const chromePath = await chromeExecutable();
  const child = spawn(chromePath, [
    '--headless=new',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-extensions',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--hide-scrollbars',
    '--mute-audio',
    '--allow-file-access-from-files',
    '--remote-allow-origins=*',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profileDir}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    'about:blank',
  ], {
    stdio: 'ignore',
    windowsHide: true,
  });

  const versionUrl = `http://127.0.0.1:${port}/json/version`;
  await waitForHttp(versionUrl, 15000);
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
  const page = targets.find((target) => target.type === 'page');
  if (!page?.webSocketDebuggerUrl) {
    throw new Error('Chrome did not expose a debuggable page target.');
  }

  const cdp = await CdpClient.connect(page.webSocketDebuggerUrl);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: WIDTH,
    height: HEIGHT,
    deviceScaleFactor: 1,
    mobile: false,
  });

  return { child, cdp, profileDir };
}

async function shutdownChrome(session) {
  try {
    session.cdp.close();
  } catch {
    // Ignore shutdown races.
  }
  try {
    session.child.kill();
  } catch {
    // Ignore shutdown races.
  }
  await sleep(500);
  try {
    await fs.rm(session.profileDir, { recursive: true, force: true });
  } catch {
    // Chrome can briefly hold files open on Windows; this is not fatal.
  }
}

async function navigate(cdp, url) {
  const loaded = cdp.waitFor('Page.loadEventFired', 20000);
  await cdp.send('Page.navigate', { url });
  await loaded.catch(() => undefined);
  await sleep(350);
}

async function evaluate(cdp, expression, awaitPromise = false) {
  const result = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text ?? 'Runtime.evaluate failed');
  }
  return result.result?.value;
}

async function waitForExpression(cdp, expression, timeoutMs = 12000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      if (await evaluate(cdp, `Boolean(${expression})`)) {
        return;
      }
    } catch {
      // The page may still be loading.
    }
    await sleep(180);
  }
  throw new Error(`Timed out waiting for expression: ${expression}`);
}

async function captureScreenshot(cdp, outputPath, format = 'png') {
  const result = await cdp.send('Page.captureScreenshot', {
    format,
    quality: format === 'jpeg' ? 95 : undefined,
    fromSurface: true,
    captureBeyondViewport: false,
  });
  await fs.writeFile(outputPath, result.data, 'base64');
}

function generationConfig(mode, providerId, model) {
  return {
    mode,
    providerId,
    model,
    aspectRatio: '16:9',
    imageSize: '2K',
    count: 1,
    strength: 85,
  };
}

function demoNodes(resultAssetId, referenceAssetId) {
  const now = new Date().toISOString();
  return [
    {
      id: 'api-hub',
      type: 'api',
      title: '模型与密钥',
      position: { x: -720, y: 160 },
      size: { width: 580, height: 660 },
      prompt: '',
      outputAssetIds: [],
      status: 'success',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prompt-brief',
      type: 'prompt',
      title: '创作 Brief',
      position: { x: 30, y: 120 },
      size: { width: 560, height: 315 },
      prompt: '一支高级产品宣传片：展示本地项目、自由画布、节点连接、图片生成、知识库与 AI 助手上下文。',
      generationConfig: generationConfig('text', 'openai-main', 'gpt-5.5'),
      outputAssetIds: [],
      status: 'success',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'optimizer-main',
      type: 'prompt-optimizer',
      title: '提示词优化',
      position: { x: 30, y: 510 },
      size: { width: 520, height: 220 },
      prompt: '把创意目标改写成可执行的画面提示词，并保留镜头语言。',
      promptOptimizationType: 'image-prompt',
      promptOptimizationHistory: [
        {
          id: 'history-optimizer-1',
          type: 'image-prompt',
          source: '自由画布宣传片',
          optimized: 'cinematic interface film, premium node canvas, precise visual workflow, local-first creative system',
          optimizer: 'local',
          createdAt: now,
        },
      ],
      outputAssetIds: [],
      status: 'success',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'reference-frame',
      type: 'image',
      title: '参考图',
      position: { x: 670, y: 80 },
      size: { width: 360, height: 240 },
      assetId: referenceAssetId,
      displayAspectRatio: '16:9',
      outputAssetIds: [],
      status: 'success',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'model-main',
      type: 'model-call',
      title: '视觉生成',
      position: { x: 650, y: 390 },
      size: { width: 560, height: 315 },
      prompt: 'Cinematic product UI, premium AI node canvas, connected prompts and image references, high-end software launch video still.',
      generationConfig: generationConfig('image', 'gemini-image', 'nanobanana2'),
      outputAssetIds: [resultAssetId],
      generationHistory: [
        {
          id: 'generation-history-1',
          assetId: resultAssetId,
          providerLabel: 'Gemini Image',
          model: 'nanobanana2',
          prompt: 'Premium AI node canvas product film still',
          aspectRatio: '16:9',
          imageSize: '2K',
          createdAt: now,
          status: 'success',
        },
      ],
      status: 'success',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'result-main',
      type: 'result',
      title: '海报结果',
      position: { x: 1300, y: 385 },
      size: { width: 560, height: 315 },
      assetId: resultAssetId,
      outputAssetIds: [],
      status: 'success',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'agent-plan',
      type: 'agent',
      title: 'Agent 策划',
      position: { x: 650, y: 775 },
      size: { width: 520, height: 292 },
      prompt: '读取项目知识库，整理宣传片结构、镜头节奏和发布文案。',
      textOutput: '已整理 6 段功能介绍、3 条卖点和一版结尾 CTA。',
      generationConfig: generationConfig('agent', 'openai-main', 'gpt-5.5'),
      outputAssetIds: [],
      status: 'success',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'text-summary',
      type: 'text',
      title: '脚本摘要',
      position: { x: 1300, y: 760 },
      size: { width: 560, height: 315 },
      prompt: '沉淀宣传片脚本、分镜提示词与发布版本说明。',
      textOutput: '项目工作台、自由画布、节点编排、模型运行、知识上下文。',
      generationConfig: generationConfig('text', 'openai-main', 'gpt-5.5'),
      outputAssetIds: [],
      status: 'success',
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function demoEdges() {
  return [
    {
      id: 'edge-brief-model',
      fromNodeId: 'prompt-brief',
      fromHandle: 'right',
      fromPortId: 'text',
      toNodeId: 'model-main',
      toHandle: 'left',
      toPortId: 'prompt',
      type: 'prompt',
    },
    {
      id: 'edge-optimizer-model',
      fromNodeId: 'optimizer-main',
      fromHandle: 'right',
      fromPortId: 'text',
      toNodeId: 'model-main',
      toHandle: 'left',
      toPortId: 'prompt',
      type: 'prompt',
    },
    {
      id: 'edge-reference-model',
      fromNodeId: 'reference-frame',
      fromHandle: 'right',
      fromPortId: 'image',
      toNodeId: 'model-main',
      toHandle: 'left',
      toPortId: 'references',
      type: 'reference',
    },
    {
      id: 'edge-model-result',
      fromNodeId: 'model-main',
      fromHandle: 'right',
      fromPortId: 'generatedImages',
      toNodeId: 'result-main',
      toHandle: 'left',
      toPortId: 'source',
      type: 'result',
    },
    {
      id: 'edge-agent-text',
      fromNodeId: 'agent-plan',
      fromHandle: 'right',
      fromPortId: 'output',
      toNodeId: 'text-summary',
      toHandle: 'left',
      toPortId: 'sourceText',
      type: 'text-result',
    },
  ];
}

function workflowState(resultAssetId, referenceAssetId, options = {}) {
  const nodes = demoNodes(resultAssetId, referenceAssetId);
  return {
    viewport: { x: 710, y: 80, zoom: 0.62 },
    logs: [
      {
        id: 'log-1',
        providerName: 'Gemini Image',
        model: 'nanobanana2',
        status: 'success',
        message: '视觉生成节点运行完成，结果已写回画布。',
        startedAt: new Date(Date.now() - 9000).toISOString(),
        endedAt: new Date().toISOString(),
        durationMs: 8420,
      },
    ],
    shots: [],
    selectedShotIds: [],
    canvasNodes: nodes,
    selectedCanvasNodeId: options.selectedNodeId,
    selectedCanvasNodeIds: options.selectedNodeId ? [options.selectedNodeId] : [],
    canvasEdges: demoEdges(),
    selectedCanvasEdgeId: undefined,
    canvasPrefs: { reduceTransparency: false, showMinimap: true },
    imageProviders: [
      {
        id: 'openai-image',
        label: 'OpenAI Image',
        type: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: '',
        model: 'gpt-image-2',
        modelList: ['gpt-image-2'],
        status: 'success',
      },
      {
        id: 'gemini-image',
        label: 'Gemini Image',
        type: 'gemini',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        apiKey: '',
        model: 'nanobanana2',
        modelList: ['nanobanana2', 'nano-banana-pro'],
        status: 'success',
      },
    ],
    activeImageProviderId: 'gemini-image',
  };
}

function emptyWorkflowState(projectTitle) {
  const now = new Date().toISOString();
  return {
    viewport: { x: 0, y: 0, zoom: 1 },
    logs: [],
    shots: [],
    selectedShotIds: [],
    canvasNodes: [
      {
        id: `${projectTitle}-api`,
        type: 'api',
        title: 'API',
        position: { x: -140, y: 220 },
        size: { width: 460, height: 480 },
        status: 'idle',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `${projectTitle}-prompt`,
        type: 'prompt',
        title: 'Prompt',
        position: { x: 420, y: 245 },
        size: { width: 520, height: 300 },
        prompt: '思考本地项目下一步要生成什么',
        generationConfig: generationConfig('text', 'openai-main', 'gpt-5.5'),
        status: 'idle',
        createdAt: now,
        updatedAt: now,
      },
    ],
    selectedCanvasNodeId: undefined,
    selectedCanvasNodeIds: [],
    canvasEdges: [],
    selectedCanvasEdgeId: undefined,
    canvasPrefs: { reduceTransparency: false, showMinimap: true },
    imageProviders: [
      {
        id: 'openai-image',
        label: 'OpenAI Image',
        type: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: '',
        model: 'gpt-image-2',
        modelList: ['gpt-image-2'],
        status: 'idle',
      },
      {
        id: 'gemini-image',
        label: 'Gemini Image',
        type: 'gemini',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        apiKey: '',
        model: 'nanobanana2',
        modelList: ['nanobanana2', 'nano-banana-pro'],
        status: 'idle',
      },
    ],
    activeImageProviderId: 'gemini-image',
  };
}

function seedExpression(screen, options = {}) {
  const projectId = 'promo-project-main';
  const companionProjectId = 'promo-project-companion';
  const archiveProjectId = 'promo-project-archive';
  const resultAssetId = 'promo-result-image';
  const referenceAssetId = 'promo-reference-image';
  const now = Date.now();
  const baseState = workflowState(resultAssetId, referenceAssetId, options);
  const companionState = emptyWorkflowState('companion');
  const archiveState = {
    ...emptyWorkflowState('archive'),
    canvasNodes: [
      {
        id: 'archive-agent',
        type: 'agent',
        title: 'Agent',
        position: { x: 40, y: 210 },
        size: { width: 520, height: 292 },
        prompt: '回顾旧素材并生成归档摘要',
        generationConfig: generationConfig('agent', 'openai-main', 'gpt-5.5'),
        textOutput: '已提取 24 条素材说明。',
        status: 'idle',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
  };
  const projects = [
    { id: projectId, name: '视觉企划画布', createdAt: now - 86400000, updatedAt: now },
    { id: companionProjectId, name: '品牌素材库', createdAt: now - 172800000, updatedAt: now - 3600000 },
    { id: archiveProjectId, name: '短片分镜实验', createdAt: now - 432000000, updatedAt: now - 7200000 },
  ];
  const textProviderState = {
    providers: [
      {
        id: 'openai-main',
        profileName: 'OpenAI 主账号',
        providerType: 'openai-compatible',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: '',
        model: 'gpt-5.5',
        embeddingModel: 'text-embedding-3-small',
        modelList: ['gpt-5.5', 'gemini-3.1-pro-preview', 'deepseek-v4-pro'],
        status: 'success',
        officialUrl: 'https://platform.openai.com/api-keys',
      },
      {
        id: 'gemini-main',
        profileName: 'Gemini 3.1 Pro',
        providerType: 'gemini',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        apiKey: '',
        model: 'gemini-3.1-pro-preview',
        embeddingModel: '',
        modelList: ['gemini-3.1-pro-preview', 'gpt-5.5'],
        status: 'success',
        officialUrl: 'https://aistudio.google.com/app/apikey',
      },
    ],
    activeProviderId: 'openai-main',
  };
  const knowledgeState = {
    version: 1,
    records: [
      {
        id: 'knowledge-brand-tone',
        type: 'project-context',
        title: '品牌语气与视觉方向',
        content: '面向创作者与小团队，强调本地项目、自由画布、节点化编排和可复用知识上下文。',
        tags: ['宣传片', '品牌语气'],
        summary: '高级、克制、可信赖，突出自由画布和本地沉淀。',
        relatedNodeIds: ['prompt-brief', 'agent-plan'],
        createdAt: new Date(now - 3600000).toISOString(),
        updatedAt: new Date(now - 1800000).toISOString(),
        metadata: { source: 'manual', scope: 'project', modality: 'text' },
      },
      {
        id: 'knowledge-shot-rule',
        type: 'storyboard-rule',
        title: '宣传片镜头节奏',
        content: '开场 5 秒建立产品质感，随后用真实 UI 快速说明项目、画布、节点、运行、知识库和助手。',
        tags: ['分镜', '节奏'],
        summary: '功能讲解保持快节奏，每段只强调一个明确收益。',
        relatedNodeIds: ['agent-plan'],
        createdAt: new Date(now - 2800000).toISOString(),
        updatedAt: new Date(now - 1200000).toISOString(),
        metadata: { source: 'manual', scope: 'project', modality: 'text' },
      },
    ],
  };
  const assistantMessages = [
    {
      id: 'assistant-msg-user',
      role: 'user',
      content: '请基于当前画布，整理一条高级感宣传片的卖点结构。',
      createdAt: new Date(now - 700000).toISOString(),
    },
    {
      id: 'assistant-msg-answer',
      role: 'assistant',
      content: '建议按「本地项目 → 自由画布 → 节点编排 → 模型运行 → 知识上下文」推进，每段用真实界面作为证据。',
      tone: 'success',
      createdAt: new Date(now - 680000).toISOString(),
    },
  ];

  return `(${async function seed(payload) {
    function write(key, value) {
      window.localStorage.setItem(key, JSON.stringify(value));
    }

    function roundedRect(ctx, x, y, width, height, radius) {
      const r = Math.min(radius, width / 2, height / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + width - r, y);
      ctx.quadraticCurveTo(x + width, y, x + width, y + r);
      ctx.lineTo(x + width, y + height - r);
      ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
      ctx.lineTo(x + r, y + height);
      ctx.quadraticCurveTo(x, y + height, x, y + height - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }

    function makeAsset(id, name, palette) {
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext('2d');
      const base = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      base.addColorStop(0, palette[0]);
      base.addColorStop(0.48, palette[1]);
      base.addColorStop(1, palette[2]);
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.globalAlpha = 0.48;
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.lineWidth = 1;
      for (let x = 0; x < canvas.width; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 180, canvas.height);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      const nodes = [
        [120, 132, 290, 138, 'Prompt'],
        [520, 88, 330, 150, 'Model Call'],
        [850, 354, 300, 170, 'Result'],
        [230, 444, 320, 140, 'Agent'],
      ];
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(123, 197, 255, 0.72)';
      ctx.shadowColor = 'rgba(123, 197, 255, 0.5)';
      ctx.shadowBlur = 22;
      [[410, 200, 520, 160], [680, 238, 850, 430], [550, 510, 850, 430]].forEach(([x1, y1, x2, y2]) => {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.bezierCurveTo(x1 + 80, y1, x2 - 90, y2, x2, y2);
        ctx.stroke();
      });
      ctx.shadowBlur = 0;

      nodes.forEach(([x, y, w, h, label], index) => {
        const fill = index === 2 ? 'rgba(255, 255, 255, 0.94)' : 'rgba(14, 20, 31, 0.82)';
        roundedRect(ctx, x, y, w, h, 26);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = index === 2 ? 'rgba(24, 32, 42, 0.16)' : 'rgba(255, 255, 255, 0.18)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = index === 2 ? '#111827' : '#f8fafc';
        ctx.font = '700 34px Microsoft YaHei, sans-serif';
        ctx.fillText(label, x + 32, y + 58);
        ctx.fillStyle = index === 2 ? 'rgba(17,24,39,0.58)' : 'rgba(248,250,252,0.58)';
        ctx.font = '500 22px Microsoft YaHei, sans-serif';
        ctx.fillText(index === 2 ? 'generated output' : 'typed canvas node', x + 32, y + 96);
      });

      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = '800 52px Microsoft YaHei, sans-serif';
      ctx.fillText('AI 节点画布', 86, 638);
      ctx.fillStyle = 'rgba(255,255,255,0.62)';
      ctx.font = '500 25px Microsoft YaHei, sans-serif';
      ctx.fillText('Local project · Prompt · Model · Result · Knowledge', 88, 680);

      const dataUrl = canvas.toDataURL('image/png');
      const createdAt = new Date().toISOString();
      return {
        id,
        name,
        mimeType: 'image/png',
        dataUrl,
        createdAt,
        width: canvas.width,
        height: canvas.height,
        thumbnailDataUrl: dataUrl,
        thumbnailWidth: canvas.width,
        thumbnailHeight: canvas.height,
        thumbnailGeneratedAt: createdAt,
        thumbnailMimeType: 'image/png',
        previewDataUrl: dataUrl,
        previewWidth: canvas.width,
        previewHeight: canvas.height,
        previewGeneratedAt: createdAt,
      };
    }

    async function openDb() {
      return new Promise((resolve, reject) => {
        const request = indexedDB.open('dark-ai-canvas-assets', 2);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains('assets')) {
            db.createObjectStore('assets', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('thumbnails')) {
            db.createObjectStore('thumbnails', { keyPath: 'id' });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }

    async function saveAssets(records) {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(['assets', 'thumbnails'], 'readwrite');
        const assetStore = tx.objectStore('assets');
        const thumbnailStore = tx.objectStore('thumbnails');
        records.forEach((record) => {
          assetStore.put(record);
          thumbnailStore.put({
            id: record.id,
            name: record.name,
            mimeType: record.mimeType,
            createdAt: record.createdAt,
            width: record.width,
            height: record.height,
            thumbnailDataUrl: record.thumbnailDataUrl,
            thumbnailWidth: record.thumbnailWidth,
            thumbnailHeight: record.thumbnailHeight,
            thumbnailGeneratedAt: record.thumbnailGeneratedAt,
            thumbnailMimeType: record.thumbnailMimeType,
          });
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    }

    const resultAsset = makeAsset(payload.resultAssetId, 'promo-result.png', ['#0f172a', '#123b4f', '#d6a948']);
    const referenceAsset = makeAsset(payload.referenceAssetId, 'promo-reference.png', ['#18253a', '#263d34', '#6ea0ff']);
    await saveAssets([resultAsset, referenceAsset]);

    write('dark-ai-projects-v1', payload.projects);
    write('dark-ai-current-project-id-v1', payload.projectId);
    write('dark-ai-current-view-v1', payload.screen === 'canvas' ? 'canvas' : 'projects');
    write('dark-ai-current-screen-v1', payload.screen);
    write('dark-ai-canvas-theme-mode-v1', 'dark');
    write('dark-ai-system-announcement-seen-v1', '2026.05.24.12.ue9gv');
    write('dark-ai-knowledge-panel-open-v1', payload.knowledgePanelOpen);
    write('dark-ai-assistant-sidebar-collapsed-v1', payload.assistantCollapsed);
    write('dark-ai-workflow-profiles-v3', payload.textProviderState);
    write(`dark-ai-knowledge-base-v1:${payload.projectId}`, payload.knowledgeState);
    write(`dark-ai-assistant-sidebar-chat-v1:${payload.projectId}`, payload.assistantMessages);
    write(`dark-ai-director-workflow-v2:${payload.projectId}`, payload.workflowState);
    write(`dark-ai-director-workflow-v2:${payload.companionProjectId}`, payload.companionState);
    write(`dark-ai-director-workflow-v2:${payload.archiveProjectId}`, payload.archiveState);
    return true;
  }})(${JSON.stringify({
    screen,
    projectId,
    companionProjectId,
    archiveProjectId,
    resultAssetId,
    referenceAssetId,
    projects,
    workflowState: baseState,
    companionState,
    archiveState,
    textProviderState,
    knowledgeState,
    assistantMessages,
    knowledgePanelOpen: Boolean(options.knowledgePanelOpen),
    assistantCollapsed: options.assistantCollapsed !== false,
  })})`;
}

async function captureAppScreenshots(cdp) {
  await navigate(cdp, APP_URL);
  await evaluate(cdp, seedExpression('projects'), true);
  await navigate(cdp, APP_URL);
  await waitForExpression(cdp, "document.querySelector('.project-workspace-shell')");
  await sleep(1800);
  await captureScreenshot(cdp, PROJECT_SCREENSHOT);

  await evaluate(cdp, seedExpression('canvas', { selectedNodeId: undefined }), true);
  await navigate(cdp, APP_URL);
  await waitForExpression(cdp, "document.querySelector('.workflow-canvas')");
  await sleep(1600);
  await captureScreenshot(cdp, CANVAS_SCREENSHOT);

  await evaluate(cdp, seedExpression('canvas', {
    selectedNodeId: 'model-main',
    knowledgePanelOpen: true,
    assistantCollapsed: false,
  }), true);
  await navigate(cdp, APP_URL);
  await waitForExpression(cdp, "document.querySelector('.workflow-canvas')");
  await sleep(2000);
  await captureScreenshot(cdp, DETAIL_SCREENSHOT);
}

function stageHtml() {
  const assets = {
    project: path.basename(PROJECT_SCREENSHOT),
    canvas: path.basename(CANVAS_SCREENSHOT),
    detail: path.basename(DETAIL_SCREENSHOT),
  };
  const captions = NARRATION_LINES;

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AI Canvas Promo Stage</title>
<style>
  html, body { margin: 0; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background: #07090f; }
  canvas { display: block; width: ${WIDTH}px; height: ${HEIGHT}px; }
</style>
</head>
<body>
<canvas id="stage" width="${WIDTH}" height="${HEIGHT}"></canvas>
<script>
const W = ${WIDTH};
const H = ${HEIGHT};
const FPS = ${FPS};
const DURATION = ${DURATION_SECONDS};
const ASSETS = ${JSON.stringify(assets)};
const CAPTIONS = ${JSON.stringify(captions)};
const FONT = '"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", Arial, sans-serif';
const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const images = {};

function loadImage(src) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(undefined);
    image.src = src;
  });
}

window.__stageReady = Promise.all(Object.entries(ASSETS).map(async ([key, src]) => {
  images[key] = await loadImage(src);
})).then(() => true);

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function lerp(a, b, p) {
  return a + (b - a) * p;
}

function ease(p) {
  const v = clamp(p, 0, 1);
  return v * v * (3 - 2 * v);
}

function easeOut(p) {
  return 1 - Math.pow(1 - clamp(p, 0, 1), 3);
}

function easeIn(p) {
  const v = clamp(p, 0, 1);
  return v * v * v;
}

function smoothstep(edge0, edge1, value) {
  const x = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return x * x * (3 - 2 * x);
}

function sceneAlpha(p, isFirst, isLast) {
  const fadeIn = isFirst ? 1 : smoothstep(0, 0.12, p);
  const fadeOut = isLast ? 1 : 1 - smoothstep(0.88, 1, p);
  return fadeIn * fadeOut;
}

function roundRectPath(x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fillRoundRect(x, y, w, h, r, fill) {
  roundRectPath(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokeRoundRect(x, y, w, h, r, stroke, lineWidth) {
  roundRectPath(x, y, w, h, r);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function drawText(text, x, y, options = {}) {
  const size = options.size || 42;
  const weight = options.weight || 700;
  ctx.save();
  ctx.globalAlpha *= options.alpha == null ? 1 : options.alpha;
  ctx.fillStyle = options.color || '#f8fafc';
  ctx.textAlign = options.align || 'left';
  ctx.textBaseline = options.baseline || 'alphabetic';
  ctx.font = weight + ' ' + size + 'px ' + FONT;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawLines(lines, x, y, options = {}) {
  const size = options.size || 32;
  const lineHeight = options.lineHeight || Math.round(size * 1.48);
  lines.forEach((line, index) => {
    drawText(line, x, y + index * lineHeight, { ...options, size });
  });
}

function wrapText(text, maxWidth, size, weight) {
  ctx.save();
  ctx.font = (weight || 600) + ' ' + size + 'px ' + FONT;
  const result = [];
  let line = '';
  Array.from(text).forEach((char) => {
    const test = line + char;
    if (ctx.measureText(test).width > maxWidth && line) {
      result.push(line);
      line = char;
    } else {
      line = test;
    }
  });
  if (line) {
    result.push(line);
  }
  ctx.restore();
  return result;
}

function drawPill(text, x, y, color, p) {
  ctx.save();
  ctx.globalAlpha *= p == null ? 1 : p;
  ctx.font = '700 22px ' + FONT;
  const width = ctx.measureText(text).width + 34;
  fillRoundRect(x, y, width, 44, 22, 'rgba(255,255,255,0.075)');
  strokeRoundRect(x, y, width, 44, 22, color, 1.3);
  ctx.fillStyle = color;
  ctx.fillText(text, x + 17, y + 29);
  ctx.restore();
}

function noise(seed) {
  return Math.sin(seed * 127.1) * 43758.5453123 % 1;
}

function drawBackground(t) {
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#050912');
  bg.addColorStop(0.36, '#07131d');
  bg.addColorStop(0.72, '#0f101a');
  bg.addColorStop(1, '#12110a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = 'rgba(110, 160, 255, 0.09)';
  ctx.lineWidth = 1;
  const offset = (t * 46) % 56;
  for (let x = -80 - offset; x < W + 80; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 260, H);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(98, 201, 160, 0.055)';
  for (let y = -60 + offset; y < H + 60; y += 54) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y - 170);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = 0.26;
  ctx.strokeStyle = '#d6a948';
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i += 1) {
    const y = 120 + i * 190 + Math.sin(t * 0.8 + i) * 20;
    ctx.beginPath();
    ctx.moveTo(-100, y);
    ctx.bezierCurveTo(360, y - 90, 930, y + 120, W + 120, y - 30);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 74; i += 1) {
    const base = i * 93.17;
    const x = ((noise(base) + 1) * 0.5 * W + t * (36 + i % 7 * 8)) % (W + 160) - 80;
    const y = ((noise(base + 19) + 1) * 0.5 * H + Math.sin(t * 0.6 + i) * 34) % H;
    const r = 1.1 + (i % 5) * 0.6;
    ctx.globalAlpha = 0.08 + (i % 6) * 0.015;
    ctx.fillStyle = i % 3 === 0 ? '#62c9a0' : i % 3 === 1 ? '#6ea0ff' : '#d6a948';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function coverImage(img, x, y, w, h, zoom = 1, panX = 0, panY = 0) {
  if (!img) {
    fillRoundRect(x, y, w, h, 26, 'rgba(255,255,255,0.08)');
    return;
  }
  const sourceRatio = img.naturalWidth / img.naturalHeight;
  const targetRatio = w / h;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (sourceRatio > targetRatio) {
    sw = img.naturalHeight * targetRatio;
  } else {
    sh = img.naturalWidth / targetRatio;
  }
  sw /= zoom;
  sh /= zoom;
  const sx = clamp((img.naturalWidth - sw) / 2 + panX * img.naturalWidth, 0, img.naturalWidth - sw);
  const sy = clamp((img.naturalHeight - sh) / 2 + panY * img.naturalHeight, 0, img.naturalHeight - sh);
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawImagePanel(img, x, y, w, h, options = {}) {
  const radius = options.radius || 34;
  ctx.save();
  ctx.shadowColor = options.shadow || 'rgba(0, 0, 0, 0.42)';
  ctx.shadowBlur = options.blur || 48;
  ctx.shadowOffsetY = options.offsetY || 28;
  fillRoundRect(x, y, w, h, radius, 'rgba(255,255,255,0.06)');
  ctx.restore();

  ctx.save();
  roundRectPath(x, y, w, h, radius);
  ctx.clip();
  coverImage(img, x, y, w, h, options.zoom || 1, options.panX || 0, options.panY || 0);
  if (options.tint) {
    ctx.fillStyle = options.tint;
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();

  strokeRoundRect(x, y, w, h, radius, options.border || 'rgba(255,255,255,0.18)', 1.5);
}

function drawNodeCard(x, y, w, h, title, meta, accent, p) {
  ctx.save();
  ctx.globalAlpha *= p == null ? 1 : p;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 18;
  fillRoundRect(x, y, w, h, 20, 'rgba(14, 18, 27, 0.88)');
  ctx.shadowBlur = 0;
  strokeRoundRect(x, y, w, h, 20, 'rgba(255,255,255,0.15)', 1.4);
  ctx.fillStyle = accent;
  ctx.fillRect(x + 22, y + 20, 46, 5);
  drawText(title, x + 22, y + 74, { size: 29, weight: 800 });
  drawText(meta, x + 22, y + 114, { size: 19, weight: 600, color: 'rgba(248,250,252,0.56)' });
  ctx.restore();
}

function drawTiltedScreen(img, x, y, w, h, options = {}) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(options.rotate || 0);
  ctx.scale(options.scaleX || 1, options.scaleY || 1);
  drawImagePanel(img, -w / 2, -h / 2, w, h, options);
  ctx.restore();
}

function drawMiniNode(x, y, w, h, title, accent, p) {
  ctx.save();
  ctx.globalAlpha *= p == null ? 1 : p;
  fillRoundRect(x, y, w, h, 16, 'rgba(10, 15, 23, 0.88)');
  strokeRoundRect(x, y, w, h, 16, accent, 1.2);
  fillRoundRect(x + 18, y + 18, 46, 6, 3, accent);
  drawText(title, x + 18, y + 68, { size: 24, weight: 850 });
  ctx.restore();
}

function drawConnector(x1, y1, x2, y2, color, p) {
  ctx.save();
  ctx.globalAlpha *= p == null ? 1 : p;
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.beginPath();
  const dx = Math.max(80, Math.abs(x2 - x1) * 0.45);
  ctx.moveTo(x1, y1);
  ctx.bezierCurveTo(x1 + dx, y1, x2 - dx, y2, x2, y2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x2, y2, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawDataPacket(x1, y1, x2, y2, progress, color) {
  const p = clamp(progress, 0, 1);
  const dx = Math.max(80, Math.abs(x2 - x1) * 0.45);
  const cx1 = x1 + dx;
  const cy1 = y1;
  const cx2 = x2 - dx;
  const cy2 = y2;
  const inv = 1 - p;
  const x = inv * inv * inv * x1 + 3 * inv * inv * p * cx1 + 3 * inv * p * p * cx2 + p * p * p * x2;
  const y = inv * inv * inv * y1 + 3 * inv * inv * p * cy1 + 3 * inv * p * p * cy2 + p * p * p * y2;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCursor(x, y, p) {
  ctx.save();
  ctx.globalAlpha *= p == null ? 1 : p;
  ctx.translate(x, y);
  ctx.shadowColor = 'rgba(110,160,255,0.65)';
  ctx.shadowBlur = 16;
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 38);
  ctx.lineTo(10, 30);
  ctx.lineTo(18, 48);
  ctx.lineTo(28, 44);
  ctx.lineTo(20, 26);
  ctx.lineTo(34, 26);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(5, 9, 18, 0.9)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawCallout(text, x, y, color, p) {
  ctx.save();
  ctx.globalAlpha *= p == null ? 1 : p;
  ctx.font = '800 23px ' + FONT;
  const w = ctx.measureText(text).width + 42;
  fillRoundRect(x, y, w, 52, 18, 'rgba(7, 11, 18, 0.78)');
  strokeRoundRect(x, y, w, 52, 18, color, 1.2);
  drawText(text, x + 21, y + 34, { size: 23, weight: 800, color });
  ctx.restore();
}

function drawGlitch(t, amount) {
  if (amount <= 0.01) {
    return;
  }
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 12; i += 1) {
    const y = (i * 113 + t * 540) % H;
    const h = 2 + (i % 5) * 5;
    const x = Math.sin(t * 13 + i) * 80 * amount;
    ctx.globalAlpha = amount * (0.05 + (i % 3) * 0.03);
    ctx.fillStyle = i % 2 ? '#6ea0ff' : '#62c9a0';
    ctx.fillRect(x, y, W, h);
  }
  ctx.restore();
}

function drawCaption(t) {
  const item = CAPTIONS.find((line) => t >= line.start && t <= line.end);
  if (!item) {
    return;
  }
  const inP = smoothstep(item.start, item.start + 0.4, t);
  const outP = 1 - smoothstep(item.end - 0.4, item.end, t);
  const alpha = inP * outP;
  const lines = wrapText(item.text, 1260, 34, 700).slice(0, 2);
  const boxW = 1420;
  const boxH = 58 + (lines.length - 1) * 42;
  const x = (W - boxW) / 2;
  const y = H - 156 - (lines.length - 1) * 20;
  ctx.save();
  ctx.globalAlpha = alpha;
  fillRoundRect(x, y, boxW, boxH, 24, 'rgba(2, 6, 12, 0.72)');
  strokeRoundRect(x, y, boxW, boxH, 24, 'rgba(255,255,255,0.18)', 1.2);
  lines.forEach((line, index) => {
    drawText(line, W / 2, y + 39 + index * 42, {
      size: 34,
      weight: 760,
      align: 'center',
      color: 'rgba(248,250,252,0.94)',
    });
  });
  ctx.restore();
}

function drawProgressBar(t) {
  const p = clamp(t / DURATION, 0, 1);
  ctx.save();
  ctx.globalAlpha = 0.72;
  fillRoundRect(120, H - 58, W - 240, 4, 2, 'rgba(255,255,255,0.12)');
  const gradient = ctx.createLinearGradient(120, 0, W - 120, 0);
  gradient.addColorStop(0, '#62c9a0');
  gradient.addColorStop(0.55, '#6ea0ff');
  gradient.addColorStop(1, '#d6a948');
  fillRoundRect(120, H - 58, (W - 240) * p, 4, 2, gradient);
  ctx.restore();
}

function drawHero(p) {
  const inP = ease(p);
  const titleY = lerp(642, 532, inP);
  drawText('AI 节点画布', 132, titleY, { size: 92, weight: 900 });
  drawLines(['把 Prompt、图片、模型调用、结果和知识上下文', '放进同一张可运行的自由画布'], 138, titleY + 78, {
    size: 34,
    weight: 600,
    color: 'rgba(248,250,252,0.72)',
    lineHeight: 48,
  });
  drawPill('Local-first', 140, titleY + 202, '#62c9a0', inP);
  drawPill('Typed ports', 298, titleY + 202, '#6ea0ff', inP);
  drawPill('Text + Image models', 468, titleY + 202, '#d6a948', inP);

  const baseX = lerp(1180, 930, inP);
  const baseY = 210 + Math.sin(p * Math.PI * 2) * 10;
  drawConnector(baseX + 240, baseY + 128, baseX + 470, baseY + 200, 'rgba(110,160,255,0.85)', inP);
  drawConnector(baseX + 238, baseY + 372, baseX + 470, baseY + 260, 'rgba(98,201,160,0.82)', inP);
  drawConnector(baseX + 760, baseY + 240, baseX + 995, baseY + 230, 'rgba(214,169,72,0.82)', inP);
  drawNodeCard(baseX, baseY + 58, 280, 150, 'Prompt', '文本输入', '#d6a948', inP);
  drawNodeCard(baseX, baseY + 305, 280, 150, '参考图', '图片输入', '#62c9a0', inP);
  drawNodeCard(baseX + 470, baseY + 145, 340, 190, '模型调用', '运行节点', '#6ea0ff', inP);
  drawNodeCard(baseX + 1000, baseY + 142, 310, 182, '结果沉淀', '回到画布', '#f4b740', inP);
}

function drawProjectScene(p) {
  const slide = ease(p);
  drawText('01', 120, 155, { size: 24, weight: 900, color: '#62c9a0' });
  drawText('本地项目工作台', 120, 230, { size: 64, weight: 900 });
  drawLines(['每个项目独立保存画布、历史记录、节点状态、', '图片资产和知识上下文。'], 124, 302, {
    size: 31,
    weight: 600,
    color: 'rgba(248,250,252,0.72)',
    lineHeight: 46,
  });
  drawPill('项目切换', 126, 430, '#6ea0ff', slide);
  drawPill('本地持久化', 264, 430, '#62c9a0', slide);
  drawPill('预览汇总', 440, 430, '#d6a948', slide);

  const x = lerp(960, 760, slide);
  const y = lerp(260, 156, slide);
  drawImagePanel(images.project, x, y, 1020, 688, { zoom: 1.02, tint: 'rgba(7,10,16,0.10)' });
  drawText('新建项目后直接进入独立画布', 1080, 908, { size: 25, weight: 700, color: 'rgba(248,250,252,0.76)' });
}

function drawCanvasScene(p) {
  const zoom = 1 + p * 0.06;
  drawImagePanel(images.canvas, 126, 132, 1668, 786, {
    radius: 36,
    zoom,
    tint: 'rgba(4,8,13,0.14)',
    border: 'rgba(110,160,255,0.34)',
  });
  drawText('02  自由编排创作流程', 154, 212, { size: 48, weight: 900 });
  drawLines(['拖拽节点、连接端口、缩放画布，', '把创作流程从线性文档变成可运行结构。'], 156, 272, {
    size: 28,
    weight: 600,
    color: 'rgba(248,250,252,0.72)',
    lineHeight: 42,
  });
  const pulse = 0.5 + 0.5 * Math.sin(p * Math.PI * 6);
  drawConnector(520, 566, 885, 556, 'rgba(214,169,72,' + (0.45 + pulse * 0.35) + ')', 1);
  drawConnector(992, 555, 1280, 560, 'rgba(110,160,255,' + (0.45 + pulse * 0.35) + ')', 1);
  drawPill('Prompt → 模型调用 → 结果', 744, 846, '#6ea0ff', 1);
}

function drawNodesScene(p) {
  drawText('03', 124, 150, { size: 24, weight: 900, color: '#d6a948' });
  drawText('节点即能力', 124, 222, { size: 66, weight: 900 });
  drawLines(['API 设置、Prompt、提示词优化、模型调用、', '图片预览、结果节点和 Agent，可以按项目自由组合。'], 128, 295, {
    size: 31,
    weight: 600,
    color: 'rgba(248,250,252,0.72)',
    lineHeight: 46,
  });

  const cards = [
    [196, 500, 'API', 'Provider / Key', '#62c9a0'],
    [488, 390, 'Prompt', '文本输出', '#d6a948'],
    [780, 500, '模型调用', '图片 + 文本', '#6ea0ff'],
    [1118, 386, '结果', '图片沉淀', '#f4b740'],
    [1392, 548, 'Agent', '知识上下文', '#62c9a0'],
  ];
  cards.forEach((card, index) => {
    const local = smoothstep(index * 0.09, index * 0.09 + 0.32, p);
    drawNodeCard(card[0], card[1], index === 2 ? 290 : 240, 142, card[2], card[3], card[4], local);
  });
  drawConnector(436, 571, 488, 462, 'rgba(98,201,160,0.72)', smoothstep(0.18, 0.38, p));
  drawConnector(728, 462, 780, 570, 'rgba(214,169,72,0.72)', smoothstep(0.28, 0.5, p));
  drawConnector(1070, 570, 1118, 458, 'rgba(110,160,255,0.78)', smoothstep(0.38, 0.62, p));
  drawConnector(1358, 458, 1392, 618, 'rgba(244,183,64,0.72)', smoothstep(0.48, 0.72, p));
  drawPill('类型化端口避免错误连接', 124, 860, '#6ea0ff', smoothstep(0.64, 0.82, p));
  drawPill('多选对齐、吸附网格、小地图', 450, 860, '#62c9a0', smoothstep(0.7, 0.9, p));
}

function drawRunScene(p) {
  drawImagePanel(images.detail, 110, 116, 1700, 804, {
    radius: 38,
    zoom: 1.03,
    tint: 'rgba(4,8,13,0.26)',
    border: 'rgba(98,201,160,0.32)',
  });
  drawText('04  选择节点，一键运行', 158, 208, { size: 51, weight: 900 });
  drawLines(['在 Inspector 里配置 Provider 和模型，', '模型返回后，图片与文本自动写回下游节点。'], 160, 270, {
    size: 28,
    weight: 600,
    color: 'rgba(248,250,252,0.76)',
    lineHeight: 42,
  });
  const barP = smoothstep(0.08, 0.78, p);
  fillRoundRect(1220, 740, 430, 122, 28, 'rgba(9, 14, 22, 0.82)');
  strokeRoundRect(1220, 740, 430, 122, 28, 'rgba(110,160,255,0.35)', 1.5);
  drawText('生成进度', 1252, 790, { size: 26, weight: 800 });
  fillRoundRect(1252, 817, 330, 10, 5, 'rgba(255,255,255,0.12)');
  const progress = ctx.createLinearGradient(1252, 0, 1582, 0);
  progress.addColorStop(0, '#62c9a0');
  progress.addColorStop(1, '#6ea0ff');
  fillRoundRect(1252, 817, 330 * barP, 10, 5, progress);
  drawText(Math.round(barP * 100) + '%', 1600, 830, { size: 23, weight: 800, color: '#d6a948' });
}

function drawKnowledgeScene(p) {
  drawImagePanel(images.detail, 170, 118, 1580, 804, {
    radius: 38,
    zoom: 1.08,
    tint: 'rgba(4,8,13,0.36)',
    border: 'rgba(214,169,72,0.28)',
  });
  drawText('05  知识库 + AI 助手', 136, 196, { size: 58, weight: 900 });
  drawLines(['项目资料、选中节点和对话记录进入同一个上下文，', 'Agent 可以基于画布继续规划、整理和复用。'], 140, 270, {
    size: 30,
    weight: 600,
    color: 'rgba(248,250,252,0.74)',
    lineHeight: 44,
  });
  const items = [
    ['项目知识', '品牌语气、分镜规则、素材说明'],
    ['选中节点', 'Prompt、参考图、运行状态'],
    ['助手上下文', '继续追问、改写、沉淀结果'],
  ];
  items.forEach((item, index) => {
    const y = 506 + index * 96;
    const a = smoothstep(0.15 + index * 0.12, 0.38 + index * 0.12, p);
    ctx.save();
    ctx.globalAlpha *= a;
    fillRoundRect(126, y, 600, 68, 18, 'rgba(255,255,255,0.07)');
    strokeRoundRect(126, y, 600, 68, 18, index === 1 ? 'rgba(110,160,255,0.35)' : 'rgba(98,201,160,0.28)', 1);
    drawText(item[0], 154, y + 43, { size: 25, weight: 800 });
    drawText(item[1], 302, y + 43, { size: 22, weight: 600, color: 'rgba(248,250,252,0.62)' });
    ctx.restore();
  });
}

function drawClosing(p) {
  drawImagePanel(images.canvas, 80, 88, 1760, 884, {
    radius: 42,
    zoom: 1.13,
    tint: 'rgba(4,7,12,0.72)',
    border: 'rgba(255,255,255,0.12)',
  });
  const centerY = 456;
  drawText('AI 节点画布', W / 2, centerY, {
    size: 92,
    weight: 900,
    align: 'center',
  });
  drawText('本地项目驱动的创作工作台', W / 2, centerY + 78, {
    size: 39,
    weight: 700,
    align: 'center',
    color: 'rgba(248,250,252,0.76)',
  });
  const tagP = smoothstep(0.18, 0.48, p);
  drawPill('自由画布', 636, 624, '#62c9a0', tagP);
  drawPill('节点编排', 788, 624, '#6ea0ff', tagP);
  drawPill('知识上下文', 940, 624, '#d6a948', tagP);
  drawText('从想法到可复用资产，全都沉淀在画布上', W / 2, 760, {
    size: 31,
    weight: 600,
    align: 'center',
    color: 'rgba(248,250,252,0.64)',
  });
}

const scenes = [
  [0, 5.6, drawHero],
  [5.2, 11.4, drawProjectScene],
  [10.9, 17.4, drawCanvasScene],
  [16.9, 23.2, drawNodesScene],
  [22.7, 29.2, drawRunScene],
  [28.7, 35.0, drawKnowledgeScene],
  [34.4, 40.0, drawClosing],
];

function drawFrame(frame, t) {
  ctx.clearRect(0, 0, W, H);
  drawBackground(t);
  scenes.forEach(([start, end, draw], index) => {
    if (t < start || t > end) {
      return;
    }
    const p = clamp((t - start) / (end - start), 0, 1);
    const alpha = sceneAlpha(p, index === 0, index === scenes.length - 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    draw(p);
    ctx.restore();
  });
  drawProgressBar(t);
}

window.__renderFrame = drawFrame;
</script>
</body>
</html>`;
}

async function createStageFile() {
  await fs.writeFile(STAGE_PATH, stageHtml(), 'utf8');
}

async function renderFrames(cdp) {
  await fs.rm(FRAMES_DIR, { recursive: true, force: true });
  await fs.mkdir(FRAMES_DIR, { recursive: true });
  await navigate(cdp, pathToFileURL(STAGE_PATH).href);
  await evaluate(cdp, 'window.__stageReady', true);

  for (let frame = 0; frame < TOTAL_FRAMES; frame += 1) {
    const t = frame / FPS;
    await evaluate(
      cdp,
      `(async () => { window.__renderFrame(${frame}, ${t}); await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))); return true; })()`,
      true,
    );
    const framePath = path.join(FRAMES_DIR, `frame-${String(frame + 1).padStart(5, '0')}.jpg`);
    await captureScreenshot(cdp, framePath, 'jpeg');
    if (frame % 120 === 0) {
      console.log(`Rendered frame ${frame + 1}/${TOTAL_FRAMES}`);
    }
  }
}

function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: ROOT,
      windowsHide: true,
      ...options,
    });
    let output = '';
    const collect = (chunk) => {
      output += chunk.toString();
      if (output.length > 12000) {
        output = output.slice(-12000);
      }
    };
    child.stdout?.on('data', collect);
    child.stderr?.on('data', collect);
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve(output);
      } else {
        reject(new Error(`${command} exited with ${code}\n${output}`));
      }
    });
  });
}

async function encodeVideo() {
  const framePattern = path.join(FRAMES_DIR, 'frame-%05d.jpg');
  await runCommand('ffmpeg', [
    '-y',
    '-hide_banner',
    '-loglevel',
    'warning',
    '-framerate',
    String(FPS),
    '-i',
    framePattern,
    '-f',
    'lavfi',
    '-t',
    String(DURATION_SECONDS),
    '-i',
    'sine=frequency=110:sample_rate=48000',
    '-f',
    'lavfi',
    '-t',
    String(DURATION_SECONDS),
    '-i',
    'sine=frequency=196:sample_rate=48000',
    '-f',
    'lavfi',
    '-t',
    String(DURATION_SECONDS),
    '-i',
    'sine=frequency=329.63:sample_rate=48000',
    '-filter_complex',
    '[1:a]volume=0.024[a1];[2:a]volume=0.014[a2];[3:a]volume=0.008[a3];[a1][a2][a3]amix=inputs=3:duration=first,afade=t=in:st=0:d=2,afade=t=out:st=37.5:d=2.5[a]',
    '-map',
    '0:v',
    '-map',
    '[a]',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-profile:v',
    'high',
    '-preset',
    'medium',
    '-crf',
    '18',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-movflags',
    '+faststart',
    '-shortest',
    OUTPUT_VIDEO,
  ]);

  await runCommand('ffmpeg', [
    '-y',
    '-hide_banner',
    '-loglevel',
    'warning',
    '-i',
    OUTPUT_VIDEO,
    '-vf',
    'fps=1/5,scale=480:-1,tile=4x2',
    '-frames:v',
    '1',
    CONTACT_SHEET,
  ]);
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const serverProcess = await ensureDevServer();
  const session = await launchChrome();

  try {
    console.log('Capturing app screenshots...');
    await captureAppScreenshots(session.cdp);
    console.log('Building motion stage...');
    await createStageFile();
    console.log(`Rendering ${TOTAL_FRAMES} frames...`);
    await renderFrames(session.cdp);
  } finally {
    await shutdownChrome(session);
    if (serverProcess) {
      serverProcess.kill();
    }
  }

  console.log('Encoding MP4...');
  await encodeVideo();
  await fs.rm(FRAMES_DIR, { recursive: true, force: true });
  console.log(`Video: ${OUTPUT_VIDEO}`);
  console.log(`Contact sheet: ${CONTACT_SHEET}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
