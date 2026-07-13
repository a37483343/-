import type {
  CanvasGenerationConfig,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPrefs,
  CanvasSize,
  DirectorConfig,
  WorkflowEdge,
  WorkflowNodeData,
} from '../../types';
import {
  ECOMMERCE_POSTER_NODE_TYPE,
  ECOMMERCE_POSTER_PROMPT,
} from '../../canvas/metaInstructionKinds';
import {
  defaultImageProvider,
  defaultImageProviders,
} from './workflowImageProviders';
import {
  defaultVideoProvider,
  defaultVideoProviders,
} from './workflowVideoProviders';
import { SEEDANCE_VIDEO_DEFAULT_DURATION_SECONDS } from '../../services/seedanceVideoSpec';
import { createDefaultScene3DState } from '../../canvas/scene3d/scene3dDefaults';
import { createDefaultDirectorWorkbenchProject } from '../../director/directorWorkbenchState';

export const MAX_PERSISTED_CANVAS_COORDINATE = 1_000_000_000;
export const MIN_PERSISTED_CANVAS_ZOOM = 0.01;
export const MAX_PERSISTED_CANVAS_ZOOM = 1.8;
export const MAX_PERSISTED_NODE_SIZE: CanvasSize = { width: 1400, height: 1200 };
export const COLLAPSED_IMAGE_PREVIEW_SIZE: CanvasSize = { width: 360, height: 96 };
export const RECOVERY_VIEWPORT_SIZE: CanvasSize = { width: 1440, height: 900 };
export const RECOVERY_VIEWPORT_PADDING = 180;
export const MAX_CANVAS_UNDO_HISTORY = 80;

export const defaultNodes: WorkflowNodeData[] = [
  {
    id: 'api',
    type: 'api',
    title: 'API 设置',
    description: '配置 Provider、Base URL、Model 和 API Key。',
    position: { x: 80, y: 160 },
    status: 'idle',
  },
  {
    id: 'script',
    type: 'script',
    title: '脚本输入',
    description: '输入项目说明、角色设定、风格和分镜目标。',
    position: { x: 395, y: 80 },
    status: 'idle',
  },
  {
    id: 'split',
    type: 'split',
    title: '镜头拆分',
    description: '调用 LLM 将脚本拆成可执行镜头列表。',
    position: { x: 730, y: 80 },
    status: 'idle',
  },
  {
    id: 'polish',
    type: 'polish',
    title: '提示词润色',
    description: '把每个镜头改写为视频生成提示词。',
    position: { x: 730, y: 355 },
    status: 'idle',
  },
  {
    id: 'output',
    type: 'output',
    title: '结果输出',
    description: '展示、复制和导出镜头提示词结果。',
    position: { x: 1080, y: 220 },
    status: 'idle',
  },
];

export const defaultEdges: WorkflowEdge[] = [
  { id: 'api-script', from: 'api', to: 'script' },
  { id: 'script-split', from: 'script', to: 'split' },
  { id: 'split-polish', from: 'split', to: 'polish' },
  { id: 'polish-output', from: 'polish', to: 'output' },
];

export const defaultCanvasPrefs: CanvasPrefs = {
  compactTopbar: false,
  reduceTransparency: false,
  showMinimap: true,
};

export const canvasNodeTypes = new Set<string>([
  'prompt',
  ECOMMERCE_POSTER_NODE_TYPE,
  'model-call',
  'result',
  'text-organize',
  'media-prompt',
  'api',
  'text',
  'image',
  'scene3d',
  'director',
  'video',
  'audio',
  'agent',
  'generator',
]);

export function createProjectId() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');
}

export function createDefaultDirector(projectId = createProjectId()): DirectorConfig {
  return {
    projectId,
    taskId: `${projectId}-director`,
    projectBrief: '一个暗色科技风的 AI 工作流项目，展示从脚本到画面生成的节点式流程。',
    characterProfile: '主角是一名冷静专业的 AI 产品导演，使用节点画布规划视觉内容。',
    visualGoal: '生成连贯镜头，强调暗色界面、节点连接、数据流和产品级工作台质感。',
    styleGuide: '暗色、真实 UI、绿色微光、紧凑专业、节点化操作。',
    shotCount: 6,
    language: '中文',
  };
}

