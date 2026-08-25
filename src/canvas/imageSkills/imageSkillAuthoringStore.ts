import { useSyncExternalStore } from 'react';
import { MAX_IMAGE_GENERATION_COUNT } from '../imageGenerationLimits';
import {
  normalizeImageSkillPlatform,
  type ImageSkillDefinition,
} from './imageSkillRegistry';
import { inferImageSkillSequenceSpec } from './imageSkillOutputSpec';
import { readRawStorage, readStorage, writeStorage } from '../../utils/storage';
import {
  readImageSkillAuthoringIndexedDbState,
  writeImageSkillAuthoringIndexedDbState,
} from './imageSkillAuthoringIndexedDb';

export const IMAGE_SKILL_AUTHORING_STORAGE_KEY = 'canvas-image-skill-authoring-v1';
export const IMAGE_SKILL_AUTHORING_EVENT = 'canvas-image-skill-authoring-changed';
const IMAGE_SKILL_PACKAGE_SCHEMA = 'canvas-image-skill-package';

export interface LocalImageSkillRecord {
  id: string;
  draft: ImageSkillDefinition;
  published?: ImageSkillDefinition;
  overridesBundled?: boolean;
  /** Hides a bundled Skill from the operations workspace without deleting its definition. */
  hiddenBundled?: boolean;
  /** A record created only to remember bundled-Skill visibility. */
  bundledVisibilityOnly?: boolean;
  createdAt: number;
  updatedAt: number;
  publishedAt?: number;
}

interface ImageSkillAuthoringState {
  version: 1;
  records: LocalImageSkillRecord[];
}

interface PersistedImageSkillAuthoringState {
  version: 2;
  revision?: number;
  records: Record<string, unknown>[];
}

export interface ImageSkillPackage {
  schema: typeof IMAGE_SKILL_PACKAGE_SCHEMA;
  version: 1;
  exportedAt: number;
  skills: ImageSkillDefinition[];
}

const IMAGE_SKILL_CATEGORIES = new Set(['ecommerce', 'social', 'brand', 'creative', 'general']);
const IMAGE_SKILL_ICONS = new Set([
  'scene',
  'square',
  'cover',
  'variants',
  'resize',
  'detail',
  'brand',
  'creative',
  'conversation',
  'diagnosis',
  'skill',
]);
const IMAGE_SKILL_ASPECT_RATIOS = new Set(['auto', '1:1', '2:3', '3:4', '4:3', '16:9', '9:16']);
const IMAGE_SKILL_SIZES = new Set(['1K', '2K', '4K']);

function cloneDefinition(definition: ImageSkillDefinition): ImageSkillDefinition {
  return {
    ...definition,
    planPolicy: definition.planPolicy ? { ...definition.planPolicy } : undefined,
    assistantPolicy: definition.assistantPolicy ? {
      ...definition.assistantPolicy,
      acceptedImageRoles: definition.assistantPolicy.acceptedImageRoles
        ? [...definition.assistantPolicy.acceptedImageRoles]
        : undefined,
      requiredFacts: definition.assistantPolicy.requiredFacts
        ? [...definition.assistantPolicy.requiredFacts]
        : undefined,
      optionalFacts: definition.assistantPolicy.optionalFacts
        ? [...definition.assistantPolicy.optionalFacts]
        : undefined,
    } : undefined,
    outputPolicy: definition.outputPolicy ? { ...definition.outputPolicy } : undefined,
  };
}

function createDefinitionPatch(
  base: ImageSkillDefinition,
  target: ImageSkillDefinition,
) {
  const baseRecord = base as unknown as Record<string, unknown>;
  const targetRecord = target as unknown as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  new Set([...Object.keys(baseRecord), ...Object.keys(targetRecord)]).forEach((key) => {
    if (JSON.stringify(baseRecord[key]) === JSON.stringify(targetRecord[key])) return;
    patch[key] = key in targetRecord ? targetRecord[key] : null;
  });
  return patch;
}

function applyDefinitionPatch(
  base: ImageSkillDefinition,
  patch: Record<string, unknown>,
) {
  const result: Record<string, unknown> = { ...base };
  Object.entries(patch).forEach(([key, value]) => {
    if (value === null) delete result[key];
    else result[key] = value;
  });
  return result;
}

