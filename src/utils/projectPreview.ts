import type { CanvasEdgeData, CanvasNodeData, CanvasPoint, CanvasSize } from '../types';
import { getImageAsset, type ImageAssetRecord } from './imageAssets';
import { projectWorkflowStorageKey } from './projectStorage';
import { readRawStorage } from './storage';

const PREVIEW_WIDTH = 420;
const PREVIEW_HEIGHT = 260;
const PREVIEW_PADDING = 18;
const MIN_NODE_SIZE = 36;

interface ProjectPreviewState {
  canvasNodes?: CanvasNodeData[];
  canvasEdges?: CanvasEdgeData[];
}

interface PreviewImageSlot {
  nodeId: string;
  position: CanvasPoint;
  size: CanvasSize;
  assetIds: string[];
}

interface ResolvedPreviewSlot extends PreviewImageSlot {
  assets: ImageAssetRecord[];
}

export interface ProjectPreviewResult {
  dataUrl?: string;
  imageCount: number;
  nodeCount: number;
}

function parseProjectState(projectId: string) {
  const raw = readRawStorage(projectWorkflowStorageKey(projectId));
  if (!raw) {
    return undefined;
  }

  try {
    return JSON.parse(raw) as ProjectPreviewState;
  } catch {
    return undefined;
  }
}

function uniqueStrings(values: Array<string | undefined>) {
  return Array.from(new Set(values.filter(Boolean) as string[]));
}

function collectImageSlots(nodes: CanvasNodeData[]) {
  return nodes
    .map((node): PreviewImageSlot | undefined => {
      const assetIds = uniqueStrings([
        node.assetId,
        ...(node.outputAssetIds ?? []),
      ]);
      if (!assetIds.length) {
        return undefined;
      }

      return {
        nodeId: node.id,
        position: node.position,
        size: {
          width: Math.max(MIN_NODE_SIZE, Number(node.size?.width) || 160),
          height: Math.max(MIN_NODE_SIZE, Number(node.size?.height) || 100),
        },
        assetIds,
      };
    })
    .filter(Boolean) as PreviewImageSlot[];
}

async function resolveSlots(slots: PreviewImageSlot[]) {
  const resolved = await Promise.all(slots.map(async (slot) => {
    const assets = (await Promise.all(slot.assetIds.map((assetId) => getImageAsset(assetId))))
      .filter(Boolean) as ImageAssetRecord[];
    return { ...slot, assets };
  }));

  return resolved.filter((slot) => slot.assets.length);
}

function loadImage(dataUrl: string): Promise<HTMLImageElement | undefined> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(undefined);
    image.src = dataUrl;
  });
}

function boundsForSlots(slots: ResolvedPreviewSlot[]) {
  const left = Math.min(...slots.map((slot) => slot.position.x));
  const top = Math.min(...slots.map((slot) => slot.position.y));
  const right = Math.max(...slots.map((slot) => slot.position.x + slot.size.width));
  const bottom = Math.max(...slots.map((slot) => slot.position.y + slot.size.height));
  return {
    left,
    top,
    right,
    bottom,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
}

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const value = Math.max(0, Math.min(radius, width / 2, height / 2));
  context.beginPath();
  context.moveTo(x + value, y);
  context.lineTo(x + width - value, y);
  context.quadraticCurveTo(x + width, y, x + width, y + value);
  context.lineTo(x + width, y + height - value);
  context.quadraticCurveTo(x + width, y + height, x + width - value, y + height);
  context.lineTo(x + value, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - value);
  context.lineTo(x, y + value);
  context.quadraticCurveTo(x, y, x + value, y);
  context.closePath();
}

function coverImageRect(image: HTMLImageElement, target: { x: number; y: number; width: number; height: number }) {
  const sourceRatio = image.naturalWidth / image.naturalHeight;
  const targetRatio = target.width / target.height;
  let sourceWidth = image.naturalWidth;
  let sourceHeight = image.naturalHeight;
  if (sourceRatio > targetRatio) {
    sourceWidth = image.naturalHeight * targetRatio;
  } else {
    sourceHeight = image.naturalWidth / targetRatio;
  }
  return {
    sx: Math.max(0, (image.naturalWidth - sourceWidth) / 2),
    sy: Math.max(0, (image.naturalHeight - sourceHeight) / 2),
    sw: sourceWidth,
    sh: sourceHeight,
  };
}

