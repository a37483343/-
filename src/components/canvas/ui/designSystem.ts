export const CANVAS_UI_SYSTEM_VERSION = 'phase-8-ui-v1';

export type CanvasUIElement =
  | 'badge'
  | 'button'
  | 'empty-state'
  | 'icon-button'
  | 'menu'
  | 'menu-item'
  | 'panel'
  | 'select-shell'
  | 'toolbar';

export function canvasUiAttributes(
  element: CanvasUIElement,
  options: {
    active?: boolean;
    disabled?: boolean;
    variant?: string;
  } = {},
) {
  return {
    'data-canvas-ui': element,
    'data-canvas-ui-version': CANVAS_UI_SYSTEM_VERSION,
    'data-canvas-active': options.active ? 'true' : undefined,
    'data-canvas-disabled': options.disabled ? 'true' : undefined,
    'data-canvas-variant': options.variant && options.variant !== 'default' ? options.variant : undefined,
  };
}

