import type { ProviderConfig } from './services/llm';

export type WorkflowNodeType = 'api' | 'script' | 'split' | 'polish' | 'output';

export type CanvasNodeType = 'api' | 'text' | 'image' | 'video' | 'audio' | 'agent' | 'generator';

export type CanvasNodeStatus = 'idle' | 'generating' | 'success' | 'failed';

export type ImageProviderType = 'gemini' | 'custom';

export type CanvasGenerationMode = 'image' | 'video' | 'audio' | 'text' | 'agent';

export type CanvasEdgeHandle = 'left' | 'right' | 'input' | 'output';

export type CanvasEdgeType = 'reference' | 'prompt' | 'result';

export type NodeRunStatus = 'idle' | 'running' | 'success' | 'failed';

export type QueueMode = 'idle' | 'running' | 'paused' | 'stopped' | 'completed';

export type ShotStatus = 'pending' | 'splitting' | 'polishing' | 'done' | 'failed';

export type ShotImageStatus = 'idle' | 'generating' | 'success' | 'failed';

export interface CanvasPoint {
  x: number;
  y: number;
}

export interface CanvasViewport extends CanvasPoint {
  zoom: number;
}

export interface CanvasSize {
  width: number;
  height: number;
}

export interface WorkflowNodeData {
  id: WorkflowNodeType;
  type: WorkflowNodeType;
  title: string;
  description: string;
  position: CanvasPoint;
  status: NodeRunStatus;
}

export interface WorkflowEdge {
  id: string;
  from: WorkflowNodeType;
  to: WorkflowNodeType;
}

export interface CanvasEdgeData {
  id: string;
  fromNodeId: string;
  fromHandle: CanvasEdgeHandle;
  toNodeId: string;
  toHandle: CanvasEdgeHandle;
  type: CanvasEdgeType;
}

export interface CanvasGenerationConfig {
  mode: CanvasGenerationMode;
  providerId: string;
  model: string;
  aspectRatio: '1:1' | '2:3' | '3:2' | '4:5' | '5:4' | '9:16' | '16:9';
  count: number;
  strength: number;
}

export interface CanvasNodeData {
  id: string;
  type: CanvasNodeType;
  title: string;
  position: CanvasPoint;
  size: CanvasSize;
  assetId?: string;
  prompt?: string;
  generationConfig?: CanvasGenerationConfig;
  outputAssetIds?: string[];
  status: CanvasNodeStatus;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ImageProviderConfig {
  id: string;
  label: string;
  type: ImageProviderType;
  baseUrl: string;
  apiKey: string;
  model: string;
  modelList: string[];
}

export interface DirectorConfig {
  projectId: string;
  taskId: string;
  projectBrief: string;
  characterProfile: string;
  visualGoal: string;
  styleGuide: string;
  shotCount: number;
  language: string;
}

export interface ShotRecord {
  id: string;
  index: number;
  title: string;
  duration: string;
  scene: string;
  action: string;
  camera: string;
  rawPrompt: string;
  polishedPrompt?: string;
  status: ShotStatus;
  error?: string;
  imageStatus?: ShotImageStatus;
  imageDataUrl?: string;
  imageMimeType?: string;
  imageModel?: string;
  imageError?: string;
  imageGeneratedAt?: string;
  updatedAt: string;
}

export interface ModelCallConfig {
  concurrency: number;
  retries: number;
}

export interface RunLog {
  id: string;
  nodeId?: WorkflowNodeType;
  shotId?: string;
  providerName: string;
  model: string;
  status: 'started' | 'success' | 'failed';
  message: string;
  startedAt: string;
  endedAt?: string;
  durationMs?: number;
  error?: string;
}

export interface QueueProgress {
  total: number;
  completed: number;
  failed: number;
  running: number;
  percent: number;
}

export interface RunnerContext {
  provider: ProviderConfig;
  director: DirectorConfig;
  retries: number;
}
