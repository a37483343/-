import type { SmartLayerBounds, SmartLayerDocument, SmartLayerDocumentLayer, SmartLayerTransform } from './smartLayerTypes';

export type SmartLayerAlignment = 'left' | 'horizontal-center' | 'right' | 'top' | 'vertical-center' | 'bottom';
export type SmartLayerStackMove = 'forward' | 'backward' | 'front' | 'back';

function expandedLayerIds(document: SmartLayerDocument, layerIds: Iterable<string>) {
  const selected = new Set(layerIds);
  let changed = true;
  while (changed) {
    changed = false;
    document.layers.forEach((layer) => {
      if (layer.type !== 'group' || !selected.has(layer.id)) return;
      layer.childLayerIds.forEach((childId) => {
        if (!selected.has(childId)) {
          selected.add(childId);
          changed = true;
        }
      });
    });
  }
  return selected;
}

function layerBounds(layer: SmartLayerDocumentLayer): SmartLayerBounds | undefined {
  if (layer.type === 'text') return layer.bounds;
  if (layer.type === 'object') return layer.originalBounds;
  return undefined;
}

function transformedBounds(layer: SmartLayerDocumentLayer) {
  const bounds = layerBounds(layer);
  if (!bounds) return undefined;
  return {
    x: bounds.x + layer.transform.x,
    y: bounds.y + layer.transform.y,
    width: bounds.width * layer.transform.scaleX,
    height: bounds.height * layer.transform.scaleY,
  };
}

function withRevision(document: SmartLayerDocument, layers: SmartLayerDocumentLayer[], now: string) {
  return {
    ...document,
    layers,
    revision: document.revision + 1,
    updatedAt: now,
  };
}

export function selectSmartLayers(document: SmartLayerDocument, layerIds: string[]) {
  const validIds = new Set(document.layers.filter((layer) => layer.type !== 'background').map((layer) => layer.id));
  const selectedLayerIds = Array.from(new Set(layerIds.filter((id) => validIds.has(id))));
  return { ...document, selectedLayerIds };
}

export function patchSmartLayer(
  document: SmartLayerDocument,
  layerId: string,
  patch: Partial<SmartLayerDocumentLayer>,
  now = new Date().toISOString(),
) {
  const target = document.layers.find((layer) => layer.id === layerId);
  const targetIds = target?.type === 'group'
    ? expandedLayerIds(document, [layerId])
    : new Set([layerId]);
  let changed = false;
  const layers = document.layers.map((layer) => {
    const propagatedGroupState = target?.type === 'group' && layer.id !== layerId && (
      patch.visible !== undefined || patch.locked !== undefined
    );
    if (!targetIds.has(layer.id) || (layer.locked && layer.id !== layerId && !propagatedGroupState)) return layer;
    changed = true;
    const childPatch = layer.id === layerId
      ? patch
      : {
          ...(patch.visible !== undefined ? { visible: patch.visible } : {}),
          ...(patch.locked !== undefined ? { locked: patch.locked } : {}),
        };
    return { ...layer, ...childPatch, id: layer.id, type: layer.type, updatedAt: now } as SmartLayerDocumentLayer;
  });
  return changed ? withRevision(document, layers, now) : document;
}

export function patchSelectedSmartLayerTransforms(
  document: SmartLayerDocument,
  patcher: (transform: SmartLayerTransform, layer: SmartLayerDocumentLayer) => SmartLayerTransform,
  now = new Date().toISOString(),
) {
  const selected = expandedLayerIds(document, document.selectedLayerIds ?? []);
  if (!selected.size) return document;
  let changed = false;
  const layers = document.layers.map((layer) => {
    if (!selected.has(layer.id) || layer.locked) return layer;
    changed = true;
    return { ...layer, transform: patcher(layer.transform, layer), updatedAt: now };
  });
  return changed ? withRevision(document, layers, now) : document;
}

export function moveSelectedSmartLayers(
  document: SmartLayerDocument,
  deltaX: number,
  deltaY: number,
  now = new Date().toISOString(),
) {
  return patchSelectedSmartLayerTransforms(document, (transform) => ({
    ...transform,
    x: Math.min(2, Math.max(-2, transform.x + deltaX)),
    y: Math.min(2, Math.max(-2, transform.y + deltaY)),
  }), now);
}

export function alignSelectedSmartLayers(
  document: SmartLayerDocument,
  alignment: SmartLayerAlignment,
  now = new Date().toISOString(),
) {
  const selectedIds = expandedLayerIds(document, document.selectedLayerIds ?? []);
  const selected = document.layers.filter((layer) => (
    selectedIds.has(layer.id) && !layer.locked && transformedBounds(layer)
  ));
  if (selected.length < 2) return document;
  const bounds = selected.map((layer) => transformedBounds(layer)!);
  const left = Math.min(...bounds.map((item) => item.x));
  const right = Math.max(...bounds.map((item) => item.x + item.width));
  const top = Math.min(...bounds.map((item) => item.y));
  const bottom = Math.max(...bounds.map((item) => item.y + item.height));
  const centerX = (left + right) / 2;
  const centerY = (top + bottom) / 2;
  const alignedIds = new Set(selected.map((layer) => layer.id));
  const layers = document.layers.map((layer) => {
    if (!alignedIds.has(layer.id)) return layer;
    const current = transformedBounds(layer)!;
    let deltaX = 0;
    let deltaY = 0;
    if (alignment === 'left') deltaX = left - current.x;
    if (alignment === 'horizontal-center') deltaX = centerX - (current.x + current.width / 2);
    if (alignment === 'right') deltaX = right - (current.x + current.width);
    if (alignment === 'top') deltaY = top - current.y;
    if (alignment === 'vertical-center') deltaY = centerY - (current.y + current.height / 2);
    if (alignment === 'bottom') deltaY = bottom - (current.y + current.height);
    return {
      ...layer,
      transform: {
        ...layer.transform,
        x: layer.transform.x + deltaX,
        y: layer.transform.y + deltaY,
      },
      updatedAt: now,
    };
  });
  return withRevision(document, layers, now);
}

