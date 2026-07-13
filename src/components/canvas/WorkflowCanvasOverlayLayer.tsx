import { memo, type ComponentProps } from 'react';
import { SelectionLayer } from '../../canvas/layers/SelectionLayer';
import { CanvasCreateMenu, ConnectionActionMenu, type CanvasConnectionActionType, type ConnectionActionMenuState } from './CanvasContextMenus';
import { CanvasHud, CanvasMinimap } from './CanvasHud';
import { CanvasInspector } from './CanvasInspector';
import { CanvasWorkflowTemplateRail } from './CanvasWorkflowTemplateRail';

export interface WorkflowCanvasOverlayLayerProps {
  registerSelectionBoxElement: (element: HTMLDivElement | null) => void;
  showMinimap: boolean;
  minimapProps: ComponentProps<typeof CanvasMinimap>;
  hudProps: ComponentProps<typeof CanvasHud>;
  connectionActionMenu: ConnectionActionMenuState | null;
  onCreateConnectionAction: (type: CanvasConnectionActionType, state: ConnectionActionMenuState) => void;
  onCloseConnectionActionMenu: () => void;
  createMenuProps: ComponentProps<typeof CanvasCreateMenu> | null;
  inspectorProps: ComponentProps<typeof CanvasInspector> | null;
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
  inspectorProps,
  workflowTemplateRailProps,
}: WorkflowCanvasOverlayLayerProps) {
  return (
    <>
      <SelectionLayer registerSelectionBoxElement={registerSelectionBoxElement} />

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

      {inspectorProps ? (
        <CanvasInspector {...inspectorProps} />
      ) : null}
    </>
  );
});