export function createDefaultGenerationConfig(providerId = defaultImageProviders[0].id): CanvasGenerationConfig {
  const provider = defaultImageProviders.find((item) => item.id === providerId) ?? defaultImageProvider;
  return {
    mode: 'image',
    providerId,
    model: provider.model,
    aspectRatio: '16:9',
    imageSize: '2K',
    count: 1,
    strength: 85,
  };
}

export function createDefaultTextGenerationConfig(providerId = 'openai-main'): CanvasGenerationConfig {
  return {
    mode: 'text',
    providerId,
    model: 'gpt-5.5',
    aspectRatio: '16:9',
    imageSize: '2K',
    count: 1,
    strength: 85,
  };
}

export function createDefaultVideoGenerationConfig(providerId = defaultVideoProviders[0].id): CanvasGenerationConfig {
  const provider = defaultVideoProviders.find((item) => item.id === providerId) ?? defaultVideoProvider;
  return {
    mode: 'video',
    providerId,
    model: provider.model,
    aspectRatio: '16:9',
    videoAspectRatio: '16:9',
    imageSize: '2K',
    count: 1,
    strength: 85,
    videoDurationSeconds: SEEDANCE_VIDEO_DEFAULT_DURATION_SECONDS,
    videoResolution: '720p',
    videoWatermark: false,
    videoGenerateAudio: true,
    videoCameraFixed: false,
    videoEnhancePrompt: true,
    videoUpsample: false,
    videoReferenceMode: 'text',
  };
}

export function nodeDefaults(type: CanvasNodeType) {
  const defaults: Record<CanvasNodeType, Pick<CanvasNodeData, 'title' | 'size' | 'prompt' | 'generationConfig' | 'scene3dState' | 'directorWorkbenchState'>> = {
    prompt: {
      title: 'Prompt 节点',
      size: { width: 560, height: 315 },
      prompt: '在这里输入 Prompt...',
      generationConfig: createDefaultTextGenerationConfig(),
    },
    [ECOMMERCE_POSTER_NODE_TYPE]: {
      title: '电商海报通用节点',
      size: { width: 600, height: 420 },
      prompt: ECOMMERCE_POSTER_PROMPT,
      generationConfig: {
        ...createDefaultTextGenerationConfig(),
        aspectRatio: '9:16',
        count: 5,
      },
    },
    'model-call': {
      title: '模型调用节点',
      size: { width: 560, height: 315 },
      prompt: '',
      generationConfig: createDefaultGenerationConfig(),
    },
    result: {
      title: '结果节点',
      size: { width: 560, height: 315 },
      prompt: '',
    },
    'text-organize': {
      title: '文本整理节点',
      size: { width: 520, height: 292 },
      prompt: '整理、改写或结构化上游文本...',
    },
    'media-prompt': {
      title: '图片/视频提示词节点',
      size: { width: 520, height: 292 },
      prompt: '占位节点：用于沉淀图片或视频生成提示词...',
    },
    api: {
      title: 'API 设置',
      size: { width: 580, height: 660 },
      prompt: '',
    },
    text: {
      generationConfig: createDefaultTextGenerationConfig(),
      title: '文本',
      size: { width: 560, height: 315 },
      prompt: '在这里输入文本内容...',
    },
    image: {
      title: '图片预览节点',
      size: { width: 640, height: 420 },
    },
    scene3d: {
      title: '3D 取景节点',
      size: { width: 420, height: 640 },
      prompt: '',
      scene3dState: createDefaultScene3DState(),
    },
    director: {
      title: '导演台',
      size: { width: 540, height: 372 },
      prompt: '',
      directorWorkbenchState: createDefaultDirectorWorkbenchProject(),
    },
    video: {
      title: '视频',
      size: { width: 520, height: 292 },
      prompt: '',
      generationConfig: createDefaultVideoGenerationConfig(),
    },
    audio: {
      title: '音频',
      size: { width: 460, height: 260 },
      prompt: '音频生成能力将在下一阶段接入。',
    },
    agent: {
      title: 'Agent',
      size: { width: 430, height: 236 },
      generationConfig: {
        ...createDefaultTextGenerationConfig(),
        mode: 'agent',
      },
      prompt: 'Agent 节点用于后续自动化编排。',
    },
    generator: {
      title: '图片生成',
      size: { width: 560, height: 315 },
      prompt: '',
      generationConfig: createDefaultGenerationConfig(),
    },
  };

  return defaults[type];
}
