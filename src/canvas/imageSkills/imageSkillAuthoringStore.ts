import { useSyncExternalStore } from 'react';
import { MAX_IMAGE_GENERATION_COUNT } from '../imageGenerationLimits';
import type { ImageSkillDefinition } from './imageSkillRegistry';
import { inferImageSkillSequenceSpec } from './imageSkillOutputSpec';
import { readStorage, writeStorage } from '../../utils/storage';

const IMAGE_SKILL_AUTHORING_STORAGE_KEY = 'canvas-image-skill-authoring-v1';
const IMAGE_SKILL_AUTHORING_EVENT = 'canvas-image-skill-authoring-changed';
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
const IMAGE_SKILL_ASPECT_RATIOS = new Set(['1:1', '3:4', '4:3', '16:9', '9:16']);
const IMAGE_SKILL_SIZES = new Set(['1K', '2K', '4K']);

function cloneDefinition(definition: ImageSkillDefinition): ImageSkillDefinition {
  return {
    ...definition,
    planPolicy: definition.planPolicy ? { ...definition.planPolicy } : undefined,
    outputPolicy: definition.outputPolicy ? { ...definition.outputPolicy } : undefined,
  };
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
  const defaultAspectRatio = IMAGE_SKILL_ASPECT_RATIOS.has(String(value.defaultAspectRatio))
    ? value.defaultAspectRatio as ImageSkillDefinition['defaultAspectRatio']
    : '1:1';
  const defaultImageSize = IMAGE_SKILL_SIZES.has(String(value.defaultImageSize))
    ? value.defaultImageSize as ImageSkillDefinition['defaultImageSize']
    : '2K';
  const kind = value.kind === 'prompt-diagnosis' ? 'prompt-diagnosis' as const : undefined;
  const planPolicySource = isRecord(value.planPolicy) ? value.planPolicy : undefined;
  const selectionMode = planPolicySource
    && ['single', 'multiple', 'all-required'].includes(String(planPolicySource.selectionMode))
    ? planPolicySource.selectionMode as NonNullable<ImageSkillDefinition['planPolicy']>['selectionMode']
    : undefined;
  const maxSelections = planPolicySource && Number.isFinite(planPolicySource.maxSelections)
    ? Math.min(4, Math.max(1, Math.round(planPolicySource.maxSelections as number)))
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
  const coverAssetId = optionalTextValue(value.coverAssetId, 180);
  const instruction = textValue(value.instruction, '描述生成目标、必须保留的内容和禁止出现的内容。', null);
  const inferredSequence = inferImageSkillSequenceSpec(instruction);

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
    defaultPlatform: textValue(value.defaultPlatform, 'xiaohongshu', 48),
    defaultStylePreset: textValue(value.defaultStylePreset, 'minimal-studio', 48),
    defaultAspectRatio,
    defaultImageSize,
    defaultCount: Number.isFinite(value.defaultCount)
      ? Math.min(MAX_IMAGE_GENERATION_COUNT, Math.max(1, Math.round(value.defaultCount as number)))
      : 1,
    defaultOutput: value.defaultOutput === 'none' ? 'none' : 'image',
    referenceRecommended: value.referenceRecommended !== false,
    ...(coverAssetId ? { coverAssetId } : {}),
    ...(selectionMode ? {
      planPolicy: {
        selectionMode,
        defaultSelection: planPolicySource?.defaultSelection === 'all' ? 'all' : 'first',
        ...(maxSelections ? { maxSelections } : {}),
      },
    } : {}),
    ...(inferredSequence ? {
      outputPolicy: {
        mode: 'sequence',
        unitLabel: inferredSequence.unitLabel,
        countMode: 'fixed',
        defaultCount: inferredSequence.count,
        maxCount: inferredSequence.count,
      },
    } : outputMode ? {
      outputPolicy: {
        mode: outputMode,
        unitLabel: optionalTextValue(outputPolicySource?.unitLabel, 8),
        countMode: outputPolicySource?.countMode === 'fixed' ? 'fixed' : 'auto',
        ...(outputDefaultCount ? { defaultCount: outputDefaultCount } : {}),
        ...(outputMaxCount ? { maxCount: outputMaxCount } : {}),
      },
    } : {}),
    ...(optionalTextValue(value.badge, 12) ? { badge: optionalTextValue(value.badge, 12) } : {}),
  };
}

