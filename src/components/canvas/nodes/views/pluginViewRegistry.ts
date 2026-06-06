import type { CanvasNodeType } from '../../../../types';
import {
  getCanvasNodePluginManifestEntry,
  canvasNodePluginManifest,
} from '../../../../canvas/nodes/pluginManifest';
import {
  getCanvasNodeView as getRegisteredCanvasNodeView,
  getCanvasNodeViews as getRegisteredCanvasNodeViews,
} from './registry';

export function getCanvasNodePluginView(type: CanvasNodeType) {
  const manifest = getCanvasNodePluginManifestEntry(type);
  const view = getRegisteredCanvasNodeView(type);
  return {
    manifest,
    view,
    hasRegisteredView: Boolean(view),
    usesCardFallback: manifest?.viewStatus === 'card-fallback',
  };
}

export function getCanvasNodePluginViews() {
  const entries = canvasNodePluginManifest.nodes;
  return {
    summary: {
      version: canvasNodePluginManifest.version,
      nodeCount: entries.length,
      registeredViewCount: entries.filter((entry) => entry.viewStatus === 'registered').length,
      cardFallbackViewCount: entries.filter((entry) => entry.viewStatus === 'card-fallback').length,
    },
    registeredViews: getRegisteredCanvasNodeViews(),
  };
}

export function getCanvasNodeView(type: CanvasNodeType) {
  return getCanvasNodePluginView(type).view;
}

export function getCanvasNodeViews() {
  return getRegisteredCanvasNodeViews();
}
