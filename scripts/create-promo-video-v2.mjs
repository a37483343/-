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
const FRAMES_DIR = path.join(OUT_DIR, 'frames-v2');
const STAGE_PATH = path.join(OUT_DIR, 'stage-v2.html');
const PROJECT_SCREENSHOT = path.join(OUT_DIR, 'project-workspace.png');
const CANVAS_SCREENSHOT = path.join(OUT_DIR, 'canvas-overview.png');
const DETAIL_SCREENSHOT = path.join(OUT_DIR, 'canvas-context.png');
const NARRATION_TEXT_PATH = path.join(OUT_DIR, 'narration-zh-v3.txt');
const NARRATION_WAV_PATH = path.join(OUT_DIR, 'narration-zh-v3.mp3');
const OUTPUT_VIDEO = path.join(OUT_DIR, 'ai-canvas-promo-v3.mp4');
const CONTACT_SHEET = path.join(OUT_DIR, 'ai-canvas-promo-v3-contact.jpg');

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 24;
const DURATION_SECONDS = 60;
const TOTAL_FRAMES = FPS * DURATION_SECONDS;

const NARRATION_LINES = [
  { start: 0.5, end: 6.2, text: '把灵感放到画布上。Prompt、参考图、模型调用和结果，从一开始就有清晰位置。' },
  { start: 6.6, end: 13.8, text: '创建项目后，画布、图片资产、运行历史和知识库都会本地保存。每个项目都是独立工作室。' },
  { start: 14.2, end: 22.8, text: '开始制作：先放 Prompt，拖入参考图，再连接模型节点。每一条线，都是明确的数据流。' },
  { start: 23.2, end: 32.0, text: '文本走文本端口，图片走图片端口。复杂流程也能被检查、被追踪、被复用。' },
  { start: 32.4, end: 41.6, text: '选中模型节点，配置服务、模型、比例和数量，然后运行。结果会自动写回下游节点。' },
  { start: 42.0, end: 51.4, text: '生成结果会成为新的图片节点、历史记录，也可以作为下一轮生成的参考图。' },
  { start: 51.8, end: 58.8, text: '知识库和 AI 助手读取项目上下文，整理脚本、优化提示词，把创作继续推进。' },
];

const NARRATION_TEXT = NARRATION_LINES.map((line) => line.text).join('\n');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: ROOT, windowsHide: true, ...options });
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

async function synthesizeNarration() {
  await fs.writeFile(NARRATION_TEXT_PATH, NARRATION_TEXT, 'utf8');
  const tts = new EdgeTTS({
    voice: 'zh-CN-XiaoxiaoNeural',
    lang: 'zh-CN',
    outputFormat: 'audio-24khz-96kbitrate-mono-mp3',
    rate: '+42%',
    pitch: '+2%',
    timeout: 20000,
  });
  await tts.ttsPromise(NARRATION_TEXT, NARRATION_WAV_PATH);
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
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // Try next path.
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
      // Chrome may still be starting.
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function launchChrome() {
  const port = 9400 + Math.floor(Math.random() * 250);
  const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-promo-v2-chrome-'));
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
    quality: 93,
    fromSurface: true,
    captureBeyondViewport: false,
  });
  await fs.writeFile(outputPath, result.data, 'base64');
}

