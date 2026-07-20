import type { CanvasPoint } from '../../../types';

export const CANVAS_NODE_PIE_SECTOR_COUNT = 8;
export const CANVAS_NODE_PIE_DEAD_ZONE = 28;

export type CanvasNodePieMenuMode = 'tracking' | 'pinned' | 'templates' | 'search';

export type CanvasNodePiePrimaryActionId =
  | 'upload'
  | 'image-preview'
  | 'image-generation'
  | 'video'
  | 'agent'
  | 'shotblock'
  | 'text'
  | 'templates';

export type CanvasNodePieTemplateActionId = 'ecommerce-poster' | 'video-reference';
export type CanvasNodePieUtilityActionId = 'fit-screen' | 'paste';
export type CanvasNodePieActionId =
  | CanvasNodePiePrimaryActionId
  | CanvasNodePieTemplateActionId
  | CanvasNodePieUtilityActionId;

export interface CanvasNodePieMenuState {
  x: number;
  y: number;
  world: CanvasPoint;
  nodeId?: string;
  edgeId?: string;
  mode: CanvasNodePieMenuMode;
  pointerId?: number;
  activeAction?: CanvasNodePiePrimaryActionId;
  committedAction?: CanvasNodePiePrimaryActionId;
  commitId?: number;
}

export interface CanvasNodePieActionDefinition {
  id: CanvasNodePieActionId;
  label: string;
  description: string;
  aliases: string[];
  group: 'node' | 'template' | 'utility';
}

/** Clockwise from east. The stable order is part of the gesture interaction contract. */
export const CANVAS_NODE_PIE_PRIMARY_ACTIONS: readonly CanvasNodePiePrimaryActionId[] = [
  'image-generation',
  'video',
  'agent',
  'shotblock',
  'text',
  'templates',
  'upload',
  'image-preview',
] as const;

export const CANVAS_NODE_PIE_TEMPLATE_ACTIONS: readonly CanvasNodePieTemplateActionId[] = [
  'ecommerce-poster',
  'video-reference',
] as const;

export const CANVAS_NODE_PIE_ACTIONS: readonly CanvasNodePieActionDefinition[] = [
  {
    id: 'upload',
    label: '上传素材',
    description: '从本地导入图片',
    aliases: ['导入', '素材', '图片', 'upload', 'import'],
    group: 'node',
  },
  {
    id: 'image-preview',
    label: '图片预览',
    description: '查看与整理图像结果',
    aliases: ['预览', '图片', 'image', 'preview'],
    group: 'node',
  },
  {
    id: 'image-generation',
    label: '图片生成',
    description: '创建图像生成节点',
    aliases: ['生图', '绘图', 'image', 'generate'],
    group: 'node',
  },
  {
    id: 'video',
    label: '视频生成',
    description: '创建视频生成节点',
    aliases: ['视频', 'video', 'motion'],
    group: 'node',
  },
  {
    id: 'agent',
    label: 'Agent',
    description: '创建智能体节点',
    aliases: ['智能体', '脚本', 'agent', 'bot'],
    group: 'node',
  },
  {
    id: 'shotblock',
    label: 'Shotblock 3D',
    description: '创建 3D 分镜节点',
    aliases: ['3d', '分镜', '机位', 'shotblock', 'camera'],
    group: 'node',
  },
  {
    id: 'text',
    label: '文本',
    description: '创建文本节点',
    aliases: ['文字', '提示词', 'text', 'prompt'],
    group: 'node',
  },
  {
    id: 'templates',
    label: '工作流模板',
    description: '打开常用模板',
    aliases: ['模板', 'workflow', 'template'],
    group: 'template',
  },
  {
    id: 'ecommerce-poster',
    label: '电商海报',
    description: '创建电商海报通用节点',
    aliases: ['电商', '海报', 'poster', 'ecommerce'],
    group: 'template',
  },
  {
    id: 'video-reference',
    label: '视频同款链路',
    description: '插入视频参考工作流',
    aliases: ['同款', '参考视频', 'workflow', 'reference'],
    group: 'template',
  },
  {
    id: 'paste',
    label: '粘贴',
    description: '在此处粘贴画布内容',
    aliases: ['剪贴板', 'paste', 'clipboard'],
    group: 'utility',
  },
  {
    id: 'fit-screen',
    label: '适应屏幕',
    description: '显示全部画布内容',
    aliases: ['居中', '缩放', 'fit', 'screen'],
    group: 'utility',
  },
] as const;