function normalizeRecord(value: unknown): LocalImageSkillRecord | undefined {
  if (!isRecord(value)) return undefined;
  const draft = normalizeLocalImageSkillDefinition(value.draft, textValue(value.id, createLocalImageSkillId()));
  if (!draft) return undefined;
  const published = normalizeLocalImageSkillDefinition(value.published, draft.id);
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

function readState(): ImageSkillAuthoringState {
  const stored = readStorage<unknown>(IMAGE_SKILL_AUTHORING_STORAGE_KEY, undefined);
  if (!isRecord(stored) || !Array.isArray(stored.records)) {
    return { version: 1, records: [] };
  }
  const records = stored.records
    .map(normalizeRecord)
    .filter((record): record is LocalImageSkillRecord => Boolean(record));
  return { version: 1, records };
}

let authoringState = readState();
let recordsSnapshot = authoringState.records;
let publishedSnapshot = recordsSnapshot.flatMap((record) => (
  record.published ? [record.published] : []
));
let hiddenBundledSnapshot = recordsSnapshot
  .filter((record) => record.overridesBundled && record.hiddenBundled)
  .map((record) => record.id);

function persistState(nextRecords: LocalImageSkillRecord[]) {
  authoringState = { version: 1, records: nextRecords };
  recordsSnapshot = nextRecords;
  publishedSnapshot = nextRecords.flatMap((record) => (
    record.published ? [record.published] : []
  ));
  hiddenBundledSnapshot = nextRecords
    .filter((record) => record.overridesBundled && record.hiddenBundled)
    .map((record) => record.id);
  writeStorage(IMAGE_SKILL_AUTHORING_STORAGE_KEY, authoringState);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(IMAGE_SKILL_AUTHORING_EVENT));
  }
}

function subscribe(listener: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(IMAGE_SKILL_AUTHORING_EVENT, listener);
  return () => window.removeEventListener(IMAGE_SKILL_AUTHORING_EVENT, listener);
}

export function getLocalImageSkillRecords() {
  return recordsSnapshot;
}

export function getPublishedLocalImageSkills() {
  return publishedSnapshot;
}

export function useLocalImageSkillRecords() {
  return useSyncExternalStore(subscribe, getLocalImageSkillRecords, () => []);
}

export function usePublishedLocalImageSkills() {
  return useSyncExternalStore(subscribe, getPublishedLocalImageSkills, () => []);
}

export function getHiddenBundledImageSkillIds() {
  return hiddenBundledSnapshot;
}

export function useHiddenBundledImageSkillIds() {
  return useSyncExternalStore(subscribe, getHiddenBundledImageSkillIds, () => []);
}

export function createLocalImageSkillId() {
  return `local-skill-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createLocalImageSkill(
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
    defaultStylePreset: 'minimal-studio',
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
  persistState([record, ...recordsSnapshot]);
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
  persistState([
    record,
    ...recordsSnapshot.filter((item) => item.id !== id),
  ]);
  return record;
}

export function setBundledImageSkillHidden(
  definition: ImageSkillDefinition,
  hidden: boolean,
) {
  const existing = recordsSnapshot.find((record) => record.id === definition.id);
  if (!existing && !hidden) return false;

  if (existing?.bundledVisibilityOnly && !hidden) {
    persistState(recordsSnapshot.filter((record) => record.id !== definition.id));
    return true;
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

  persistState([
    record,
    ...recordsSnapshot.filter((item) => item.id !== definition.id),
  ]);
  return true;
}

export function saveLocalImageSkillDraft(id: string, value: ImageSkillDefinition) {
  const draft = normalizeLocalImageSkillDefinition({ ...value, id }, id);
  if (!draft) return undefined;
  let saved: LocalImageSkillRecord | undefined;
  const now = Date.now();
  persistState(recordsSnapshot.map((record) => {
    if (record.id !== id) return record;
    saved = { ...record, draft, updatedAt: now };
    return saved;
  }));
  return saved;
}

export function publishLocalImageSkill(id: string) {
  let publishedRecord: LocalImageSkillRecord | undefined;
  const now = Date.now();
  persistState(recordsSnapshot.map((record) => {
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
  }));
  return publishedRecord;
}

export function unpublishLocalImageSkill(id: string) {
  let unpublished = false;
  persistState(recordsSnapshot.map((record) => {
    if (record.id !== id || !record.published) return record;
    const { published: _published, publishedAt: _publishedAt, ...rest } = record;
    unpublished = true;
    return { ...rest, updatedAt: Date.now() };
  }));
  return unpublished;
}

export function deleteLocalImageSkill(id: string) {
  const nextRecords = recordsSnapshot.filter((record) => record.id !== id);
  if (nextRecords.length === recordsSnapshot.length) return false;
  persistState(nextRecords);
  return true;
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
  persistState([
    ...imported,
    ...recordsSnapshot.filter((record) => !importedIds.has(record.id)),
  ]);
  return imported;
}
