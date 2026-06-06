import type { CanvasEdgeData, CanvasNodeData, CanvasViewport } from '../../../types';

export interface CanvasProjectImportPayload {
  nodes: CanvasNodeData[];
  edges: CanvasEdgeData[];
  viewport?: CanvasViewport;
}

export async function parseCanvasProjectImportFile(file: File): Promise<CanvasProjectImportPayload> {
  const payload = JSON.parse(await file.text()) as {
    nodes?: CanvasNodeData[];
    edges?: CanvasEdgeData[];
    viewport?: CanvasViewport;
  };
  if (!Array.isArray(payload.nodes) || !Array.isArray(payload.edges)) {
    throw new Error('导入文件缺少 nodes 或 edges。');
  }
  return {
    nodes: payload.nodes,
    edges: payload.edges,
    viewport: payload.viewport && typeof payload.viewport.zoom === 'number'
      ? payload.viewport
      : undefined,
  };
}