const actionDefinitionById = new Map(
  CANVAS_NODE_PIE_ACTIONS.map((definition) => [definition.id, definition]),
);

export function getCanvasNodePieActionDefinition(actionId: CanvasNodePieActionId) {
  return actionDefinitionById.get(actionId);
}

export function getCanvasNodePieActionAtPoint(
  origin: CanvasPoint,
  point: CanvasPoint,
  deadZone = CANVAS_NODE_PIE_DEAD_ZONE,
): CanvasNodePiePrimaryActionId | undefined {
  const dx = point.x - origin.x;
  const dy = point.y - origin.y;
  if (Math.hypot(dx, dy) < deadZone) {
    return undefined;
  }

  const angle = Math.atan2(dy, dx);
  const normalized = (angle + Math.PI * 2) % (Math.PI * 2);
  const sectorAngle = (Math.PI * 2) / CANVAS_NODE_PIE_SECTOR_COUNT;
  const index = Math.floor((normalized + sectorAngle / 2) / sectorAngle) % CANVAS_NODE_PIE_SECTOR_COUNT;
  return CANVAS_NODE_PIE_PRIMARY_ACTIONS[index];
}

export function clampCanvasNodePieCenter(
  point: CanvasPoint,
  viewport: { width: number; height: number },
  radius = 190,
  margin = 12,
): CanvasPoint {
  const inset = radius + margin;
  const minX = Math.min(inset, viewport.width / 2);
  const minY = Math.min(inset, viewport.height / 2);
  const maxX = Math.max(minX, viewport.width - inset);
  const maxY = Math.max(minY, viewport.height - inset);
  return {
    x: Math.min(maxX, Math.max(minX, point.x)),
    y: Math.min(maxY, Math.max(minY, point.y)),
  };
}

function polarPoint(center: number, radius: number, angle: number) {
  return {
    x: center + Math.cos(angle) * radius,
    y: center + Math.sin(angle) * radius,
  };
}

export function createCanvasNodePieSectorPath(
  index: number,
  options: { center?: number; innerRadius?: number; outerRadius?: number; gapDegrees?: number } = {},
) {
  const center = options.center ?? 190;
  const innerRadius = options.innerRadius ?? 66;
  const outerRadius = options.outerRadius ?? 137;
  const gap = ((options.gapDegrees ?? 2.4) * Math.PI) / 180;
  const sectorAngle = (Math.PI * 2) / CANVAS_NODE_PIE_SECTOR_COUNT;
  const centerAngle = index * sectorAngle;
  const startAngle = centerAngle - sectorAngle / 2 + gap;
  const endAngle = centerAngle + sectorAngle / 2 - gap;
  const outerStart = polarPoint(center, outerRadius, startAngle);
  const outerEnd = polarPoint(center, outerRadius, endAngle);
  const innerEnd = polarPoint(center, innerRadius, endAngle);
  const innerStart = polarPoint(center, innerRadius, startAngle);
  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outerRadius} ${outerRadius} 0 0 1 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${innerRadius} ${innerRadius} 0 0 0 ${innerStart.x} ${innerStart.y}`,
    'Z',
  ].join(' ');
}

function normalizeSearchValue(value: string) {
  return value.trim().toLocaleLowerCase().replace(/[\s_-]+/g, '');
}

export function searchCanvasNodePieActions(query: string) {
  const normalized = normalizeSearchValue(query);
  if (!normalized) {
    return [...CANVAS_NODE_PIE_ACTIONS];
  }
  return CANVAS_NODE_PIE_ACTIONS.filter((action) => (
    [action.label, action.description, action.id, ...action.aliases]
      .some((value) => normalizeSearchValue(value).includes(normalized))
  ));
}