function compactRecordForStorage(record: LocalImageSkillRecord) {
  const { published, ...rest } = record;
  if (!published) return rest as unknown as Record<string, unknown>;
  const publishedPatch = createDefinitionPatch(record.draft, published);
  return {
    ...rest,
    published: true,
    ...(Object.keys(publishedPatch).length ? { publishedPatch } : {}),
  } as Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function textValue(value: unknown, fallback: string, maxLength: number | null = 4000) {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  const normalized = value.trim();
  return maxLength === null ? normalized : normalized.slice(0, maxLength);
}

function optionalTextValue(value: unknown, maxLength = 80) {
  return typeof value === 'string' && value.trim()
    ? value.trim().slice(0, maxLength)
    : undefined;
}

export function normalizeLocalImageSkillDefinition(
  value: unknown,
  fallbackId = createLocalImageSkillId(),
): ImageSkillDefinition | undefined {
  if (!isRecord(value)) return undefined;

  const id = textValue(value.id, fallbackId, 120).replace(/[^a-zA-Z0-9_-]/g, '-');
  const category = IMAGE_SKILL_CATEGORIES.has(String(value.category))
    ? value.category as ImageSkillDefinition['category']
    : 'creative';
  const icon = IMAGE_SKILL_ICONS.has(String(value.icon))
    ? value.icon as ImageSkillDefinition['icon']
    : 'creative';
  const instruction = textValue(value.instruction, '描述生成目标、必须保留的内容和禁止出现的内容。', null);
  const finishedCoverSkill = /完整成品封面|complete finished cover/i.test(instruction);
  const storedAspectRatio = IMAGE_SKILL_ASPECT_RATIOS.has(String(value.defaultAspectRatio))
    ? value.defaultAspectRatio as ImageSkillDefinition['defaultAspectRatio']
    : '1:1';
  const defaultAspectRatio = finishedCoverSkill
    && storedAspectRatio === '1:1'
    && /小红书[\s\S]{0,80}3\s*:\s*4|3\s*:\s*4[\s\S]{0,80}小红书/i.test(instruction)
    ? '3:4'
    : storedAspectRatio;
  const defaultImageSize = IMAGE_SKILL_SIZES.has(String(value.defaultImageSize))
    ? value.defaultImageSize as ImageSkillDefinition['defaultImageSize']
    : '2K';
  const kind = value.kind === 'prompt-diagnosis' ? 'prompt-diagnosis' as const : undefined;
  const planPolicySource = isRecord(value.planPolicy) ? value.planPolicy : undefined;
  const assistantPolicySource = isRecord(value.assistantPolicy) ? value.assistantPolicy : undefined;
  const selectionMode = planPolicySource
    && ['single', 'multiple', 'all-required'].includes(String(planPolicySource.selectionMode))
    ? planPolicySource.selectionMode as NonNullable<ImageSkillDefinition['planPolicy']>['selectionMode']
    : undefined;
  const maxSelections = planPolicySource && Number.isFinite(planPolicySource.maxSelections)
    ? Math.min(4, Math.max(1, Math.round(planPolicySource.maxSelections as number)))
    : undefined;
  const acceptedImageRoles = assistantPolicySource && Array.isArray(assistantPolicySource.acceptedImageRoles)
    ? assistantPolicySource.acceptedImageRoles.filter((role): role is 'product' | 'style' | 'scene' => (
      role === 'product' || role === 'style' || role === 'scene'
    ))
    : undefined;
  const normalizeFactList = (factValue: unknown) => Array.isArray(factValue)
    ? factValue.flatMap((item) => optionalTextValue(item, 160) ?? []).slice(0, 12)
    : undefined;
  const assistantSolutionCount = assistantPolicySource && Number.isFinite(assistantPolicySource.solutionCount)
    ? Math.min(30, Math.max(1, Math.round(assistantPolicySource.solutionCount as number)))
    : undefined;
  const outputPolicySource = isRecord(value.outputPolicy) ? value.outputPolicy : undefined;
  const outputMode = outputPolicySource
    && ['auto', 'alternatives', 'sequence'].includes(String(outputPolicySource.mode))
    ? outputPolicySource.mode as NonNullable<ImageSkillDefinition['outputPolicy']>['mode']
    : undefined;
  const outputDefaultCount = outputPolicySource && Number.isFinite(outputPolicySource.defaultCount)
    ? Math.min(30, Math.max(1, Math.round(outputPolicySource.defaultCount as number)))
    : undefined;
  const outputMaxCount = outputPolicySource && Number.isFinite(outputPolicySource.maxCount)
    ? Math.min(30, Math.max(1, Math.round(outputPolicySource.maxCount as number)))
    : undefined;
  const outputCountOrigin = outputPolicySource
    && ['explicit', 'inferred', 'default'].includes(String(outputPolicySource.countOrigin))
    ? outputPolicySource.countOrigin as NonNullable<ImageSkillDefinition['outputPolicy']>['countOrigin']
    : undefined;
  const coverAssetId = optionalTextValue(value.coverAssetId, 180);
  const coverImageDataUrl = optionalTextValue(value.coverImageDataUrl, 240_000);
  const inferredOutputSpec = inferImageSkillSequenceSpec(instruction);
  const inferredRequiredSequence = inferredOutputSpec?.mode === 'sequence'
    ? inferredOutputSpec
    : undefined;
  const defaultOutput = value.defaultOutput === 'none' ? 'none' as const : 'image' as const;
  const effectiveOutputCount = inferredOutputSpec?.count ?? outputDefaultCount ?? 1;

  return {
    id,
    ...(kind ? { kind } : {}),
    version: Number.isFinite(value.version)
      ? Math.max(1, Math.round(value.version as number))
      : 1,
    title: textValue(value.title, '未命名技能', 48),
    shortTitle: textValue(value.shortTitle, '技能', 12),
    description: textValue(value.description, '填写这个技能面向运营人员的用途。', 120),
    category,
    categoryLabel: textValue(value.categoryLabel, '创意', 16),
    icon,
    instruction,
    briefLabel: textValue(value.briefLabel, '画面要求', 24),
    briefPlaceholder: textValue(value.briefPlaceholder, '填写本次任务的具体要求。', 180),
    defaultPlatform: normalizeImageSkillPlatform(value.defaultPlatform ?? 'xiaohongshu'),
    defaultStylePreset: 'none',
    defaultAspectRatio,
    defaultImageSize,
    defaultCount: Number.isFinite(value.defaultCount)
      ? Math.min(MAX_IMAGE_GENERATION_COUNT, Math.max(1, Math.round(value.defaultCount as number)))
      : 1,
    defaultOutput,
    referenceRecommended: value.referenceRecommended !== false,
    ...(coverAssetId ? { coverAssetId } : {}),
    ...(coverImageDataUrl ? { coverImageDataUrl } : {}),
    ...(selectionMode ? {
      planPolicy: {
        selectionMode,
        defaultSelection: planPolicySource?.defaultSelection === 'all' ? 'all' : 'first',
        ...(maxSelections ? { maxSelections } : {}),
      },
    } : defaultOutput === 'image' ? {
      planPolicy: inferredRequiredSequence
        ? { selectionMode: 'all-required', defaultSelection: 'all' }
        : { selectionMode: 'single', defaultSelection: 'first', maxSelections: 1 },
    } : {}),
    ...(inferredOutputSpec ? {
      outputPolicy: {
        mode: inferredOutputSpec.mode,
        unitLabel: inferredOutputSpec.unitLabel,
        countMode: 'fixed',
        countOrigin: 'inferred',
        defaultCount: inferredOutputSpec.count,
        maxCount: inferredOutputSpec.count,
      },
    } : outputMode ? {
      outputPolicy: {
        mode: outputMode,
        unitLabel: optionalTextValue(outputPolicySource?.unitLabel, 8),
        countMode: outputPolicySource?.countMode === 'fixed' ? 'fixed' : 'auto',
        ...(outputCountOrigin ? { countOrigin: outputCountOrigin } : {}),
        ...(outputDefaultCount ? { defaultCount: outputDefaultCount } : {}),
        ...(outputMaxCount ? { maxCount: outputMaxCount } : {}),
      },
    } : defaultOutput === 'image' ? {
      outputPolicy: {
        mode: 'auto',
        unitLabel: '张',
        countMode: 'auto',
        countOrigin: 'default',
        defaultCount: 1,
        maxCount: 30,
      },
    } : {}),
    ...(assistantPolicySource ? {
      assistantPolicy: {
        ...(typeof assistantPolicySource.visionRequired === 'boolean'
          ? { visionRequired: assistantPolicySource.visionRequired }
          : {}),
        ...(acceptedImageRoles?.length ? { acceptedImageRoles } : {}),
        ...(normalizeFactList(assistantPolicySource.requiredFacts)?.length
          ? { requiredFacts: normalizeFactList(assistantPolicySource.requiredFacts) }
          : {}),
        ...(normalizeFactList(assistantPolicySource.optionalFacts)?.length
          ? { optionalFacts: normalizeFactList(assistantPolicySource.optionalFacts) }
          : {}),
        ...(assistantPolicySource.clarificationStrategy === 'ask-if-missing'
          || assistantPolicySource.clarificationStrategy === 'confirm-before-run'
          || assistantPolicySource.clarificationStrategy === 'auto-run'
          ? { clarificationStrategy: assistantPolicySource.clarificationStrategy }
          : {}),
        ...(assistantSolutionCount ? { solutionCount: assistantSolutionCount } : {}),
        ...(typeof assistantPolicySource.hidePromptFromOperator === 'boolean'
          ? { hidePromptFromOperator: assistantPolicySource.hidePromptFromOperator }
          : {}),
      },
    } : defaultOutput === 'image' ? {
      assistantPolicy: {
        visionRequired: value.referenceRecommended !== false,
        acceptedImageRoles: ['product', 'style', 'scene'],
        clarificationStrategy: 'ask-if-missing',
        solutionCount: effectiveOutputCount,
        hidePromptFromOperator: true,
      },
    } : {}),
    ...(optionalTextValue(value.badge, 12) ? { badge: optionalTextValue(value.badge, 12) } : {}),
  };
}

function normalizeRecord(value: unknown): LocalImageSkillRecord | undefined {
  if (!isRecord(value)) return undefined;
  const draft = normalizeLocalImageSkillDefinition(value.draft, textValue(value.id, createLocalImageSkillId()));
  if (!draft) return undefined;
  const publishedSource = value.published === true
    ? isRecord(value.publishedPatch)
      ? applyDefinitionPatch(draft, value.publishedPatch)
      : draft
    : value.published;
  const published = normalizeLocalImageSkillDefinition(publishedSource, draft.id);
  const createdAt = Number.isFinite(value.createdAt) ? Number(value.createdAt) : Date.now();
  const updatedAt = Number.isFinite(value.updatedAt) ? Number(value.updatedAt) : createdAt;
  const publishedAt = Number.isFinite(value.publishedAt) ? Number(value.publishedAt) : undefined;
  return {
    id: draft.id,
    draft,
    ...(published ? { published } : {}),
    ...(value.overridesBundled === true ? { overridesBundled: true } : {}),
    ...(value.hiddenBundled === true ? { hiddenBundled: true } : {}),
    ...(value.bundledVisibilityOnly === true ? { bundledVisibilityOnly: true } : {}),
    createdAt,
    updatedAt,
    ...(publishedAt ? { publishedAt } : {}),
  };
}

function normalizeState(stored: unknown): ImageSkillAuthoringState {
  if (!isRecord(stored) || !Array.isArray(stored.records)) {
    return { version: 1, records: [] };
  }
  const records = stored.records
    .map(normalizeRecord)
    .filter((record): record is LocalImageSkillRecord => Boolean(record));
  return { version: 1, records };
}

function readState(): ImageSkillAuthoringState {
  return normalizeState(readStorage<unknown>(IMAGE_SKILL_AUTHORING_STORAGE_KEY, undefined));
}

function persistedStateRevision(value: unknown) {
  if (!isRecord(value)) return 0;
  if (Number.isFinite(value.revision)) return Number(value.revision);
  if (!Array.isArray(value.records)) return 0;
  return value.records.reduce((latest, item) => {
    if (!isRecord(item)) return latest;
    return Math.max(
      latest,
      Number.isFinite(item.updatedAt) ? Number(item.updatedAt) : 0,
      Number.isFinite(item.publishedAt) ? Number(item.publishedAt) : 0,
    );
  }, 0);
}

function createPersistedState(
  nextRecords: LocalImageSkillRecord[],
  revision: number,
): PersistedImageSkillAuthoringState {
  return {
    version: 2,
    revision,
    records: nextRecords.map(compactRecordForStorage),
  };
}

function nextAuthoringRevision(current: number) {
  return Math.max(Date.now(), current + 1);
}

let authoringStorageSnapshot = readRawStorage(IMAGE_SKILL_AUTHORING_STORAGE_KEY);
let authoringState = readState();
let authoringRevision = persistedStateRevision(
  readStorage<unknown>(IMAGE_SKILL_AUTHORING_STORAGE_KEY, undefined),
);
let indexedDbPrimary = false;
let indexedDbHydrationPromise: Promise<boolean> | undefined;
let recordsSnapshot: LocalImageSkillRecord[] = [];
let publishedSnapshot: ImageSkillDefinition[] = [];
let hiddenBundledSnapshot: string[] = [];
let websitePublishedSnapshot: ImageSkillDefinition[] = [];
let websitePublishedHydrated = false;
let websitePublishedRefreshPromise: Promise<ImageSkillDefinition[]> | undefined;

function applyState(nextState: ImageSkillAuthoringState) {
  authoringState = nextState;
  recordsSnapshot = nextState.records;
  publishedSnapshot = recordsSnapshot.flatMap((record) => (
    record.published ? [record.published] : []
  ));
  hiddenBundledSnapshot = recordsSnapshot
    .filter((record) => record.overridesBundled && record.hiddenBundled)
    .map((record) => record.id);
}

applyState(authoringState);

function syncAuthoringStateFromStorage() {
  const nextStorageSnapshot = readRawStorage(IMAGE_SKILL_AUTHORING_STORAGE_KEY);
  if (nextStorageSnapshot === authoringStorageSnapshot) return false;
  authoringStorageSnapshot = nextStorageSnapshot;
  const stored = readStorage<unknown>(IMAGE_SKILL_AUTHORING_STORAGE_KEY, undefined);
  const storedRevision = persistedStateRevision(stored);
  if (indexedDbPrimary && storedRevision < authoringRevision) return false;
  authoringRevision = storedRevision;
  indexedDbPrimary = false;
  applyState(normalizeState(stored));
  return true;
}

function dispatchAuthoringChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(IMAGE_SKILL_AUTHORING_EVENT));
  }
}

