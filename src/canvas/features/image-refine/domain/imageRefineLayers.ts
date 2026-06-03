import type {
  CanvasImageEditLayer,
  CanvasImageEditLayerBlendMode,
  CanvasImageEditLayerTransform,
  CanvasImageEditState,
} from '../../../../types';
import { serializeImageLayerTransform } from './layerTransform';

export type ImageRefineLayerMoveDirection = 'up' | 'down';

export function selectImageRefineLayer(state: CanvasImageEditState, layerId: string): CanvasImageEditState {
  return {
    ...state,
    activeLayerId: layerId,
  };
}

export function toggleImageRefineLayerVisibility(state: CanvasImageEditState, layerId: string): CanvasImageEditState {
  return {
    ...state,
    layers: state.layers.map((layer) => (
      layer.id === layerId ? { ...layer, visible: !layer.visible } : layer
    )),
  };
}

export function toggleImageRefineLayerLock(state: CanvasImageEditState, layerId: string): CanvasImageEditState {
  return {
    ...state,
    layers: state.layers.map((layer) => (
      layer.id === layerId ? { ...layer, locked: layer.locked ? undefined : true } : layer
    )),
  };
}

export function changeImageRefineLayerOpacity(
  state: CanvasImageEditState,
  layerId: string,
  opacity: number,
): CanvasImageEditState {
  const nextOpacity = Math.min(Math.max(opacity, 0), 1);
  return {
    ...state,
    layers: state.layers.map((layer) => (
      layer.id === layerId ? { ...layer, opacity: nextOpacity } : layer
    )),
  };
}

export function changeImageRefineLayerBlendMode(
  state: CanvasImageEditState,
  layerId: string,
  blendMode: CanvasImageEditLayerBlendMode,
): CanvasImageEditState {
  return {
    ...state,
    layers: state.layers.map((layer) => (
      layer.id === layerId ? { ...layer, blendMode: blendMode === 'normal' ? undefined : blendMode } : layer
    )),
  };
}

export function removeImageRefineLayer(state: CanvasImageEditState, layerId: string): CanvasImageEditState | undefined {
  if (state.layers.length <= 1) {
    return undefined;
  }
  const nextLayers = state.layers.filter((layer) => layer.id !== layerId || layer.locked);
  const nextActiveLayerId = nextLayers.some((layer) => layer.id === state.activeLayerId)
    ? state.activeLayerId
    : nextLayers.at(-1)?.id;
  return {
    ...state,
    layers: nextLayers,
    activeLayerId: nextActiveLayerId,
  };
}

export function renameImageRefineLayer(
  state: CanvasImageEditState,
  layerId: string,
  name: string,
): CanvasImageEditState | undefined {
  const cleanName = name.trim();
  const currentLayer = state.layers.find((layer) => layer.id === layerId);
  if (!cleanName || currentLayer?.name === cleanName) {
    return undefined;
  }
  return {
    ...state,
    layers: state.layers.map((layer) => (
      layer.id === layerId ? { ...layer, name: cleanName } : layer
    )),
  };
}

export function duplicateImageRefineLayer(
  state: CanvasImageEditState,
  layerId: string,
  options: { id: string; createdAt: string },
): CanvasImageEditState | undefined {
  const layerIndex = state.layers.findIndex((layer) => layer.id === layerId);
  const sourceLayer = state.layers[layerIndex];
  if (!sourceLayer) {
    return undefined;
  }

  const duplicateLayer: CanvasImageEditLayer = {
    ...sourceLayer,
    id: options.id,
    name: `${sourceLayer.name.replace(/\s+副本(?:\s+\d+)?$/, '')} 副本`,
    locked: false,
    createdAt: options.createdAt,
  };
  const nextLayers = [...state.layers];
  nextLayers.splice(layerIndex + 1, 0, duplicateLayer);
  return {
    ...state,
    layers: nextLayers,
    activeLayerId: duplicateLayer.id,
  };
}

export function moveImageRefineLayer(
  state: CanvasImageEditState,
  layerId: string,
  direction: ImageRefineLayerMoveDirection,
): CanvasImageEditState | undefined {
  const layerIndex = state.layers.findIndex((layer) => layer.id === layerId);
  const sourceLayer = state.layers[layerIndex];
  const targetIndex = direction === 'up' ? layerIndex + 1 : layerIndex - 1;
  const targetLayer = state.layers[targetIndex];
  if (!sourceLayer || sourceLayer.locked || !targetLayer || targetLayer.locked) {
    return undefined;
  }

  const nextLayers = [...state.layers];
  nextLayers[layerIndex] = targetLayer;
  nextLayers[targetIndex] = sourceLayer;
  return {
    ...state,
    layers: nextLayers,
    activeLayerId: sourceLayer.id,
  };
}

export function setImageRefineLayerTransform(
  state: CanvasImageEditState,
  layerId: string,
  transform: CanvasImageEditLayerTransform | undefined,
): CanvasImageEditState {
  return {
    ...state,
    layers: state.layers.map((layer) => (
      layer.id === layerId
        ? { ...layer, transform: serializeImageLayerTransform(transform) }
        : layer
    )),
    activeLayerId: layerId,
  };
}
