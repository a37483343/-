import type { CanvasImageAnnotation } from '../../types';
import type { ImageAssetRecord } from '../../utils/assetRepository';

const OUTPUT_PADDING_RATIO = 0.16;
const MIN_OUTPUT_PADDING = 48;
const LABEL_FONT_RATIO = 0.035;

interface RenderBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface RenderAnnotatedImageResult {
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
    image.onerror = () => reject(new Error('Could not decode the source image for annotation rendering.'));
    image.src = dataUrl;
  });
}

function annotationBounds(annotations: CanvasImageAnnotation[]): RenderBounds {
  const points = annotations.flatMap((annotation) => [
    annotation.start,
    annotation.end,
    annotation.labelPosition,
  ]);
  if (!points.length) {
    return { minX: 0, minY: 0, maxX: 1, maxY: 1 };
  }
  return {
    minX: Math.min(0, ...points.map((point) => point.x)),
    minY: Math.min(0, ...points.map((point) => point.y)),
    maxX: Math.max(1, ...points.map((point) => point.x)),
    maxY: Math.max(1, ...points.map((point) => point.y)),
  };
}

function drawArrow(
  context: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  color: string,
  strokeWidth: number,
) {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  const headLength = Math.max(16, strokeWidth * 5);
  context.save();
  context.strokeStyle = color;
  context.fillStyle = color;
  context.lineWidth = strokeWidth;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  context.moveTo(fromX, fromY);
  context.lineTo(toX, toY);
  context.stroke();
  context.beginPath();
  context.moveTo(toX, toY);
  context.lineTo(
    toX - headLength * Math.cos(angle - Math.PI / 7),
    toY - headLength * Math.sin(angle - Math.PI / 7),
  );
  context.lineTo(
    toX - headLength * Math.cos(angle + Math.PI / 7),
    toY - headLength * Math.sin(angle + Math.PI / 7),
  );
  context.closePath();
  context.fill();
  context.restore();
}

function drawCircleAnnotation(
  context: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  color: string,
  strokeWidth: number,
) {
  const width = Math.max(1, Math.abs(toX - fromX));
  const height = Math.max(1, Math.abs(toY - fromY));
  context.save();
  context.strokeStyle = color;
  context.lineWidth = strokeWidth;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  context.ellipse(
    Math.min(fromX, toX) + width / 2,
    Math.min(fromY, toY) + height / 2,
    width / 2,
    height / 2,
    0,
    0,
    Math.PI * 2,
  );
  context.stroke();
  context.restore();
}

function drawWrappedText(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
) {
  const chars = Array.from(text);
  let line = '';
  let cursorY = y;
  chars.forEach((char, index) => {
    const test = line + char;
    const isLast = index === chars.length - 1;
    if (context.measureText(test).width > maxWidth && line) {
      context.fillText(line, x, cursorY);
      line = char;
      cursorY += lineHeight;
      return;
    }
    line = test;
    if (isLast && line) {
      context.fillText(line, x, cursorY);
    }
  });
}

function annotationPrompt(annotations: CanvasImageAnnotation[]) {
  const instructions = annotations
    .filter((annotation) => annotation.label.trim())
    .map((annotation, index) => (
      annotation.type === 'circle-text'
        ? `${index + 1}. "${annotation.label.trim()}" for the circled region centered at (${((annotation.start.x + annotation.end.x) / 2).toFixed(2)}, ${((annotation.start.y + annotation.end.y) / 2).toFixed(2)}).`
        : `${index + 1}. "${annotation.label.trim()}" at arrow target (${annotation.end.x.toFixed(2)}, ${annotation.end.y.toFixed(2)}).`
    ));
  return [
    'Use the clean source image and the annotated reference image to create one revised clean image.',
    'Apply every red arrow, red circled region, and text note as an edit instruction.',
    'Do not include annotation arrows, red circles, red labels, selection boxes, UI chrome, handles, watermarks, or extra borders in the final image.',
    'Preserve the original composition, subject identity, lighting style, aspect ratio, and typography unless an annotation explicitly requests a change.',
    instructions.length ? 'Annotation instructions:' : '',
    ...instructions,
  ].filter(Boolean).join('\n');
}

export async function renderAnnotatedImageReference(
  sourceAsset: ImageAssetRecord,
  annotations: CanvasImageAnnotation[],
): Promise<RenderAnnotatedImageResult> {
  const source = await loadImage(sourceAsset.dataUrl);
  const sourceWidth = sourceAsset.width ?? source.naturalWidth ?? source.width;
  const sourceHeight = sourceAsset.height ?? source.naturalHeight ?? source.height;
  const bounds = annotationBounds(annotations);
  const paddingX = Math.max(MIN_OUTPUT_PADDING, Math.round(sourceWidth * OUTPUT_PADDING_RATIO));
  const paddingY = Math.max(MIN_OUTPUT_PADDING, Math.round(sourceHeight * OUTPUT_PADDING_RATIO));
  const leftExtra = Math.max(0, Math.ceil(-bounds.minX * sourceWidth)) + paddingX;
  const topExtra = Math.max(0, Math.ceil(-bounds.minY * sourceHeight)) + paddingY;
  const rightExtra = Math.max(0, Math.ceil((bounds.maxX - 1) * sourceWidth)) + paddingX;
  const bottomExtra = Math.max(0, Math.ceil((bounds.maxY - 1) * sourceHeight)) + paddingY;
  const width = Math.max(1, sourceWidth + leftExtra + rightExtra);
  const height = Math.max(1, sourceHeight + topExtra + bottomExtra);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Canvas is unavailable for annotation rendering.');
  }

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(source, leftExtra, topExtra, sourceWidth, sourceHeight);

  const fontSize = Math.max(18, Math.round(Math.min(sourceWidth, sourceHeight) * LABEL_FONT_RATIO));
  context.font = `600 ${fontSize}px sans-serif`;
  context.textBaseline = 'top';

  annotations.forEach((annotation) => {
    const color = annotation.color || '#c93a3a';
    const strokeWidth = Math.max(1, annotation.strokeWidth);
    const startX = leftExtra + annotation.start.x * sourceWidth;
    const startY = topExtra + annotation.start.y * sourceHeight;
    const endX = leftExtra + annotation.end.x * sourceWidth;
    const endY = topExtra + annotation.end.y * sourceHeight;
    const labelX = leftExtra + annotation.labelPosition.x * sourceWidth;
    const labelY = topExtra + annotation.labelPosition.y * sourceHeight;
    if (annotation.type === 'circle-text') {
      drawCircleAnnotation(context, startX, startY, endX, endY, color, strokeWidth);
    } else {
      drawArrow(context, startX, startY, endX, endY, color, strokeWidth);
    }
    if (annotation.label.trim()) {
      context.fillStyle = color;
      drawWrappedText(context, annotation.label.trim(), labelX, labelY, Math.max(120, sourceWidth * 0.34), fontSize * 1.35);
    }
  });

  return {
    dataUrl: canvas.toDataURL('image/png'),
    mimeType: 'image/png',
    width,
    height,
    prompt: annotationPrompt(annotations),
  };
}