function setWebsitePublishedImageSkills(skills: ImageSkillDefinition[]) {
  websitePublishedSnapshot = skills.map(cloneDefinition);
  websitePublishedHydrated = true;
  dispatchAuthoringChanged();
}

function persistState(nextRecords: LocalImageSkillRecord[]) {
  const nextState: ImageSkillAuthoringState = { version: 1, records: nextRecords };
  const revision = nextAuthoringRevision(authoringRevision);
  const persistedState = createPersistedState(nextRecords, revision);
  if (typeof window !== 'undefined' && !writeStorage(IMAGE_SKILL_AUTHORING_STORAGE_KEY, persistedState)) {
    return false;
  }
  authoringStorageSnapshot = readRawStorage(IMAGE_SKILL_AUTHORING_STORAGE_KEY);
  authoringRevision = revision;
  indexedDbPrimary = false;
  applyState(nextState);
  void writeImageSkillAuthoringIndexedDbState(persistedState);
  dispatchAuthoringChanged();
  return true;
}

async function persistStateDurably(nextRecords: LocalImageSkillRecord[]) {
  if (persistState(nextRecords)) return true;
  const revision = nextAuthoringRevision(authoringRevision);
  const persistedState = createPersistedState(nextRecords, revision);
  if (!await writeImageSkillAuthoringIndexedDbState(persistedState)) return false;
  authoringRevision = revision;
  indexedDbPrimary = true;
  applyState({ version: 1, records: nextRecords });
  dispatchAuthoringChanged();
  return true;
}

