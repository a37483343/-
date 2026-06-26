import { useCallback, useState } from 'react';
import type { CanvasPoint } from '../../types';
import type { ConnectionActionMenuState } from '../../components/canvas/CanvasContextMenus';
import type { ImagePreviewSelection } from '../../components/canvas/nodes/image-preview/ImagePreviewModal';

export interface WorkflowCanvasCreateMenuState {
  x: number;
  y: number;
  world: CanvasPoint;
  nodeId?: string;
  edgeId?: string;
}

export function useWorkflowCanvasFloatingState() {
  const [menu, setMenu] = useState<WorkflowCanvasCreateMenuState | null>(null);
  const [connectionActionMenu, setConnectionActionMenu] = useState<ConnectionActionMenuState | null>(null);
  const [logsOpen, setLogsOpen] = useState(false);
  const [expandedHistoryNodeIds, setExpandedHistoryNodeIds] = useState<Set<string>>(() => new Set());
  const [previewImage, setPreviewImage] = useState<ImagePreviewSelection | null>(null);
  const [apiSettingsOpen, setApiSettingsOpen] = useState(false);
  const [cleanupDialogOpen, setCleanupDialogOpen] = useState(false);
  const [cleanupRunning, setCleanupRunning] = useState(false);

  const closeCreateMenu = useCallback(() => setMenu(null), []);
  const closeConnectionActionMenu = useCallback(() => setConnectionActionMenu(null), []);
  const closePreviewImage = useCallback(() => setPreviewImage(null), []);

  return {
    menu,
    setMenu,
    closeCreateMenu,
    connectionActionMenu,
    setConnectionActionMenu,
    closeConnectionActionMenu,
    logsOpen,
    setLogsOpen,
    expandedHistoryNodeIds,
    setExpandedHistoryNodeIds,
    previewImage,
    setPreviewImage,
    closePreviewImage,
    apiSettingsOpen,
    setApiSettingsOpen,
    cleanupDialogOpen,
    setCleanupDialogOpen,
    cleanupRunning,
    setCleanupRunning,
  };
}
