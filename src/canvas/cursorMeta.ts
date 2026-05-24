import type { CanvasNodeType } from '../types';

export const canvasCursorMeta = {
  select: {
    label: '选择',
    color: '#2f6df6',
    glow: 'rgba(47, 109, 246, 0.24)',
    textColor: '#ffffff',
  },
  pan: {
    label: '移动',
    color: '#64748b',
    glow: 'rgba(100, 116, 139, 0.24)',
    textColor: '#ffffff',
  },
  drag: {
    label: '拖动',
    color: '#8b5cf6',
    glow: 'rgba(139, 92, 246, 0.26)',
    textColor: '#ffffff',
  },
  resize: {
    label: '缩放',
    color: '#0ea5e9',
    glow: 'rgba(14, 165, 233, 0.24)',
    textColor: '#ffffff',
  },
  connect: {
    label: '连线',
    color: '#12b981',
    glow: 'rgba(18, 185, 129, 0.26)',
    textColor: '#062d20',
  },
  'connect-invalid': {
    label: '不兼容',
    color: '#ef4444',
    glow: 'rgba(239, 68, 68, 0.24)',
    textColor: '#ffffff',
  },
  api: {
    label: 'API',
    color: '#475569',
    glow: 'rgba(71, 85, 105, 0.24)',
    textColor: '#ffffff',
  },
  prompt: {
    label: 'Prompt',
    color: '#f4b740',
    glow: 'rgba(244, 183, 64, 0.28)',
    textColor: '#2f2100',
  },
  text: {
    label: '文本',
    color: '#facc15',
    glow: 'rgba(250, 204, 21, 0.26)',
    textColor: '#2f2100',
  },
  image: {
    label: '图片',
    color: '#ec5d9b',
    glow: 'rgba(236, 93, 155, 0.24)',
    textColor: '#ffffff',
  },
  generate: {
    label: '生成',
    color: '#6d5dfc',
    glow: 'rgba(109, 93, 252, 0.26)',
    textColor: '#ffffff',
  },
  video: {
    label: '视频',
    color: '#f97316',
    glow: 'rgba(249, 115, 22, 0.24)',
    textColor: '#ffffff',
  },
  audio: {
    label: '音频',
    color: '#14b8a6',
    glow: 'rgba(20, 184, 166, 0.24)',
    textColor: '#052e2b',
  },
  agent: {
    label: 'Agent',
    color: '#21a67a',
    glow: 'rgba(33, 166, 122, 0.24)',
    textColor: '#05291e',
  },
  upload: {
    label: '上传',
    color: '#0891b2',
    glow: 'rgba(8, 145, 178, 0.24)',
    textColor: '#ffffff',
  },
  run: {
    label: '运行',
    color: '#22c55e',
    glow: 'rgba(34, 197, 94, 0.24)',
    textColor: '#062d16',
  },
  stop: {
    label: '停止',
    color: '#f43f5e',
    glow: 'rgba(244, 63, 94, 0.24)',
    textColor: '#ffffff',
  },
  delete: {
    label: '删除',
    color: '#e65353',
    glow: 'rgba(230, 83, 83, 0.24)',
    textColor: '#ffffff',
  },
  clean: {
    label: '清理',
    color: '#7c3aed',
    glow: 'rgba(124, 58, 237, 0.24)',
    textColor: '#ffffff',
  },
} as const;

export type CanvasCursorIntent = keyof typeof canvasCursorMeta;

export type ConnectionActionCursorType = 'text' | 'image' | 'video' | 'audio' | 'agent';

export function cursorIntentForCanvasNode(type: CanvasNodeType): CanvasCursorIntent {
  if (type === 'api') {
    return 'api';
  }
  if (type === 'prompt' || type === 'text' || type === 'text-organize' || type === 'media-prompt') {
    return type === 'prompt' ? 'prompt' : 'text';
  }
  if (type === 'image' || type === 'result') {
    return 'image';
  }
  if (type === 'model-call' || type === 'generator') {
    return 'generate';
  }
  if (type === 'video') {
    return 'video';
  }
  if (type === 'audio') {
    return 'audio';
  }
  if (type === 'agent') {
    return 'agent';
  }
  return 'select';
}

export function cursorIntentForConnectionAction(type: ConnectionActionCursorType): CanvasCursorIntent {
  if (type === 'image') {
    return 'generate';
  }
  return type;
}
