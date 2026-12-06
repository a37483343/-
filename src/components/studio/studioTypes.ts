import type {
  VideoGenerationAspectRatio,
  VideoGenerationOperation,
  VideoGenerationResolution,
  VideoReferenceMode,
  VideoReferenceRole,
} from '../../types';

export type StudioMode = 'image' | 'video' | 'agent';

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  tone?: 'normal' | 'error';
  createdAt?: string;
}

export interface ImageResult {
  id: string;
  prompt: string;
  ratio: string;
  resolution: string;
  providerLabel: string;
  model: string;
  createdAt?: string;
  startedAt?: string;
  durationMs?: number;
  assetId?: string;
  previewDataUrl?: string;
  width?: number;
  height?: number;
  dataUrl?: string;
  mimeType?: string;
  error?: string;
}

export interface PendingImageResult extends ImageResult {
  pending: true;
  pendingIndex: number;
  pendingTotal: number;
  startedAt: string;
}

export interface VideoResult {
  id: string;
  taskId?: string;
  prompt: string;
  duration: string;
  aspect: VideoGenerationAspectRatio;
  resolution: VideoGenerationResolution;
  referenceMode?: VideoReferenceMode;
  operation?: VideoGenerationOperation;
  providerLabel: string;
  model: string;
  createdAt?: string;
  startedAt?: string;
  durationMs?: number;
  assetId?: string;
  dataUrl?: string;
  posterDataUrl?: string;
  mimeType?: string;
  error?: string;
}

export type VideoGenerationTaskStatus = 'running' | 'completed' | 'failed' | 'cancelling' | 'cancelled';

export interface VideoGenerationTask {
  id: string;
  sidecarJobId?: string;
  status: VideoGenerationTaskStatus;
  prompt: string;
  duration: string;
  aspect: VideoGenerationAspectRatio;
  resolution: VideoGenerationResolution;
  referenceMode?: VideoReferenceMode;
  operation?: VideoGenerationOperation;
  providerLabel: string;
  model: string;
  createdAt: string;
  finishedAt?: string;
  durationMs?: number;
  resultIds?: string[];
  error?: string;
}

export interface VideoReferenceFile {
  id: string;
  file: File;
  role: Extract<VideoReferenceRole, 'reference_image' | 'reference_video' | 'reference_audio'>;
}

export type StudioVideoReferencePersistedRole = 'first_frame' | 'last_frame' | VideoReferenceFile['role'];

export interface PersistedVideoReferenceAsset {
  id: string;
  role: StudioVideoReferencePersistedRole;
  assetId: string;
  name: string;
  mimeType: string;
  size: number;
  lastModified: number;
}
