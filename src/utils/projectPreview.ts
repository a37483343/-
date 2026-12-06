import type { CanvasEdgeData, CanvasNodeData } from '../types';
import { getImageAssetThumbnail, type ImageAssetRecord } from './assetRepository';
import { canvasProjectRepository } from './projectRepository';

const PREVIEW_WIDTH = 420;
const PREVIEW_HEIGHT = 236;
const PREVIEW_PADDING = 18;
const PREVIEW_TILE_GAP = 10;
const CANVAS_DOT_SPACING = 30;

export const PROJECT_PREVIEW_CHANGED_EVENT = 'project-preview:changed';

export interface ProjectPreviewState {
  canvasNodes?: CanvasNodeData[];
  canvasEdges?: CanvasEdgeData[];
}

interface CanvasRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface CanvasBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface PreviewNodeSlot {
  nodeId: string;
  type: CanvasNodeData['type'];
  title: string;
  assetIds: string[];
}

interface ResolvedPreviewNodeSlot extends PreviewNodeSlot {
  assets: ImageAssetRecord[];
}

export interface ProjectPreviewResult {
  dataUrl?: string;
  imageCount: number;
  nodeCount: number;
}

interface CachedProjectPreview {
  signature: string;
  assetSignature: string;
  preview: ProjectPreviewResult;
}

const previewCache = new Map<string, CachedProjectPreview>();
const previewAssetCache = new Map<string, Promise<ImageAssetRecord | undefined>>();
const previewImageCache = new Map<string, Promise<HTMLImageElement | undefined>>();
const previewSlotAssetCache = new Map<string, {
  assetSignature: string;
  assetsByNodeId: Map<string, ImageAssetRecord[]>;
}>();

export function getCachedProjectPreview(projectId: string) {
  return previewCache.get(projectId)?.preview;
}

function notifyPreviewChanged(projectId: string, preview: ProjectPreviewResult) {
  if (typeof window === 'undefined') {
    return;
  }

  window.dispatchEvent(new CustomEvent(PROJECT_PREVIEW_CHANGED_EVENT, {
    detail: { projectId, preview },
  }));
}

