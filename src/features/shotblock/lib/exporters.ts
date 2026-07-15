/**
 * Export pipelines: printable 6-up storyboard sheet (research §5.2: film
 * industry default 2×3 grid), AI prompt bundle, and project JSON download.
 */

import { analyzeShot } from './camera';
import { colorName } from './color';
import { toTimecode } from './ids';
import { getSensor } from './lens';
import { poseDescriptor } from './pose';
import {
  buildPrompt,
  KEY_LIGHT_PRESETS,
  LIGHTING_PRESETS,
  STYLE_PRESETS,
  type PromptInput,
  type TargetModel,
} from './prompt';
import type { SceneMeta } from '../state/store';
import type { Actor, Shot, ShotActorSnap } from './types';

export function resolveLighting(scene: SceneMeta): string {
  const mood = scene.lightingText.trim() || LIGHTING_PRESETS[scene.lightingKey] || '';
  const key = KEY_LIGHT_PRESETS[scene.keyLightKey]?.phrase ?? '';
  return [mood, key].filter(Boolean).join('; ');
}

export function resolveStyle(scene: SceneMeta): string {
  return scene.styleText.trim() || STYLE_PRESETS[scene.styleKey] || '';
}

/** "Maya (in amber, seated)" — color tags make video models match blocking
 *  (libtv parity: 色块站位标记), pose descriptors carry the staging. */
export function nameWithColor(a: ShotActorSnap): string {
  const tags = [a.color ? `in ${colorName(a.color)}` : '', poseDescriptor(a.pose)]
    .filter(Boolean)
    .join(', ');
  return tags ? `${a.name} (${tags})` : a.name;
}

/** Subject clause assembled from the shot's actor snapshot + action line. */
export function subjectClause(shot: Shot): string {
  const names = shot.actors.map(nameWithColor).join(' and ');
  const base = shot.action.trim();
  if (base) return base;
  if (shot.subjectId) {
    const subject = shot.actors.find((a) => a.id === shot.subjectId);
    if (subject) return `${nameWithColor(subject)} holds the moment`;
  }
  return names ? `${names} in the scene` : 'the scene';
}

export function promptInputForShot(shot: Shot, scene: SceneMeta): PromptInput {
  // Re-analyze from the snapshot so prompts survive scene edits after capture.
  const snapActors: Actor[] = shot.actors.map((a) => ({
    id: a.id,
    name: a.name,
    color: a.color ?? '',
    x: a.x,
    z: a.z,
    rotY: 0,
    height: 1.75,
    pose: a.pose ?? ('standing' as const),
  }));
  const analysis = analyzeShot(shot.camera, snapActors);
  return {
    shotSize: shot.shotSize,
    angle: analysis.angle,
    focal: shot.camera.focal,
    totalDofM: analysis.dof?.totalM ?? Infinity,
    movement: shot.camera.movement,
    subjects: subjectClause(shot),
    scene: scene.description,
    lighting: resolveLighting(scene),
    style: resolveStyle(scene),
  };
}

/** Append spoken dialogue to a built prompt (Veo/Sora respond to quotes). */
export function withDialogue(prompt: string, dialogue: string): string {
  const d = dialogue.trim();
  if (!d) return prompt;
  return `${prompt}\nDialogue: "${d.replace(/^"|"$/g, '')}"`;
}

export function promptForShot(shot: Shot, scene: SceneMeta, model: TargetModel) {
  return buildPrompt(promptInputForShot(shot, scene), model);
}

/** Markdown bundle of every shot's prompt for download. */
export function promptBundleMarkdown(
  shots: readonly Shot[],
  scene: SceneMeta,
  model: TargetModel,
): string {
  const lines: string[] = [
    `# Shotblock — AI prompts (${model})`,
    '',
    `Scene: ${scene.description}`,
    '',
  ];
  shots.forEach((shot) => {
    const { prompt, negativePrompt } = promptForShot(shot, scene, model);
    lines.push(`## Shot ${shot.code} · ${shot.shotSize} · ${shot.camera.focal}mm · ${shot.durationSec}s`);
    lines.push('');
    lines.push(prompt);
    if (negativePrompt) {
      lines.push('');
      lines.push(`**Negative prompt:** ${negativePrompt}`);
    }
    lines.push('');
  });
  return lines.join('\n');
}

/**
 * Agent-friendly structured export (libtv parity: Creator + Agent 双入口,
 * but as an open format): the whole shot plan as machine-readable JSON —
 * camera geometry, lens, blocking, timing and the ready-built prompt —
 * for external pipelines to consume.
 */