export function hydrateImageSkillAuthoringStore() {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (indexedDbHydrationPromise) return indexedDbHydrationPromise;
  const hydration = readImageSkillAuthoringIndexedDbState().then((stored) => {
    if (!isRecord(stored) || !Array.isArray(stored.records)) return false;
    const storedRevision = persistedStateRevision(stored);
    if (storedRevision < authoringRevision) return false;
    const nextState = normalizeState(stored);
    const changed = JSON.stringify(nextState.records) !== JSON.stringify(recordsSnapshot);
    authoringRevision = storedRevision;
    indexedDbPrimary = true;
    applyState(nextState);
    if (changed) dispatchAuthoringChanged();
    return changed;
  }).catch(() => false);
  indexedDbHydrationPromise = hydration;
  void hydration.finally(() => {
    if (indexedDbHydrationPromise === hydration) indexedDbHydrationPromise = undefined;
  });
  return indexedDbHydrationPromise;
}

export function isImageSkillAuthoringUsingIndexedDb() {
  return indexedDbPrimary;
}

export function subscribeToImageSkillAuthoring(listener: () => void) {
  if (typeof window === 'undefined') return () => {};
  const syncFromStorage = () => {
    syncAuthoringStateFromStorage();
    listener();
  };
  const handleStorage = (event: StorageEvent) => {
    if (event.key !== IMAGE_SKILL_AUTHORING_STORAGE_KEY) return;
    syncFromStorage();
  };
  // The authoring view can mutate storage while the operations workbench is
  // unmounted, so reconcile once before subscribing to future changes.
  syncAuthoringStateFromStorage();
  void hydrateImageSkillAuthoringStore();
  window.addEventListener(IMAGE_SKILL_AUTHORING_EVENT, syncFromStorage);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(IMAGE_SKILL_AUTHORING_EVENT, syncFromStorage);
    window.removeEventListener('storage', handleStorage);
  };
}

