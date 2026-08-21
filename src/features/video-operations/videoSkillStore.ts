import { useSyncExternalStore } from 'react';
import { readStorage, writeStorage } from '../../utils/storage';

export type VideoSkillPlatform = 'douyin' | 'tiktok' | 'amazon' | 'shopify' | 'general';
export type VideoSkillMaterialRole = 'productImage' | 'referenceVideo' | 'styleImage';

export interface VideoSkillShotTemplate {
  id: string;
  title: string;
  objective: string;
  instruction: string;
}

export interface VideoSkillDefinition {
  id: string;
  version: number;
  title: string;
  shortTitle: string;
  description: string;
  platform: VideoSkillPlatform;
  defaultAspectRatio: '9:16' | '16:9' | '1:1';
  defaultDurationSeconds: number;
  instruction: string;
  requiredMaterials: VideoSkillMaterialRole[];
  optionalMaterials: VideoSkillMaterialRole[];
  clarificationQuestions: string[];
  /**
   * Runtime planning is intentionally AI driven. `shotTemplates` remains in
   * persisted records only so old local drafts can still be opened safely.
   */
  shotPlanning: {
    mode: 'ai-auto';
    maxShots: number;
    referenceFrameCount: number;
  };
  shotTemplates: VideoSkillShotTemplate[];
  coverAssetId?: string;
}

export interface LocalVideoSkillRecord {
  id: string;
  draft: VideoSkillDefinition;
  published?: VideoSkillDefinition;
  /** A locally editable version that replaces a system Video Skill when published. */
  overridesBundled?: boolean;
  createdAt: number;
  updatedAt: number;
  publishedAt?: number;
}

interface VideoSkillState {
  version: 1;
  records: LocalVideoSkillRecord[];
}

const STORAGE_KEY = 'canvas-video-skill-authoring-v1';
const EVENT = 'canvas-video-skill-authoring-changed';

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export const BUNDLED_VIDEO_SKILLS: VideoSkillDefinition[] = [
  {
    id: 'reference-video-remake', version: 1,
    title: '参考视频复刻', shortTitle: '视频复刻',
    description: '拆解参考视频节奏，替换为当前商品的分镜提示词',
    platform: 'tiktok', defaultAspectRatio: '9:16', defaultDurationSeconds: 15,
    instruction: '严格参考上传视频的镜头节奏、景别变化与情绪推进，但只使用当前商品信息。不得复制原视频的品牌、人物、口播、Logo 或未经确认的卖点。每一镜必须输出可直接提交给视频模型的完整中文提示词。',
    requiredMaterials: ['referenceVideo', 'productImage'], optionalMaterials: ['styleImage'],
    clarificationQuestions: ['这条视频主要投放到哪个平台？', '本次最需要突出哪个商品卖点？'],
    shotPlanning: { mode: 'ai-auto', maxShots: 12, referenceFrameCount: 8 },
    shotTemplates: [
      { id: 'hook', title: '开场钩子', objective: '复刻前两秒的停留感与节奏', instruction: '用明确的视觉动作或悬念开场，不出现原视频主体。' },
      { id: 'reveal', title: '产品亮相', objective: '清楚展示当前商品主体', instruction: '商品外观、比例、材质与参考主图一致。' },
      { id: 'detail', title: '核心卖点', objective: '用细节或使用镜头建立可信度', instruction: '只表达用户提供或图片可见的卖点。' },
      { id: 'close', title: '行动收束', objective: '完成节奏收束与购买动机', instruction: '画面简洁，保留清晰商品识别。' },
    ],
  },
  {
    id: 'short-video-product-promo', version: 1,
    title: '抖音 / TikTok 商品短片', shortTitle: '商品短片',
    description: '为商品输出适合短视频投放的分镜提示词',
    platform: 'douyin', defaultAspectRatio: '9:16', defaultDurationSeconds: 15,
    instruction: '为当前商品策划短视频投放分镜。先建立停留理由，再展示产品、使用场景与卖点。只使用上传素材或用户确认的信息，不虚构功效、认证、价格、促销或品牌信息。每一镜输出可直接用于视频模型的中文提示词。',
    requiredMaterials: ['productImage'], optionalMaterials: ['styleImage', 'referenceVideo'],
    clarificationQuestions: ['主要投放平台是抖音还是 TikTok？', '希望用户记住的第一卖点是什么？'],
    shotPlanning: { mode: 'ai-auto', maxShots: 12, referenceFrameCount: 8 },
    shotTemplates: [
      { id: 'hook', title: '前 2 秒钩子', objective: '建立停留理由', instruction: '直接、强识别的视觉开场。' },
      { id: 'product', title: '商品主展示', objective: '建立产品识别', instruction: '保持商品真实性与完整轮廓。' },
      { id: 'scene', title: '使用场景', objective: '让用户理解使用价值', instruction: '选择适合商品的自然生活或工作场景。' },
      { id: 'summary', title: '卖点收束', objective: '收束信息与行动动机', instruction: '不添加未确认的营销承诺。' },
    ],
  },
  {
    id: 'image-to-video-prompt', version: 1,
    title: '商品图片转动态', shortTitle: '图片转动态',
    description: '将商品图拆成可连续执行的动态镜头提示词',
    platform: 'general', defaultAspectRatio: '9:16', defaultDurationSeconds: 12,
    instruction: '以商品主图为唯一产品依据，输出连续、自然、可执行的动态镜头提示词。每镜须明确镜头运动、主体位置、光影与保持不变的产品特征。',
    requiredMaterials: ['productImage'], optionalMaterials: ['styleImage'],
    clarificationQuestions: ['希望整体动态偏产品展示还是偏生活方式？'],
    shotPlanning: { mode: 'ai-auto', maxShots: 12, referenceFrameCount: 6 },
    shotTemplates: [
      { id: 'establish', title: '静态唤醒', objective: '从商品图建立第一镜动态', instruction: '轻微推进或光影变化，保持商品形态稳定。' },
      { id: 'motion', title: '核心动态', objective: '放大产品质感和重点', instruction: '镜头运动克制，避免改变商品结构。' },
      { id: 'finish', title: '定格收束', objective: '回到清晰可识别的产品画面', instruction: '为后续剪辑保留干净收束帧。' },
    ],
  },
];

