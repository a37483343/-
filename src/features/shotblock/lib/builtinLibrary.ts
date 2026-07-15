/**
 * Built-in starter model library (libtv parity: 云端资产库 — same UX, no
 * backend): curated CC0 GLBs shipped with the app under public/library/.
 * Props reference them as `builtin:<id>` asset ids, so shared project JSON
 * resolves the same models on any machine. Credits: public/library/CREDITS.md.
 */

export const BUILTIN_PREFIX = 'builtin:';

export interface BuiltinModel {
  id: string;
  label: string;
  category: '角色' | '建筑' | '载具' | '街景';
  file: string;
  sizeKB: number;
}

export const BUILTIN_MODELS: BuiltinModel[] = [
  { id: 'character', label: '角色素模', category: '角色', file: 'character.glb', sizeKB: 86 },
  { id: 'building-a', label: '小楼 A', category: '建筑', file: 'building-a.glb', sizeKB: 39 },
  { id: 'building-b', label: '小楼 B', category: '建筑', file: 'building-b.glb', sizeKB: 49 },
  { id: 'garage', label: '车库', category: '建筑', file: 'garage.glb', sizeKB: 19 },
  { id: 'tents', label: '帐篷集市', category: '建筑', file: 'tents.glb', sizeKB: 164 },
  { id: 'truck-red', label: '皮卡车', category: '载具', file: 'truck-red.glb', sizeKB: 90 },
  { id: 'motorcycle', label: '摩托车', category: '载具', file: 'motorcycle.glb', sizeKB: 95 },
  { id: 'trees', label: '树丛', category: '街景', file: 'trees.glb', sizeKB: 37 },
  { id: 'fountain', label: '喷泉广场', category: '街景', file: 'fountain.glb', sizeKB: 14 },
  { id: 'street-lightposts', label: '路灯街道', category: '街景', file: 'street-lightposts.glb', sizeKB: 18 },
];

export const BUILTIN_CATEGORIES = ['角色', '建筑', '载具', '街景'] as const;

export function isBuiltinAssetId(assetId: string): boolean {
  return assetId.startsWith(BUILTIN_PREFIX);
}

export function builtinModelFor(assetId: string): BuiltinModel | undefined {
  if (!isBuiltinAssetId(assetId)) return undefined;
  const id = assetId.slice(BUILTIN_PREFIX.length);
  return BUILTIN_MODELS.find((m) => m.id === id);
}

/** Same-origin URL for a built-in model file (vite base-aware). */
export function builtinModelUrl(model: BuiltinModel): string {
  return `${import.meta.env.BASE_URL}library/models/${model.file}`;
}