export function removeSelectedSmartLayers(document: SmartLayerDocument, now = new Date().toISOString()) {
  const selected = expandedLayerIds(document, document.selectedLayerIds ?? []);
  const retained = document.layers.filter((layer) => layer.type === 'background' || layer.locked || !selected.has(layer.id));
  const retainedIds = new Set(retained.map((layer) => layer.id));
  const layers: SmartLayerDocumentLayer[] = [];
  retained.forEach((layer) => {
    if (layer.type !== 'group') {
      layers.push(layer);
      return;
    }
    const childLayerIds = layer.childLayerIds.filter((childId) => retainedIds.has(childId));
    if (childLayerIds.length) layers.push({ ...layer, childLayerIds, updatedAt: now });
  });
  if (layers.length === document.layers.length) return document;
  return {
    ...withRevision(document, layers, now),
    selectedLayerIds: [],
  };
}

function uniqueGroupId(document: SmartLayerDocument) {
  const base = `group-${document.revision + 1}`;
  const ids = new Set(document.layers.map((layer) => layer.id));
  if (!ids.has(base)) return base;
  let index = 2;
  while (ids.has(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

export function groupSelectedSmartLayers(
  document: SmartLayerDocument,
  name = '图层组',
  now = new Date().toISOString(),
) {
  const selectedIds = new Set(document.selectedLayerIds ?? []);
  const childLayerIds = document.layers
    .filter((layer) => selectedIds.has(layer.id) && layer.type !== 'background' && layer.type !== 'group')
    .map((layer) => layer.id);
  if (childLayerIds.length < 2) return document;
  const groupId = uniqueGroupId(document);
  const highestChildIndex = Math.max(...childLayerIds.map((id) => document.layers.findIndex((layer) => layer.id === id)));
  const layers = [...document.layers];
  layers.splice(highestChildIndex + 1, 0, {
    id: groupId,
    type: 'group',
    name,
    childLayerIds,
    visible: true,
    locked: false,
    opacity: 1,
    transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
    createdAt: now,
    updatedAt: now,
  });
  return {
    ...withRevision(document, layers, now),
    selectedLayerIds: [groupId],
  };
}

export function ungroupSelectedSmartLayers(document: SmartLayerDocument, now = new Date().toISOString()) {
  const selected = new Set(document.selectedLayerIds ?? []);
  const selectedGroups = document.layers.filter((layer): layer is Extract<SmartLayerDocumentLayer, { type: 'group' }> => (
    layer.type === 'group' && selected.has(layer.id)
  ));
  if (!selectedGroups.length) return document;
  const childLayerIds = selectedGroups.flatMap((group) => group.childLayerIds);
  const layers = document.layers.filter((layer) => !selectedGroups.some((group) => group.id === layer.id));
  return {
    ...withRevision(document, layers, now),
    selectedLayerIds: Array.from(new Set(childLayerIds)),
  };
}

export function moveSelectedSmartLayersInStack(
  document: SmartLayerDocument,
  direction: SmartLayerStackMove,
  now = new Date().toISOString(),
) {
  const selected = expandedLayerIds(document, document.selectedLayerIds ?? []);
  if (!selected.size) return document;
  const backgroundLayers = document.layers.filter((layer) => layer.type === 'background');
  const movable = document.layers.filter((layer) => layer.type !== 'background');
  const before = movable.map((layer) => layer.id).join('|');
  if (direction === 'front') {
    movable.sort((left, right) => Number(selected.has(left.id)) - Number(selected.has(right.id)));
  } else if (direction === 'back') {
    movable.sort((left, right) => Number(selected.has(right.id)) - Number(selected.has(left.id)));
  } else if (direction === 'forward') {
    for (let index = movable.length - 2; index >= 0; index -= 1) {
      if (selected.has(movable[index].id) && !selected.has(movable[index + 1].id)) {
        [movable[index], movable[index + 1]] = [movable[index + 1], movable[index]];
      }
    }
  } else {
    for (let index = 1; index < movable.length; index += 1) {
      if (selected.has(movable[index].id) && !selected.has(movable[index - 1].id)) {
        [movable[index], movable[index - 1]] = [movable[index - 1], movable[index]];
      }
    }
  }
  if (before === movable.map((layer) => layer.id).join('|')) return document;
  return withRevision(document, [...backgroundLayers, ...movable], now);
}