export function getLocalImageSkillRecords() {
  syncAuthoringStateFromStorage();
  return recordsSnapshot;
}

export function getPublishedLocalImageSkills() {
  syncAuthoringStateFromStorage();
  return publishedSnapshot;
}

export function useLocalImageSkillRecords() {
  return useSyncExternalStore(subscribeToImageSkillAuthoring, getLocalImageSkillRecords, () => []);
}

export function usePublishedLocalImageSkills() {
  return useSyncExternalStore(subscribeToImageSkillAuthoring, getPublishedLocalImageSkills, () => []);
}

export function getWebsitePublishedImageSkills() {
  return websitePublishedSnapshot;
}

export function useWebsitePublishedImageSkills() {
  return useSyncExternalStore(subscribeToImageSkillAuthoring, getWebsitePublishedImageSkills, () => []);
}

export function refreshWebsitePublishedImageSkills() {
  if (typeof fetch === 'undefined') return Promise.resolve(websitePublishedSnapshot);
  if (websitePublishedRefreshPromise) return websitePublishedRefreshPromise;
  const refresh = fetch('/api/operations/image-skills', {
    credentials: 'same-origin',
    cache: 'no-store',
  })
    .then(async (response) => {
      if (!response.ok) throw new Error('网站 Skill 同步读取失败。');
      return response.json() as Promise<{ skills?: unknown[] }>;
    })
    .then((payload) => {
      const skills = Array.isArray(payload.skills)
        ? payload.skills.flatMap((item) => {
          const normalized = normalizeLocalImageSkillDefinition(item);
          return normalized ? [normalized] : [];
        })
        : [];
      setWebsitePublishedImageSkills(skills);
      return skills;
    })
    .catch(() => {
      websitePublishedHydrated = true;
      return websitePublishedSnapshot;
    });
  websitePublishedRefreshPromise = refresh;
  void refresh.finally(() => {
    if (websitePublishedRefreshPromise === refresh) websitePublishedRefreshPromise = undefined;
  });
  return refresh;
}

