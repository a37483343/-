export type ProviderType =
  | 'openai-compatible'
  | 'grok'
  | 'deepseek'
  | 'glm'
  | 'gemini'
  | 'anthropic'
  | 'qwen'
  | 'modelscope'
  | 'kimi'
  | 'minimax'
  | 'custom';

export type ConnectionStatus = 'idle' | 'loading' | 'success' | 'error';

export type ModelCapability = 'chat' | 'vision' | 'image' | 'video' | 'audio' | 'embedding' | 'unknown';

export interface DiscoveredModel {
  id: string;
  label?: string;
  capabilities: ModelCapability[];
  confidence: 'api' | 'rule' | 'manual';
  raw?: unknown;
}

export type ImageGenerationSize = '1K' | '2K' | '4K';

export type ImageGenerationRequestProtocol = ImageRequestProtocol;

export type ImageAspectRatio =
  | 'auto'
  | '1:1'
  | '2:3'
  | '3:2'
  | '3:4'
  | '4:3'
  | '4:5'
  | '5:4'
  | '9:16'
  | '16:9'
  | '21:9'
  | '2:1'
  | '1:2'
  | '3:1'
  | '1:3'
  | '4:1'
  | '8:1'
  | '1:4'
  | '1:8';

export interface ProviderConfig {
  id: string;
  profileName: string;
  providerType: ProviderType;
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Upstream model used by a managed relay; model remains the billing catalog key. */
  runtimeModel?: string;
  embeddingModel?: string;
  modelList: string[];
  discoveredModels?: DiscoveredModel[];
  modelListUpdatedAt?: string;
  status: ConnectionStatus;
  error?: string;
  lastCheckedAt?: string;
  officialUrl: string;
}

export interface LLMImageAttachment {
  name?: string;
  mimeType: string;
  dataUrl: string;
}

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  images?: LLMImageAttachment[];
}

export interface CallLLMInput {
  provider: ProviderType;
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: LLMMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  stream?: boolean;
  onDelta?: (delta: string) => void;
  requestId?: string;
}

export interface CallLLMResult {
  ok: boolean;
  content?: string;
  error?: string;
  raw?: unknown;
}

export interface EmbedTextsInput {
  provider: ProviderType;
  baseUrl: string;
  apiKey: string;
  model: string;
  inputs: string[];
  dimensions?: number;
  timeoutMs?: number;
}

export interface EmbedTextsResult {
  ok: boolean;
  embeddings?: number[][];
  error?: string;
  raw?: unknown;
}

export interface GenerateImageInput {
  providerType?: 'gemini' | 'openai';
  baseUrl: string;
  apiKey: string;
  prompt: string;
  model?: string;
  signal?: AbortSignal;
  aspectRatio?: ImageAspectRatio;
  imageSize?: ImageGenerationSize;
  targetDimensions?: {
    width: number;
    height: number;
  };
  /** Exact provider request value, for example 1536x2048. */
  requestSize?: string;
  /** Controls whether the provider receives an automatic, omitted, or explicit size. */
  requestSizeMode?: 'auto' | 'omit' | 'explicit';
  /** Provider-specific request field for diagnostics and compatible gateways. */
  requestSizeField?: 'size' | 'image_size' | 'resolution';
  /** Optional provider profile override for choosing the transport endpoint. */
  requestProtocol?: ImageGenerationRequestProtocol;
  /** Reject mismatched source dimensions instead of silently resizing the result. */
  strictOutputDimensions?: boolean;
  /** Relative aspect-ratio tolerance for adaptive providers. */
  ratioTolerance?: number;
  /** Resolution profile used to produce this request, retained for diagnostics. */
  resolutionProfileId?: string;
  outputFit?: 'cover' | 'contain';
  count?: number;
  referenceImages?: Array<{
    name?: string;
    mimeType: string;
    dataUrl: string;
  }>;
  maskImage?: {
    name?: string;
    mimeType: 'image/png';
    dataUrl: string;
  };
  editMode?: 'whole' | 'region' | 'brush';
  requestId?: string;
  strictModel?: boolean;
  /** Parallel requests to use when a multi-image operation is split into single-image calls. */
  batchConcurrency?: number;
  /** Reference-image count planned by the canvas before assets are read. */
  plannedReferenceImageCount?: number;
}

export interface GenerateImageResult {
  ok: boolean;
  /** Requested image count for a multi-image operation. */
  requestedCount?: number;
  /** Images that were actually returned and passed normalization. */
  completedCount?: number;
  /** At least one image succeeded, but the requested count was not reached. */
  partial?: boolean;
  model?: string;
  requestedModel?: string;
  routedModel?: string;
  requestRoute?: 'gemini-native' | 'openai-images-generations' | 'openai-images-edits' | 'openai-compatible-chat';
  plannedReferenceImageCount?: number;
  requestedReferenceImageCount?: number;
  sentReferenceImageCount?: number;
  routeFallbackUsed?: boolean;
  imageDataUrl?: string;
  images?: Array<{
    dataUrl: string;
    mimeType: string;
    width?: number;
    height?: number;
    sourceWidth?: number;
    sourceHeight?: number;
    finalWidth?: number;
    finalHeight?: number;
    postProcessed?: boolean;
  }>;
  mimeType?: string;
  width?: number;
  height?: number;
  sourceWidth?: number;
  sourceHeight?: number;
  finalWidth?: number;
  finalHeight?: number;
  postProcessed?: boolean;
  /** Non-fatal output warning, for example a provider-specific dimension deviation. */
  resolutionWarning?: string;
  text?: string;
  error?: string;
  raw?: unknown;
}
import type { ImageRequestProtocol } from '../../types';
