import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { EdgeTTS } from 'node-edge-tts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'promo-video');
const FRAMES_DIR = path.join(OUT_DIR, 'frames-v4');
const VOICE_DIR = path.join(OUT_DIR, 'voice-v4');
const STAGE_PATH = path.join(OUT_DIR, 'stage-v4.html');
const PROJECT_SCREENSHOT = path.join(OUT_DIR, 'project-workspace.png');
const CANVAS_SCREENSHOT = path.join(OUT_DIR, 'canvas-overview.png');
const DETAIL_SCREENSHOT = path.join(OUT_DIR, 'canvas-context.png');
const NARRATION_TEXT_PATH = path.join(OUT_DIR, 'narration-zh-v4.txt');
const NARRATION_AUDIO_PATH = path.join(OUT_DIR, 'narration-zh-v4.mp3');
const OUTPUT_VIDEO = path.join(OUT_DIR, 'ai-canvas-promo-v4.mp4');
const CONTACT_SHEET = path.join(OUT_DIR, 'ai-canvas-promo-v4-contact.jpg');

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 24;

const VOICE_SCENES = [
  {
    id: '01-opening',
    visual: 'opening',
    rate: '+12%',
    pitch: '+4%',
    gapAfter: 0.55,
    text: '创意最怕散落。文字在一个地方，参考图在另一个地方，模型结果又变成新的文件。现在，把它们放回同一张画布：灵感、素材、调用和结果，开始有了清晰的位置。',
  },
  {
    id: '02-project',
    visual: 'project',
    rate: '+15%',
    pitch: '+2%',
    gapAfter: 0.5,
    text: '第一步，创建本地项目。画布状态、图片资产、运行历史和知识库都会跟项目一起保存。每一个项目，都像一间独立工作室，可以随时回来，继续上一次的制作。',
  },
  {
    id: '03-build',
    visual: 'build',
    rate: '+18%',
    pitch: '+2%',
    gapAfter: 0.45,
    text: '进入画布后，从 Prompt 节点开始。写下创作 brief，拖入参考图，再放置模型调用节点。连接线不是装饰，它代表真实的数据流：文本、图片、参数，沿着端口向前传递。',
  },
  {
    id: '04-ports',
    visual: 'ports',
    rate: '+16%',
    pitch: '+1%',
    gapAfter: 0.5,
    text: '当流程变复杂，类型化端口会保持秩序。文本走文本通道，图片走图片通道；执行前先检查图结构，让每一步都能追踪、能复用，也能快速定位问题。',
  },
  {
    id: '05-run',
    visual: 'run',
    rate: '+18%',
    pitch: '+2%',
    gapAfter: 0.55,
    text: '选中模型节点，配置服务、模型、比例、尺寸和数量，然后运行。画布会按依赖顺序执行节点，生成结果自动写回下游，成为可以继续连接的新素材。',
  },
  {
    id: '06-loop',
    visual: 'loop',
    rate: '+14%',
    pitch: '+3%',
    gapAfter: 0.5,
    text: '制作过程不会中断在一次生成。结果会变成图片节点，进入历史记录，也可以再次作为参考图加入下一轮。创意不是线性的，它可以在画布上反复生长。',
  },
  {
    id: '07-context',
    visual: 'context',
    rate: '+13%',
    pitch: '+3%',
    gapAfter: 0.45,
    text: '知识库和 AI 助手读取项目上下文，理解选中的节点、脚本资料和已经生成的资产。它可以帮你整理分镜、优化提示词、沉淀风格规则，让团队经验留在项目里。',
  },
  {
    id: '08-close',
    visual: 'close',
    rate: '+10%',
    pitch: '+5%',
    gapAfter: 1.25,
    text: '这就是 AI 节点画布。把想法变成流程，把流程变成结果，再把结果变成下一次创作的起点。',
  },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: ROOT, windowsHide: true, ...options });
    let output = '';
    const collect = (chunk) => {
      output += chunk.toString();
      if (output.length > 14000) {
        output = output.slice(-14000);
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

async function ffprobeDuration(filePath) {
  const output = await runCommand('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    filePath,
  ]);
  const duration = Number.parseFloat(output.trim());
  if (!Number.isFinite(duration)) {
    throw new Error(`Unable to read duration for ${filePath}`);
  }
  return duration;
}

function ffmpegPathLiteral(filePath) {
  return filePath.replace(/\\/g, '/').replace(/'/g, "'\\''");
}

async function synthesizeVoiceScene(scene, index) {
  const audioPath = path.join(VOICE_DIR, `${String(index + 1).padStart(2, '0')}-${scene.id}.mp3`);
  const metaPath = `${audioPath}.meta.json`;
  const expectedMeta = JSON.stringify({
    text: scene.text,
    rate: scene.rate,
    pitch: scene.pitch,
    voice: 'zh-CN-XiaoxiaoNeural',
  });

  try {
    const existing = await fs.readFile(metaPath, 'utf8');
    await fs.access(audioPath);
    if (existing === expectedMeta) {
      return audioPath;
    }
  } catch {
    // No reusable clip yet.
  }

  const tts = new EdgeTTS({
    voice: 'zh-CN-XiaoxiaoNeural',
    lang: 'zh-CN',
    outputFormat: 'audio-24khz-96kbitrate-mono-mp3',
    saveSubtitles: true,
    rate: scene.rate,
    pitch: scene.pitch,
    timeout: 45000,
  });
  await tts.ttsPromise(scene.text, audioPath);
  await fs.writeFile(metaPath, expectedMeta, 'utf8');
  return audioPath;
}

async function createSilence(seconds, outputPath) {
  await runCommand('ffmpeg', [
    '-y',
    '-hide_banner',
    '-loglevel',
    'warning',
    '-f',
    'lavfi',
    '-i',
    'anullsrc=r=24000:cl=mono',
    '-t',
    seconds.toFixed(3),
    '-c:a',
    'libmp3lame',
    '-b:a',
    '96k',
    outputPath,
  ]);
}

async function buildVoiceTrack() {
  await fs.mkdir(VOICE_DIR, { recursive: true });
  const clips = [];
  for (let index = 0; index < VOICE_SCENES.length; index += 1) {
    const clipPath = await synthesizeVoiceScene(VOICE_SCENES[index], index);
    const duration = await ffprobeDuration(clipPath);
    clips.push({ ...VOICE_SCENES[index], clipPath, duration });
  }

  const lead = 0.45;
  let cursor = lead;
  const timeline = [];
  const concatFiles = [];
  const silenceFiles = [];

  const leadSilence = path.join(VOICE_DIR, 'silence-lead.mp3');
  await createSilence(lead, leadSilence);
  concatFiles.push(leadSilence);
  silenceFiles.push(leadSilence);

  for (let index = 0; index < clips.length; index += 1) {
    const clip = clips[index];
    const start = cursor;
    const speechEnd = start + clip.duration;
    const end = speechEnd + clip.gapAfter;
    timeline.push({
      id: clip.id,
      visual: clip.visual,
      start,
      speechEnd,
      end,
      text: clip.text,
    });
    concatFiles.push(clip.clipPath);
    const silencePath = path.join(VOICE_DIR, `silence-after-${String(index + 1).padStart(2, '0')}.mp3`);
    await createSilence(clip.gapAfter, silencePath);
    silenceFiles.push(silencePath);
    concatFiles.push(silencePath);
    cursor = end;
  }

  const durationSeconds = Math.ceil(cursor + 0.75);
  const listPath = path.join(VOICE_DIR, 'concat-list.txt');
  await fs.writeFile(
    listPath,
    concatFiles.map((file) => `file '${ffmpegPathLiteral(file)}'`).join('\n'),
    'utf8',
  );
  await runCommand('ffmpeg', [
    '-y',
    '-hide_banner',
    '-loglevel',
    'warning',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    listPath,
    '-c:a',
    'libmp3lame',
    '-ar',
    '48000',
    '-ac',
    '1',
    '-b:a',
    '128k',
    NARRATION_AUDIO_PATH,
  ]);

  const narrationLines = timeline.map((scene, index) => {
    const start = scene.start.toFixed(2);
    const end = scene.speechEnd.toFixed(2);
    return `${index + 1}. [${start}s - ${end}s] ${scene.text}`;
  });
  await fs.writeFile(NARRATION_TEXT_PATH, narrationLines.join('\n'), 'utf8');
  return { timeline, durationSeconds };
}

class CdpClient {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(typeof event.data === 'string' ? event.data : event.data.toString());
      const pending = this.pending.get(message.id);
      if (!pending) {
        return;
      }
      this.pending.delete(message.id);
      if (message.error) {
        pending.reject(new Error(message.error.message ?? 'CDP error'));
      } else {
        pending.resolve(message.result);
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
    this.socket.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });
  }

  close() {
    this.socket.close();
  }
}

