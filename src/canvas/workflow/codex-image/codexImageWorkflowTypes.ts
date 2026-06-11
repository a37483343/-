import type { MutableRefObject } from 'react';
import type { CodexPanelMessage } from '../../../store/agentEngineStore';
import type { ToastMessage } from '../../../store/toastStore';
import type {
  CanvasEdgeData,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPoint,
} from '../../../types';
import type { CanvasEdgeInput, CanvasMutationOptions } from '../../hooks/useCanvasCommands';

export type AddCanvasNode = (
  type: CanvasNodeType,
  position: CanvasPoint,
  patch?: Partial<CanvasNodeData>,
  options?: CanvasMutationOptions,
) => CanvasNodeData;

export type AddCanvasEdge = (edge: CanvasEdgeInput, options?: CanvasMutationOptions) => CanvasEdgeData | undefined;

export type UpdateCanvasNode = (
  id: string,
  patch: Partial<CanvasNodeData>,
  options?: CanvasMutationOptions,
) => void;

export type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

export type RunCanvasNodeWithImagePreview = (node: CanvasNodeData) => Promise<{
  ok: boolean;
  error?: string;
  outputs?: {
    imageAssetIds?: string[];
  };
}>;

export interface UseWorkflowCanvasCodexImageWorkflowOptions {
  nodesRef: MutableRefObject<CanvasNodeData[]>;
  selectedCanvasNodeIdsRef: MutableRefObject<string[]>;
  currentProjectId: string | undefined;
  codexMessages: CodexPanelMessage[];
  aiAssistantCollapsed: boolean;
  addCanvasNode: AddCanvasNode;
  addCanvasEdge: AddCanvasEdge;
  updateCanvasNode: UpdateCanvasNode;
  selectCanvasNodes: (ids: string[]) => void;
  runCanvasNodeWithImagePreview: RunCanvasNodeWithImagePreview;
  toWorld: (x: number, y: number) => CanvasPoint;
  updateCodexMessage: (projectId: string, messageId: string, patch: Partial<CodexPanelMessage>) => void;
  pushToast: PushToast;
}
