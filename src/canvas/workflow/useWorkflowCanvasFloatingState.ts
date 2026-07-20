import { useCallback, useState } from 'react';
import type { ConnectionActionMenuState } from '../../components/canvas/CanvasContextMenus';
import type { ImagePreviewSelection } from '../../components/canvas/nodes/image-preview/ImagePreviewModal';
import type { CanvasNodePieMenuState } from '../features/create-menu/canvasNodePieMenu';

export type WorkflowCanvasCreateMenuState = CanvasNodePieMenuState;

export function useWorkflowCanvasFloatingState() {
  const [menu, setMenu] = useState<WorkflowCanvasCreateMenuState | null>(null);
  const [connectionActionMenu, setConnectionActionMenu] = useState<ConnectionActionMenuState | null>(null);
  const [logsOpen, setLogsOpen] = useState(false);
  const [expandedHistoryNodeIds, setExpandedHistoryNodeIds] = useState<Set<string>>(() => new Set());
  const [resultReviewNodeId, setResultReviewNodeId] = useState<string>();
  const [previewImage, setPreviewImage] = useState<ImagePreviewSelection | null>(null);
  const [apiSettingsOpen, setApiSettingsOpen] = useState(false);
  const [cleanupDialogOpen, setCleanupDialogOpen] = useState(false);
  const [cleanupRunning, setCleanupRunning] = useState(false);

  const closeCreateMenu = useCallback(() => setMenu(null), []);
  const closeConnectionActionMenu = useCallback(() => setConnectionActionMenu(null), []);
  const closePreviewImage = useCallback(() => setPreviewImage(null), []);
  const setResultReviewOpen = useCallback((nodeId: string, open: boolean) => {
    setResultReviewNodeId(open ? nodeId : undefined);
  }, []);
  const closeResultReview = useCallback(() => setResultReviewNodeId(undefined), []);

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
    resultReviewNodeId,
    setResultReviewOpen,
    closeResultReview,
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
