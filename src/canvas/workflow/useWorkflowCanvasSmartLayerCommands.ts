import { useCallback, type MutableRefObject } from 'react';
import { runCanvasNode } from '../execution/canvasRunner';
import { effectiveImageAssetIdsForNode } from '../features/image-preview/imagePreviewState';
import { SMART_LAYER_SCHEMA_VERSION } from '../features/smart-layer/domain/smartLayerTypes';
import { getDefaultOutputPort, PORTS } from '../nodeRegistry';
import type { CanvasEdgeData, CanvasNodeData, CanvasPoint, CanvasNodeType } from '../../types';

interface SmartLayerCommandsOptions {
  nodesRef: MutableRefObject<CanvasNodeData[]>;
  edgesRef: MutableRefObject<CanvasEdgeData[]>;
  inputPreviewAssetIdsByNodeId: Map<string, string[]>;
  addCanvasNode: (type: CanvasNodeType, position: CanvasPoint, patch?: Partial<CanvasNodeData>) => CanvasNodeData;
  addCanvasEdge: (edge: Omit<CanvasEdgeData, 'id'>) => CanvasEdgeData | undefined;
  updateCanvasNode: (id: string, patch: Partial<CanvasNodeData>) => void;
  selectCanvasNodes: (ids: string[]) => void;
  openSmartLayerWorkspace: (nodeId: string) => void;
  closeOtherEditors: () => void;
  pushToast: (toast: { tone: 'success' | 'error' | 'info'; title: string; detail?: string }) => void;
}

export function useWorkflowCanvasSmartLayerCommands({
  nodesRef,
  edgesRef,
  inputPreviewAssetIdsByNodeId,
  addCanvasNode,
  addCanvasEdge,
  updateCanvasNode,
  selectCanvasNodes,
  openSmartLayerWorkspace,
  closeOtherEditors,
  pushToast,
}: SmartLayerCommandsOptions) {
  const openSmartLayer = useCallback((sourceNode: CanvasNodeData) => {
    if (sourceNode.type === 'smart-layer') {
      closeOtherEditors();
      selectCanvasNodes([sourceNode.id]);
      openSmartLayerWorkspace(sourceNode.id);
      if (!sourceNode.smartLayerState?.documentId && sourceNode.status !== 'running') {
        void runCanvasNode(sourceNode.id);
      }
      return;
    }
    const latestSource = nodesRef.current.find((node) => node.id === sourceNode.id) ?? sourceNode;
    const sourceAssetId = effectiveImageAssetIdsForNode(
      latestSource,
      inputPreviewAssetIdsByNodeId.get(latestSource.id),
    )[0];
    if (!sourceAssetId) {
      pushToast({ tone: 'error', title: '当前节点没有可分层的图片' });
      return;
    }

    const existingEdge = edgesRef.current.find((edge) => edge.fromNodeId === latestSource.id && edge.toPortId === PORTS.imageIn);
    const existingNode = existingEdge
      ? nodesRef.current.find((node) => node.id === existingEdge.toNodeId && node.type === 'smart-layer')
      : undefined;
    if (existingNode) {
      const sourceChanged = existingNode.smartLayerState?.sourceAssetId !== sourceAssetId;
      if (sourceChanged) {
        updateCanvasNode(existingNode.id, {
          assetId: sourceAssetId,
          referencedAssetIds: [sourceAssetId],
          outputAssetIds: [],
          status: 'idle',
          error: undefined,
          smartLayerState: {
            ...existingNode.smartLayerState,
            schemaVersion: SMART_LAYER_SCHEMA_VERSION,
            sourceAssetId,
            sourceHash: undefined,
            documentId: undefined,
            previewAssetId: undefined,
            status: 'queued',
            job: undefined,
          },
        });
      }
      closeOtherEditors();
      selectCanvasNodes([existingNode.id]);
      openSmartLayerWorkspace(existingNode.id);
      if ((sourceChanged || !existingNode.smartLayerState?.documentId) && existingNode.status !== 'running') {
        void runCanvasNode(existingNode.id);
      }
      return;
    }

    const outputPort = getDefaultOutputPort(latestSource);
    if (!outputPort || outputPort.type !== 'image') {
      pushToast({ tone: 'error', title: '源节点没有图片输出端口' });
      return;
    }
    const smartNode = addCanvasNode('smart-layer', {
      x: latestSource.position.x + latestSource.size.width + 96,
      y: latestSource.position.y,
    }, {
      title: `${latestSource.title || '图片'} · 智能分层`,
      assetId: sourceAssetId,
      referencedAssetIds: [sourceAssetId],
      smartLayerState: {
        schemaVersion: SMART_LAYER_SCHEMA_VERSION,
        sourceAssetId,
        status: 'queued',
      },
    });
    const edge = addCanvasEdge({
      fromNodeId: latestSource.id,
      fromHandle: 'right',
      fromPortId: outputPort.id,
      toNodeId: smartNode.id,
      toHandle: 'input',
      toPortId: PORTS.imageIn,
      type: 'result',
    });
    if (!edge) {
      pushToast({ tone: 'error', title: '智能分层节点连线失败' });
      return;
    }
    closeOtherEditors();
    selectCanvasNodes([smartNode.id]);
    openSmartLayerWorkspace(smartNode.id);
    pushToast({ tone: 'info', title: '正在创建智能分层', detail: '将自动识别文字并修复干净背景。' });
    void runCanvasNode(smartNode.id);
  }, [
    addCanvasEdge,
    addCanvasNode,
    closeOtherEditors,
    edgesRef,
    inputPreviewAssetIdsByNodeId,
    nodesRef,
    openSmartLayerWorkspace,
    pushToast,
    selectCanvasNodes,
    updateCanvasNode,
  ]);

  return { openSmartLayer };
}