function parseProjectState(projectId: string) {
  const raw = canvasProjectRepository.readProjectWorkflowRaw(projectId);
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

function projectPreviewSignature(nodes: CanvasNodeData[], edges: CanvasEdgeData[]) {
  return JSON.stringify({
    nodes: nodes.map((node) => ({
      id: node.id,
      type: node.type,
      title: node.title,
      position: node.position,
      size: node.size,
      assetId: node.assetId,
      outputAssetIds: node.outputAssetIds,
      imageEditState: node.imageEditState,
      generationConfig: node.generationConfig,
      displayAspectRatio: node.displayAspectRatio,
    })),
    edges: edges.map((edge) => ({
      id: edge.id,
      fromNodeId: edge.fromNodeId,
      fromHandle: edge.fromHandle,
      fromPortId: edge.fromPortId,
      toNodeId: edge.toNodeId,
      toHandle: edge.toHandle,
      toPortId: edge.toPortId,
      type: edge.type,
    })),
  });
}

function projectPreviewAssetSignature(nodes: CanvasNodeData[], edges: CanvasEdgeData[]) {
  return JSON.stringify({
    nodes: nodes.map((node) => ({
      id: node.id,
      type: node.type,
      assetId: node.assetId,
      outputAssetIds: node.outputAssetIds,
      imageEditState: node.imageEditState,
      generationConfig: node.generationConfig,
      displayAspectRatio: node.displayAspectRatio,
    })),
    edges: edges.map((edge) => ({
      id: edge.id,
      fromNodeId: edge.fromNodeId,
      fromHandle: edge.fromHandle,
      fromPortId: edge.fromPortId,
      toNodeId: edge.toNodeId,
      toHandle: edge.toHandle,
      toPortId: edge.toPortId,
      type: edge.type,
    })),
  });
}

function previewSourceForAsset(asset: ImageAssetRecord) {
  return asset.thumbnailDataUrl ?? asset.previewDataUrl ?? asset.dataUrl;
}

function previewSourceSignature(asset: ImageAssetRecord) {
  return [
    asset.id,
    asset.thumbnailGeneratedAt ?? asset.previewGeneratedAt ?? asset.createdAt,
    asset.thumbnailWidth ?? asset.previewWidth ?? asset.width ?? '',
    asset.thumbnailHeight ?? asset.previewHeight ?? asset.height ?? '',
  ].join(':');
}

function connectedComponentNodeIds(
  slots: PreviewNodeSlot[],
  edges: CanvasEdgeData[],
  imageNodeIds: Set<string>,
) {
  const validNodeIds = new Set(slots.map((slot) => slot.nodeId));
  const adjacency = new Map<string, Set<string>>();
  validNodeIds.forEach((id) => adjacency.set(id, new Set()));

  edges.forEach((edge) => {
    if (!validNodeIds.has(edge.fromNodeId) || !validNodeIds.has(edge.toNodeId)) {
      return;
    }
    adjacency.get(edge.fromNodeId)?.add(edge.toNodeId);
    adjacency.get(edge.toNodeId)?.add(edge.fromNodeId);
  });

  const visited = new Set<string>();
  const queue = [...imageNodeIds].filter((id) => validNodeIds.has(id));
  queue.forEach((id) => visited.add(id));

  for (let index = 0; index < queue.length; index += 1) {
    const id = queue[index];
    adjacency.get(id)?.forEach((nextId) => {
      if (visited.has(nextId)) {
        return;
      }
      visited.add(nextId);
      queue.push(nextId);
    });
  }

  return visited;
}

function collectPreviewSlots(nodes: CanvasNodeData[], edges: CanvasEdgeData[]) {
  const placedAssetIds = new Set(nodes.map((node) => node.assetId).filter(Boolean) as string[]);
  const slots = nodes.map((node): PreviewNodeSlot => {
    const editAssetIds = [
      ...(node.imageEditState?.layers ?? []).map((layer) => layer.assetId),
      ...(node.imageEditState?.resultAssetIds ?? []),
    ];
    const assetIds = uniqueStrings([
      node.assetId,
      ...(node.outputAssetIds ?? []).filter((assetId) => !placedAssetIds.has(assetId)),
      ...editAssetIds.filter((assetId) => !placedAssetIds.has(assetId)),
    ]);

    return {
      nodeId: node.id,
      type: node.type,
      title: node.title,
      assetIds,
    };
  });
  const imageNodeIds = new Set(slots.filter((slot) => slot.assetIds.length).map((slot) => slot.nodeId));
  if (!imageNodeIds.size) {
    return [];
  }

  const visibleNodeIds = connectedComponentNodeIds(slots, edges, imageNodeIds);
  return slots.filter((slot) => visibleNodeIds.has(slot.nodeId));
}

async function resolveSlots(projectId: string, slots: PreviewNodeSlot[], assetSignature: string) {
  const cached = previewSlotAssetCache.get(projectId);
  if (cached?.assetSignature === assetSignature) {
    return slots.map((slot) => ({
      ...slot,
      assets: cached.assetsByNodeId.get(slot.nodeId) ?? [],
    }));
  }

  const resolved = await Promise.all(slots.map(async (slot) => {
    const assets = (await Promise.all(slot.assetIds.map(async (assetId) => {
      try {
        let assetRequest = previewAssetCache.get(assetId);
        if (!assetRequest) {
          assetRequest = getImageAssetThumbnail(assetId, { generateIfMissing: false });
          previewAssetCache.set(assetId, assetRequest);
        }
        return await assetRequest;
      } catch {
        previewAssetCache.delete(assetId);
        return undefined;
      }
    })))
      .filter(Boolean) as ImageAssetRecord[];
    return { ...slot, assets };
  }));

  previewSlotAssetCache.set(projectId, {
    assetSignature,
    assetsByNodeId: new Map(resolved.map((slot) => [slot.nodeId, slot.assets])),
  });
  return resolved;
}

function loadImage(dataUrl: string): Promise<HTMLImageElement | undefined> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(undefined);
    image.src = dataUrl;
  });
}

