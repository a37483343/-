export type SystemAnnouncementTone = 'new' | 'major' | 'improved';
export type SystemAnnouncementUpdateKind = 'feature' | 'major' | 'optimization' | 'fix';

export interface SystemAnnouncementCard {
  id: string;
  tone: SystemAnnouncementTone;
  emphasis?: 'key';
  badge: string;
  icon: string;
  title: string;
  description: string;
  tags: string[];
}

export interface SystemAnnouncement {
  announcementId: string;
  version: string;
  displayVersion: string;
  title: string;
  summary: string;
  publishedAt: string;
  generatedFromEventCount: number;
  cards: SystemAnnouncementCard[];
}

export const SYSTEM_ANNOUNCEMENT_SEEN_KEY = 'dark-ai-system-announcement-seen-v1';
export const SYSTEM_ANNOUNCEMENT_RUNTIME_EVENTS_KEY = 'dark-ai-system-announcement-runtime-events-v1';
export const SYSTEM_ANNOUNCEMENT_CHANGED_EVENT = 'dark-ai-system-announcement-changed';

export interface SystemAnnouncementUpdateEvent {
  id: string;
  kind: SystemAnnouncementUpdateKind;
  area: string;
  title: string;
  summary: string;
  tags: string[];
  publishedAt: string;
  important?: boolean;
}

export type DraftSystemAnnouncementUpdateEvent = Omit<SystemAnnouncementUpdateEvent, 'id' | 'publishedAt'> & {
  id?: string;
  publishedAt?: string;
};

const bundledSystemAnnouncementEvents: SystemAnnouncementUpdateEvent[] = [
  {
    id: 'canvas-image-import-and-mention-2026-05-23',
    kind: 'feature',
    area: '画布图片能力',
    title: '多图导入、拖拽与节点 @ 图片引用',
    summary: '支持一次拖入或导入多张图片，图片节点按画布预览尺寸自动缩放；模型调用节点可在 Prompt 中通过 @ 选择画布图片，并自动建立参考图连接。',
    tags: ['多图拖拽', '@图片', '参考图连接'],
    publishedAt: '2026-05-23',
    important: true,
  },
  {
    id: 'canvas-cleanup-maintenance-2026-05-23',
    kind: 'feature',
    area: '画布维护',
    title: '新增安全清理功能',
    summary: '顶部工具栏新增清理入口，可释放运行日志、临时预览状态、失效图片引用、无效生成历史和未被任何项目引用的图片资产，同时保留当前节点、提示词、有效生成图片、项目文件和知识库。',
    tags: ['清理缓存', '孤儿图片资产', '安全维护'],
    publishedAt: '2026-05-23',
    important: true,
  },
  {
    id: 'canvas-layout-polish-2026-05-23',
    kind: 'fix',
    area: '画布界面',
    title: '修复浮层重叠、顶部文字遮挡和小地图可读性',
    summary: '优化日志抽屉、右侧 Inspector、AI 助手折叠态、顶部工具栏品牌区与小地图对比度，减少浮层遮挡、文字拥挤和缩略地图看不清的问题。',
    tags: ['布局修复', '小地图', '顶部工具栏'],
    publishedAt: '2026-05-23',
  },
  {
    id: 'announcement-release-note-rule-2026-05-23',
    kind: 'optimization',
    area: '系统公告',
    title: '公告改为按本次提交聚合展示',
    summary: '公告只展示最新提交批次的新增功能、修复项和体验优化；开发者每次提交可登记更新事件，版本指纹变化后会自动向未读用户弹出本次改动公告。',
    tags: ['本次更新', '版本提醒', '更新事件'],
    publishedAt: '2026-05-23',
    important: true,
  },
  {
    id: 'canvas-ui-unified-node-shell',
    kind: 'feature',
    area: '画布工作台',
    title: '节点 UI 统一整理',
    summary: '节点外壳、标题栏、操作区和状态区收敛为统一结构，暗色玻璃风格更紧凑，选中后再展开必要操作。',
    tags: ['节点工作台', '统一倒角', '选中操作'],
    publishedAt: '2026-05-22',
    important: true,
  },
  {
    id: 'assistant-knowledge-context',
    kind: 'major',
    area: 'AI 助手与知识库',
    title: '创作上下文持续融合',
    summary: '知识投喂、Agent 上下文、图片引用和画布结果沉淀能力持续完善，创作上下文更容易被复用。',
    tags: ['AI 助手', '知识库', 'Agent 上下文'],
    publishedAt: '2026-05-22',
  },
  {
    id: 'canvas-quality-polish',
    kind: 'optimization',
    area: '画布体验',
    title: '画布交互更清晰稳定',
    summary: '画布浮层、日夜主题、节点控件和交互性能持续调整，减少界面重叠、字体发虚和操作打断。',
    tags: ['交互性能', '主题优化', '画布稳定性'],
    publishedAt: '2026-05-22',
  },
  {
    id: 'auto-announcement-events',
    kind: 'feature',
    area: '系统公告',
    title: '公告内容改为自动汇总更新事件',
    summary: '新增功能或画布优化登记为更新事件后，系统公告会自动生成卡片、更新版本并重新触发未读提醒。',
    tags: ['自动公告', '实时更新', '版本提醒'],
    publishedAt: '2026-05-22',
    important: true,
  },
];

const eventKindMeta: Record<SystemAnnouncementUpdateKind, Pick<SystemAnnouncementCard, 'tone' | 'badge' | 'icon'>> = {
  feature: { tone: 'new', badge: '新增', icon: '+' },
  major: { tone: 'major', badge: '重点', icon: '!' },
  optimization: { tone: 'improved', badge: '优化', icon: '^' },
  fix: { tone: 'improved', badge: '修复', icon: '✓' },
};

