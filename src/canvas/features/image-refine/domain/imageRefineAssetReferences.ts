import type { CanvasImageEditState } from '../../../../types';
import { uniqueImageRefineStrings } from './imageRefineState';

export function imageRefineLayerAssetIds(editState: CanvasImageEditState) {
  return uniqueImageRefineStrings(editState.layers.map((layer) => layer.assetId));
}

export function imageRefineRevisionAssetIds(editState: CanvasImageEditState) {
  return uniqueImageRefineStrings((editState.revisions ?? []).flatMap((revision) => [
    revision.beforeAssetId,
    revision.afterAssetId,
  ]));
}

export function imageRefineWorkflowAssetIds(editState: CanvasImageEditState) {
  return uniqueImageRefineStrings([
    ...imageRefineLayerAssetIds(editState),
    ...(editState.resultAssetIds ?? []),
    ...imageRefineRevisionAssetIds(editState),
  ]);
}