function loadPreviewImage(asset: ImageAssetRecord): Promise<HTMLImageElement | undefined> {
  if (!asset.mimeType.startsWith('image/')) {
    return Promise.resolve(undefined);
  }
  const key = previewSourceSignature(asset);
  let imageRequest = previewImageCache.get(key);
  if (!imageRequest) {
    imageRequest = loadImage(previewSourceForAsset(asset));
    previewImageCache.set(key, imageRequest);
  }
  return imageRequest;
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

function drawCanvasBackground(context: CanvasRenderingContext2D, bounds: CanvasBounds, scale: number, offsetX: number, offsetY: number) {
  const gradient = context.createLinearGradient(0, 0, 0, PREVIEW_HEIGHT);
  gradient.addColorStop(0, '#202326');
  gradient.addColorStop(1, '#191b1d');
  context.fillStyle = gradient;
  context.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);

  const worldLeft = bounds.left - PREVIEW_PADDING / Math.max(scale, 0.001);
  const worldTop = bounds.top - PREVIEW_PADDING / Math.max(scale, 0.001);
  const worldRight = bounds.right + PREVIEW_PADDING / Math.max(scale, 0.001);
  const worldBottom = bounds.bottom + PREVIEW_PADDING / Math.max(scale, 0.001);
  const startX = Math.floor(worldLeft / CANVAS_DOT_SPACING) * CANVAS_DOT_SPACING;
  const startY = Math.floor(worldTop / CANVAS_DOT_SPACING) * CANVAS_DOT_SPACING;
  const dotRadius = Math.max(0.65, Math.min(1.35, scale * 1.7));

  context.fillStyle = 'rgba(235, 242, 239, 0.16)';
  for (let worldX = startX; worldX <= worldRight; worldX += CANVAS_DOT_SPACING) {
    const x = worldX * scale + offsetX;
    if (x < -4 || x > PREVIEW_WIDTH + 4) {
      continue;
    }
    for (let worldY = startY; worldY <= worldBottom; worldY += CANVAS_DOT_SPACING) {
      const y = worldY * scale + offsetY;
      if (y < -4 || y > PREVIEW_HEIGHT + 4) {
        continue;
      }
      context.beginPath();
      context.arc(x, y, dotRadius, 0, Math.PI * 2);
      context.fill();
    }
  }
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
  const gap = count > 1 ? Math.max(2, Math.min(5, Math.min(rect.width, rect.height) * 0.025)) : 0;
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

function previewTileRects(count: number) {
  const columns = count <= 1 ? 1 : count === 2 ? 2 : Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / columns);
  const gap = count > 1 ? PREVIEW_TILE_GAP : 0;
  const area = {
    x: PREVIEW_PADDING,
    y: PREVIEW_PADDING,
    width: PREVIEW_WIDTH - PREVIEW_PADDING * 2,
    height: PREVIEW_HEIGHT - PREVIEW_PADDING * 2,
  };
  const tileWidth = (area.width - gap * (columns - 1)) / columns;
  const tileHeight = (area.height - gap * (rows - 1)) / rows;

  return Array.from({ length: count }, (_, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    return {
      x: area.x + column * (tileWidth + gap),
      y: area.y + row * (tileHeight + gap),
      width: tileWidth,
      height: tileHeight,
    };
  });
}

function drawPlaceholderNode(context: CanvasRenderingContext2D, slot: ResolvedPreviewNodeSlot, rect: CanvasRect) {
  if (rect.width < 12 || rect.height < 10) {
    return;
  }

  const radius = Math.max(3, Math.min(10, Math.min(rect.width, rect.height) * 0.08));
  context.save();
  roundedRect(context, rect.x, rect.y, rect.width, rect.height, radius);
  context.fillStyle = 'rgba(35, 39, 42, 0.88)';
  context.fill();
  context.strokeStyle = 'rgba(235, 242, 239, 0.18)';
  context.lineWidth = 1;
  context.stroke();

  if (rect.width >= 44 && rect.height >= 24) {
    context.fillStyle = slot.type === 'generator' || slot.type === 'model-call'
      ? 'rgba(98, 201, 160, 0.78)'
      : 'rgba(235, 242, 239, 0.62)';
    context.beginPath();
    context.arc(rect.x + 11, rect.y + 12, 3.3, 0, Math.PI * 2);
    context.fill();

    context.fillStyle = 'rgba(235, 242, 239, 0.68)';
    context.font = '700 10px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    context.textBaseline = 'middle';
    const label = slot.title || slot.type;
    context.fillText(label.slice(0, 12), rect.x + 20, rect.y + Math.min(18, rect.height / 2));
  }
  context.restore();
}