function normalize(value: Partial<VideoSkillDefinition>, fallbackId = `local-video-skill-${Date.now().toString(36)}`): VideoSkillDefinition {
  const shotTemplates = Array.isArray(value.shotTemplates) && value.shotTemplates.length
    ? value.shotTemplates.slice(0, 12).map((shot, index) => ({
      id: String(shot.id || `shot-${index + 1}`).slice(0, 80),
      title: String(shot.title || `第 ${index + 1} 镜`).slice(0, 40),
      objective: String(shot.objective || '完成当前镜头目标').slice(0, 120),
      instruction: String(shot.instruction || '保持商品信息真实一致。').slice(0, 2000),
    }))
    : [{ id: 'shot-1', title: '第 1 镜', objective: '完成主要展示目标', instruction: '保持商品信息真实一致。' }];
  const normalizeRoles = (roles: unknown): VideoSkillMaterialRole[] => Array.isArray(roles)
    ? roles.filter((role): role is VideoSkillMaterialRole => role === 'productImage' || role === 'referenceVideo' || role === 'styleImage')
    : [];
  return {
    id: String(value.id || fallbackId).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120),
    version: Math.max(1, Math.round(Number(value.version) || 1)),
    title: String(value.title || '未命名视频 Skill').trim().slice(0, 48),
    shortTitle: String(value.shortTitle || '视频 Skill').trim().slice(0, 16),
    description: String(value.description || '填写这个视频 Skill 面向运营人员的用途。').trim().slice(0, 160),
    platform: ['douyin', 'tiktok', 'amazon', 'shopify', 'general'].includes(String(value.platform)) ? value.platform as VideoSkillPlatform : 'general',
    defaultAspectRatio: ['9:16', '16:9', '1:1'].includes(String(value.defaultAspectRatio)) ? value.defaultAspectRatio as VideoSkillDefinition['defaultAspectRatio'] : '9:16',
    defaultDurationSeconds: Math.min(90, Math.max(3, Math.round(Number(value.defaultDurationSeconds) || 15))),
    instruction: String(value.instruction || '输出可直接用于视频模型的完整镜头提示词。').trim().slice(0, 12000),
    requiredMaterials: normalizeRoles(value.requiredMaterials),
    optionalMaterials: normalizeRoles(value.optionalMaterials),
    clarificationQuestions: Array.isArray(value.clarificationQuestions) ? value.clarificationQuestions.map((item) => String(item).trim()).filter(Boolean).slice(0, 6) : [],
    shotPlanning: {
      mode: 'ai-auto',
      maxShots: Math.min(12, Math.max(1, Math.round(Number(value.shotPlanning?.maxShots) || 12))),
      referenceFrameCount: Math.min(10, Math.max(3, Math.round(Number(value.shotPlanning?.referenceFrameCount) || 8))),
    },
    shotTemplates,
    ...(typeof value.coverAssetId === 'string' && value.coverAssetId ? { coverAssetId: value.coverAssetId } : {}),
  };
}

