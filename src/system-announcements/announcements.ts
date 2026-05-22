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
    id: 'canvas-ui-unified-node-shell',
    kind: 'feature',
    area: '画布工作台',
    title: '节点 UI 更统一',
    summary: '节点外壳、标题栏、操作区和状态区已收敛为统一结构，暗色玻璃风格更紧凑，选中后再展开必要操作。',
    tags: ['节点工作台', '统一倒角', '选中操作'],
    publishedAt: '2026-05-22',
    important: true,
  },
  {
    id: 'assistant-knowledge-context',
    kind: 'major',
    area: 'AI 助手与知识库',
    title: '创作上下文继续融合',
    summary: '知识投喂、Agent 上下文、图片引用和画布结果沉淀能力持续完善，创作上下文更容易被复用。',
    tags: ['AI 助手', '知识库', 'Agent 上下文'],
    publishedAt: '2026-05-22',
  },
  {
    id: 'canvas-quality-polish',
    kind: 'optimization',
    area: '画布体验',
    title: '更清晰、更稳定',
    summary: '画布浮层、日夜主题、节点控件和交互性能继续调整，减少界面重叠、字体发虚和操作打断。',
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
  feature: { tone: 'new', badge: '上新', icon: '◆' },
  major: { tone: 'major', badge: '重磅', icon: '✦' },
  optimization: { tone: 'improved', badge: '优化', icon: '⌁' },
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
    Number(Boolean(right.important)) - Number(Boolean(left.important)) ||
    right.publishedAt.localeCompare(left.publishedAt) ||
    (orderById.get(right.id) ?? 0) - (orderById.get(left.id) ?? 0)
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
  const latestDate = normalizedEvents[0]?.publishedAt ?? normalizeDate();
  const fingerprint = hashString(JSON.stringify(normalizedEvents));
  const version = `${dateVersion(latestDate)}.${normalizedEvents.length}.${fingerprint}`;
  const cards = normalizedEvents.map<SystemAnnouncementCard>((event) => {
    const meta = eventKindMeta[event.kind] ?? eventKindMeta.optimization;
    return {
      id: event.id,
      ...meta,
      emphasis: event.important ? 'key' : undefined,
      title: `${event.area}：${event.title}`,
      description: event.summary,
      tags: event.tags,
    };
  });

  return {
    announcementId: `canvas-release-${latestDate}-${fingerprint}`,
    version,
    displayVersion: `${dateVersion(latestDate)} / ${normalizedEvents.length} 条更新`,
    title: '系统公告',
    summary: `已自动汇总 ${normalizedEvents.length} 条功能更新与画布优化。新增更新事件后，本公告会实时刷新并重新提醒未读用户。`,
    publishedAt: latestDate,
    generatedFromEventCount: normalizedEvents.length,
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
