export type SystemAnnouncementTone = 'new' | 'major' | 'improved';
export type SystemAnnouncementUpdateKind = 'feature' | 'major' | 'optimization' | 'fix';
export type SystemAnnouncementIcon = SystemAnnouncementUpdateKind;

export interface SystemAnnouncementCard {
  id: string;
  tone: SystemAnnouncementTone;
  emphasis?: 'key';
  badge: string;
  icon: SystemAnnouncementIcon;
  publishedAt: string;
  publishedTime?: string;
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

const MIN_SYSTEM_ANNOUNCEMENT_CARD_COUNT = 5;

export interface SystemAnnouncementUpdateEvent {
  id: string;
  kind: SystemAnnouncementUpdateKind;
  area: string;
  title: string;
  summary: string;
  tags: string[];
  publishedAt: string;
  publishedTime?: string;
  important?: boolean;
}

export type DraftSystemAnnouncementUpdateEvent = Omit<SystemAnnouncementUpdateEvent, 'id' | 'publishedAt' | 'publishedTime'> & {
  id?: string;
  publishedAt?: string;
  publishedTime?: string;
};

// Every canvas feature addition, optimization, or fix should add one dated event here.
// The latest date group is always shown; recent events backfill short popups to keep the digest useful.
// Any content change creates a new unread version.
const bundledSystemAnnouncementEvents: SystemAnnouncementUpdateEvent[] = [
  {
    id: 'canvas-announcement-datetime-2026-06-07',
    kind: 'optimization',
    area: '画布公告',
    title: '公告新增内容显示日期时间',
    summary: '公告卡片会显示新增日期和时间，便于确认每条画布更新内容的登记时刻。',
    tags: ['公告时间', '更新记录', '可追溯'],
    publishedAt: '2026-06-07',
    publishedTime: '00:44',
    important: true,
  },
  {
    id: 'canvas-text-model-dropdown-visible-2026-05-24',
    kind: 'fix',
    area: '画布文本节点',
    title: '文本模型下拉可完整弹出',
    summary: '将文本节点底部左侧文案统一为“文本生成”，并修复模型选择器外层裁切导致新增大语言模型下拉列表不易看到的问题；点击 GPT、Gemini、DeepSeek 等模型名称或下拉图标即可展开选择。',
    tags: ['文本生成', '模型下拉', '裁切修复'],
    publishedAt: '2026-05-24',
  },
  {
    id: 'canvas-inline-text-panel-simplified-2026-05-24',
    kind: 'optimization',
    area: '画布文本节点',
    title: '文本生成面板参考轻量排版',
    summary: '将文本节点选中后的生成面板调整为更接近轻量生成卡片的排版：移除无关模式标签和多余内框，输入区与工具栏融入外层面板，生成按钮固定为圆形，同时让模型下拉菜单可完整展开查看新增大模型。',
    tags: ['文本节点', '轻量排版', '模型下拉'],
    publishedAt: '2026-05-24',
  },
  {
    id: 'canvas-model-dropdown-affordance-2026-05-24',
    kind: 'optimization',
    area: '画布节点工具栏',
    title: '模型下拉入口更容易识别',
    summary: '将大模型语言和图片模型选择框右侧的字符箭头替换为统一的下拉图标区域，点击目标更明确，并在展开时增加旋转和高亮反馈。',
    tags: ['下拉入口', '模型选择', '图标优化'],
    publishedAt: '2026-05-24',
  },
  {
    id: 'canvas-language-model-toolbar-alignment-2026-05-24',
    kind: 'optimization',
    area: '画布节点工具栏',
    title: '统一大模型语言控件对齐并更新模型下拉',
    summary: '优化节点底部“大模型语言”和模型选择框的文字基线、图标对齐、高度与圆角一致性；模型下拉新增 Gemini 3.1 Pro Preview、GPT-5.5、GPT-5.2 Pro、DeepSeek V4 Pro 和 DeepSeek V4 Flash，并保留旧模型便于已有项目继续使用。',
    tags: ['大模型语言', '控件对齐', '模型下拉'],
    publishedAt: '2026-05-24',
  },
  {
    id: 'project-workspace-home-entry-visibility-2026-05-24',
    kind: 'optimization',
    area: '项目工作台',
    title: '创作工作台返回入口回到统一绿调',
    summary: '将“返回创作工作台”从偏青色实底调整为绿色玻璃次按钮，保留醒目的胶囊形态和图标芯片，同时与“新建项目”的主绿色实底按钮拉开层级。',
    tags: ['创作工作台', '按钮层级', '绿色玻璃'],
    publishedAt: '2026-05-24',
  },
  {
    id: 'canvas-radius-scale-unification-2026-05-24',
    kind: 'optimization',
    area: '画布视觉规范',
    title: '统一画布圆角半径体系',
    summary: '将画布最终样式层收敛到统一 radius scale：小控件 8px、输入框和内部模块 10px、节点和预览容器 12px、浮层面板 16px、大弹窗 24px、胶囊和圆形图标 999px，减少不同组件之间的圆角漂移。',
    tags: ['Radius Scale', '圆角统一', '视觉规范'],
    publishedAt: '2026-05-24',
  },
  {
    id: 'canvas-topbar-readable-icons-2026-05-24',
    kind: 'optimization',
    area: '画布顶部工具栏',
    title: '优化图标分色并修复重叠',
    summary: '顶部工具栏图标从统一绿色改为按创建、运行、停止、危险操作和面板入口分配语义色，同时移除造成拥挤的分组图标并加宽品牌区，避免第一个按钮压到画布标题和统计信息。',
    tags: ['顶部工具栏', '语义分色', '重叠修复'],
    publishedAt: '2026-05-24',
  },
  {
    id: 'canvas-project-workspace-green-icons-2026-05-24',
    kind: 'optimization',
    area: '项目工作台',
    title: '增加绿色语义图标提升浏览效率',
    summary: '项目工作台标题、统计卡、项目卡片和预览信息加入更直观的功能图标，并统一使用新建项目按钮的绿色强调，让项目数量、当前项目和图片预览状态更容易扫读。',
    tags: ['项目工作台', '绿色图标', '可读性优化'],
    publishedAt: '2026-05-24',
  },
  {
    id: 'canvas-announcement-readable-icons-2026-05-24',
    kind: 'optimization',
    area: '画布公告',
    title: '更新卡片图标更易识别',
    summary: '将公告标题前的抽象字符替换为语义明确的图标：新增使用加号、重点使用星标、优化使用闪光、修复使用扳手，减少阅读时的理解成本。',
    tags: ['图标语义', '公告可读性', '体验优化'],
    publishedAt: '2026-05-24',
  },
  {
    id: 'canvas-announcement-live-update-2026-05-24',
    kind: 'feature',
    area: '画布公告',
    title: '公告实时跟随画布功能更新',
    summary: '之后每次画布功能新增、体验优化或问题修复，都可以登记为更新事件；公告版本会根据事件内容自动变化，并在用户未读时重新弹出。',
    tags: ['实时公告', '画布更新', '版本提醒'],
    publishedAt: '2026-05-24',
    important: true,
  },
  {
    id: 'canvas-font-sharpness-2026-05-24',
    kind: 'optimization',
    area: '画布体验',
    title: '画布文字保持清晰渲染',
    summary: '优化画布世界层和节点定位的 transform 策略，静止状态不再长期启用合成层提示，减少文字先模糊后变清晰的问题。',
    tags: ['字体清晰度', '画布渲染', '体验优化'],
    publishedAt: '2026-05-24',
  },
  {
    id: 'canvas-default-cursor-restore-2026-05-24',
    kind: 'fix',
    area: '画布交互',
    title: '恢复默认鼠标行为',
    summary: '移除实验性的彩色功能光标，画布回到系统默认鼠标反馈，保留原有框选、拖拽、缩放和连线交互。',
    tags: ['鼠标反馈', '交互修复', '默认行为'],
    publishedAt: '2026-05-24',
  },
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
  feature: { tone: 'new', badge: '新增', icon: 'feature' },
  major: { tone: 'major', badge: '重点', icon: 'major' },
  optimization: { tone: 'improved', badge: '优化', icon: 'optimization' },
  fix: { tone: 'improved', badge: '修复', icon: 'fix' },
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

function normalizeTime(value?: string) {
  return value ? value.slice(0, 5) : undefined;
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
      publishedTime: normalizeTime(event.publishedTime),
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

  const latestEvents = events
    .filter((event) => event.publishedAt === latestDate)
    .sort((left, right) => (
      Number(Boolean(right.important)) - Number(Boolean(left.important)) ||
      (right.publishedTime ?? '').localeCompare(left.publishedTime ?? '') ||
      left.area.localeCompare(right.area) ||
      left.title.localeCompare(right.title)
    ));
  const targetCount = Math.min(
    Math.max(MIN_SYSTEM_ANNOUNCEMENT_CARD_COUNT, latestEvents.length),
    events.length,
  );

  if (latestEvents.length >= targetCount) {
    return latestEvents;
  }

  const latestIds = new Set(latestEvents.map((event) => event.id));
  return [
    ...latestEvents,
    ...events.filter((event) => !latestIds.has(event.id)),
  ].slice(0, targetCount);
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
      publishedAt: event.publishedAt,
      publishedTime: event.publishedTime,
      title: `${event.area}: ${event.title}`,
      description: event.summary,
      tags: event.tags,
    };
  });

  return {
    announcementId: `canvas-release-${latestDate}-${fingerprint}`,
    version,
    displayVersion: `${dateVersion(latestDate)} / 最近 ${releaseEvents.length} 项更新`,
    title: '画布更新公告',
    summary: `最近画布更新包含 ${releaseEvents.length} 项改动，涵盖新增能力、问题修复与体验优化。公告会按最新画布更新事件实时刷新；用户确认已读后，下一次更新事件变化时会再次弹出。`,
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
    publishedTime: normalizeTime(event.publishedTime) ?? new Date().toTimeString().slice(0, 5),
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
