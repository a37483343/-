import type { CSSProperties, PointerEvent, ReactNode, RefObject, WheelEvent } from 'react';
import type { CanvasNodePluginManifestEntry } from '../../../canvas/nodes/pluginManifest';
import type { CanvasNodeData } from '../../../types';
import { CanvasNodeCardShell } from './CanvasNodeCardShell';
import type { NodeResizeHandle } from './shared';

export interface CanvasNodeCardBodyProps {
  node: CanvasNodeData;
  nodeRef: RefObject<HTMLDivElement | null>;
  nodePluginManifest?: CanvasNodePluginManifestEntry;
  className: string;
  style: CSSProperties;
  hasConnectTarget: boolean;
  imagePreviewCollapsed: boolean;
  compactImageSurface: boolean;
  annotationFocus: boolean;
  showSelectedControls: boolean;
  mediaShellStyle?: CSSProperties;
  mediaShellClassName?: string;
  headerClassName?: string;
  meta: { label: string; icon: ReactNode };
  titleActions?: ReactNode;
  floatingToolbar?: ReactNode;
  selectedControls: ReactNode;
  statusClass: string;
  statusLabel: string;
  stageTag?: string;
  templateClassName?: string;
  mediaChildren: ReactNode;
  onPointerDown: (event: PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onWheel?: (event: WheelEvent<HTMLElement>) => void;
  onSelect: (id: string, additive: boolean) => void;
  onDelete: (id: string) => void;
  onPatchTitle: (title: string) => void;
  onTitlePointerDown: (event: PointerEvent<HTMLElement>) => void;
  onResizeStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: NodeResizeHandle) => void;
}

export function CanvasNodeCardBody(props: CanvasNodeCardBodyProps) {
  return <CanvasNodeCardShell {...props} />;
}
