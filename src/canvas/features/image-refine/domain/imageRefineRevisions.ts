import type {
  CanvasImageEditLayer,
  CanvasImageEditRevision,
  CanvasImageEditState,
} from '../../../../types';
import { uniqueImageRefineStrings } from './imageRefineState';

export interface ImageRefineRevisionAsset {
  id: string;
  createdAt?: string;
}

export interface CreateImageRefineRevisionsInput {
  afterAssets: ImageRefineRevisionAsset[];
  beforeAssetId: string;
  prompt: string;
  editMode: CanvasImageEditRevision['editMode'];
  providerLabel?: string;
  model?: string;
  maskSnapshotId?: string;
  fallbackCreatedAt: string;
  createRevisionId: () => string;
}

export function createImageRefineRevisions(input: CreateImageRefineRevisionsInput): CanvasImageEditRevision[] {
  return input.afterAssets.map((asset) => ({
    id: input.createRevisionId(),
    beforeAssetId: input.beforeAssetId,
    afterAssetId: asset.id,
    prompt: input.prompt,
    editMode: input.editMode,
    providerLabel: input.providerLabel,
    model: input.model,
    maskSnapshotId: input.maskSnapshotId,
    createdAt: asset.createdAt || input.fallbackCreatedAt,
  }));
}

export function appendImageRefineRevisionResults(
  state: CanvasImageEditState,
  input: {
    resultLayers: CanvasImageEditLayer[];
    resultAssetIds: string[];
    revisions: CanvasImageEditRevision[];
    maxRevisions?: number;
  },
): CanvasImageEditState {
  return {
    ...state,
    layers: [...state.layers, ...input.resultLayers],
    activeLayerId: input.resultLayers.at(-1)?.id ?? state.activeLayerId,
    resultAssetIds: uniqueImageRefineStrings([...(state.resultAssetIds ?? []), ...input.resultAssetIds]),
    revisions: [...(state.revisions ?? []), ...input.revisions].slice(-(input.maxRevisions ?? 30)),
    activeRevisionId: input.revisions.at(-1)?.id ?? state.activeRevisionId,
  };
}

export function activateImageRefineRevision(
  state: CanvasImageEditState,
  revisionId: string,
): CanvasImageEditState {
  return {
    ...state,
    activeRevisionId: revisionId,
  };
}

export function rollbackImageRefineRevision(
  state: CanvasImageEditState,
  input: {
    revisionId: string;
    afterAssetId: string;
    rollbackLayer: CanvasImageEditLayer;
  },
): CanvasImageEditState {
  const nextLayers = state.layers.map((layer) => (
    layer.assetId === input.afterAssetId ? { ...layer, visible: false } : layer
  ));
  return {
    ...state,
    layers: [...nextLayers, input.rollbackLayer],
    activeLayerId: input.rollbackLayer.id,
    activeRevisionId: input.revisionId,
  };
}

export function useImageRefineRevisionResult(
  state: CanvasImageEditState,
  input: {
    revisionId: string;
    afterAssetId: string;
    createResultLayer: () => CanvasImageEditLayer;
  },
): CanvasImageEditState {
  const existingLayer = state.layers.find((layer) => layer.assetId === input.afterAssetId);
  const resultLayer = existingLayer ?? input.createResultLayer();
  const nextLayers = existingLayer
    ? state.layers.map((layer) => (
        layer.id === existingLayer.id ? { ...layer, visible: true } : layer
      ))
    : [...state.layers, resultLayer];
  return {
    ...state,
    layers: nextLayers,
    activeLayerId: resultLayer.id,
    activeRevisionId: input.revisionId,
    resultAssetIds: uniqueImageRefineStrings([...(state.resultAssetIds ?? []), input.afterAssetId]),
  };
}
