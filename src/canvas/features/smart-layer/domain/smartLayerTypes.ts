export const SMART_LAYER_SCHEMA_VERSION = 1 as const;

export type SmartLayerProcessingStatus =
  | 'idle'
  | 'queued'
  | 'analyzing'
  | 'segmenting'
  | 'repairing-background'
  | 'composing'
  | 'ready'
  | 'needs-review'
  | 'error';

export interface SmartLayerBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SmartLayerTransform {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  flipX?: boolean;
  flipY?: boolean;
}

export type SmartLayerBlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'soft-light'
  | 'darken'
  | 'lighten';

export interface SmartLayerBase {
  id: string;
  name: string;
  visible: boolean;
  locked?: boolean;
  opacity: number;
  blendMode?: SmartLayerBlendMode;
  transform: SmartLayerTransform;
  createdAt: string;
  updatedAt: string;
}

export interface SmartLayerBackground extends SmartLayerBase {
  type: 'background';
  assetId: string;
  repaired: boolean;
}

export interface SmartLayerObject extends SmartLayerBase {
  type: 'object';
  assetId: string;
  maskAssetId?: string;
  originalBounds: SmartLayerBounds;
  confidence: number;
  semanticLabel?: string;
}

export interface SmartLayerTextStyle {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  fontStyle?: 'normal' | 'italic';
  color: string;
  textAlign: 'left' | 'center' | 'right';
  lineHeight: number;
  letterSpacing: number;
}

export interface SmartLayerText extends SmartLayerBase {
  type: 'text';
  text: string;
  originalText: string;
  bounds: SmartLayerBounds;
  polygon?: Array<{ x: number; y: number }>;
  style: SmartLayerTextStyle;
  confidence: number;
  originalRasterAssetId?: string;
  useOriginalRaster?: boolean;
}

export interface SmartLayerGroup extends SmartLayerBase {
  type: 'group';
  childLayerIds: string[];
}

export interface SmartLayerObjectCandidate {
  id: string;
  label: string;
  bounds: SmartLayerBounds;
  confidence: number;
  editable: boolean;
}

export interface SmartLayerAnalysisSnapshot {
  providerLabel: string;
  model: string;
  textCandidateCount: number;
  objectCandidates: SmartLayerObjectCandidate[];
  warnings: string[];
  createdAt: string;
}

export type SmartLayerDocumentLayer =
  | SmartLayerBackground
  | SmartLayerObject
  | SmartLayerText
  | SmartLayerGroup;

export interface SmartLayerDocument {
  id: string;
  projectId: string;
  schemaVersion: typeof SMART_LAYER_SCHEMA_VERSION;
  sourceAssetId: string;
  sourceHash?: string;
  width: number;
  height: number;
  revision: number;
  layers: SmartLayerDocumentLayer[];
  selectedLayerIds?: string[];
  previewAssetId?: string;
  analysis?: SmartLayerAnalysisSnapshot;
  createdAt: string;
  updatedAt: string;
}

export interface SmartLayerJobState {
  id: string;
  phase: SmartLayerProcessingStatus;
  progress: number;
  message?: string;
  startedAt: string;
  updatedAt: string;
  completedAt?: string;
  error?: string;
}

export interface CanvasSmartLayerState {
  schemaVersion: typeof SMART_LAYER_SCHEMA_VERSION;
  sourceAssetId?: string;
  sourceHash?: string;
  documentId?: string;
  previewAssetId?: string;
  status: SmartLayerProcessingStatus;
  job?: SmartLayerJobState;
  analysisProviderId?: string;
  analysisModel?: string;
  inpaintProviderId?: string;
  inpaintModel?: string;
  layerCount?: number;
  textLayerCount?: number;
  objectLayerCount?: number;
  needsReviewCount?: number;
  lastCompletedAt?: string;
}

export function defaultSmartLayerTransform(): SmartLayerTransform {
  return {
    x: 0,
    y: 0,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
  };
}
