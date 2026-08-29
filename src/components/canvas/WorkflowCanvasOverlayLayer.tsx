import { memo, type ComponentProps } from 'react';
import { SelectionLayer } from '../../canvas/layers/SelectionLayer';
import { CanvasCreateMenu, ConnectionActionMenu, type CanvasConnectionActionType, type ConnectionActionMenuState } from './CanvasContextMenus';
import { CanvasHud, CanvasMinimap } from './CanvasHud';
import { CanvasInspector } from './CanvasInspector';
import { CanvasLayoutInspectorLayer } from './CanvasLayoutInspectorLayer';
import { CanvasRunQueuePanel } from './CanvasRunQueuePanel';
import { CanvasWorkflowTemplateRail } from './CanvasWorkflowTemplateRail';
import { CanvasMultiSelectionConnector } from './CanvasMultiSelectionConnector';

export interface WorkflowCanvasOverlayLayerProps {
  registerSelectionBoxElement: (element: HTMLDivElement | null) => void;
  showMinimap: boolean;
  minimapProps: ComponentProps<typeof CanvasMinimap>;
  hudProps: ComponentProps<typeof CanvasHud>;
  connectionActionMenu: ConnectionActionMenuState | null;
  onCreateConnectionAction: (type: CanvasConnectionActionType, state: ConnectionActionMenuState) => void;
  onCloseConnectionActionMenu: () => void;
  createMenuProps: ComponentProps<typeof CanvasCreateMenu> | null;
  multiSelectionConnectorProps: ComponentProps<typeof CanvasMultiSelectionConnector> | null;
  inspectorProps: ComponentProps<typeof CanvasInspector> | null;
  layoutInspectorProps?: ComponentProps<typeof CanvasLayoutInspectorLayer> | null;
  runQueueProps: ComponentProps<typeof CanvasRunQueuePanel>;
  workflowTemplateRailProps: ComponentProps<typeof CanvasWorkflowTemplateRail> | null;
}

export const WorkflowCanvasOverlayLayer = memo(function WorkflowCanvasOverlayLayer({
  registerSelectionBoxElement,
  showMinimap,
  minimapProps,
  hudProps,
  connectionActionMenu,
  onCreateConnectionAction,
  onCloseConnectionActionMenu,
  createMenuProps,
  multiSelectionConnectorProps,
  inspectorProps,
  layoutInspectorProps,
  runQueueProps,
  workflowTemplateRailProps,
}: WorkflowCanvasOverlayLayerProps) {
  return (
    <>
      <SelectionLayer registerSelectionBoxElement={registerSelectionBoxElement} />

      {layoutInspectorProps ? (
        <CanvasLayoutInspectorLayer {...layoutInspectorProps} />
      ) : null}

      {workflowTemplateRailProps ? (
        <CanvasWorkflowTemplateRail {...workflowTemplateRailProps} />
      ) : null}

      {showMinimap ? (
        <CanvasMinimap {...minimapProps} />
      ) : null}

      <CanvasHud {...hudProps} />

      {connectionActionMenu ? (
        <ConnectionActionMenu
          state={connectionActionMenu}
          onSelect={(type) => onCreateConnectionAction(type, connectionActionMenu)}
          onClose={onCloseConnectionActionMenu}
        />
      ) : null}

      {createMenuProps ? (
        <CanvasCreateMenu {...createMenuProps} />
      ) : null}

      {multiSelectionConnectorProps ? (
        <CanvasMultiSelectionConnector {...multiSelectionConnectorProps} />
      ) : null}

      {inspectorProps ? (
        <CanvasInspector {...inspectorProps} />
      ) : null}

      <CanvasRunQueuePanel {...runQueueProps} />
    </>
  );
});