async function chromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // Try the next browser.
    }
  }
  throw new Error('Chrome or Edge was not found. Set CHROME_PATH to the browser executable.');
}

async function waitForHttp(url, timeoutMs = 15000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return response;
      }
    } catch {
      // Browser may still be starting.
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function launchChrome() {
  const port = 9600 + Math.floor(Math.random() * 300);
  const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-promo-v4-chrome-'));
  const browser = await chromeExecutable();
  const child = spawn(browser, [
    '--headless=new',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-extensions',
    '--disable-gpu',
    '--hide-scrollbars',
    '--mute-audio',
    '--allow-file-access-from-files',
    '--remote-allow-origins=*',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profileDir}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    'about:blank',
  ], { stdio: 'ignore', windowsHide: true });

  await waitForHttp(`http://127.0.0.1:${port}/json/version`, 15000);
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
  const page = targets.find((target) => target.type === 'page');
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
  await sleep(400);
  await fs.rm(session.profileDir, { recursive: true, force: true }).catch(() => undefined);
}

async function navigate(cdp, url) {
  await cdp.send('Page.navigate', { url });
  await sleep(500);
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

async function screenshot(cdp, outputPath) {
  const result = await cdp.send('Page.captureScreenshot', {
    format: 'jpeg',
    quality: 94,
    fromSurface: true,
    captureBeyondViewport: false,
  });
  await fs.writeFile(outputPath, result.data, 'base64');
}

function stageHtml({ timeline, durationSeconds }) {
  const captions = timeline.map((scene) => ({
    start: scene.start + 0.08,
    end: scene.speechEnd + 0.25,
    text: scene.text,
  }));
  const visualScenes = timeline.map((scene, index) => ({
    id: scene.id,
    visual: scene.visual,
    start: Math.max(0, scene.start - 0.42),
    end: index === timeline.length - 1 ? durationSeconds : Math.min(durationSeconds, scene.end + 0.7),
  }));
  const assets = {
    project: path.basename(PROJECT_SCREENSHOT),
    canvas: path.basename(CANVAS_SCREENSHOT),
    detail: path.basename(DETAIL_SCREENSHOT),
  };

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<style>
html, body { margin: 0; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background: #03050a; }
canvas { display: block; width: ${WIDTH}px; height: ${HEIGHT}px; }
</style>
</head>
<body>
<canvas id="stage" width="${WIDTH}" height="${HEIGHT}"></canvas>
<script>
const W = ${WIDTH};
const H = ${HEIGHT};
const DURATION = ${durationSeconds};
const ASSETS = ${JSON.stringify(assets)};
const CAPTIONS = ${JSON.stringify(captions)};
const VISUAL_SCENES = ${JSON.stringify(visualScenes)};
const FONT = '"Microsoft YaHei UI","Microsoft YaHei","PingFang SC",Arial,sans-serif';
const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const images = {};

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(undefined);
    img.src = src;
  });
}