export function hasWebsiteImageSkillsHydrated() {
  return websitePublishedHydrated;
}

export function getHiddenBundledImageSkillIds() {
  syncAuthoringStateFromStorage();
  return hiddenBundledSnapshot;
}

export function useHiddenBundledImageSkillIds() {
  return useSyncExternalStore(subscribeToImageSkillAuthoring, getHiddenBundledImageSkillIds, () => []);
}

export function createLocalImageSkillId() {
  return `local-skill-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function buildLocalImageSkillRecord(
  seed: Partial<ImageSkillDefinition> = {},
) {
  const now = Date.now();
  const id = createLocalImageSkillId();
  const draft = normalizeLocalImageSkillDefinition({
    title: '未命名技能',
    shortTitle: '新技能',
    description: '填写这个技能面向运营人员的用途。',
    category: 'creative',
    categoryLabel: '创意',
    icon: 'creative',
    instruction: '描述生成目标、必须保留的内容和禁止出现的内容。',
    briefLabel: '画面要求',
    briefPlaceholder: '填写本次任务的具体要求。',
    defaultPlatform: 'xiaohongshu',
    defaultStylePreset: 'none',
    defaultAspectRatio: '1:1',
    defaultImageSize: '2K',
    defaultCount: 1,
    defaultOutput: 'image',
    referenceRecommended: true,
    ...seed,
    id,
    version: 1,
  }, id) as ImageSkillDefinition;
  const record: LocalImageSkillRecord = {
    id,
    draft,
    createdAt: now,
    updatedAt: now,
  };
  return record;
}

export function createLocalImageSkill(
  seed: Partial<ImageSkillDefinition> = {},
) {
  const record = buildLocalImageSkillRecord(seed);
  if (!persistState([record, ...recordsSnapshot])) {
    throw new Error('Skill 草稿写入浏览器存储失败。');
  }
  return record;
}

export async function createLocalImageSkillDurably(
  seed: Partial<ImageSkillDefinition> = {},
) {
  const record = buildLocalImageSkillRecord(seed);
  if (!await persistStateDurably([record, ...recordsSnapshot])) {
    throw new Error('Skill 草稿写入浏览器存储失败。');
  }
  return record;
}

export function createLocalImageSkillOverride(definition: ImageSkillDefinition) {
  const now = Date.now();
  const id = definition.id;
  const draft = normalizeLocalImageSkillDefinition({ ...definition, id }, id) as ImageSkillDefinition;
  const existing = recordsSnapshot.find((record) => record.id === id);
  const record: LocalImageSkillRecord = {
    id,
    draft,
    overridesBundled: true,
    ...(existing?.published ? { published: cloneDefinition(existing.published) } : {}),
    ...(existing?.hiddenBundled ? { hiddenBundled: true } : {}),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    ...(existing?.publishedAt ? { publishedAt: existing.publishedAt } : {}),
  };
  if (!persistState([
    record,
    ...recordsSnapshot.filter((item) => item.id !== id),
  ])) {
    throw new Error('Skill 覆盖写入浏览器存储失败。');
  }
  return record;
}

export function setBundledImageSkillHidden(
  definition: ImageSkillDefinition,
  hidden: boolean,
) {
  const existing = recordsSnapshot.find((record) => record.id === definition.id);
  if (!existing && !hidden) return false;

  if (existing?.bundledVisibilityOnly && !hidden) {
    return persistState(recordsSnapshot.filter((record) => record.id !== definition.id));
  }

  const now = Date.now();
  const record: LocalImageSkillRecord = existing
    ? {
        ...existing,
        ...(hidden ? { hiddenBundled: true } : { hiddenBundled: undefined }),
        updatedAt: now,
      }
    : {
        id: definition.id,
        draft: cloneDefinition(definition),
        overridesBundled: true,
        hiddenBundled: true,
        bundledVisibilityOnly: true,
        createdAt: now,
        updatedAt: now,
      };

  return persistState([
    record,
    ...recordsSnapshot.filter((item) => item.id !== definition.id),
  ]);
}

export function saveLocalImageSkillDraft(id: string, value: ImageSkillDefinition) {
  const draft = normalizeLocalImageSkillDefinition({ ...value, id }, id);
  if (!draft) return undefined;
  let saved: LocalImageSkillRecord | undefined;
  const now = Date.now();
  const nextRecords = recordsSnapshot.map((record) => {
    if (record.id !== id) return record;
    saved = { ...record, draft, updatedAt: now };
    return saved;
  });
  return saved && persistState(nextRecords) ? saved : undefined;
}

export async function saveLocalImageSkillDraftDurably(
  id: string,
  value: ImageSkillDefinition,
) {
  const draft = normalizeLocalImageSkillDefinition({ ...value, id }, id);
  if (!draft) return undefined;
  let saved: LocalImageSkillRecord | undefined;
  const now = Date.now();
  const nextRecords = recordsSnapshot.map((record) => {
    if (record.id !== id) return record;
    saved = { ...record, draft, updatedAt: now };
    return saved;
  });
  return saved && await persistStateDurably(nextRecords) ? saved : undefined;
}

export function publishLocalImageSkill(id: string) {
  let publishedRecord: LocalImageSkillRecord | undefined;
  const now = Date.now();
  const nextRecords = recordsSnapshot.map((record) => {
    if (record.id !== id) return record;
    const version = record.published
      ? record.published.version + 1
      : record.overridesBundled
        ? Math.max(2, record.draft.version + 1)
        : 1;
    const published = cloneDefinition({ ...record.draft, id, version });
    publishedRecord = {
      ...record,
      draft: cloneDefinition(published),
      published,
      updatedAt: now,
      publishedAt: now,
    };
    return publishedRecord;
  });
  return publishedRecord && persistState(nextRecords) ? publishedRecord : undefined;
}

export async function publishLocalImageSkillDurably(id: string) {
  let publishedRecord: LocalImageSkillRecord | undefined;
  const now = Date.now();
  const nextRecords = recordsSnapshot.map((record) => {
    if (record.id !== id) return record;
    const version = record.published
      ? record.published.version + 1
      : record.overridesBundled
        ? Math.max(2, record.draft.version + 1)
        : 1;
    const published = cloneDefinition({ ...record.draft, id, version });
    publishedRecord = {
      ...record,
      draft: cloneDefinition(published),
      published,
      updatedAt: now,
      publishedAt: now,
    };
    return publishedRecord;
  });
  return publishedRecord && await persistStateDurably(nextRecords) ? publishedRecord : undefined;
}

export async function upsertLocalImageSkillFromPublishedDefinitionDurably(
  value: unknown,
  options: { overridesBundled?: boolean } = {},
) {
  const definition = normalizeLocalImageSkillDefinition(value);
  if (!definition) return undefined;
  const now = Date.now();
  const existing = recordsSnapshot.find((record) => record.id === definition.id);
  const record: LocalImageSkillRecord = {
    id: definition.id,
    draft: cloneDefinition(definition),
    published: cloneDefinition(definition),
    ...(options.overridesBundled || existing?.overridesBundled ? { overridesBundled: true } : {}),
    ...(existing?.hiddenBundled ? { hiddenBundled: true } : {}),
    createdAt: existing && !existing.bundledVisibilityOnly ? existing.createdAt : now,
    updatedAt: now,
    publishedAt: now,
  };
  const nextRecords = [
    record,
    ...recordsSnapshot.filter((item) => item.id !== definition.id),
  ];
  return await persistStateDurably(nextRecords) ? record : undefined;
}

export function unpublishLocalImageSkill(id: string) {
  let unpublished = false;
  const nextRecords = recordsSnapshot.map((record) => {
    if (record.id !== id || !record.published) return record;
    const { published: _published, publishedAt: _publishedAt, ...rest } = record;
    unpublished = true;
    return { ...rest, updatedAt: Date.now() };
  });
  return unpublished && persistState(nextRecords);
}

export function deleteLocalImageSkill(id: string) {
  const nextRecords = recordsSnapshot.filter((record) => record.id !== id);
  if (nextRecords.length === recordsSnapshot.length) return false;
  return persistState(nextRecords);
}

export function hasUnpublishedImageSkillChanges(record: LocalImageSkillRecord) {
  if (!record.published) return true;
  return JSON.stringify(record.draft) !== JSON.stringify(record.published);
}

export function createPublishedImageSkillPackage(): ImageSkillPackage {
  return {
    schema: IMAGE_SKILL_PACKAGE_SCHEMA,
    version: 1,
    exportedAt: Date.now(),
    skills: publishedSnapshot.map(cloneDefinition),
  };
}

export function importPublishedImageSkillPackage(
  value: unknown,
  reservedIds: ReadonlySet<string> = new Set(),
) {
  if (!isRecord(value) || value.schema !== IMAGE_SKILL_PACKAGE_SCHEMA || !Array.isArray(value.skills)) {
    throw new Error('这不是有效的画布 Skill 包。');
  }

  const now = Date.now();
  const imported: LocalImageSkillRecord[] = [];
  value.skills.forEach((item, index) => {
    const definition = normalizeLocalImageSkillDefinition(item);
    if (!definition) return;
    const id = reservedIds.has(definition.id) || imported.some((record) => record.id === definition.id)
      ? `${createLocalImageSkillId()}-${index + 1}`
      : definition.id;
    const normalized = { ...definition, id };
    imported.push({
      id,
      draft: cloneDefinition(normalized),
      published: cloneDefinition(normalized),
      createdAt: now,
      updatedAt: now,
      publishedAt: now,
    });
  });

  if (!imported.length) throw new Error('Skill 包中没有可导入的已发布技能。');
  const importedIds = new Set(imported.map((record) => record.id));
  if (!persistState([
    ...imported,
    ...recordsSnapshot.filter((record) => !importedIds.has(record.id)),
  ])) {
    throw new Error('Skill 包写入浏览器存储失败。');
  }
  return imported;
}