function readState(): VideoSkillState {
  const state = readStorage<VideoSkillState>(STORAGE_KEY, { version: 1, records: [] });
  return { version: 1, records: Array.isArray(state.records) ? state.records.map((record) => ({
    ...record,
    draft: normalize(record.draft, record.id),
    ...(record.published ? { published: normalize(record.published, record.id) } : {}),
  })) : [] };
}

function buildPublishedVideoSkills(records: LocalVideoSkillRecord[]) {
  const local = records.filter((record) => record.published).map((record) => clone(record.published!));
  const localIds = new Set(local.map((skill) => skill.id));
  return [...local, ...BUNDLED_VIDEO_SKILLS.filter((skill) => !localIds.has(skill.id)).map(clone)];
}

let snapshot = readState().records;
let publishedSnapshot = buildPublishedVideoSkills(snapshot);
const listeners = new Set<() => void>();
function emit() { listeners.forEach((listener) => listener()); window.dispatchEvent(new Event(EVENT)); }
function updateSnapshot(records: LocalVideoSkillRecord[]) { snapshot = records; publishedSnapshot = buildPublishedVideoSkills(records); }
function persist(records: LocalVideoSkillRecord[]) { updateSnapshot(records); writeStorage(STORAGE_KEY, { version: 1, records }); emit(); }
function subscribe(listener: () => void) { listeners.add(listener); const onStorage = (event: StorageEvent) => { if (event.key === STORAGE_KEY) { updateSnapshot(readState().records); listener(); } }; window.addEventListener('storage', onStorage); return () => { listeners.delete(listener); window.removeEventListener('storage', onStorage); }; }

export function getLocalVideoSkillRecords() { return snapshot; }
export function useLocalVideoSkillRecords() { return useSyncExternalStore(subscribe, getLocalVideoSkillRecords, () => []); }
export function getPublishedVideoSkills() { return publishedSnapshot; }
export function usePublishedVideoSkills() { return useSyncExternalStore(subscribe, getPublishedVideoSkills, () => BUNDLED_VIDEO_SKILLS); }
export function createLocalVideoSkill(seed: Partial<VideoSkillDefinition> = {}) {
  const now = Date.now(); const id = `local-video-skill-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const record: LocalVideoSkillRecord = { id, draft: normalize({ ...seed, id }, id), createdAt: now, updatedAt: now };
  persist([record, ...snapshot]); return record;
}
export function createLocalVideoSkillOverride(definition: VideoSkillDefinition) {
  const now = Date.now();
  const existing = snapshot.find((record) => record.id === definition.id);
  const record: LocalVideoSkillRecord = {
    id: definition.id,
    draft: normalize({ ...definition, id: definition.id }, definition.id),
    overridesBundled: true,
    ...(existing?.published ? { published: clone(existing.published) } : {}),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    ...(existing?.publishedAt ? { publishedAt: existing.publishedAt } : {}),
  };
  persist([record, ...snapshot.filter((item) => item.id !== definition.id)]);
  return record;
}
export function saveLocalVideoSkillDraft(id: string, draft: VideoSkillDefinition) { persist(snapshot.map((record) => record.id === id ? { ...record, draft: normalize({ ...draft, id }, id), updatedAt: Date.now() } : record)); }
export function publishLocalVideoSkill(id: string) { let published: LocalVideoSkillRecord | undefined; persist(snapshot.map((record) => { if (record.id !== id) return record; const next = normalize({ ...record.draft, id, version: record.published?.version ? record.published.version + 1 : record.overridesBundled ? Math.max(2, record.draft.version + 1) : 1 }, id); published = { ...record, draft: clone(next), published: clone(next), publishedAt: Date.now(), updatedAt: Date.now() }; return published; })); return published; }
export function unpublishLocalVideoSkill(id: string) { persist(snapshot.map((record) => { if (record.id !== id) return record; const { published: _published, publishedAt: _publishedAt, ...rest } = record; return { ...rest, updatedAt: Date.now() }; })); }
export function deleteLocalVideoSkill(id: string) { persist(snapshot.filter((record) => record.id !== id)); }
