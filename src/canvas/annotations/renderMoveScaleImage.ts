import type { CanvasImageMoveScaleState, CanvasImageTransformRect } from '../../types';
import type { ImageAssetRecord } from '../../utils/assetRepository';

export interface RenderMoveScaleImageResult {
  dataUrl: string;
  mimeType: 'image/png';
  width: number;
  height: number;
  prompt: string;
}

function loadImage(dataUrl: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not decode the source image for move/scale rendering.'));
    image.src = dataUrl;
  });
}

function rectPixels(rect: CanvasImageTransformRect, width: number, height: number) {
  return {
    x: Math.round(rect.x * width),
    y: Math.round(rect.y * height),
    width: Math.max(1, Math.round(rect.width * width)),
    height: Math.max(1, Math.round(rect.height * height)),
  };
}

function drawGuideRect(
  context: CanvasRenderingContext2D,
  rect: ReturnType<typeof rectPixels>,
  color: string,
  label: string,
) {
  context.save();
  context.strokeStyle = color;
  context.fillStyle = color;
  context.lineWidth = Math.max(3, Math.round(Math.min(rect.width, rect.height) * 0.018));
  context.setLineDash([18, 12]);
  context.strokeRect(rect.x, rect.y, rect.width, rect.height);
  context.setLineDash([]);
  context.font = `700 ${Math.max(18, Math.round(context.lineWidth * 5))}px sans-serif`;
  context.textBaseline = 'top';
  const labelWidth = context.measureText(label).width + 18;
  const labelHeight = Math.max(26, Math.round(context.lineWidth * 8));
  context.globalAlpha = 0.92;
  context.fillRect(rect.x, Math.max(0, rect.y - labelHeight - 5), labelWidth, labelHeight);
  context.globalAlpha = 1;
  context.fillStyle = '#ffffff';
  context.fillText(label, rect.x + 9, Math.max(3, rect.y - labelHeight));
  context.restore();
}

function drawArrow(
  context: CanvasRenderingContext2D,
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const headLength = 28;
  context.save();
  context.strokeStyle = '#2563eb';
  context.fillStyle = '#2563eb';
  context.lineWidth = 6;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  context.moveTo(from.x, from.y);
  context.lineTo(to.x, to.y);
  context.stroke();
  context.beginPath();
  context.moveTo(to.x, to.y);
  context.lineTo(to.x - headLength * Math.cos(angle - Math.PI / 7), to.y - headLength * Math.sin(angle - Math.PI / 7));
  context.lineTo(to.x - headLength * Math.cos(angle + Math.PI / 7), to.y - headLength * Math.sin(angle + Math.PI / 7));
  context.closePath();
  context.fill();
  context.restore();
}

function rectCenter(rect: ReturnType<typeof rectPixels>) {
  return {
    x: rect.x + rect.width / 2,
    y: rect.y + rect.height / 2,
  };
}

function moveScalePrompt(edit: Required<Pick<CanvasImageMoveScaleState, 'sourceRect' | 'targetRect' | 'operation' | 'strength'>>) {
  const source = edit.sourceRect;
  const target = edit.targetRect;
  const operationText = edit.operation === 'copy'
    ? 'copy the selected object while leaving the original object in place'
    : 'move the selected object and reconstruct the old location naturally';
  return [
    'Use the clean source image and the blue move/scale guide image to create one revised clean image.',
    `The dashed SOURCE_OBJECT rectangle marks the product/object to ${operationText}.`,
    'Place and scale that same object so it fits the dashed TARGET_POSITION rectangle.',
    'Preserve the selected object identity, material, details, lighting, shadows, perspective, and reflections.',
    'Blend the result into the original background naturally. Do not change unrelated text, background, or other products.',
    'Do not include blue guide rectangles, labels, arrows, UI chrome, handles, borders, or watermarks in the final image.',
    `Source rectangle normalized: x=${source.x.toFixed(3)}, y=${source.y.toFixed(3)}, w=${source.width.toFixed(3)}, h=${source.height.toFixed(3)}.`,
    `Target rectangle normalized: x=${target.x.toFixed(3)}, y=${target.y.toFixed(3)}, w=${target.width.toFixed(3)}, h=${target.height.toFixed(3)}.`,
    `Edit strength hint: ${edit.strength}.`,
  ].join('\n');
}

export async function renderMoveScaleImageReference(
  sourceAsset: ImageAssetRecord,
  edit: CanvasImageMoveScaleState,
): Promise<RenderMoveScaleImageResult> {
  if (!edit.sourceRect || !edit.targetRect) {
    throw new Error('Move/scale edit requires both source and target rectangles.');
  }
  const source = await loadImage(sourceAsset.dataUrl);
  const width = sourceAsset.width ?? source.naturalWidth ?? source.width;
  const height = sourceAsset.height ?? source.naturalHeight ?? source.height;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Canvas is unavailable for move/scale guide rendering.');
  }

  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const sourceRect = rectPixels(edit.sourceRect, canvas.width, canvas.height);
  const targetRect = rectPixels(edit.targetRect, canvas.width, canvas.height);
  drawGuideRect(context, sourceRect, '#2563eb', 'SOURCE_OBJECT');
  drawGuideRect(context, targetRect, '#0f766e', 'TARGET_POSITION');
  drawArrow(context, rectCenter(sourceRect), rectCenter(targetRect));

  return {
    dataUrl: canvas.toDataURL('image/png'),
    mimeType: 'image/png',
    width: canvas.width,
    height: canvas.height,
    prompt: moveScalePrompt({
      sourceRect: edit.sourceRect,
      targetRect: edit.targetRect,
      operation: edit.operation,
      strength: edit.strength,
    }),
  };
}