export function shotListJSON(
  shots: readonly Shot[],
  scene: SceneMeta,
  model: TargetModel,
): string {
  let runningSec = 0;
  const entries = shots.map((shot) => {
    const { prompt, negativePrompt } = promptForShot(shot, scene, model);
    const sensor = getSensor(shot.camera.sensorId);
    const timecodeIn = toTimecode(runningSec);
    runningSec += shot.durationSec;
    return {
      code: shot.code,
      title: shot.title,
      shotSize: shot.shotSize,
      durationSec: shot.durationSec,
      timecodeIn,
      aspect: shot.aspectId,
      camera: {
        position: { x: shot.camera.x, y: shot.camera.y, z: shot.camera.z },
        target: { x: shot.camera.tx, y: shot.camera.ty, z: shot.camera.tz },
        focalMm: shot.camera.focal,
        sensor: sensor.name,
        aperture: shot.camera.aperture,
        movement: shot.camera.movement,
        moveNote: shot.moveNote,
        marks: shot.camera.marks?.length ? shot.camera.marks : undefined,
      },
      blocking: shot.actors.map((a) => ({
        name: a.name,
        x: a.x,
        z: a.z,
        marker: a.color ? colorName(a.color) : undefined,
        pose: poseDescriptor(a.pose) || undefined,
      })),
      action: shot.action,
      dialogue: shot.dialogue,
      notes: shot.notes,
      prompt,
      negativePrompt: negativePrompt || undefined,
    };
  });
  return JSON.stringify(
    {
      tool: 'shotblock',
      version: 1,
      project: scene.projectName,
      scene: scene.sceneName,
      setting: scene.description,
      lighting: resolveLighting(scene),
      style: resolveStyle(scene),
      targetModel: model,
      totalSec: runningSec,
      shots: entries,
    },
    null,
    2,
  );
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Thumbnails come from canvas capture; anything else (e.g. a crafted
 *  project file) is dropped rather than injected into the sheet. */
export function safeThumbnail(src: string): string | null {
  return src.startsWith('data:image/') ? src : null;
}

/**
 * Printable storyboard sheet: 6-up (2×3) panels with shot code, size,
 * lens/angle, movement, action and timing — print to PDF from the browser.
 */
export function storyboardSheetHTML(
  shots: readonly Shot[],
  scene: SceneMeta,
  model: TargetModel,
): string {
  let runningSec = 0;
  const panels = shots
    .map((shot) => {
      const sensor = getSensor(shot.camera.sensorId);
      const { prompt } = promptForShot(shot, scene, model);
      const start = toTimecode(runningSec);
      runningSec += shot.durationSec;
      const thumb = safeThumbnail(shot.thumbnail);
      return `
      <article class="panel">
        <div class="frame">${
          thumb
            ? `<img src="${esc(thumb)}" alt="Shot ${esc(shot.code)}" />`
            : '<div class="empty">no frame</div>'
        }</div>
        <header>
          <span class="code">${esc(shot.code)}</span>
          <span class="size">${esc(shot.shotSize)}</span>
          <span class="lens">${shot.camera.focal}mm · ${esc(sensor.name.split(' (')[0])} · f/${shot.camera.aperture}</span>
        </header>
        <p class="move">${esc(shot.camera.movement)} · ${shot.durationSec}s · in ${start}</p>
        <p class="action">${esc(shot.action || '—')}</p>
        <p class="prompt">${esc(prompt)}</p>
      </article>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Shotblock — Storyboard</title>
<style>
  @page { size: A4 landscape; margin: 10mm; }
  * { box-sizing: border-box; margin: 0; }
  body { font: 10px/1.45 "Helvetica Neue", Arial, sans-serif; color: #111; padding: 16px; }
  h1 { font-size: 16px; letter-spacing: 0.08em; text-transform: uppercase; }
  .meta { color: #555; margin: 4px 0 14px; font-size: 11px; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
  .panel { border: 1px solid #222; padding: 6px; break-inside: avoid; }
  .frame { aspect-ratio: 16 / 9; background: #000; display: flex; align-items: center; justify-content: center; }
  .frame img { width: 100%; height: 100%; object-fit: cover; }
  .empty { color: #888; }
  header { display: flex; gap: 8px; align-items: baseline; margin-top: 5px; }
  .code { font-weight: 700; font-size: 13px; }
  .size { border: 1px solid #111; padding: 0 4px; font-weight: 600; }
  .lens { color: #444; margin-left: auto; }
  .move { color: #444; margin-top: 2px; }
  .action { margin-top: 3px; min-height: 12px; }
  .prompt { margin-top: 4px; padding-top: 4px; border-top: 1px dotted #999; color: #333;
            font-size: 8.5px; line-height: 1.35; }
  @media print { body { padding: 0; } }
</style>
</head>
<body>
  <h1>Shotblock — Storyboard</h1>
  <p class="meta">Scene: ${esc(scene.description)} · ${shots.length} shots · total ${toTimecode(runningSec)} @24fps · prompts: ${esc(model)}</p>
  <main class="grid">${panels}</main>
  <script>window.addEventListener('load', () => setTimeout(() => window.print(), 400));</script>
</body>
</html>`;
}

/** Download a captured frame (data URL) as a file. */
export function downloadDataUrl(filename: string, dataUrl: string): void {
  if (!dataUrl.startsWith('data:image/')) return;
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.click();
}

export function downloadText(filename: string, text: string, mime = 'text/plain'): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function openPrintableSheet(html: string): void {
  const win = window.open('', '_blank');
  if (!win) return;
  win.document.write(html);
  win.document.close();
}
