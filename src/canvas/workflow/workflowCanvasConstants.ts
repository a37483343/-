import { PORTS } from '../nodeRegistry';
import type { CanvasImageRendererKind } from '../image-layer/types';
import type { CanvasSize } from '../../types';

export const WHEEL_ZOOM_INTENSITY = 0.0018;
export const BUTTON_ZOOM_FACTOR = 1.12;
export const CANVAS_SAFE_AREA_EDGE_MARGIN = 24;
export const CANVAS_SAFE_AREA_MARGIN = 18;
export const MINIMAP_MIN_WIDTH = 3200;
export const MINIMAP_MIN_HEIGHT = 2200;
export const MINIMAP_PADDING = 420;
export const SNAP_THRESHOLD_SCREEN = 14;
export const GRID_SNAP_THRESHOLD_SCREEN = 8;
export const NODE_SNAP_PRIORITY_BIAS_SCREEN = 8;
export const SNAP_GRID_SIZE = 32;
export const CANVAS_CULLING_NODE_THRESHOLD = 80;
export const CANVAS_IMAGE_CULLING_NODE_THRESHOLD = 4;
export const CANVAS_LOW_EFFECT_IMAGE_NODE_THRESHOLD = 4;
export const CANVAS_UI_SESSION_KEY = 'dark-ai-canvas-ui-session-v1';
export const CANVAS_CULLING_OVERSCAN_SCREEN = 1400;
export const CANVAS_IMAGE_CULLING_OVERSCAN_SCREEN = 420;
export const CANVAS_IMAGE_CULLING_OVERSCAN_MIN_SCREEN = 320;
export const CANVAS_IMAGE_CULLING_OVERSCAN_MAX_SCREEN = 720;
export const CANVAS_DENSE_IMAGE_CULLING_OVERSCAN_MAX_SCREEN = 520;
export const CANVAS_DENSE_IMAGE_CULLING_NODE_THRESHOLD = 40;
export const CANVAS_EDGE_CULLING_PADDING = 360;
export const PAN_CULLING_REFRESH_INTERVAL_MS = 125;
export const PAN_CULLING_REFRESH_MIN_SCREEN = 260;
export const PAN_CULLING_REFRESH_THRESHOLD_RATIO = 0.45;
export const PAN_CULLING_FREEZE_THRESHOLD_RATIO = 0.85;
export const FREEZE_CULLING_DURING_PAN = true;
export const NODE_SNAP_MAX_NODES = 200;
export const NODE_SNAP_MAX_IMAGES = 120;
export const NODE_DRAG_EDGE_SYNC_INTERVAL = 1;
export const MULTI_NODE_DRAG_EDGE_SYNC_INTERVAL = 2;
export const CANVAS_RASTER_IMAGE_LAYER_MIN_IMAGES = 16;
export const CANVAS_RASTER_IMAGE_LAYER_ENABLED = true;
export const CANVAS_RASTER_IMAGE_CULLING_NODE_THRESHOLD = 16;
export const CANVAS_RASTER_IMAGE_RENDERER: CanvasImageRendererKind = 'webgl';
export const AUTO_IMAGE_PREVIEW_NODE_SIZE: CanvasSize = { width: 760, height: 500 };
export const AUTO_IMAGE_PREVIEW_OFFSET_X = 120;
export const AUTO_IMAGE_PREVIEW_OFFSET_Y = 48;
export const CODEX_IMAGE_GENERATION_TIMEOUT_MS = 600000;
export const AGENT_COMPACT_NODE_SIZE: CanvasSize = { width: 240, height: 44 };
export const ENABLE_NODE_ALIGNMENT_SNAP_DURING_DRAG = true;
export const DROPPED_IMAGE_NODE_GAP = 32;
export const DROPPED_IMAGE_NODE_COLUMNS = 3;
export const SOURCE_HANDLE_OFFSET = 0;
export const TARGET_INPUT_OFFSET = 0;
export const KNOWLEDGE_PANEL_OPEN_KEY = 'dark-ai-knowledge-panel-open-v1';
export const CANVAS_THEME_MODE_KEY = 'dark-ai-canvas-theme-mode-v1';
export const CANVAS_PAN_MODE_KEY = 'dark-ai-canvas-pan-mode-v1';

export const GENERATOR_INPUT_PORTS = {
  generatorPromptIn: PORTS.generatorPromptIn,
  generatorReferencesIn: PORTS.generatorReferencesIn,
  imageIn: PORTS.imageIn,
} as const;