window.__ready = Promise.all(Object.entries(ASSETS).map(async ([key, src]) => {
  images[key] = await loadImage(src);
})).then(() => true);

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, p) { return a + (b - a) * p; }
function smooth(a, b, v) {
  const x = clamp((v - a) / Math.max(0.0001, b - a), 0, 1);
  return x * x * (3 - 2 * x);
}
function easeOut(p) { return 1 - Math.pow(1 - clamp(p, 0, 1), 3); }
function easeInOut(p) { const x = clamp(p, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
function pulse(t, f) { return 0.5 + 0.5 * Math.sin(t * f * Math.PI * 2); }

function rr(x, y, w, h, r) {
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
function fillRound(x, y, w, h, r, fill) { rr(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); }
function strokeRound(x, y, w, h, r, stroke, line) { rr(x, y, w, h, r); ctx.strokeStyle = stroke; ctx.lineWidth = line || 1; ctx.stroke(); }

function text(value, x, y, opt) {
  const o = opt || {};
  ctx.save();
  ctx.globalAlpha *= o.alpha == null ? 1 : o.alpha;
  ctx.fillStyle = o.color || '#f8fafc';
  ctx.textAlign = o.align || 'left';
  ctx.textBaseline = o.baseline || 'alphabetic';
  ctx.font = (o.weight || 800) + ' ' + (o.size || 42) + 'px ' + FONT;
  ctx.fillText(value, x, y);
  ctx.restore();
}

function wrap(value, max, size) {
  ctx.save();
  ctx.font = '760 ' + size + 'px ' + FONT;
  const out = [];
  let current = '';
  Array.from(value).forEach((char) => {
    const next = current + char;
    if (current && ctx.measureText(next).width > max) {
      out.push(current);
      current = char;
    } else {
      current = next;
    }
  });
  if (current) out.push(current);
  ctx.restore();
  return out;
}

function background(t) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#02040a');
  g.addColorStop(0.34, '#061018');
  g.addColorStop(0.66, '#101113');
  g.addColorStop(1, '#1c1709');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.globalAlpha = 0.56;
  ctx.strokeStyle = 'rgba(126, 167, 255, 0.085)';
  ctx.lineWidth = 1;
  const horizon = 610 + Math.sin(t * 0.28) * 18;
  for (let i = -18; i <= 18; i += 1) {
    const x = W / 2 + i * 82 + Math.sin(t * 0.45 + i) * 8;
    ctx.beginPath();
    ctx.moveTo(W / 2 + (x - W / 2) * 0.1, horizon);
    ctx.lineTo(x + (x - W / 2) * 2.1, H + 90);
    ctx.stroke();
  }
  for (let j = 0; j < 20; j += 1) {
    const p = j / 20;
    const y = lerp(horizon, H + 80, p * p);
    ctx.globalAlpha = 0.13 * (1 - p) + 0.02;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 120; i += 1) {
    const x = (i * 317 + t * (22 + i % 9 * 7)) % (W + 140) - 70;
    const y = (i * 151 + Math.sin(t * 0.9 + i * 1.7) * 62 + H) % H;
    ctx.globalAlpha = 0.035 + (i % 7) * 0.01;
    ctx.fillStyle = i % 3 === 0 ? '#60d6a5' : i % 3 === 1 ? '#7ea7ff' : '#f0b84f';
    ctx.beginPath();
    ctx.arc(x, y, 1.1 + (i % 5) * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function cover(img, x, y, w, h, zoom, panX, panY) {
  if (!img) return;
  const sr = img.naturalWidth / img.naturalHeight;
  const tr = w / h;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (sr > tr) sw = img.naturalHeight * tr; else sh = img.naturalWidth / tr;
  sw /= zoom || 1;
  sh /= zoom || 1;
  const sx = clamp((img.naturalWidth - sw) / 2 + (panX || 0) * img.naturalWidth, 0, img.naturalWidth - sw);
  const sy = clamp((img.naturalHeight - sh) / 2 + (panY || 0) * img.naturalHeight, 0, img.naturalHeight - sh);
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function glassPanel(x, y, w, h, r, fill, border) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.58)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 24;
  fillRound(x, y, w, h, r, fill || 'rgba(9,14,22,0.76)');
  ctx.restore();
  strokeRound(x, y, w, h, r, border || 'rgba(255,255,255,0.16)', 1.2);
}

function screen(img, x, y, w, h, opt) {
  const o = opt || {};
  ctx.save();
  ctx.shadowColor = o.shadow || 'rgba(0,0,0,0.58)';
  ctx.shadowBlur = o.blur || 62;
  ctx.shadowOffsetY = o.offsetY || 26;
  fillRound(x, y, w, h, o.radius || 32, 'rgba(255,255,255,0.055)');
  ctx.restore();
  ctx.save();
  rr(x, y, w, h, o.radius || 32);
  ctx.clip();
  cover(img, x, y, w, h, o.zoom || 1, o.panX || 0, o.panY || 0);
  if (o.tint) {
    ctx.fillStyle = o.tint;
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
  strokeRound(x, y, w, h, o.radius || 32, o.border || 'rgba(255,255,255,0.18)', 1.4);
}

function tiltedScreen(img, x, y, w, h, opt) {
  const o = opt || {};
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(o.rotate || 0);
  screen(img, -w / 2, -h / 2, w, h, o);
  ctx.restore();
}

function pill(value, x, y, color, a) {
  ctx.save();
  ctx.globalAlpha *= a == null ? 1 : a;
  ctx.font = '760 22px ' + FONT;
  const w = ctx.measureText(value).width + 34;
  fillRound(x, y, w, 42, 21, 'rgba(255,255,255,0.075)');
  strokeRound(x, y, w, 42, 21, color, 1.2);
  text(value, x + 17, y + 28, { size: 22, weight: 760, color });
  ctx.restore();
}

function connector(x1, y1, x2, y2, color, a, width) {
  ctx.save();
  ctx.globalAlpha *= a == null ? 1 : a;
  ctx.strokeStyle = color;
  ctx.lineWidth = width || 4;
  ctx.lineCap = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = 16;
  const dx = Math.max(80, Math.abs(x2 - x1) * 0.45);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.bezierCurveTo(x1 + dx, y1, x2 - dx, y2, x2, y2);
  ctx.stroke();
  ctx.restore();
}

function bezierPoint(x1, y1, x2, y2, p) {
  const dx = Math.max(80, Math.abs(x2 - x1) * 0.45);
  const cx1 = x1 + dx;
  const cy1 = y1;
  const cx2 = x2 - dx;
  const cy2 = y2;
  const inv = 1 - p;
  return {
    x: inv * inv * inv * x1 + 3 * inv * inv * p * cx1 + 3 * inv * p * p * cx2 + p * p * p * x2,
    y: inv * inv * inv * y1 + 3 * inv * inv * p * cy1 + 3 * inv * p * p * cy2 + p * p * p * y2,
  };
}

function packet(x1, y1, x2, y2, progress, color, size) {
  const p = clamp(progress, 0, 1);
  const pos = bezierPoint(x1, y1, x2, y2, p);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.shadowColor = color;
  ctx.shadowBlur = 22;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, size || 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function cursor(x, y, a, scale) {
  ctx.save();
  ctx.globalAlpha *= a == null ? 1 : a;
  ctx.translate(x, y);
  ctx.scale(scale || 1, scale || 1);
  ctx.shadowColor = 'rgba(126,167,255,0.85)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 38);
  ctx.lineTo(10, 30);
  ctx.lineTo(18, 48);
  ctx.lineTo(29, 43);
  ctx.lineTo(20, 26);
  ctx.lineTo(35, 26);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(2,5,10,0.9)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function projectPoint(point, camera) {
  const yaw = camera.yaw || 0;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const x0 = point.x - (camera.x || 0);
  const y0 = point.y - (camera.y || 0);
  const z0 = point.z - (camera.z || 0);
  const x = x0 * cos - z0 * sin;
  const z = x0 * sin + z0 * cos + 760;
  const scale = 760 / Math.max(220, z);
  return {
    x: W / 2 + x * scale,
    y: 572 + y0 * scale,
    scale,
    depth: z,
  };
}

function worldNode(point, title, meta, color, camera, a, opt) {
  const p = projectPoint(point, camera);
  const o = opt || {};
  const w = (o.w || 280) * p.scale;
  const h = (o.h || 145) * p.scale;
  const x = p.x - w / 2;
  const y = p.y - h / 2;
  ctx.save();
  ctx.globalAlpha *= a == null ? 1 : a;
  ctx.shadowColor = color;
  ctx.shadowBlur = 24 * p.scale;
  fillRound(x, y, w, h, 18 * p.scale, 'rgba(9,14,22,0.9)');
  ctx.shadowBlur = 0;
  strokeRound(x, y, w, h, 18 * p.scale, 'rgba(255,255,255,0.17)', 1.2);
  fillRound(x + 20 * p.scale, y + 18 * p.scale, 52 * p.scale, 6 * p.scale, 3 * p.scale, color);
  text(title, x + 22 * p.scale, y + 74 * p.scale, { size: 28 * p.scale, weight: 880 });
  text(meta, x + 22 * p.scale, y + 112 * p.scale, { size: 19 * p.scale, weight: 650, color: 'rgba(248,250,252,0.62)' });
  ctx.restore();
  return { x: p.x, y: p.y, scale: p.scale, w, h };
}

function worldConnector(aNode, bNode, color, alpha, t, offset) {
  connector(aNode.x + aNode.w / 2 - 10, aNode.y, bNode.x - bNode.w / 2 + 10, bNode.y, color, alpha, 4 * Math.min(1.2, aNode.scale + bNode.scale));
  packet(aNode.x + aNode.w / 2 - 10, aNode.y, bNode.x - bNode.w / 2 + 10, bNode.y, (t * 0.5 + offset) % 1, color, 7 * Math.min(1.2, aNode.scale + bNode.scale));
}

function caption(t) {
  const item = CAPTIONS.find((line) => t >= line.start && t <= line.end);
  if (!item) return;
  const a = smooth(item.start, item.start + 0.35, t) * (1 - smooth(item.end - 0.35, item.end, t));
  const rows = wrap(item.text, 1320, 32).slice(0, 2);
  const boxW = 1460;
  const boxH = 58 + (rows.length - 1) * 40;
  const x = (W - boxW) / 2;
  const y = H - 150 - (rows.length - 1) * 20;
  ctx.save();
  ctx.globalAlpha = a;
  fillRound(x, y, boxW, boxH, 23, 'rgba(2,6,12,0.72)');
  strokeRound(x, y, boxW, boxH, 23, 'rgba(255,255,255,0.17)', 1.1);
  rows.forEach((row, i) => text(row, W / 2, y + 39 + i * 40, {
    size: 32,
    weight: 740,
    align: 'center',
    color: 'rgba(248,250,252,0.95)',
  }));
  ctx.restore();
}

function progress(t) {
  const p = clamp(t / DURATION, 0, 1);
  fillRound(120, H - 54, W - 240, 4, 2, 'rgba(255,255,255,0.11)');
  const g = ctx.createLinearGradient(120, 0, W - 120, 0);
  g.addColorStop(0, '#60d6a5');
  g.addColorStop(0.54, '#7ea7ff');
  g.addColorStop(1, '#f0b84f');
  fillRound(120, H - 54, (W - 240) * p, 4, 2, g);
}

function sceneAlpha(p, first, last) {
  const input = first ? 1 : smooth(0, 0.13, p);
  const output = last ? 1 : 1 - smooth(0.88, 1, p);
  return input * output;
}

function opening(p, t) {
  const q = easeOut(p);
  const camera = { x: lerp(-160, 90, q), y: lerp(40, -10, q), z: lerp(-380, -120, q), yaw: lerp(-0.18, 0.08, q) };
  const prompt = worldNode({ x: -520, y: -170, z: 360 }, 'Prompt', '创作 brief', '#f0b84f', camera, smooth(0.08, 0.25, p), { w: 300 });
  const image = worldNode({ x: -440, y: 70, z: 240 }, '参考图', 'image asset', '#60d6a5', camera, smooth(0.15, 0.32, p), { w: 280 });
  const model = worldNode({ x: 40, y: -30, z: 170 }, '模型调用', 'provider / model', '#7ea7ff', camera, smooth(0.24, 0.42, p), { w: 350, h: 168 });
  const result = worldNode({ x: 560, y: -95, z: 260 }, '结果', 'new asset', '#f0b84f', camera, smooth(0.34, 0.52, p), { w: 280 });
  const context = worldNode({ x: 520, y: 150, z: 430 }, '知识上下文', 'project memory', '#60d6a5', camera, smooth(0.42, 0.62, p), { w: 340 });
  worldConnector(prompt, model, 'rgba(240,184,79,0.88)', smooth(0.28, 0.5, p), t, 0.04);
  worldConnector(image, model, 'rgba(96,214,165,0.85)', smooth(0.35, 0.58, p), t, 0.28);
  worldConnector(model, result, 'rgba(126,167,255,0.88)', smooth(0.48, 0.72, p), t, 0.48);
  worldConnector(result, context, 'rgba(240,184,79,0.72)', smooth(0.58, 0.8, p), t, 0.7);

  text('AI 节点画布', 120, lerp(518, 310, q), { size: 104, weight: 930 });
  text('把创作过程，变成可以运行的空间', 126, lerp(596, 396, q), { size: 38, weight: 680, color: 'rgba(248,250,252,0.74)' });
  pill('Local project', 126, 476, '#60d6a5', smooth(0.5, 0.68, p));
  pill('Typed ports', 306, 476, '#7ea7ff', smooth(0.55, 0.73, p));
  pill('Reusable results', 466, 476, '#f0b84f', smooth(0.6, 0.78, p));
}

function projectScene(p, t) {
  const q = easeOut(p);
  tiltedScreen(images.project, lerp(980, 690, q), lerp(220, 110, q), 1070, 704, {
    radius: 34,
    zoom: 1.05 + p * 0.04,
    panX: -0.03,
    panY: 0.01,
    rotate: 0.018,
    tint: 'rgba(5,9,14,0.14)',
    border: 'rgba(96,214,165,0.30)',
  });
  text('01', 120, 142, { size: 24, weight: 900, color: '#60d6a5' });
  text('创建本地项目', 120, 226, { size: 76, weight: 930 });
  text('先建立边界，再开始创作。', 126, 292, { size: 34, weight: 680, color: 'rgba(248,250,252,0.74)' });
  const items = [
    ['画布状态', '节点、连线、视图位置'],
    ['图片资产', '参考图、生成图、本地索引'],
    ['运行历史', '参数、模型、生成记录'],
    ['知识库', '脚本资料、风格规则、上下文'],
  ];
  items.forEach((item, index) => {
    const y = 392 + index * 70;
    const a = smooth(0.12 + index * 0.08, 0.34 + index * 0.08, p);
    ctx.save();
    ctx.globalAlpha *= a;
    glassPanel(126, y, 540, 54, 16, 'rgba(255,255,255,0.066)', index % 2 ? 'rgba(126,167,255,0.26)' : 'rgba(96,214,165,0.26)');
    text(item[0], 154, y + 36, { size: 24, weight: 840 });
    text(item[1], 286, y + 36, { size: 21, weight: 640, color: 'rgba(248,250,252,0.62)' });
    ctx.restore();
  });
  const cx = lerp(1130, 1436, smooth(0.42, 0.78, p));
  const cy = lerp(602, 790, smooth(0.42, 0.78, p));
  cursor(cx, cy, smooth(0.28, 0.48, p), 1.06);
  pill('进入画布', 1324, 760, '#60d6a5', smooth(0.55, 0.82, p));
}

function buildScene(p, t) {
  screen(images.canvas, 72, 84, 1776, 866, {
    radius: 40,
    zoom: 1.04 + p * 0.14,
    panX: lerp(-0.08, 0.06, p),
    panY: lerp(-0.03, 0.03, p),
    tint: 'rgba(4,8,13,0.42)',
    border: 'rgba(126,167,255,0.33)',
  });
  text('02  制作流程', 132, 178, { size: 54, weight: 930 });
  text('Prompt、参考图、模型调用，在同一空间里搭起来。', 136, 238, { size: 29, weight: 660, color: 'rgba(248,250,252,0.74)' });
  const promptA = smooth(0.08, 0.24, p);
  const refA = smooth(0.22, 0.40, p);
  const modelA = smooth(0.38, 0.56, p);
  const edgeA = smooth(0.52, 0.78, p);
  drawNode2d(370, 426, 290, 150, 'Prompt 节点', '创作 brief', '#f0b84f', promptA);
  drawNode2d(366, 646, 290, 150, '参考图', 'image input', '#60d6a5', refA);
  drawNode2d(840, 532, 370, 178, '模型调用', 'provider / ratio / count', '#7ea7ff', modelA);
  drawNode2d(1370, 542, 300, 154, '生成结果', 'asset output', '#f0b84f', smooth(0.74, 0.92, p));
  connector(660, 501, 840, 606, 'rgba(240,184,79,0.86)', edgeA);
  connector(656, 721, 840, 642, 'rgba(96,214,165,0.82)', edgeA);
  connector(1210, 626, 1370, 618, 'rgba(126,167,255,0.86)', smooth(0.68, 0.92, p));
  packet(660, 501, 840, 606, (t * 0.72) % 1, '#f0b84f');
  packet(656, 721, 840, 642, (t * 0.72 + 0.45) % 1, '#60d6a5');
  packet(1210, 626, 1370, 618, (t * 0.72 + 0.22) % 1, '#7ea7ff');
  const pathP = smooth(0.05, 0.86, p);
  cursor(lerp(198, 1476, pathP), lerp(326, 706, pathP) + Math.sin(pathP * Math.PI * 4) * 52, 0.95, 0.92);
  timelineStrip(['写 Prompt', '拖参考图', '连模型', '生成结果'], 482, 838, p);
}

function drawNode2d(x, y, w, h, title, meta, color, a) {
  ctx.save();
  ctx.globalAlpha *= a == null ? 1 : a;
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  fillRound(x, y, w, h, 20, 'rgba(9,14,22,0.91)');
  ctx.shadowBlur = 0;
  strokeRound(x, y, w, h, 20, 'rgba(255,255,255,0.16)', 1.3);
  fillRound(x + 22, y + 20, 56, 7, 4, color);
  text(title, x + 24, y + 78, { size: 28, weight: 860 });
  text(meta, x + 24, y + 116, { size: 20, weight: 650, color: 'rgba(248,250,252,0.61)' });
  ctx.restore();
}

function timelineStrip(items, x, y, p) {
  items.forEach((item, index) => {
    const a = smooth(index * 0.16, index * 0.16 + 0.24, p);
    pill(String(index + 1).padStart(2, '0') + ' ' + item, x + index * 220, y, index % 2 ? '#7ea7ff' : '#60d6a5', a);
  });
}

function portsScene(p, t) {
  const camera = { x: lerp(-120, 140, easeInOut(p)), y: -20, z: lerp(-260, -80, p), yaw: lerp(0.16, -0.12, p) };
  text('03', 122, 148, { size: 24, weight: 900, color: '#7ea7ff' });
  text('复杂流程，也保持清楚', 122, 224, { size: 74, weight: 930 });
  text('端口类型、图结构检查、运行计划，让创作不是黑箱。', 128, 292, { size: 32, weight: 660, color: 'rgba(248,250,252,0.74)' });
  const api = worldNode({ x: -640, y: -70, z: 330 }, 'API 节点', 'providers', '#60d6a5', camera, smooth(0.05, 0.25, p), { w: 250 });
  const prompt = worldNode({ x: -250, y: -190, z: 210 }, 'Prompt', 'text port', '#f0b84f', camera, smooth(0.14, 0.34, p), { w: 265 });
  const ref = worldNode({ x: -260, y: 72, z: 270 }, '图片节点', 'image port', '#60d6a5', camera, smooth(0.22, 0.42, p), { w: 270 });
  const model = worldNode({ x: 210, y: -40, z: 175 }, '模型调用', 'checked input', '#7ea7ff', camera, smooth(0.32, 0.54, p), { w: 350, h: 166 });
  const result = worldNode({ x: 670, y: -70, z: 280 }, '结果节点', 'asset output', '#f0b84f', camera, smooth(0.48, 0.68, p), { w: 280 });
  worldConnector(api, model, 'rgba(96,214,165,0.58)', smooth(0.44, 0.62, p), t, 0.2);
  worldConnector(prompt, model, 'rgba(240,184,79,0.88)', smooth(0.48, 0.68, p), t, 0.36);
  worldConnector(ref, model, 'rgba(96,214,165,0.84)', smooth(0.54, 0.74, p), t, 0.56);
  worldConnector(model, result, 'rgba(126,167,255,0.88)', smooth(0.64, 0.86, p), t, 0.76);
  glassPanel(1260, 680, 438, 178, 28, 'rgba(9,14,22,0.82)', 'rgba(126,167,255,0.32)');
  text('Graph compiler', 1300, 736, { size: 29, weight: 860 });
  text('检查端口类型、依赖顺序和循环引用', 1300, 778, { size: 22, weight: 650, color: 'rgba(248,250,252,0.62)' });
  const ok = smooth(0.66, 0.88, p);
  fillRound(1300, 808, 178, 38, 19, 'rgba(96,214,165,0.12)');
  strokeRound(1300, 808, 178, 38, 19, 'rgba(96,214,165,0.45)', 1.2);
  text('Validated', 1324, 835, { size: 22, weight: 850, color: '#60d6a5', alpha: ok });
}

function runScene(p, t) {
  screen(images.detail, 88, 94, 1744, 842, {
    radius: 38,
    zoom: 1.05 + p * 0.13,
    panX: lerp(-0.04, 0.07, p),
    panY: lerp(-0.02, 0.04, p),
    tint: 'rgba(4,8,13,0.36)',
    border: 'rgba(96,214,165,0.32)',
  });
  text('04  配置，然后运行', 148, 192, { size: 55, weight: 930 });
  text('服务、模型、比例、尺寸、数量，在节点里完成。', 152, 254, { size: 30, weight: 660, color: 'rgba(248,250,252,0.75)' });
  const bar = smooth(0.12, 0.76, p);
  glassPanel(1194, 726, 482, 144, 30, 'rgba(9,14,22,0.86)', 'rgba(126,167,255,0.38)');
  text('Canvas runner', 1230, 782, { size: 28, weight: 860 });
  fillRound(1230, 816, 350, 12, 6, 'rgba(255,255,255,0.13)');
  const g = ctx.createLinearGradient(1230, 0, 1580, 0);
  g.addColorStop(0, '#60d6a5');
  g.addColorStop(1, '#7ea7ff');
  fillRound(1230, 816, 350 * bar, 12, 6, g);
  text(Math.round(bar * 100) + '%', 1602, 831, { size: 24, weight: 850, color: '#f0b84f' });
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = smooth(0.38, 0.86, p) * 0.68;
  for (let i = 0; i < 20; i += 1) {
    const angle = i / 20 * Math.PI * 2 + p * 2.8;
    const r = 42 + i * 8 + p * 70;
    ctx.strokeStyle = i % 2 ? '#7ea7ff' : '#60d6a5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(1012, 524, r, angle, angle + 0.34);
    ctx.stroke();
  }
  ctx.restore();
  const flash = smooth(0.72, 0.83, p) * (1 - smooth(0.91, 1, p));
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = flash * 0.22;
  ctx.fillStyle = '#7ea7ff';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function loopScene(p, t) {
  text('05', 122, 146, { size: 24, weight: 900, color: '#f0b84f' });
  text('结果继续成为素材', 122, 222, { size: 74, weight: 930 });
  text('生成不是终点，而是下一轮创作的起点。', 128, 288, { size: 32, weight: 660, color: 'rgba(248,250,252,0.74)' });
  screen(images.canvas, 756, 96, 1010, 610, {
    radius: 34,
    zoom: 1.18 + p * 0.08,
    panX: lerp(0.04, -0.05, p),
    panY: 0.02,
    tint: 'rgba(4,8,13,0.48)',
    border: 'rgba(240,184,79,0.28)',
  });
  const nodes = [
    [188, 496, '结果图片', 'generation history', '#f0b84f'],
    [540, 610, '参考图', 'next round input', '#60d6a5'],
    [900, 756, '模型调用', 'rerun / remix', '#7ea7ff'],
    [1304, 620, '新结果', 'version 02', '#f0b84f'],
  ];
  nodes.forEach((n, index) => drawNode2d(n[0], n[1], index === 2 ? 320 : 278, 142, n[2], n[3], n[4], smooth(index * 0.12, index * 0.12 + 0.28, p)));
  connector(466, 566, 540, 682, 'rgba(240,184,79,0.84)', smooth(0.28, 0.48, p));
  connector(818, 682, 900, 828, 'rgba(96,214,165,0.82)', smooth(0.42, 0.62, p));
  connector(1220, 828, 1304, 692, 'rgba(126,167,255,0.86)', smooth(0.56, 0.78, p));
  packet(466, 566, 540, 682, (t * 0.66) % 1, '#f0b84f');
  packet(818, 682, 900, 828, (t * 0.66 + 0.32) % 1, '#60d6a5');
  packet(1220, 828, 1304, 692, (t * 0.66 + 0.58) % 1, '#7ea7ff');
  pill('history', 122, 372, '#f0b84f', smooth(0.26, 0.46, p));
  pill('asset reuse', 262, 372, '#60d6a5', smooth(0.34, 0.54, p));
  pill('iteration', 434, 372, '#7ea7ff', smooth(0.42, 0.62, p));
}

function contextScene(p, t) {
  screen(images.detail, 146, 104, 1628, 842, {
    radius: 38,
    zoom: 1.13,
    panX: lerp(0.05, -0.08, p),
    panY: 0.01,
    tint: 'rgba(4,8,13,0.50)',
    border: 'rgba(240,184,79,0.28)',
  });
  text('06  知识库 + AI 助手', 126, 184, { size: 61, weight: 930 });
  text('让画布拥有长期记忆，也能继续对话。', 132, 250, { size: 31, weight: 660, color: 'rgba(248,250,252,0.74)' });
  const items = [
    ['项目知识', '品牌语气、分镜规则、素材说明'],
    ['选中节点', 'Prompt、参考图、运行状态'],
    ['助手上下文', '继续追问、改写、沉淀结果'],
  ];
  items.forEach((it, i) => {
    const y = 486 + i * 96;
    const a = smooth(0.12 + i * 0.12, 0.36 + i * 0.12, p);
    ctx.save();
    ctx.globalAlpha *= a;
    glassPanel(126, y, 622, 68, 18, 'rgba(255,255,255,0.07)', i === 1 ? 'rgba(126,167,255,0.35)' : 'rgba(96,214,165,0.28)');
    text(it[0], 154, y + 43, { size: 25, weight: 850 });
    text(it[1], 302, y + 43, { size: 22, weight: 650, color: 'rgba(248,250,252,0.62)' });
    ctx.restore();
  });
  const a = smooth(0.42, 0.86, p);
  for (let i = 0; i < 7; i += 1) {
    const color = i % 2 ? 'rgba(126,167,255,0.48)' : 'rgba(96,214,165,0.42)';
    connector(760, 526 + i * 26, 1210, 436 + i * 42, color, a, 2.6);
    packet(760, 526 + i * 26, 1210, 436 + i * 42, (t * 0.42 + i * 0.13) % 1, i % 2 ? '#7ea7ff' : '#60d6a5', 5);
  }
  glassPanel(1210, 394, 390, 254, 30, 'rgba(9,14,22,0.83)', 'rgba(240,184,79,0.34)');
  text('Assistant', 1248, 456, { size: 32, weight: 880 });
  text('整理分镜', 1248, 514, { size: 24, weight: 740, color: '#60d6a5' });
  text('优化提示词', 1248, 564, { size: 24, weight: 740, color: '#7ea7ff' });
  text('沉淀风格规则', 1248, 614, { size: 24, weight: 740, color: '#f0b84f' });
}

function closeScene(p, t) {
  const q = easeOut(p);
  tiltedScreen(images.canvas, 72, 72, 1776, 906, {
    radius: 42,
    zoom: 1.14 + p * 0.08,
    panX: -0.02 + p * 0.04,
    panY: 0.02,
    rotate: lerp(-0.012, 0.006, p),
    tint: 'rgba(4,7,12,0.76)',
    border: 'rgba(255,255,255,0.13)',
  });
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const r = 260 + Math.sin(t * 0.9) * 16;
  const grad = ctx.createRadialGradient(W / 2, 440, 40, W / 2, 440, r);
  grad.addColorStop(0, 'rgba(126,167,255,0.23)');
  grad.addColorStop(0.54, 'rgba(96,214,165,0.08)');
  grad.addColorStop(1, 'rgba(240,184,79,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  text('AI 节点画布', W / 2, lerp(500, 430, q), { size: 106, weight: 930, align: 'center' });
  text('让创作流程真正可视、可运行、可复用', W / 2, lerp(580, 514, q), { size: 38, weight: 760, align: 'center', color: 'rgba(248,250,252,0.76)' });
  const a = smooth(0.24, 0.54, p);
  pill('自由画布', 638, 624, '#60d6a5', a);
  pill('节点编排', 788, 624, '#7ea7ff', a);
  pill('项目上下文', 940, 624, '#f0b84f', a);
  text('从想法到资产，全部留在同一张画布上', W / 2, 744, { size: 31, weight: 650, align: 'center', color: 'rgba(248,250,252,0.64)', alpha: smooth(0.45, 0.78, p) });
}

const DRAWERS = {
  opening,
  project: projectScene,
  build: buildScene,
  ports: portsScene,
  run: runScene,
  loop: loopScene,
  context: contextScene,
  close: closeScene,
};

function glitch(t, amount) {
  if (amount <= 0.001) return;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 12; i += 1) {
    ctx.globalAlpha = amount * (0.035 + i % 3 * 0.02);
    ctx.fillStyle = i % 2 ? '#7ea7ff' : '#60d6a5';
    ctx.fillRect(Math.sin(t * 18 + i) * 90 * amount, (i * 101 + t * 620) % H, W, 2 + i % 4 * 4);
  }
  ctx.restore();
}

window.__draw = function(frame, t) {
  background(t);
  VISUAL_SCENES.forEach((scene, index) => {
    const draw = DRAWERS[scene.visual];
    if (!draw || t < scene.start || t > scene.end) return;
    const p = clamp((t - scene.start) / Math.max(0.0001, scene.end - scene.start), 0, 1);
    ctx.save();
    ctx.globalAlpha = sceneAlpha(p, index === 0, index === VISUAL_SCENES.length - 1);
    draw(p, t);
    ctx.restore();
  });
  let g = 0;
  VISUAL_SCENES.forEach((scene) => {
    g = Math.max(g, smooth(scene.start, scene.start + 0.18, t) * (1 - smooth(scene.start + 0.42, scene.start + 0.7, t)));
  });
  glitch(t, g * 0.8);
  caption(t);
  progress(t);
};
</script>
</body>
</html>`;
}

async function createStage(timelineConfig) {
  await fs.writeFile(STAGE_PATH, stageHtml(timelineConfig), 'utf8');
}

async function renderFrames(cdp, durationSeconds) {
  const totalFrames = Math.round(FPS * durationSeconds);
  await fs.rm(FRAMES_DIR, { recursive: true, force: true });
  await fs.mkdir(FRAMES_DIR, { recursive: true });
  await navigate(cdp, pathToFileURL(STAGE_PATH).href);
  await evaluate(cdp, 'window.__ready', true);
  for (let frame = 0; frame < totalFrames; frame += 1) {
    const t = frame / FPS;
    await evaluate(cdp, 'window.__draw(' + frame + ',' + t + '); true');
    await screenshot(cdp, path.join(FRAMES_DIR, `frame-${String(frame + 1).padStart(5, '0')}.jpg`));
    if (frame % 120 === 0) {
      console.log(`Rendered frame ${frame + 1}/${totalFrames}`);
    }
  }
  return totalFrames;
}

async function encodeVideo(durationSeconds) {
  await runCommand('ffmpeg', [
    '-y',
    '-hide_banner',
    '-loglevel',
    'warning',
    '-framerate',
    String(FPS),
    '-i',
    path.join(FRAMES_DIR, 'frame-%05d.jpg'),
    '-i',
    NARRATION_AUDIO_PATH,
    '-f',
    'lavfi',
    '-t',
    String(durationSeconds),
    '-i',
    'sine=frequency=55:sample_rate=48000',
    '-f',
    'lavfi',
    '-t',
    String(durationSeconds),
    '-i',
    'sine=frequency=110:sample_rate=48000',
    '-f',
    'lavfi',
    '-t',
    String(durationSeconds),
    '-i',
    'sine=frequency=220:sample_rate=48000',
    '-f',
    'lavfi',
    '-t',
    String(durationSeconds),
    '-i',
    'anoisesrc=color=pink:sample_rate=48000:amplitude=0.05',
    '-filter_complex',
    `[1:a]aresample=48000,volume=1.12,highpass=f=86,lowpass=f=11800,adelay=0:all=1[narr];` +
      `[2:a]volume=0.008,afade=t=in:st=0:d=2.0,afade=t=out:st=${Math.max(0, durationSeconds - 3)}:d=3[m1];` +
      `[3:a]volume=0.006,afade=t=in:st=0:d=2.0,afade=t=out:st=${Math.max(0, durationSeconds - 3)}:d=3[m2];` +
      `[4:a]volume=0.0035,afade=t=in:st=0:d=2.0,afade=t=out:st=${Math.max(0, durationSeconds - 3)}:d=3[m3];` +
      `[5:a]highpass=f=1600,lowpass=f=5200,volume=0.010,afade=t=in:st=0:d=1.4,afade=t=out:st=${Math.max(0, durationSeconds - 2.5)}:d=2.5[air];` +
      `[m1][m2][m3][air]amix=inputs=4:duration=first,alimiter=limit=0.42[music];` +
      `[narr][music]amix=inputs=2:duration=longest,alimiter=limit=0.95,aresample=48000[a]`,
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
    '176k',
    '-ar',
    '48000',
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
    `fps=12/${durationSeconds},scale=384:-1,tile=4x3`,
    '-update',
    '1',
    '-frames:v',
    '1',
    CONTACT_SHEET,
  ]);
}

async function assertInputs() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  for (const file of [PROJECT_SCREENSHOT, CANVAS_SCREENSHOT, DETAIL_SCREENSHOT]) {
    try {
      await fs.access(file);
    } catch {
      throw new Error(`Missing screenshot: ${file}. Run scripts/create-promo-video.mjs once to capture app screenshots.`);
    }
  }
}

async function main() {
  await assertInputs();
  console.log('Synthesizing scene-by-scene emotional Chinese narration...');
  const timelineConfig = await buildVoiceTrack();
  console.log(`Voice-aligned duration: ${timelineConfig.durationSeconds}s`);
  console.log('Creating cinematic motion stage...');
  await createStage(timelineConfig);
  const session = await launchChrome();
  try {
    console.log('Rendering 3D-style canvas frames...');
    await renderFrames(session.cdp, timelineConfig.durationSeconds);
  } finally {
    await shutdownChrome(session);
  }
  console.log('Encoding narrated MP4...');
  await encodeVideo(timelineConfig.durationSeconds);
  await fs.rm(FRAMES_DIR, { recursive: true, force: true });
  console.log(`Video: ${OUTPUT_VIDEO}`);
  console.log(`Contact sheet: ${CONTACT_SHEET}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