function drawImageTile(context: CanvasRenderingContext2D, image: HTMLImageElement, rect: { x: number; y: number; width: number; height: number }) {
  const radius = Math.max(4, Math.min(12, Math.min(rect.width, rect.height) * 0.12));
  context.save();
  roundedRect(context, rect.x, rect.y, rect.width, rect.height, radius);
  context.clip();
  const source = coverImageRect(image, rect);
  context.drawImage(image, source.sx, source.sy, source.sw, source.sh, rect.x, rect.y, rect.width, rect.height);
  context.restore();

  context.save();
  roundedRect(context, rect.x, rect.y, rect.width, rect.height, radius);
  context.strokeStyle = 'rgba(235, 242, 239, 0.52)';
  context.lineWidth = 1;
  context.stroke();
  context.restore();
}

async function drawImageNode(context: CanvasRenderingContext2D, slot: ResolvedPreviewNodeSlot, rect: CanvasRect) {
  const images = (await Promise.all(slot.assets.map(loadPreviewImage)))
    .filter(Boolean) as HTMLImageElement[];
  if (!images.length) {
    drawPlaceholderNode(context, slot, rect);
    return;
  }

  context.save();
  context.shadowColor = 'rgba(0, 0, 0, 0.46)';
  context.shadowBlur = 14;
  context.shadowOffsetY = 6;
  imageGridRects(rect, images.length).forEach((imageRect, index) => {
    drawImageTile(context, images[index], imageRect);
  });
  context.restore();
}

function drawNodeTopologyPreview(context: CanvasRenderingContext2D, nodes: CanvasNodeData[], edges: CanvasEdgeData[]) {
  if (!nodes.length) return;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const node of nodes) {
    const w = node.size?.width ?? 280;
    const h = node.size?.height ?? 160;
    minX = Math.min(minX, node.position.x);
    minY = Math.min(minY, node.position.y);
    maxX = Math.max(maxX, node.position.x + w);
    maxY = Math.max(maxY, node.position.y + h);
  }
  const graphW = Math.max(1, maxX - minX);
  const graphH = Math.max(1, maxY - minY);
  const padding = 24;
  const availW = PREVIEW_WIDTH - padding * 2;
  const availH = PREVIEW_HEIGHT - padding * 2;
  const scale = Math.min(availW / graphW, availH / graphH, 0.45);
  const offsetX = padding + (availW - graphW * scale) / 2 - minX * scale;
  const offsetY = padding + (availH - graphH * scale) / 2 - minY * scale;

  context.save();
  context.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  context.lineWidth = 1.5;
  for (const edge of edges) {
    const from = nodes.find((n) => n.id === edge.fromNodeId);
    const to = nodes.find((n) => n.id === edge.toNodeId);
    if (!from || !to) continue;
    const fromW = from.size?.width ?? 280;
    const fromH = from.size?.height ?? 160;
    const toH = to.size?.height ?? 160;
    const x1 = (from.position.x + fromW) * scale + offsetX;
    const y1 = (from.position.y + fromH / 2) * scale + offsetY;
    const x2 = to.position.x * scale + offsetX;
    const y2 = (to.position.y + toH / 2) * scale + offsetY;
    const cp = Math.max(18, Math.abs(x2 - x1) / 2);
    context.beginPath();
    context.moveTo(x1, y1);
    context.bezierCurveTo(x1 + cp, y1, x2 - cp, y2, x2, y2);
    context.stroke();
  }
  context.restore();

  context.save();
  for (const node of nodes) {
    const w = (node.size?.width ?? 280) * scale;
    const h = (node.size?.height ?? 160) * scale;
    const x = node.position.x * scale + offsetX;
    const y = node.position.y * scale + offsetY;
    roundedRect(context, x, y, w, h, 5);
    context.fillStyle = 'rgba(18, 21, 28, 0.92)';
    context.fill();
    context.strokeStyle = node.type === 'model-call' ? 'rgba(16, 185, 129, 0.5)' : 'rgba(255, 255, 255, 0.12)';
    context.lineWidth = 1;
    context.stroke();
    roundedRect(context, x, y, w, Math.min(h, 4), 2);
    context.fillStyle = node.type === 'model-call' ? '#10B981' : node.type === 'image' ? '#38BDF8' : '#A78BFA';
    context.fill();
  }
  context.restore();
}