function imageGridRects(rect: { x: number; y: number; width: number; height: number }, count: number) {
  const columns = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / columns);
  const gap = count > 1 ? 3 : 0;
  const itemWidth = (rect.width - gap * (columns - 1)) / columns;
  const itemHeight = (rect.height - gap * (rows - 1)) / rows;

  return Array.from({ length: count }, (_, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    return {
      x: rect.x + column * (itemWidth + gap),
      y: rect.y + row * (itemHeight + gap),
      width: itemWidth,
      height: itemHeight,
    };
  });
}

function drawImageTile(context: CanvasRenderingContext2D, image: HTMLImageElement, rect: { x: number; y: number; width: number; height: number }) {
  const radius = Math.max(4, Math.min(12, Math.min(rect.width, rect.height) * 0.14));
  context.save();
  roundedRect(context, rect.x, rect.y, rect.width, rect.height, radius);
  context.clip();
  const source = coverImageRect(image, rect);
  context.drawImage(image, source.sx, source.sy, source.sw, source.sh, rect.x, rect.y, rect.width, rect.height);
  context.restore();

  context.save();
  roundedRect(context, rect.x, rect.y, rect.width, rect.height, radius);
  context.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  context.lineWidth = 1;
  context.stroke();
  context.restore();
}

export async function createProjectPreview(projectId: string): Promise<ProjectPreviewResult> {
  const state = parseProjectState(projectId);
  const slots = await resolveSlots(collectImageSlots(state?.canvasNodes ?? []));
  const imageCount = slots.reduce((total, slot) => total + slot.assets.length, 0);
  if (!slots.length || !imageCount) {
    return { imageCount: 0, nodeCount: 0 };
  }

  const canvas = document.createElement('canvas');
  canvas.width = PREVIEW_WIDTH;
  canvas.height = PREVIEW_HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) {
    return { imageCount, nodeCount: slots.length };
  }

  const gradient = context.createLinearGradient(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
  gradient.addColorStop(0, '#f7f8f5');
  gradient.addColorStop(1, '#edf0ec');
  context.fillStyle = gradient;
  context.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);

  context.fillStyle = 'rgba(25, 34, 42, 0.055)';
  for (let x = 14; x < PREVIEW_WIDTH; x += 28) {
    for (let y = 14; y < PREVIEW_HEIGHT; y += 28) {
      context.beginPath();
      context.arc(x, y, 1.1, 0, Math.PI * 2);
      context.fill();
    }
  }

  const bounds = boundsForSlots(slots);
  const scale = Math.min(
    (PREVIEW_WIDTH - PREVIEW_PADDING * 2) / bounds.width,
    (PREVIEW_HEIGHT - PREVIEW_PADDING * 2) / bounds.height,
  );
  const offsetX = (PREVIEW_WIDTH - bounds.width * scale) / 2 - bounds.left * scale;
  const offsetY = (PREVIEW_HEIGHT - bounds.height * scale) / 2 - bounds.top * scale;
  const slotRectById = new Map(slots.map((slot) => [
    slot.nodeId,
    {
      x: slot.position.x * scale + offsetX,
      y: slot.position.y * scale + offsetY,
      width: slot.size.width * scale,
      height: slot.size.height * scale,
    },
  ]));

  context.save();
  context.strokeStyle = 'rgba(48, 83, 212, 0.62)';
  context.lineWidth = 1.4;
  context.lineCap = 'round';
  (state?.canvasEdges ?? []).forEach((edge) => {
    const from = slotRectById.get(edge.fromNodeId);
    const to = slotRectById.get(edge.toNodeId);
    if (!from || !to) {
      return;
    }
    const fromX = from.x + from.width;
    const fromY = from.y + from.height / 2;
    const toX = to.x;
    const toY = to.y + to.height / 2;
    const handle = Math.max(18, Math.abs(toX - fromX) * 0.34);
    context.beginPath();
    context.moveTo(fromX, fromY);
    context.bezierCurveTo(fromX + handle, fromY, toX - handle, toY, toX, toY);
    context.stroke();
  });
  context.restore();

  for (const slot of slots) {
    const rect = slotRectById.get(slot.nodeId);
    if (!rect) {
      continue;
    }

    const images = (await Promise.all(slot.assets.map((asset) => loadImage(asset.dataUrl))))
      .filter(Boolean) as HTMLImageElement[];
    if (!images.length) {
      continue;
    }

    context.save();
    context.shadowColor = 'rgba(0, 0, 0, 0.22)';
    context.shadowBlur = 14;
    context.shadowOffsetY = 7;
    imageGridRects(rect, images.length).forEach((imageRect, index) => {
      drawImageTile(context, images[index], imageRect);
    });
    context.restore();
  }

  return {
    dataUrl: canvas.toDataURL('image/png'),
    imageCount,
    nodeCount: slots.length,
  };
}
