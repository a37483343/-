import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { EdgeTTS } from 'node-edge-tts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const AUDIO_DIR = path.join(ROOT, 'audio');
const NARRATION_TEXT_PATH = path.join(AUDIO_DIR, 'narration-zh.txt');
const RAW_NARRATION_AUDIO_PATH = path.join(AUDIO_DIR, 'narration-zh-raw.mp3');
const NARRATION_AUDIO_PATH = path.join(AUDIO_DIR, 'narration-zh.mp3');
const NARRATION_META_PATH = path.join(AUDIO_DIR, 'narration-zh.meta.json');
const BED_PATH = path.join(AUDIO_DIR, 'bed.wav');

const DURATION_SECONDS = 42;
const SAMPLE_RATE = 48_000;

const NARRATION_TEXT = [
  '灵感刚来的时候，通常还不完整。',
  '可能只是一句话，一张图，一个模糊的方向。',
  '但它不该被打断。',
  '在牛肉丸AI画布里，你可以把它放上画布，连到提示词，连到模型，连到生成结果。',
  '每一次尝试，都留在同一个创作空间里。',
  '你可以回看、改写、分支，再继续生成。',
  '创作不是一条直线。',
  '它可以在画布上自由连接。',
  '牛肉丸AI画布，让灵感、提示词、模型和结果自由连接。',
].join('\n');

function runCommand(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: ROOT, windowsHide: true });
    let output = '';
    const collect = (chunk) => {
      output += chunk.toString();
      if (output.length > 8000) {
        output = output.slice(-8000);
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

function writeString(view, offset, value) {
  for (let index = 0; index < value.length; index += 1) {
    view.setUint8(offset + index, value.charCodeAt(index));
  }
}

function createAmbientBed() {
  const totalSamples = DURATION_SECONDS * SAMPLE_RATE;
  const bytesPerSample = 2;
  const channelCount = 2;
  const dataSize = totalSamples * channelCount * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * channelCount * bytesPerSample, true);
  view.setUint16(32, channelCount * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const pulseTimes = [4.6, 8.7, 12.4, 16.9, 21.2, 26.3, 31.5, 36.7, 39.4];
  let offset = 44;

  for (let sample = 0; sample < totalSamples; sample += 1) {
    const t = sample / SAMPLE_RATE;
    const fadeIn = Math.min(1, t / 5);
    const fadeOut = Math.min(1, (DURATION_SECONDS - t) / 4);
    const envelope = Math.max(0, Math.min(fadeIn, fadeOut));
    const slowBreath = 0.72 + 0.28 * Math.sin(2 * Math.PI * 0.045 * t);
    const pad =
      0.07 * Math.sin(2 * Math.PI * 55 * t) +
      0.045 * Math.sin(2 * Math.PI * 110 * t + 0.7) +
      0.025 * Math.sin(2 * Math.PI * 220 * t + Math.sin(t * 0.23));
    const shimmer =
      0.012 * Math.sin(2 * Math.PI * 392 * t + 0.6 * Math.sin(2 * Math.PI * 0.08 * t)) +
      0.008 * Math.sin(2 * Math.PI * 523.25 * t + 1.3);
    let pulse = 0;

    for (const pulseTime of pulseTimes) {
      const local = t - pulseTime;
      if (local >= 0 && local < 0.6) {
        pulse += Math.sin(2 * Math.PI * 760 * local) * Math.exp(-local * 11);
      }
    }

    const value = Math.max(-1, Math.min(1, (pad * slowBreath + shimmer + pulse * 0.09) * envelope * 0.55));
    const left = Math.round(value * 28_000);
    const right = Math.round(value * 25_000);
    view.setInt16(offset, left, true);
    view.setInt16(offset + 2, right, true);
    offset += 4;
  }

  return Buffer.from(buffer);
}

async function createNarration() {
  const expectedMeta = JSON.stringify({
    text: NARRATION_TEXT,
    voice: 'zh-CN-YunxiNeural',
    rate: '+4%',
    pitch: '+2%',
  });

  try {
    const existingMeta = await fs.readFile(NARRATION_META_PATH, 'utf8');
    await fs.access(RAW_NARRATION_AUDIO_PATH);
    await fs.access(NARRATION_AUDIO_PATH);
    if (existingMeta === expectedMeta) {
      return;
    }
  } catch {
    // Regenerate when missing or stale.
  }

  const tts = new EdgeTTS({
    voice: 'zh-CN-YunxiNeural',
    lang: 'zh-CN',
    outputFormat: 'audio-24khz-96kbitrate-mono-mp3',
    saveSubtitles: true,
    rate: '+4%',
    pitch: '+2%',
    timeout: 45_000,
  });

  await tts.ttsPromise(NARRATION_TEXT, RAW_NARRATION_AUDIO_PATH);
  await runCommand('ffmpeg', [
    '-y',
    '-hide_banner',
    '-loglevel',
    'warning',
    '-i',
    RAW_NARRATION_AUDIO_PATH,
    '-filter:a',
    'atempo=0.86',
    '-c:a',
    'libmp3lame',
    '-b:a',
    '128k',
    NARRATION_AUDIO_PATH,
  ]);
  await fs.writeFile(NARRATION_META_PATH, expectedMeta, 'utf8');
}

await fs.mkdir(AUDIO_DIR, { recursive: true });
await fs.writeFile(NARRATION_TEXT_PATH, `${NARRATION_TEXT}\n`, 'utf8');
await fs.writeFile(BED_PATH, createAmbientBed());
await createNarration();

console.log(`created ${path.relative(ROOT, BED_PATH)}`);
console.log(`created ${path.relative(ROOT, NARRATION_AUDIO_PATH)}`);