function stageHtml() {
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
html, body { margin: 0; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background: #050912; }
canvas { display: block; width: ${WIDTH}px; height: ${HEIGHT}px; }
</style>
</head>
<body>
<canvas id="stage" width="${WIDTH}" height="${HEIGHT}"></canvas>
<script>
const W = ${WIDTH};
const H = ${HEIGHT};
const DURATION = ${DURATION_SECONDS};
const ASSETS = ${JSON.stringify(assets)};
const CAPTIONS = ${JSON.stringify(NARRATION_LINES)};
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
function smooth(a, b, v) { const x = clamp((v - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
function easeOut(p) { return 1 - Math.pow(1 - clamp(p, 0, 1), 3); }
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
  ctx.font = (o.weight || 800) + ' ' + (o.size || 44) + 'px ' + FONT;
  ctx.fillText(value, x, y);
  ctx.restore();
}

function lines(values, x, y, opt) {
  const o = opt || {};
  values.forEach((line, i) => text(line, x, y + i * (o.lineHeight || 48), o));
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
  g.addColorStop(0, '#050912');
  g.addColorStop(0.35, '#061722');
  g.addColorStop(0.72, '#10101a');
  g.addColorStop(1, '#151205');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = 'rgba(110,160,255,0.075)';
  ctx.lineWidth = 1;
  const offset = (t * 52) % 58;
  for (let x = -120 - offset; x < W + 180; x += 58) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 260, H);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(98,201,160,0.055)';
  for (let y = -90 + offset; y < H + 120; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y - 180);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 84; i += 1) {
    const x = (i * 331 + t * (36 + i % 9 * 8)) % (W + 160) - 80;
    const y = (i * 147 + Math.sin(t * 0.9 + i) * 72) % H;
    ctx.globalAlpha = 0.05 + (i % 6) * 0.014;
    ctx.fillStyle = i % 3 === 0 ? '#62c9a0' : i % 3 === 1 ? '#6ea0ff' : '#d6a948';
    ctx.beginPath();
    ctx.arc(x, y, 1.2 + (i % 5) * 0.7, 0, Math.PI * 2);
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

function screen(img, x, y, w, h, opt) {
  const o = opt || {};
  ctx.save();
  ctx.shadowColor = o.shadow || 'rgba(0,0,0,0.52)';
  ctx.shadowBlur = o.blur || 58;
  ctx.shadowOffsetY = o.offsetY || 30;
  fillRound(x, y, w, h, o.radius || 34, 'rgba(255,255,255,0.06)');
  ctx.restore();
  ctx.save();
  rr(x, y, w, h, o.radius || 34);
  ctx.clip();
  cover(img, x, y, w, h, o.zoom || 1, o.panX || 0, o.panY || 0);
  if (o.tint) {
    ctx.fillStyle = o.tint;
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
  strokeRound(x, y, w, h, o.radius || 34, o.border || 'rgba(255,255,255,0.18)', 1.4);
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
  const w = ctx.measureText(value).width + 36;
  fillRound(x, y, w, 44, 22, 'rgba(255,255,255,0.075)');
  strokeRound(x, y, w, 44, 22, color, 1.2);
  text(value, x + 18, y + 29, { size: 22, weight: 760, color });
  ctx.restore();
}

function node(x, y, w, h, title, meta, color, a) {
  ctx.save();
  ctx.globalAlpha *= a == null ? 1 : a;
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  fillRound(x, y, w, h, 20, 'rgba(9,14,22,0.9)');
  ctx.shadowBlur = 0;
  strokeRound(x, y, w, h, 20, 'rgba(255,255,255,0.16)', 1.3);
  fillRound(x + 20, y + 18, 50, 6, 3, color);
  text(title, x + 22, y + 74, { size: 28, weight: 860 });
  text(meta, x + 22, y + 112, { size: 19, weight: 650, color: 'rgba(248,250,252,0.58)' });
  ctx.restore();
}

function connector(x1, y1, x2, y2, color, a) {
  ctx.save();
  ctx.globalAlpha *= a == null ? 1 : a;
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  const dx = Math.max(86, Math.abs(x2 - x1) * 0.46);
  ctx.beginPath();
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

function packet(x1, y1, x2, y2, progress, color) {
  const p = clamp(progress, 0, 1);
  const dx = Math.max(86, Math.abs(x2 - x1) * 0.46);
  const cx1 = x1 + dx, cy1 = y1, cx2 = x2 - dx, cy2 = y2;
  const inv = 1 - p;
  const x = inv * inv * inv * x1 + 3 * inv * inv * p * cx1 + 3 * inv * p * p * cx2 + p * p * p * x2;
  const y = inv * inv * inv * y1 + 3 * inv * inv * p * cy1 + 3 * inv * p * p * cy2 + p * p * p * y2;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.shadowColor = color;
  ctx.shadowBlur = 22;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function cursor(x, y, a) {
  ctx.save();
  ctx.globalAlpha *= a == null ? 1 : a;
  ctx.translate(x, y);
  ctx.shadowColor = 'rgba(110,160,255,0.75)';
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
  ctx.strokeStyle = 'rgba(5,9,18,0.9)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function callout(value, x, y, color, a) {
  ctx.save();
  ctx.globalAlpha *= a == null ? 1 : a;
  ctx.font = '850 23px ' + FONT;
  const w = ctx.measureText(value).width + 42;
  fillRound(x, y, w, 52, 18, 'rgba(7,11,18,0.82)');
  strokeRound(x, y, w, 52, 18, color, 1.2);
  text(value, x + 21, y + 34, { size: 23, weight: 850, color });
  ctx.restore();
}

function glitch(t, a) {
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 14; i += 1) {
    ctx.globalAlpha = a * (0.04 + i % 3 * 0.028);
    ctx.fillStyle = i % 2 ? '#6ea0ff' : '#62c9a0';
    ctx.fillRect(Math.sin(t * 15 + i) * 90 * a, (i * 109 + t * 580) % H, W, 2 + i % 5 * 5);
  }
  ctx.restore();
}

function caption(t) {
  const item = CAPTIONS.find((line) => t >= line.start && t <= line.end);
  if (!item) return;
  const a = smooth(item.start, item.start + 0.42, t) * (1 - smooth(item.end - 0.42, item.end, t));
  const rows = wrap(item.text, 1260, 34).slice(0, 2);
  const boxW = 1420;
  const boxH = 58 + (rows.length - 1) * 42;
  const x = (W - boxW) / 2;
  const y = H - 156 - (rows.length - 1) * 20;
  ctx.save();
  ctx.globalAlpha = a;
  fillRound(x, y, boxW, boxH, 24, 'rgba(2,6,12,0.74)');
  strokeRound(x, y, boxW, boxH, 24, 'rgba(255,255,255,0.18)', 1.1);
  rows.forEach((row, i) => text(row, W / 2, y + 39 + i * 42, {
    size: 34,
    weight: 760,
    align: 'center',
    color: 'rgba(248,250,252,0.94)',
  }));
  ctx.restore();
}

function progress(t) {
  const p = clamp(t / DURATION, 0, 1);
  fillRound(120, H - 58, W - 240, 4, 2, 'rgba(255,255,255,0.12)');
  const g = ctx.createLinearGradient(120, 0, W - 120, 0);
  g.addColorStop(0, '#62c9a0');
  g.addColorStop(0.55, '#6ea0ff');
  g.addColorStop(1, '#d6a948');
  fillRound(120, H - 58, (W - 240) * p, 4, 2, g);
}

function hero(p, t) {
  const a = easeOut(p);
  tiltedScreen(images.canvas, 796, 60, 1040, 690, {
    radius: 36, zoom: 1.18 + p * 0.05, panX: -0.08 + p * 0.08, panY: -0.04,
    rotate: -0.035, tint: 'rgba(3,8,14,0.48)', border: 'rgba(110,160,255,0.22)'
  });
  const y = lerp(690, 462, a);
  text('AI 节点画布', 118, y, { size: 104, weight: 930 });
  lines(['从想法，到模型调用，再到结果沉淀', '所有创作路径，都在一张画布上发生'], 124, y + 88, {
    size: 36, weight: 660, color: 'rgba(248,250,252,0.74)', lineHeight: 52
  });
  pill('本地项目', 126, y + 220, '#62c9a0', a);
  pill('自由编排', 272, y + 220, '#6ea0ff', a);
  pill('可运行节点', 418, y + 220, '#d6a948', a);
  const bx = 900 + Math.sin(p * Math.PI) * 30;
  const by = 278 + Math.sin(p * Math.PI * 2) * 8;
  connector(bx + 190, by + 102, bx + 460, by + 188, 'rgba(110,160,255,0.86)', a);
  connector(bx + 188, by + 298, bx + 460, by + 248, 'rgba(98,201,160,0.82)', a);
  connector(bx + 762, by + 220, bx + 1018, by + 210, 'rgba(214,169,72,0.84)', a);
  packet(bx + 190, by + 102, bx + 460, by + 188, (p * 3.2) % 1, '#6ea0ff');
  packet(bx + 188, by + 298, bx + 460, by + 248, (p * 3.2 + 0.45) % 1, '#62c9a0');
  packet(bx + 762, by + 220, bx + 1018, by + 210, (p * 3.2 + 0.2) % 1, '#d6a948');
  node(bx, by + 48, 220, 124, 'Prompt', 'text in', '#d6a948', a);
  node(bx, by + 244, 220, 124, '参考图', 'image in', '#62c9a0', a);
  node(bx + 460, by + 138, 340, 174, '模型调用', 'Text / Image provider', '#6ea0ff', a);
  node(bx + 1018, by + 138, 250, 142, '结果', 'asset output', '#f4b740', a);
}

function projects(p) {
  const a = easeOut(p);
  tiltedScreen(images.project, lerp(980, 716, a), lerp(230, 118, a), 1040, 700, {
    radius: 34, zoom: 1.06 + p * 0.04, panX: -0.03, panY: 0.02, rotate: 0.02,
    tint: 'rgba(7,10,16,0.16)', border: 'rgba(98,201,160,0.28)'
  });
  text('01', 110, 142, { size: 24, weight: 900, color: '#62c9a0' });
  text('本地项目工作台', 110, 224, { size: 72, weight: 930 });
  lines(['先建立项目边界', '素材、历史、知识上下文都独立沉淀'], 116, 306, {
    size: 34, weight: 660, color: 'rgba(248,250,252,0.75)', lineHeight: 50
  });
  pill('Project state', 118, 486, '#6ea0ff', smooth(0.1, 0.3, p));
  pill('IndexedDB assets', 296, 486, '#62c9a0', smooth(0.2, 0.4, p));
  pill('Knowledge base', 520, 486, '#d6a948', smooth(0.3, 0.5, p));
  callout('进入画布', 1320, 768, '#62c9a0', smooth(0.48, 0.72, p));
  cursor(lerp(1110, 1412, smooth(0.42, 0.74, p)), lerp(580, 790, smooth(0.42, 0.74, p)), smooth(0.28, 0.46, p));
}

function canvasScene(p) {
  screen(images.canvas, 74, 86, 1772, 860, {
    radius: 40, zoom: 1.03 + p * 0.18, panX: lerp(-0.08, 0.08, p), panY: lerp(-0.04, 0.05, p),
    tint: 'rgba(4,8,13,0.24)', border: 'rgba(110,160,255,0.34)'
  });
  text('02  自由编排创作流程', 132, 178, { size: 54, weight: 930 });
  lines(['缩放、拖拽、框选、连接', '把灵感整理成真正可运行的图'], 136, 244, {
    size: 31, weight: 660, color: 'rgba(248,250,252,0.76)', lineHeight: 46
  });
  connector(472, 560, 880, 558, 'rgba(214,169,72,' + (0.5 + pulse(p, 4.5) * 0.32) + ')', 1);
  connector(990, 558, 1320, 562, 'rgba(110,160,255,' + (0.5 + pulse(p, 4.5) * 0.32) + ')', 1);
  packet(472, 560, 880, 558, (p * 4) % 1, '#d6a948');
  packet(990, 558, 1320, 562, (p * 4 + 0.38) % 1, '#6ea0ff');
  callout('Prompt → Model → Result', 740, 838, '#6ea0ff', 1);
  cursor(lerp(1490, 1060, smooth(0.15, 0.72, p)), 646 + Math.sin(p * Math.PI * 4) * 40, 0.9);
}

function nodesScene(p) {
  text('03', 124, 146, { size: 24, weight: 900, color: '#d6a948' });
  text('节点即能力', 124, 222, { size: 76, weight: 930 });
  lines(['文本、图片、Agent、结果', '用端口连接成可检查的创作系统'], 130, 302, {
    size: 34, weight: 660, color: 'rgba(248,250,252,0.74)', lineHeight: 50
  });
  const cards = [
    [178, 552, 'API', 'Provider / Key', '#62c9a0'],
    [484, 416, 'Prompt', 'text out', '#d6a948'],
    [804, 548, '模型调用', 'image + text', '#6ea0ff'],
    [1168, 416, '结果', 'asset id', '#f4b740'],
    [1462, 596, 'Agent', 'context', '#62c9a0'],
  ];
  cards.forEach((c, i) => node(c[0], c[1], i === 2 ? 300 : 246, 148, c[2], c[3], c[4], smooth(i * 0.09, i * 0.09 + 0.32, p)));
  const edges = [
    [424, 626, 484, 490, '#62c9a0'],
    [730, 490, 804, 622, '#d6a948'],
    [1104, 622, 1168, 490, '#6ea0ff'],
    [1414, 490, 1462, 670, '#f4b740'],
  ];
  edges.forEach((e, i) => {
    const a = smooth(0.18 + i * 0.1, 0.38 + i * 0.1, p);
    connector(e[0], e[1], e[2], e[3], e[4], a);
    if (a > 0.2) packet(e[0], e[1], e[2], e[3], (p * 3.2 + i * 0.22) % 1, e[4]);
  });
  pill('typed ports', 124, 864, '#6ea0ff', smooth(0.6, 0.8, p));
  pill('snap / align / minimap', 288, 864, '#62c9a0', smooth(0.66, 0.86, p));
  pill('generation history', 564, 864, '#d6a948', smooth(0.72, 0.92, p));
}

function runScene(p) {
  screen(images.detail, 90, 96, 1740, 840, {
    radius: 38, zoom: 1.05 + p * 0.12, panX: lerp(-0.04, 0.06, p), panY: lerp(-0.02, 0.04, p),
    tint: 'rgba(4,8,13,0.34)', border: 'rgba(98,201,160,0.32)'
  });
  text('04  选择节点，一键运行', 150, 194, { size: 55, weight: 930 });
  lines(['配置 Provider、模型和参数', '生成结果自动写回下游节点'], 154, 262, {
    size: 31, weight: 660, color: 'rgba(248,250,252,0.76)', lineHeight: 46
  });
  const bar = smooth(0.08, 0.78, p);
  fillRound(1202, 734, 468, 136, 28, 'rgba(9,14,22,0.84)');
  strokeRound(1202, 734, 468, 136, 28, 'rgba(110,160,255,0.38)', 1.5);
  text('Canvas runner', 1234, 786, { size: 27, weight: 850 });
  fillRound(1234, 816, 344, 12, 6, 'rgba(255,255,255,0.12)');
  const g = ctx.createLinearGradient(1234, 0, 1578, 0);
  g.addColorStop(0, '#62c9a0');
  g.addColorStop(1, '#6ea0ff');
  fillRound(1234, 816, 344 * bar, 12, 6, g);
  text(Math.round(bar * 100) + '%', 1596, 831, { size: 24, weight: 850, color: '#d6a948' });
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = smooth(0.55, 0.86, p) * 0.7;
  for (let i = 0; i < 18; i += 1) {
    const angle = i / 18 * Math.PI * 2 + p * 1.4;
    const r = 60 + i * 6 + p * 90;
    ctx.strokeStyle = i % 2 ? '#6ea0ff' : '#62c9a0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(1046, 522, r, angle, angle + 0.32);
    ctx.stroke();
  }
  ctx.restore();
}

function knowledgeScene(p) {
  screen(images.detail, 146, 104, 1628, 842, {
    radius: 38, zoom: 1.14, panX: lerp(0.05, -0.08, p), panY: 0.01,
    tint: 'rgba(4,8,13,0.43)', border: 'rgba(214,169,72,0.28)'
  });
  text('05  知识库 + AI 助手', 126, 184, { size: 61, weight: 930 });
  lines(['让画布有长期记忆', '项目资料、选中节点和对话会汇入上下文'], 132, 260, {
    size: 31, weight: 660, color: 'rgba(248,250,252,0.74)', lineHeight: 46
  });
  const items = [
    ['项目知识', '品牌语气、分镜规则、素材说明'],
    ['选中节点', 'Prompt、参考图、运行状态'],
    ['助手上下文', '继续追问、改写、沉淀结果'],
  ];
  items.forEach((it, i) => {
    const y = 506 + i * 96;
    const a = smooth(0.15 + i * 0.12, 0.38 + i * 0.12, p);
    ctx.save();
    ctx.globalAlpha *= a;
    fillRound(126, y, 600, 68, 18, 'rgba(255,255,255,0.07)');
    strokeRound(126, y, 600, 68, 18, i === 1 ? 'rgba(110,160,255,0.35)' : 'rgba(98,201,160,0.28)', 1);
    text(it[0], 154, y + 43, { size: 25, weight: 850 });
    text(it[1], 302, y + 43, { size: 22, weight: 650, color: 'rgba(248,250,252,0.62)' });
    ctx.restore();
  });
  const a = smooth(0.42, 0.88, p);
  for (let i = 0; i < 6; i += 1) connector(730, 540 + i * 22, 1210, 450 + i * 38, i % 2 ? 'rgba(110,160,255,0.48)' : 'rgba(98,201,160,0.42)', a);
}

function closeScene(p) {
  screen(images.canvas, 70, 76, 1780, 898, {
    radius: 42, zoom: 1.18 + p * 0.08, panX: -0.02 + p * 0.04,
    tint: 'rgba(4,7,12,0.78)', border: 'rgba(255,255,255,0.12)'
  });
  text('AI 节点画布', W / 2, 438, { size: 104, weight: 930, align: 'center' });
  text('本地项目驱动的创作工作台', W / 2, 516, { size: 39, weight: 760, align: 'center', color: 'rgba(248,250,252,0.76)' });
  const a = smooth(0.18, 0.48, p);
  pill('自由画布', 636, 624, '#62c9a0', a);
  pill('节点编排', 788, 624, '#6ea0ff', a);
  pill('知识上下文', 940, 624, '#d6a948', a);
  text('从想法到可复用资产，全都沉淀在画布上', W / 2, 760, { size: 31, weight: 650, align: 'center', color: 'rgba(248,250,252,0.64)' });
}

const scenes = [
  [0, 7.0, hero],
  [6.2, 14.6, projects],
  [13.8, 23.6, canvasScene],
  [22.6, 32.4, nodesScene],
  [31.4, 42.4, runScene],
  [41.2, 52.0, knowledgeScene],
  [50.8, 60.0, closeScene],
];

function sceneAlpha(p, first, last) {
  const input = first ? 1 : smooth(0, 0.12, p);
  const output = last ? 1 : 1 - smooth(0.88, 1, p);
  return input * output;
}

window.__draw = function(frame, t) {
  background(t);
  scenes.forEach((item, index) => {
    const start = item[0], end = item[1], draw = item[2];
    if (t < start || t > end) return;
    const p = clamp((t - start) / (end - start), 0, 1);
    ctx.save();
    ctx.globalAlpha = sceneAlpha(p, index === 0, index === scenes.length - 1);
    draw(p, t);
    ctx.restore();
  });
  const g = Math.max(
    smooth(6.0, 6.2, t) * (1 - smooth(6.55, 6.8, t)),
    smooth(13.55, 13.75, t) * (1 - smooth(14.0, 14.25, t)),
    smooth(22.3, 22.5, t) * (1 - smooth(22.8, 23.0, t)),
    smooth(31.1, 31.3, t) * (1 - smooth(31.65, 31.9, t)),
    smooth(40.9, 41.1, t) * (1 - smooth(41.45, 41.75, t)),
    smooth(50.5, 50.7, t) * (1 - smooth(51.0, 51.25, t))
  );
  glitch(t, g);
  caption(t);
  progress(t);
};
</script>
</body>
</html>`;
}

async function createStage() {
  await fs.writeFile(STAGE_PATH, stageHtml(), 'utf8');
}

async function renderFrames(cdp) {
  await fs.rm(FRAMES_DIR, { recursive: true, force: true });
  await fs.mkdir(FRAMES_DIR, { recursive: true });
  await navigate(cdp, pathToFileURL(STAGE_PATH).href);
  await evaluate(cdp, 'window.__ready', true);
  for (let frame = 0; frame < TOTAL_FRAMES; frame += 1) {
    const t = frame / FPS;
    await evaluate(cdp, 'window.__draw(' + frame + ',' + t + '); true');
    await screenshot(cdp, path.join(FRAMES_DIR, `frame-${String(frame + 1).padStart(5, '0')}.jpg`));
    if (frame % 120 === 0) {
      console.log(`Rendered frame ${frame + 1}/${TOTAL_FRAMES}`);
    }
  }
}

async function encodeVideo() {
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
    NARRATION_WAV_PATH,
    '-f',
    'lavfi',
    '-t',
    String(DURATION_SECONDS),
    '-i',
    'sine=frequency=73.42:sample_rate=48000',
    '-f',
    'lavfi',
    '-t',
    String(DURATION_SECONDS),
    '-i',
    'sine=frequency=146.83:sample_rate=48000',
    '-f',
    'lavfi',
    '-t',
    String(DURATION_SECONDS),
    '-i',
    'sine=frequency=293.66:sample_rate=48000',
    '-filter_complex',
    '[1:a]aresample=48000,volume=1.1,highpass=f=85,lowpass=f=11000,adelay=240:all=1[narr];[2:a]volume=0.009[a1];[3:a]volume=0.006[a2];[4:a]volume=0.004[a3];[a1][a2][a3]amix=inputs=3:duration=first,afade=t=in:st=0:d=2,afade=t=out:st=57:d=3[music];[narr][music]amix=inputs=2:duration=longest,alimiter=limit=0.95,aresample=48000[a]',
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
    '160k',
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
    'fps=1/7,scale=480:-1,tile=4x2',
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
  console.log('Synthesizing Chinese narration...');
  await synthesizeNarration();
  console.log('Creating motion stage...');
  await createStage();
  const session = await launchChrome();
  try {
    console.log(`Rendering ${TOTAL_FRAMES} frames...`);
    await renderFrames(session.cdp);
  } finally {
    await shutdownChrome(session);
  }
  console.log('Encoding narrated MP4...');
  await encodeVideo();
  await fs.rm(FRAMES_DIR, { recursive: true, force: true });
  console.log(`Video: ${OUTPUT_VIDEO}`);
  console.log(`Contact sheet: ${CONTACT_SHEET}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
