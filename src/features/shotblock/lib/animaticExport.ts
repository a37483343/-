/**
 * Animatic video export: draw captured panels onto a canvas on their
 * timeline and record it with MediaRecorder → downloadable WebM.
 * The frame plan is pure (testable); only the recorder touches the DOM.
 */

import { safeThumbnail } from './exporters';
import type { Shot } from './types';

export interface TimelineEntry {
  thumbnail: string;
  /** frame count at the given fps */
  frames: number;
}

export const ANIMATIC_FPS = 24;

/** Per-shot frame counts; shots without a canvas-captured thumbnail are skipped. */
export function animaticTimeline(shots: readonly Shot[], fps = ANIMATIC_FPS): TimelineEntry[] {
  return shots
    .filter((s) => safeThumbnail(s.thumbnail))
    .map((s) => ({
      thumbnail: s.thumbnail,
      frames: Math.max(1, Math.round(s.durationSec * fps)),
    }));
}

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('thumbnail failed to load'));
    img.src = src;
  });

/**
 * Render the timeline to a WebM blob. Plays back in real time (MediaRecorder
 * records a live stream), so a 20s animatic takes ~20s to export.
 */
export async function recordAnimaticWebm(
  shots: readonly Shot[],
  opts: { width?: number; height?: number; fps?: number; onProgress?: (done: number, total: number) => void } = {},
): Promise<Blob> {
  const fps = opts.fps ?? ANIMATIC_FPS;
  const timeline = animaticTimeline(shots, fps);
  if (!timeline.length) throw new Error('no captured shots to export');
  if (typeof MediaRecorder === 'undefined') throw new Error('MediaRecorder unsupported in this browser');

  const canvas = document.createElement('canvas');
  canvas.width = opts.width ?? 1280;
  canvas.height = opts.height ?? 720;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d unavailable');

  const images = await Promise.all(timeline.map((t) => loadImage(t.thumbnail)));
  const stream = canvas.captureStream(fps);
  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };

  const draw = (img: HTMLImageElement) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const scale = Math.min(canvas.width / img.width, canvas.height / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  };

  return new Promise<Blob>((resolve, reject) => {
    let shotIndex = 0;
    let frameInShot = 0;
    draw(images[0]);
    const interval = setInterval(() => {
      frameInShot += 1;
      if (frameInShot >= timeline[shotIndex].frames) {
        shotIndex += 1;
        frameInShot = 0;
        opts.onProgress?.(shotIndex, timeline.length);
        if (shotIndex >= timeline.length) {
          clearInterval(interval);
          recorder.stop();
          return;
        }
        draw(images[shotIndex]);
      }
    }, 1000 / fps);

    const cleanup = () => {
      clearInterval(interval);
      stream.getTracks().forEach((t) => t.stop());
    };
    recorder.onstop = () => {
      cleanup();
      resolve(new Blob(chunks, { type: 'video/webm' }));
    };
    recorder.onerror = () => {
      cleanup();
      reject(new Error('recording failed'));
    };
    recorder.start(250);
  });
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