function hashString(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).slice(0, 5);
}

function normalizeDate(value?: string) {
  if (!value) {
    return new Date().toISOString().slice(0, 10);
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value.slice(0, 10) : parsed.toISOString().slice(0, 10);
}

function dateVersion(value: string) {
  return normalizeDate(value).replaceAll('-', '.');
}

function uniqueEvents(events: SystemAnnouncementUpdateEvent[]) {
  const byId = new Map<string, SystemAnnouncementUpdateEvent>();
  const orderById = new Map<string, number>();
  events.forEach((event, index) => {
    byId.set(event.id, {
      ...event,
      publishedAt: normalizeDate(event.publishedAt),
      tags: Array.from(new Set(event.tags.filter(Boolean))),
    });
    orderById.set(event.id, index);
  });
  return Array.from(byId.values()).sort((left, right) => (
    right.publishedAt.localeCompare(left.publishedAt) ||
    Number(Boolean(right.important)) - Number(Boolean(left.important)) ||
    (orderById.get(right.id) ?? 0) - (orderById.get(left.id) ?? 0)
  ));
}

function latestReleaseEvents(events: SystemAnnouncementUpdateEvent[]) {
  const latestDate = events[0]?.publishedAt;
  if (!latestDate) {
    return [];
  }
  return events
    .filter((event) => event.publishedAt === latestDate)
    .sort((left, right) => (
      Number(Boolean(right.important)) - Number(Boolean(left.important)) ||
      left.area.localeCompare(right.area) ||
      left.title.localeCompare(right.title)
    ));
}

function canUseRuntimeStorage() {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

export function readRuntimeSystemAnnouncementEvents() {
  if (!canUseRuntimeStorage()) {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(SYSTEM_ANNOUNCEMENT_RUNTIME_EVENTS_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as SystemAnnouncementUpdateEvent[];
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((event) => (
      event &&
      typeof event.id === 'string' &&
      typeof event.kind === 'string' &&
      typeof event.title === 'string' &&
      typeof event.summary === 'string'
    ));
  } catch {
    return [];
  }
}

export function createSystemAnnouncement(events: SystemAnnouncementUpdateEvent[]): SystemAnnouncement {
  const normalizedEvents = uniqueEvents(events);
  const releaseEvents = latestReleaseEvents(normalizedEvents);
  const latestDate = releaseEvents[0]?.publishedAt ?? normalizedEvents[0]?.publishedAt ?? normalizeDate();
  const fingerprint = hashString(JSON.stringify(releaseEvents));
  const version = `${dateVersion(latestDate)}.${releaseEvents.length}.${fingerprint}`;
  const cards = releaseEvents.map<SystemAnnouncementCard>((event) => {
    const meta = eventKindMeta[event.kind] ?? eventKindMeta.optimization;
    return {
      id: event.id,
      ...meta,
      emphasis: event.important ? 'key' : undefined,
      title: `${event.area}: ${event.title}`,
      description: event.summary,
      tags: event.tags,
    };
  });

  return {
    announcementId: `canvas-release-${latestDate}-${fingerprint}`,
    version,
    displayVersion: `${dateVersion(latestDate)} / 本次 ${releaseEvents.length} 项更新`,
    title: '本次更新公告',
    summary: `本次提交包含 ${releaseEvents.length} 项改动，涵盖新增能力、问题修复与体验优化。公告已按最新提交批次自动聚合；用户确认已读后，下一次提交产生新的更新事件时会再次弹出。`,
    publishedAt: latestDate,
    generatedFromEventCount: releaseEvents.length,
    cards,
  };
}

export function getLatestSystemAnnouncement() {
  return createSystemAnnouncement([
    ...bundledSystemAnnouncementEvents,
    ...readRuntimeSystemAnnouncementEvents(),
  ]);
}

export function recordSystemAnnouncementUpdate(event: DraftSystemAnnouncementUpdateEvent) {
  if (!canUseRuntimeStorage()) {
    return;
  }

  const normalized: SystemAnnouncementUpdateEvent = {
    ...event,
    id: event.id ?? `runtime-${Date.now().toString(36)}`,
    publishedAt: normalizeDate(event.publishedAt),
    tags: Array.from(new Set(event.tags.filter(Boolean))),
  };
  const runtimeEvents = uniqueEvents([...readRuntimeSystemAnnouncementEvents(), normalized]);

  try {
    window.localStorage.setItem(SYSTEM_ANNOUNCEMENT_RUNTIME_EVENTS_KEY, JSON.stringify(runtimeEvents));
    window.dispatchEvent(new CustomEvent(SYSTEM_ANNOUNCEMENT_CHANGED_EVENT));
  } catch {
    // Ignore storage failures in constrained browser contexts.
  }
}

export function subscribeSystemAnnouncementUpdates(listener: () => void) {
  if (typeof window === 'undefined') {
    return () => undefined;
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === SYSTEM_ANNOUNCEMENT_RUNTIME_EVENTS_KEY) {
      listener();
    }
  };

  window.addEventListener(SYSTEM_ANNOUNCEMENT_CHANGED_EVENT, listener);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(SYSTEM_ANNOUNCEMENT_CHANGED_EVENT, listener);
    window.removeEventListener('storage', handleStorage);
  };
}

export const latestSystemAnnouncement = getLatestSystemAnnouncement();