export async function createProjectPreview(
  projectId: string,
  stateOverride?: ProjectPreviewState,
): Promise<ProjectPreviewResult> {
  const state = stateOverride ?? parseProjectState(projectId);
  const nodes = state?.canvasNodes ?? [];
  const edges = state?.canvasEdges ?? [];
  const totalNodeCount = nodes.length;
  const signature = projectPreviewSignature(nodes, edges);
  const assetSignature = projectPreviewAssetSignature(nodes, edges);
  const cached = previewCache.get(projectId);
  if (cached?.signature === signature) {
    return cached.preview;
  }

  const slots = await resolveSlots(projectId, collectPreviewSlots(nodes, edges), assetSignature);
  const imageSlots = slots.filter((slot) => slot.assets.length);
  const imageCount = imageSlots.reduce((total, slot) => total + slot.assets.length, 0);
  if (!totalNodeCount && !imageCount) {
    return { imageCount: 0, nodeCount: 0 };
  }

  const canvas = document.createElement('canvas');
  canvas.width = PREVIEW_WIDTH;
  canvas.height = PREVIEW_HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) {
    return { imageCount, nodeCount: totalNodeCount };
  }

  drawCanvasBackground(context, {
    left: 0,
    top: 0,
    right: PREVIEW_WIDTH,
    bottom: PREVIEW_HEIGHT,
    width: PREVIEW_WIDTH,
    height: PREVIEW_HEIGHT,
  }, 1, 0, 0);

  if (imageSlots.length > 0) {
    // Single high-definition hero cover image with cinematic gradient overlay
    const allAssets = imageSlots.flatMap((s) => s.assets);
    const primaryAsset = allAssets[allAssets.length - 1] ?? allAssets[0];
    if (primaryAsset) {
      const heroImage = await loadPreviewImage(primaryAsset);
      if (heroImage) {
        context.save();
        const source = coverImageRect(heroImage, { x: 0, y: 0, width: PREVIEW_WIDTH, height: PREVIEW_HEIGHT });
        context.drawImage(heroImage, source.sx, source.sy, source.sw, source.sh, 0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);

        // Subtle gradient vignette for readability and depth
        const gradient = context.createLinearGradient(0, 0, 0, PREVIEW_HEIGHT);
        gradient.addColorStop(0, 'rgba(8, 9, 12, 0.45)');
        gradient.addColorStop(0.35, 'rgba(8, 9, 12, 0.05)');
        gradient.addColorStop(0.7, 'rgba(8, 9, 12, 0.2)');
        gradient.addColorStop(1, 'rgba(8, 9, 12, 0.7)');
        context.fillStyle = gradient;
        context.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
        context.restore();
      }
    }
  } else if (totalNodeCount > 0) {
    drawNodeTopologyPreview(context, nodes, edges);
  }

  return {
    dataUrl: canvas.toDataURL('image/png'),
    imageCount,
    nodeCount: totalNodeCount,
  };
}

export async function refreshProjectPreview(projectId: string, stateOverride?: ProjectPreviewState) {
  const preview = await createProjectPreview(projectId, stateOverride);
  const state = stateOverride ?? parseProjectState(projectId);
  previewCache.set(projectId, {
    signature: projectPreviewSignature(state?.canvasNodes ?? [], state?.canvasEdges ?? []),
    assetSignature: projectPreviewAssetSignature(state?.canvasNodes ?? [], state?.canvasEdges ?? []),
    preview,
  });
  notifyPreviewChanged(projectId, preview);
  return preview;
}
