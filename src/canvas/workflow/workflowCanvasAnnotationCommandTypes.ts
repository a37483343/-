import type { RefObject } from 'react';
import type { ToastMessage } from '../../store/toastStore';
import type { AnnotationRect } from '../annotations/annotationGeometry';
import type { MoveScaleResizeHandle } from '../annotations/moveScaleGeometry';
import type {
  CanvasImageAnnotationType,
  CanvasImageMoveScaleState,
  CanvasImageTransformRect,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPoint,
  ImageProviderConfig,
} from '../../types';

export type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

export interface UseWorkflowCanvasAnnotationCommandsOptions {
  canvasRef: RefObject<HTMLDivElement | null>;
  nodes: CanvasNodeData[];
  selectedNodeIds: string[];
  inputPreviewAssetIdsByNodeId: Map<string, string[]>;
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  toWorld: (clientX: number, clientY: number) => CanvasPoint;
  addNode: (type: CanvasNodeType, position: CanvasPoint, patch?: Partial<CanvasNodeData>) => CanvasNodeData;
  updateNode: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  selectNodes: (ids: string[]) => void;
  pushToast: PushToast;
}

export interface PendingAnnotation {
  nodeId: string;
  type: CanvasImageAnnotationType;
  imageRect?: AnnotationRect;
  start: CanvasPoint;
  end: CanvasPoint;
  labelPosition: CanvasPoint;
  screen: CanvasPoint;
}

export type MoveScaleDrag =
  | {
      kind: 'select';
      nodeId: string;
      imageRect: AnnotationRect;
      start: CanvasPoint;
      end: CanvasPoint;
    }
  | {
      kind: 'move';
      nodeId: string;
      imageRect: AnnotationRect;
      start: CanvasPoint;
      originTarget: CanvasImageTransformRect;
      originEdit: CanvasImageMoveScaleState;
    }
  | {
      kind: 'resize';
      nodeId: string;
      imageRect: AnnotationRect;
      handle: MoveScaleResizeHandle;
      originTarget: CanvasImageTransformRect;
      originEdit: CanvasImageMoveScaleState;
    };
