import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  GitFork,
  Image as ImageIcon,
  LayoutGrid,
  Link,
  Loader2,
  Palette,
  Paperclip,
  Rocket,
  Send,
  Sparkles,
  Stethoscope,
  SunMedium,
  TerminalSquare,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { ChangeEvent, ClipboardEvent, DragEvent, KeyboardEvent, PointerEvent } from 'react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  assistantChatHistory,
  assistantSystemPrompt,
  assistantRuntimeModelLabel,
  buildAssistantUserContent,
  buildAssistantRuntimeSystemPrompt,
  coCreateMetaInstructionSystemPrompt,
  finalizeMetaInstructionSystemPrompt,
  optimizePromptSystemPrompt,
  extractAssistantResponseModel,
  writeScriptSystemPrompt,
} from '../assistant/assistantContext';
import {
  AI_ASSISTANT_COLLAPSED_KEY,
  AI_ASSISTANT_IMAGE_DRAG_TYPE,
  assistantChatStorageKey,
  attachmentLabel,
  composerText,
  createAssistantId,
  extractMetaInstructionInput,
  instructionForLighting,
  mentionMarkerIndex,
  mentionSnapshots,
  providerWarning,
  serializeMessages,
} from '../assistant/assistantComposerModel';
import type {
  AssistantAction,
  AssistantComposerPart,
  AssistantImageAttachment,
  AssistantImageDragPayload,
  AssistantImageMention,
  AssistantMessage,
} from '../assistant/assistantTypes';
import { callLLM } from '../services/llm';
import type { ImageGenerationSize, LLMImageAttachment, ProviderConfig } from '../services/llm';
import { normalizeStoredChatResponse } from '../services/llm/chatResponseContent';
import {
  OPENAI_IMAGE_DEFAULT_MODEL,
  isOpenAIImageModel,
  openAIImageModelForSize,
} from '../services/llm/openaiImageModels';
import type { CodexImageStitchResult, CodexImageWorkflowResult } from '../canvas/codexImageWorkflow';
import { imageGenerationDimensionsLabel } from '../services/imageDimensions';
import { ECOMMERCE_POSTER_NODE_TYPE, isMetaInstructionNodeType } from '../canvas/metaInstructionKinds';
import type { CanvasGenerationConfig, CanvasNodeData, ImageProviderConfig } from '../types';
import { useAgentEngineStore, type CodexConnectionStatus } from '../store/agentEngineStore';
import {
  createAssetId,
  createImageThumbnailFromBlob,
  fileToDataUrl,
  type ImageAssetRecord,
} from '../utils/assetRepository';
import { hasImageTransfer, imageFilesFromDataTransfer, imageFilesFromList } from '../utils/imageTransfer';
import { readStorage, removeStorage, writeStorage } from '../utils/storage';
import { AssistantComposer } from './ai-assistant/AssistantComposer';
import { AssistantImagePool, dragAssistantAttachment } from './ai-assistant/AssistantImagePool';
import { AssistantMascot, type AssistantMascotExpression } from './ai-assistant/AssistantMascot';
import { AssistantMessageList } from './ai-assistant/AssistantMessageList';
import { AiThinkingTimeline, type TimelineStep } from './ai-assistant/AiThinkingTimeline';
import { AiCommandBar } from './ai-assistant/AiCommandBar';
import { useCanvasDataStore } from '../stores/canvasDataStore';
import { CodexSidecarPanel } from './CodexSidecarPanel';
import { imageModelDisplayLabel } from './canvas/nodes/shared/providerModelOptions';
import { GlassButton } from './ui/GlassButton';
import { GlassPanel } from './ui/GlassPanel';

export { AI_ASSISTANT_COLLAPSED_KEY, AI_ASSISTANT_IMAGE_DRAG_TYPE };
export type { AssistantImageDragPayload };

interface AIAssistantExpandedPanelProps extends Omit<AIAssistantSidebarProps, 'collapsed' | 'onCollapsedChange' | 'selectedCount'> {
  onAssistantBusyChange?: (busy: boolean) => void;
  onAssistantResponseModelChange?: (model: string) => void;
}

interface MetaInstructionImageRunOptions {
  run?: boolean;
  imageProviderId?: string;
  imageModel?: string;
  imageAspectRatio?: CanvasGenerationConfig['aspectRatio'];
  imageSize?: ImageGenerationSize;
  branchCount?: number;
  imageConcurrency?: number;
}

interface AIAssistantSidebarProps {
  projectId: string;
  selectedNodes: CanvasNodeData[];
  selectedCount?: number;
  activeTextProvider?: ProviderConfig;
  imageProviders: ImageProviderConfig[];
  selectedNodeContextText?: string;
  selectedNodeContextImages?: AssistantImageAttachment[];
  codexGeneratedImageAssetIds?: string[];
  onCreateImageNodeFromAsset: (asset: ImageAssetRecord, screenPoint?: { x: number; y: number }) => void | Promise<void>;
  onAppendPromptToSelectedNodes: (instruction: string) => number | void;
  onCreateCodexImageWorkflow?: (content: string) => Promise<CodexImageWorkflowResult>;
  onStitchCodexImageWorkflow?: (imageAssetIds: string[]) => Promise<CodexImageStitchResult>;
  onWriteMetaInstructionNode: (instruction: string, options?: MetaInstructionImageRunOptions) => { ok: boolean; message: string } | Promise<{ ok: boolean; message: string }>;
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
}

function stopCanvasEvent(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

interface ImageModelChoice {
  id: string;
  title: string;
  detail: string;
  provider?: ImageProviderConfig;
  model?: string;
  disabled?: boolean;
}

function compactImageModelId(model?: string) {
  return (model ?? '').trim().toLowerCase().replace(/^models\//, '').replace(/[\s_-]+/g, '');
}

function isGeminiFlashImageModel(model?: string) {
  const compact = compactImageModelId(model);
  return compact === 'nanobanana2' ||
    compact === 'nanobanana' ||
    compact === 'gemini2.5flashimage' ||
    compact === 'gemini25flashimage' ||
    compact === 'gemini3.1flashimage' ||
    compact === 'gemini31flashimage' ||
    compact === 'gemini3.1flashimagepreview' ||
    compact === 'gemini31flashimagepreview';
}

function isGeminiProImageModel(model?: string) {
  const compact = compactImageModelId(model);
  return compact === 'nanobananapro' ||
    compact === 'gemini3proimage' ||
    compact === 'gemini3proimagepreview';
}

function preferredGeminiImageModel(
  provider: ImageProviderConfig | undefined,
  family: 'flash' | 'pro',
  fallback: string,
) {
  const matchesFamily = family === 'flash' ? isGeminiFlashImageModel : isGeminiProImageModel;
  const candidates = [
    provider?.model,
    ...(provider?.modelList ?? []),
  ].filter(Boolean) as string[];
  return candidates.find(matchesFamily) ?? fallback;
}

interface PendingImageRun {
  content: string;
  modelChoiceId: ImageModelChoice['id'];
  aspectRatio: CanvasGenerationConfig['aspectRatio'];
  imageSize: ImageGenerationSize;
  count: number;
}

const metaInstructionAspectRatios = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'] as const;
const metaInstructionImageSizes = ['1K', '2K', '4K'] as const satisfies readonly ImageGenerationSize[];
const metaInstructionCountOptions = [1, 2, 3, 5, 8, 10, 12] as const;
const META_INSTRUCTION_IMAGE_CONCURRENCY = 2;
const ASSISTANT_LLM_IMAGE_MAX_EDGE = 1280;
const ASSISTANT_LLM_IMAGE_MAX_COUNT = 4;
const ASSISTANT_DEFAULT_TIMEOUT_MS = 120000;
const ASSISTANT_HEAVY_ACTION_TIMEOUT_MS = 150000;
const ASSISTANT_HEAVY_IMAGE_ACTION_TIMEOUT_MS = 240000;
const ASSISTANT_IMAGE_CHAT_TIMEOUT_MS = 120000;
const ASSISTANT_CHAT_REQUEST_TEXT_LIMIT = 7000;
const ASSISTANT_TEXT_ACTION_REQUEST_TEXT_LIMIT = 10000;
const ASSISTANT_HEAVY_REQUEST_TEXT_LIMIT = 16000;

function assistantActionTimeoutMs(action: AssistantAction, imageCount: number) {
  if (action === 'finalize-requirement' || action === 'co-create-brief') {
    return imageCount ? ASSISTANT_HEAVY_IMAGE_ACTION_TIMEOUT_MS : ASSISTANT_HEAVY_ACTION_TIMEOUT_MS;
  }
  if (imageCount) {
    return ASSISTANT_IMAGE_CHAT_TIMEOUT_MS;
  }
  return ASSISTANT_DEFAULT_TIMEOUT_MS;
}

function assistantRequestTextLimit(action: AssistantAction) {
  if (action === 'finalize-requirement' || action === 'co-create-brief') {
    return ASSISTANT_HEAVY_REQUEST_TEXT_LIMIT;
  }
  if (action === 'write-script' || action === 'optimize-prompt') {
    return ASSISTANT_TEXT_ACTION_REQUEST_TEXT_LIMIT;
  }
  return ASSISTANT_CHAT_REQUEST_TEXT_LIMIT;
}

function assistantMaxTokens(action: AssistantAction) {
  if (action === 'write-script') {
    return 1800;
  }
  if (action === 'finalize-requirement' || action === 'co-create-brief') {
    return 4096;
  }
  if (action === 'optimize-prompt') {
    return 900;
  }
  return 700;
}

function compactAssistantRequestText(value: string, limit: number) {
  const text = value.trim();
  if (text.length <= limit) {
    return text;
  }

  const headLength = Math.floor(limit * 0.65);
  const tailLength = Math.max(0, limit - headLength);
  const omitted = text.length - headLength - tailLength;
  return [
    text.slice(0, headLength).trimEnd(),
    `[request context truncated: ${omitted} chars]`,
    text.slice(-tailLength).trimStart(),
  ].join('\n\n');
}

function supportsAssistantStreaming(providerType: ProviderConfig['providerType']) {
  return providerType === 'openai-compatible' ||
    providerType === 'deepseek' ||
    providerType === 'glm' ||
    providerType === 'qwen' ||
    providerType === 'modelscope' ||
    providerType === 'kimi' ||
    providerType === 'custom';
}

const ASSISTANT_RATE_SURGE_PATTERN = /(request rate increased too quickly|rate increased too quickly|scale requests more smoothly)/i;
const ASSISTANT_RATE_LIMIT_PATTERN = /(concurrency limit exceeded|too many requests|rate limit|retry later|request failed with 429)/i;

function isAssistantRateSurgeError(error?: string) {
  return Boolean(error && ASSISTANT_RATE_SURGE_PATTERN.test(error));
}

function isAssistantRateLimitError(error?: string) {
  return Boolean(error && ASSISTANT_RATE_LIMIT_PATTERN.test(error));
}

function normalizeAssistantError(error?: string) {
  if (isAssistantRateSurgeError(error)) {
    return '模型服务触发了请求速率保护：短时间内请求增长过快。系统已放慢自动重试，请等待 20-60 秒后再发送，或切换到限额更高/响应更快的文本模型。';
  }
  if (isAssistantRateLimitError(error)) {
    return '模型服务当前并发已满：已自动重试但仍未成功。请稍等 10-30 秒后再发送，或切换到另一个可用文本模型。';
  }
  if (error && /(request timed out|请求超时|timed out|timeout|abort)/i.test(error)) {
    return '请求超时：本次上下文、图片或模型响应时间超过了等待上限。已缩小默认图片上下文并延长复杂任务等待时间；如果仍失败，请减少选中节点上下文或分批处理。';
  }
  return error || 'AI 请求失败。';
}

function assistantErrorFromUnknown(error: unknown) {
  if (error instanceof Error) {
    return error.message || error.name || 'AI 请求失败。';
  }
  if (typeof error === 'string') {
    return error;
  }
  return 'AI 请求失败。';
}

function isAssistantRetryableError(error?: string) {
  return Boolean(error && (
    isAssistantRateSurgeError(error) ||
    isAssistantRateLimitError(error) ||
    /(temporarily unavailable|server.+busy|overload|request failed with (500|502|503|504))/i.test(error)
  ));
}

function assistantMaxRetriesForError(error?: string) {
  return isAssistantRateSurgeError(error) || isAssistantRateLimitError(error) ? 1 : 2;
}

function assistantRetryDelayMs(attempt: number, error?: string) {
  if (isAssistantRateSurgeError(error)) {
    return 12000 + attempt * 18000;
  }
  if (isAssistantRateLimitError(error)) {
    return 6000 + attempt * 10000;
  }
  return 1200 + attempt * 1800;
}

function waitForAssistantRetry(attempt: number, error?: string) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, assistantRetryDelayMs(attempt, error));
  });
}

function formatAssistantSeconds(ms: number) {
  return `${Math.max(1, Math.round(ms / 1000))}s`;
}

function codexConnectionLabel(status: CodexConnectionStatus) {
  if (status === 'ready') {
    return 'Codex 已就绪';
  }
  if (status === 'detecting') {
    return '正在检测 Codex';
  }
  if (status === 'starting') {
    return '正在启动会话';
  }
  if (status === 'reconnecting') {
    return 'Codex 正在重连';
  }
  if (status === 'offline') {
    return '连接器未连接';
  }
  if (status === 'error') {
    return 'Codex 连接异常';
  }
  return '等待连接 Codex';
}

type CodexHeaderStatusTone = 'ready' | 'pending' | 'error' | 'idle';

function codexHeaderStatusTone(status: CodexConnectionStatus): CodexHeaderStatusTone {
  if (status === 'ready') {
    return 'ready';
  }
  if (status === 'detecting' || status === 'starting' || status === 'reconnecting') {
    return 'pending';
  }
  if (status === 'offline' || status === 'error') {
    return 'error';
  }
  return 'idle';
}

function codexHeaderStatusLabel(status: CodexConnectionStatus) {
  if (status === 'ready') {
    return '已连接';
  }
  if (status === 'detecting') {
    return '检测中';
  }
  if (status === 'starting') {
    return '启动中';
  }
  if (status === 'reconnecting') {
    return '重连中';
  }
  if (status === 'offline') {
    return '未连接';
  }
  if (status === 'error') {
    return '连接失败';
  }
  return '待连接';
}

function codexHeaderStatusDetail(status: CodexConnectionStatus) {
  if (status === 'ready') {
    return '本机 Codex 正常';
  }
  if (status === 'detecting') {
    return '正在检测本机服务';
  }
  if (status === 'starting') {
    return '正在启动会话';
  }
  if (status === 'reconnecting') {
    return '正在恢复连接';
  }
  if (status === 'offline') {
    return '连接器未响应';
  }
  if (status === 'error') {
    return '查看下方错误';
  }
  return '等待本机连接';
}

function clampMetaInstructionCount(count?: number) {
  return Number.isFinite(count) ? Math.min(12, Math.max(1, Math.round(count!))) : undefined;
}

function assistantBranchCountFromText(instruction: string) {
  const labeledMatch = instruction.match(/(?:分支数量|生成数量|场景方向|方向数量|图片数量|生成)\s*[：:为是]?\s*(\d{1,2})/);
  const looseMatch = labeledMatch ?? instruction.match(/(\d{1,2})\s*(?:个|条|组|张)?\s*(?:分支|方向|场景|图片)/);
  return clampMetaInstructionCount(looseMatch ? Number(looseMatch[1]) : undefined);
}

export const AIAssistantSidebar = memo(function AIAssistantSidebar({
  selectedNodes,
  selectedCount: selectedCountProp,
  collapsed: controlledCollapsed,
  onCollapsedChange,
  ...expandedProps
}: AIAssistantSidebarProps) {
  const agentEngine = useAgentEngineStore((state) => state.engine);
  const codexStatus = useAgentEngineStore((state) => state.codexStatus);
  const [collapsedState, setCollapsedState] = useState(() => readStorage(AI_ASSISTANT_COLLAPSED_KEY, false));
  const collapsed = controlledCollapsed ?? collapsedState;
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [assistantResponseModel, setAssistantResponseModel] = useState<string>();
  const selectedCount = selectedCountProp ?? selectedNodes.length;
  const mascotExpression: AssistantMascotExpression = assistantBusy ? 'thinking' : 'idle';
  const codexMode = agentEngine === 'codex-sidecar';
  const codexHeaderTone = codexHeaderStatusTone(codexStatus);
  const activeTextModelLabel = assistantRuntimeModelLabel(expandedProps.activeTextProvider);
  const activeTextModel = expandedProps.activeTextProvider?.model.trim();
  const responseModelMismatch = Boolean(
    assistantResponseModel &&
    activeTextModel &&
    assistantResponseModel.toLocaleLowerCase() !== activeTextModel.toLocaleLowerCase(),
  );
  const activeTextModelTitle = expandedProps.activeTextProvider
    ? [
      `本次请求配置：${expandedProps.activeTextProvider.profileName} / ${activeTextModelLabel}`,
      assistantResponseModel ? `上游响应标识：${assistantResponseModel}` : '',
      responseModelMismatch ? '配置与上游响应标识不一致，请检查兼容网关的模型映射。' : '',
    ].filter(Boolean).join('；')
    : '尚未配置文本模型';

  useEffect(() => {
    setAssistantResponseModel(undefined);
  }, [expandedProps.activeTextProvider?.id, activeTextModel]);

  useEffect(() => {
    onCollapsedChange?.(collapsed);
  }, [collapsed, onCollapsedChange]);

  function setCollapsed(next: boolean) {
    if (controlledCollapsed === undefined) {
      setCollapsedState(next);
    }
    writeStorage(AI_ASSISTANT_COLLAPSED_KEY, next);
    onCollapsedChange?.(next);
  }

  return (
    <GlassPanel
      className={[
        'canvas-float ai-assistant-sidebar',
        codexMode ? 'is-codex-mode' : '',
        collapsed ? 'is-collapsed' : '',
      ].filter(Boolean).join(' ')}
      onPointerDown={stopCanvasEvent}
    >
      <header className="ai-assistant-header">
        <div className="ai-assistant-header__brand">
          {codexMode ? (
            <span className={`codex-assistant-header-icon is-${codexStatus}`} aria-hidden="true">
              <TerminalSquare size={collapsed ? 18 : 20} />
            </span>
          ) : (
            <AssistantMascot
              active={assistantBusy}
              className="ai-assistant-header__mascot"
              expression={mascotExpression}
              size={collapsed ? 28 : 34}
            />
          )}
          <div className="ai-assistant-header__copy">
            <div className="ai-assistant-header__title-row">
              <strong>{codexMode ? 'Codex' : 'AI Copilot'}</strong>
              {!collapsed && !codexMode ? (
                <span className="ai-assistant-header__runtime-model" title={activeTextModelTitle}>
                  <i className="ai-assistant-model-dot" aria-hidden="true" />
                  {activeTextModelLabel}
                </span>
              ) : null}
            </div>
            {!collapsed && !codexMode ? (
              <div className="ai-assistant-header__selection">
                {selectedCount ? (
                  <span className="ai-assistant-header__context-badge is-selected">
                    Working on: {selectedNodes.length === 1 ? (selectedNodes[0].title || selectedNodes[0].type) : `${selectedCount} 节点工作流`}
                  </span>
                ) : (
                  <span className="ai-assistant-header__context-badge is-global">
                    🌐 全局画布工作区
                  </span>
                )}
              </div>
            ) : null}
          </div>
        </div>
        <GlassButton
          className="icon-button"
          title={collapsed ? '展开 AI 助手' : '折叠 AI 助手'}
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? <ChevronLeft size={17} /> : <ChevronRight size={17} />}
        </GlassButton>
      </header>

      {!collapsed ? (
        codexMode ? (
          <CodexSidecarPanel
            projectId={expandedProps.projectId}
            selectedNodes={selectedNodes}
            selectedNodeContextText={expandedProps.selectedNodeContextText}
            selectedNodeContextImages={expandedProps.selectedNodeContextImages}
            codexGeneratedImageAssetIds={expandedProps.codexGeneratedImageAssetIds}
            onAppendPromptToSelectedNodes={expandedProps.onAppendPromptToSelectedNodes}
            onCreateCodexImageWorkflow={expandedProps.onCreateCodexImageWorkflow}
            onStitchCodexImageWorkflow={expandedProps.onStitchCodexImageWorkflow}
            onAssistantBusyChange={setAssistantBusy}
          />
        ) : (
          <AIAssistantExpandedPanel
            {...expandedProps}
            selectedNodes={selectedNodes}
            onAssistantBusyChange={setAssistantBusy}
            onAssistantResponseModelChange={setAssistantResponseModel}
          />
        )
      ) : null}
    </GlassPanel>
  );
});

const AIAssistantExpandedPanel = memo(function AIAssistantExpandedPanel({
  projectId,
  selectedNodes,
  activeTextProvider,
  imageProviders,
  selectedNodeContextText,
  selectedNodeContextImages = [],
  onCreateImageNodeFromAsset,
  onAppendPromptToSelectedNodes,
  onWriteMetaInstructionNode,
  onAssistantBusyChange,
  onAssistantResponseModelChange,
}: AIAssistantExpandedPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const draftInputRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const [composerParts, setComposerParts] = useState<AssistantComposerPart[]>([]);
  const [draftText, setDraftText] = useState('');
  const [mentionPickerOpen, setMentionPickerOpen] = useState(false);
  const [attachments, setAttachments] = useState<AssistantImageAttachment[]>([]);
  const [messages, setMessages] = useState<AssistantMessage[]>(() => readStorage<AssistantMessage[]>(assistantChatStorageKey(projectId), []));
  const [loadingAction, setLoadingAction] = useState<AssistantAction | null>(null);
  const [loadingStartedAt, setLoadingStartedAt] = useState<number | null>(null);
  const [loadingElapsedMs, setLoadingElapsedMs] = useState(0);
  const [loadingTimeoutMs, setLoadingTimeoutMs] = useState<number | null>(null);
  const [composerDragActive, setComposerDragActive] = useState(false);
  const [hoverPreview, setHoverPreview] = useState<{
    attachment: AssistantImageAttachment;
    x: number;
    y: number;
  } | null>(null);
  const [pendingImageRun, setPendingImageRun] = useState<PendingImageRun | null>(null);

  const warning = providerWarning(activeTextProvider);
  const currentComposerText = useMemo(() => composerText(composerParts, draftText), [composerParts, draftText]);
  const currentMentions = useMemo(() => mentionSnapshots(composerParts, attachments), [attachments, composerParts]);
  const canSend = Boolean((currentComposerText.trim() || attachments.length) && !loadingAction);
  const canRunTextAction = Boolean(currentComposerText.trim() && !loadingAction);
  const canCoCreateBrief = Boolean(selectedNodes.length && !loadingAction);
  const canFinalizeRequirement = Boolean((messages.length || currentComposerText.trim() || attachments.length || selectedNodes.length) && !loadingAction);
  const selectedMetaInstructionCount = selectedNodes.filter((node) => isMetaInstructionNodeType(node.type)).length;
  const firstSelectedMetaInstructionNode = selectedNodes.find((node) => isMetaInstructionNodeType(node.type));
  const canvasNodes = useCanvasDataStore((state) => state.nodes);

  const isSingleImageSelected = selectedNodes.length === 1 && (
    selectedNodes[0].type === 'ecommerce-poster' ||
    selectedNodes[0].type === 'media-prompt' ||
    Boolean(
      selectedNodes[0].assetId ||
      selectedNodes[0].referencedAssetIds?.length ||
      selectedNodes[0].outputAssetIds?.length ||
      selectedNodes[0].metaInstructionState
    )
  );
  const isWorkflowSelected = selectedNodes.length > 1;
  const isGlobalCanvas = selectedNodes.length === 0;

  const thinkingSteps = useMemo<TimelineStep[]>(() => {
    if (!loadingAction) {
      return [];
    }
    const isTextOptimization = loadingAction === 'optimize-prompt';
    const isFinalizing = loadingAction === 'finalize-requirement';
    const isCoCreate = loadingAction === 'co-create-brief';
    const isScript = loadingAction === 'write-script';

    return [
      {
        id: 'step-1',
        label: '解析空间画布上下文与节点拓扑',
        status: 'done',
        detail: selectedNodes.length > 0 ? `已装载 ${selectedNodes.length} 个选中节点的属性与连线` : '已装载全局画布与资产上下文',
      },
      {
        id: 'step-2',
        label: isTextOptimization
          ? '提取核心视觉主体与风格修饰'
          : isFinalizing
          ? '汇总历史共识与提取产品规格'
          : isCoCreate
          ? '结合多模态参考图与创作意图对齐'
          : isScript
          ? '规划分镜镜头与视觉节奏'
          : '多模态视觉模型推理与生成',
        status: 'active',
        detail: '正在执行高阶提示词编排与语义约束',
      },
      {
        id: 'step-3',
        label: isTextOptimization
          ? '扩充构图细节、丁达尔光影与负向词'
          : isFinalizing
          ? '生成标准通用指令卡片'
          : '调度下游生成任务与格式化输出',
        status: 'pending',
        detail: '等待模型返回最终执行结果',
      },
    ];
  }, [loadingAction, selectedNodes.length]);

  const activeTaskTitle = loadingAction === 'optimize-prompt'
    ? '正在智能优化提示词与构图...'
    : loadingAction === 'finalize-requirement'
    ? '正在整理最终需求卡片...'
    : loadingAction === 'co-create-brief'
    ? '正在与您共创需求灵感...'
    : loadingAction === 'write-script'
    ? '正在编排剧本分镜...'
    : 'AI 思考与编排中...';
  const imageModelChoices = useMemo<ImageModelChoice[]>(() => {
    const geminiProvider = imageProviders.find((provider) => provider.type === 'gemini');
    const geminiFlashModel = preferredGeminiImageModel(geminiProvider, 'flash', 'nanobanana2');
    const geminiProModel = preferredGeminiImageModel(geminiProvider, 'pro', 'nano-banana-pro');
    const openAiProvider = imageProviders.find((provider) => (
      provider.type === 'openai' &&
      [provider.model, ...(provider.modelList ?? [])].some(isOpenAIImageModel)
    )) ?? imageProviders.find((provider) => provider.id === 'openai-image') ??
      imageProviders.find((provider) => provider.type === 'openai');

    return [
      {
        id: geminiFlashModel,
        title: imageModelDisplayLabel(geminiFlashModel),
        detail: geminiProvider
          ? `${geminiProvider.label} / ${geminiFlashModel}`
          : '未找到 Gemini 图片 Provider',
        provider: geminiProvider,
        model: geminiFlashModel,
        disabled: !geminiProvider,
      },
      {
        id: geminiProModel,
        title: imageModelDisplayLabel(geminiProModel),
        detail: geminiProvider
          ? `${geminiProvider.label} / ${geminiProModel}`
          : '未找到 Gemini 图片 Provider',
        provider: geminiProvider,
        model: geminiProModel,
        disabled: !geminiProvider,
      },
      {
        id: 'gpt-image-2',
        title: 'GPT Image 2',
        detail: openAiProvider
          ? `${openAiProvider.label} / 2K 或 4K`
          : '未找到 OpenAI 图片 Provider',
        provider: openAiProvider,
        model: OPENAI_IMAGE_DEFAULT_MODEL,
        disabled: !openAiProvider,
      },
    ];
  }, [imageProviders]);
  const defaultImageModelChoice = useMemo(() => (
    imageModelChoices.find((choice) => choice.id === 'gpt-image-2' && !choice.disabled) ??
    imageModelChoices.find((choice) => !choice.disabled) ??
    imageModelChoices[0]
  ), [imageModelChoices]);
  const mentionQuery = useMemo(() => {
    const atIndex = mentionMarkerIndex(draftText);
    return atIndex >= 0 ? draftText.slice(atIndex + 1).trim().toLowerCase() : '';
  }, [draftText]);
  const mentionOptions = useMemo(() => (
    mentionQuery
      ? attachments.filter((item) => item.name.toLowerCase().includes(mentionQuery) || attachmentLabel(item).toLowerCase().includes(mentionQuery))
      : attachments
  ), [attachments, mentionQuery]);
  const chatHistory = useMemo(() => assistantChatHistory(messages), [messages]);
  const loadingStatus = loadingAction && loadingTimeoutMs
    ? {
      elapsed: loadingElapsedMs,
      timeout: loadingTimeoutMs,
      detail: `已等待 ${formatAssistantSeconds(loadingElapsedMs)} / 最多 ${formatAssistantSeconds(loadingTimeoutMs)}`,
    }
    : undefined;

  function defaultPendingImageRun(content: string): PendingImageRun {
    const node = firstSelectedMetaInstructionNode;
    const textCount = assistantBranchCountFromText(content);
    const config = node?.generationConfig;
    return {
      content,
      modelChoiceId: defaultImageModelChoice.id,
      aspectRatio: config?.aspectRatio ?? (node?.type === ECOMMERCE_POSTER_NODE_TYPE ? '9:16' : '16:9'),
      imageSize: config?.imageSize ?? '2K',
      count: textCount ?? clampMetaInstructionCount(config?.count) ?? 5,
    };
  }

  useEffect(() => {
    setMessages(readStorage<AssistantMessage[]>(assistantChatStorageKey(projectId), []).map((message) => (
      message.role === 'assistant'
        ? { ...message, content: normalizeStoredChatResponse(message.content) }
        : message
    )));
  }, [projectId]);

  useEffect(() => {
    writeStorage(assistantChatStorageKey(projectId), serializeMessages(messages));
  }, [messages, projectId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: 'end' });
  }, [messages]);

  useEffect(() => {
    if (!loadingAction || !loadingStartedAt) {
      return undefined;
    }

    setLoadingElapsedMs(Math.max(0, performance.now() - loadingStartedAt));
    const timerId = window.setInterval(() => {
      setLoadingElapsedMs(Math.max(0, performance.now() - loadingStartedAt));
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [loadingAction, loadingStartedAt]);

  useEffect(() => {
    onAssistantBusyChange?.(Boolean(loadingAction));
  }, [loadingAction, onAssistantBusyChange]);

  useEffect(() => () => {
    onAssistantBusyChange?.(false);
  }, [onAssistantBusyChange]);

  useEffect(() => {
    if (!hoverPreview) {
      return;
    }
    if (!attachments.some((item) => item.id === hoverPreview.attachment.id)) {
      setHoverPreview(null);
    }
  }, [attachments, hoverPreview]);

  function focusDraftInput() {
    window.setTimeout(() => draftInputRef.current?.focus(), 0);
  }

  function appendMessage(message: Omit<AssistantMessage, 'id' | 'createdAt'>) {
    const nextMessage = {
      id: createAssistantId('assistant-message'),
      createdAt: new Date().toISOString(),
      ...message,
    };
    setMessages((items) => [
      ...items,
      nextMessage,
    ].slice(-40));
    return nextMessage.id;
  }

  function patchAssistantMessage(id: string, patch: Partial<Omit<AssistantMessage, 'id' | 'createdAt'>>) {
    setMessages((items) => items.map((message) => (
      message.id === id
        ? { ...message, ...patch }
        : message
    )));
  }

  function clearChatHistory() {
    if (loadingAction) {
      return;
    }
    setMessages([]);
    removeStorage(assistantChatStorageKey(projectId));
  }

  async function addFiles(files: FileList | File[]) {
    const imageFiles = imageFilesFromList(files);
    if (!imageFiles.length) {
      return 0;
    }
    const next = await Promise.all(imageFiles.map(async (file) => {
      const [dataUrl, preview] = await Promise.all([
        fileToDataUrl(file),
        createImageThumbnailFromBlob(file, ASSISTANT_LLM_IMAGE_MAX_EDGE).catch(() => undefined),
      ]);
      return {
        id: createAssetId('assistant-image'),
        name: file.name || 'assistant-image.png',
        mimeType: file.type || 'image/png',
        dataUrl,
        previewDataUrl: preview?.dataUrl,
        previewMimeType: preview?.mimeType,
      };
    }));
    setAttachments((items) => [...items, ...next].slice(-16));
    focusDraftInput();
    return next.length;
  }

  function handleComposerPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const imageFiles = imageFilesFromDataTransfer(event.clipboardData);
    if (!imageFiles.length) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    void addFiles(imageFiles);
  }

  function handleComposerDragEnter(event: DragEvent<HTMLElement>) {
    if (!hasImageTransfer(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    setComposerDragActive(true);
  }

  function handleComposerDragOver(event: DragEvent<HTMLElement>) {
    if (!hasImageTransfer(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    setComposerDragActive(true);
  }

  function handleComposerDragLeave(event: DragEvent<HTMLElement>) {
    const relatedTarget = event.relatedTarget;
    if (!(relatedTarget instanceof Node) || !event.currentTarget.contains(relatedTarget)) {
      setComposerDragActive(false);
    }
  }

  function handleComposerDrop(event: DragEvent<HTMLElement>) {
    const hasFilePayload = hasImageTransfer(event.dataTransfer);
    const imageFiles = imageFilesFromDataTransfer(event.dataTransfer);
    if (!imageFiles.length) {
      if (hasFilePayload) {
        event.preventDefault();
        event.stopPropagation();
      }
      setComposerDragActive(false);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    setComposerDragActive(false);
    void addFiles(imageFiles);
  }

  function removeAttachment(id: string) {
    setAttachments((items) => items.filter((item) => item.id !== id));
    setComposerParts((items) => items.filter((item) => item.type !== 'mention' || item.attachmentId !== id));
  }

  function setComposerFromText(text: string) {
    setComposerParts([]);
    setDraftText(text);
    setMentionPickerOpen(false);
    focusDraftInput();
  }

  function insertMention(attachment: AssistantImageAttachment) {
    const markerIndex = mentionMarkerIndex(draftText);
    const before = markerIndex >= 0 ? draftText.slice(0, markerIndex) : draftText;
    setComposerParts((items) => [
      ...items,
      ...(before ? [{ id: createAssistantId('composer-text'), type: 'text' as const, text: before }] : []),
      {
        id: createAssistantId('composer-mention'),
        type: 'mention',
        mentionId: createAssistantId('mention'),
        attachmentId: attachment.id,
        label: attachmentLabel(attachment),
        createdAt: new Date().toISOString(),
      },
    ]);
    setDraftText('');
    setMentionPickerOpen(false);
    focusDraftInput();
  }

  function removeComposerMention(mentionId: string) {
    setComposerParts((items) => items.filter((item) => item.type !== 'mention' || item.mentionId !== mentionId));
    focusDraftInput();
  }

  function handleDraftChange(value: string) {
    setDraftText(value);
    setMentionPickerOpen(mentionMarkerIndex(value) >= 0);
  }

  function handleDraftKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void sendChat();
      return;
    }
    if (event.key === 'Escape') {
      setMentionPickerOpen(false);
      return;
    }
    if (event.key === 'Backspace' && !draftText && composerParts.length) {
      event.preventDefault();
      const lastPart = composerParts[composerParts.length - 1];
      setComposerParts((items) => items.slice(0, -1));
      if (lastPart.type === 'text') {
        setDraftText(lastPart.text);
      }
    }
  }

  function assistantLlmImages({
    attachments: sourceAttachments,
    mentions,
    includeNodeContext = true,
  }: {
    attachments: AssistantImageAttachment[];
    mentions: AssistantImageMention[];
    includeNodeContext?: boolean;
  }): LLMImageAttachment[] {
    const images: LLMImageAttachment[] = [];
    const seen = new Set<string>();

    function addImage(image: {
      name?: string;
      mimeType: string;
      dataUrl: string;
      assetId?: string;
      previewDataUrl?: string;
      previewMimeType?: string;
    }) {
      const dataUrl = image.previewDataUrl || image.dataUrl;
      const key = image.assetId || dataUrl;
      if (!dataUrl || seen.has(key)) {
        return;
      }
      seen.add(key);
      images.push({
        name: image.name,
        mimeType: image.previewDataUrl ? (image.previewMimeType || 'image/webp') : image.mimeType,
        dataUrl,
      });
    }

    mentions.forEach(addImage);
    sourceAttachments.forEach(addImage);
    if (includeNodeContext) {
      selectedNodeContextImages.forEach(addImage);
    }

    return images.slice(0, ASSISTANT_LLM_IMAGE_MAX_COUNT);
  }

  function startAssistantLoading(action: AssistantAction, timeoutMs?: number) {
    setLoadingAction(action);
    setLoadingStartedAt(performance.now());
    setLoadingElapsedMs(0);
    setLoadingTimeoutMs(timeoutMs ?? null);
  }

  function stopAssistantLoading() {
    setLoadingAction(null);
    setLoadingStartedAt(null);
    setLoadingElapsedMs(0);
    setLoadingTimeoutMs(null);
  }

  async function callAssistant(
    action: AssistantAction,
    system: string,
    userContent: string,
    options?: { updateInput?: boolean; images?: LLMImageAttachment[] },
  ) {
    if (loadingAction) {
      return undefined;
    }

    const missing = providerWarning(activeTextProvider);
    if (missing) {
      appendMessage({ role: 'assistant', content: missing, tone: 'error' });
      return undefined;
    }

    const requestImages = options?.images ?? [];
    const requestUserContent = compactAssistantRequestText(userContent, assistantRequestTextLimit(action));
    const timeoutMs = assistantActionTimeoutMs(action, requestImages.length);
    const canStream = supportsAssistantStreaming(activeTextProvider!.providerType);
    let streamedContent = '';
    let streamMessageId: string | undefined;
    const handleDelta = canStream
      ? (delta: string) => {
        streamedContent += delta;
        const visibleContent = streamedContent.trimStart();
        if (!visibleContent) {
          return;
        }
        if (!streamMessageId) {
          streamMessageId = appendMessage({ role: 'assistant', content: visibleContent });
          return;
        }
        patchAssistantMessage(streamMessageId, { content: visibleContent });
      }
      : undefined;
    startAssistantLoading(action, timeoutMs);
    const maxRetries = 2;
    let result: Awaited<ReturnType<typeof callLLM>> | undefined;
    try {
      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        result = await callLLM({
          provider: activeTextProvider!.providerType,
          baseUrl: activeTextProvider!.baseUrl,
          apiKey: activeTextProvider!.apiKey,
          model: activeTextProvider!.model,
          messages: [
            {
              role: 'system',
              content: buildAssistantRuntimeSystemPrompt(system, activeTextProvider),
            },
            ...chatHistory,
            {
              role: 'user',
              content: requestUserContent,
              ...(requestImages.length ? { images: requestImages } : {}),
            },
          ],
          temperature: action === 'optimize-prompt'
            ? 0.25
            : action === 'finalize-requirement'
              ? 0.42
              : action === 'co-create-brief'
                ? 0.42
                : 0.55,
          maxTokens: assistantMaxTokens(action),
          timeoutMs,
          stream: canStream,
          onDelta: handleDelta,
        });

        if (
          result.ok ||
          streamedContent ||
          !isAssistantRetryableError(result.error) ||
          attempt >= assistantMaxRetriesForError(result.error) ||
          attempt === maxRetries
        ) {
          break;
        }

        await waitForAssistantRetry(attempt, result.error);
      }
    } catch (error) {
      result = { ok: false, error: assistantErrorFromUnknown(error) };
    } finally {
      stopAssistantLoading();
    }

    if (!result?.ok) {
      const errorContent = normalizeAssistantError(result?.error);
      if (streamMessageId) {
        patchAssistantMessage(streamMessageId, { content: errorContent, tone: 'error' });
      } else {
        appendMessage({ role: 'assistant', content: errorContent, tone: 'error' });
      }
      return undefined;
    }

    const content = result.content?.trim() || '模型返回了空内容。';
    const responseModel = extractAssistantResponseModel(result.raw);
    if (responseModel) {
      onAssistantResponseModelChange?.(responseModel);
    }
    if (streamMessageId) {
      patchAssistantMessage(streamMessageId, { content });
    } else {
      appendMessage({ role: 'assistant', content });
    }
    if (options?.updateInput && content) {
      setComposerFromText(content);
    }
    return content;
  }

  function runLocalAssistantAction(action: AssistantAction, task: () => Promise<void>) {
    startAssistantLoading(action);
    return task().finally(() => {
      stopAssistantLoading();
    });
  }

  async function sendChatWithContent(overrideContent?: string) {
    if (loadingAction) {
      return;
    }

    const currentAttachments = attachments;
    const mentions = currentMentions;
    const content = (overrideContent ?? currentComposerText).trim() || (mentions.length ? '请根据我 @ 的图片执行任务。' : '请分析我上传的图片。');
    if (!content && !currentAttachments.length) {
      return;
    }
    appendMessage({ role: 'user', content, attachments: currentAttachments, imageMentions: mentions });
    setComposerParts([]);
    setDraftText('');
    setMentionPickerOpen(false);

    await callAssistant(
      'chat',
      assistantSystemPrompt,
      buildAssistantUserContent({
        content,
        attachments: currentAttachments,
        mentions,
        selectedNodes,
        selectedNodeContextText,
      }),
      { images: assistantLlmImages({ attachments: currentAttachments, mentions }) },
    );
  }

  async function sendChat() {
    return sendChatWithContent();
  }

  async function handleOptimizePromptForNode() {
    const nodePrompt = selectedNodes[0]?.prompt || selectedNodes[0]?.textOutput || '';
    if (nodePrompt && !currentComposerText.trim()) {
      setComposerFromText(nodePrompt);
    }
    void optimizePrompt();
  }

  async function handleGenerateVariations() {
    if (loadingAction) return;
    const targetTitle = selectedNodes[0]?.title || selectedNodes[0]?.type || '当前画面';
    const prompt = `请基于【${targetTitle}】的画面核心主体与构图风格，构思 4 组不同视角的衍生变体方案，并给出中英文生图 Prompt 与推荐参数建议。`;
    void sendChatWithContent(prompt);
  }

  async function handleEnhanceDetails() {
    if (loadingAction) return;
    const targetTitle = selectedNodes[0]?.title || selectedNodes[0]?.type || '当前画面';
    const prompt = `请为【${targetTitle}】的画面增强细节与材质纹理，补充微距特写、丁达尔光影、8k 高保真细节修饰词与负向提示词。`;
    void sendChatWithContent(prompt);
  }

  async function handleAdjustStyle() {
    if (loadingAction) return;
    const targetTitle = selectedNodes[0]?.title || selectedNodes[0]?.type || '当前画面';
    const prompt = `请为【${targetTitle}】规划 3 种极具艺术感染力的视觉风格方案（如电影胶片颗粒感、赛博朋克霓虹光影、大师极简侘寂风），并列出风格转化的核心关键词。`;
    void sendChatWithContent(prompt);
  }

  async function handleAutoWireWorkflow() {
    if (loadingAction) return;
    const nodeNames = selectedNodes.map(n => n.title || n.type).join('、');
    const prompt = `请分析当前选中的 ${selectedNodes.length} 个节点（${nodeNames}），建议最优的输入输出端口连线方案，确保上游提示词与图片资产能够正确传递给下游生图或预览节点。`;
    void sendChatWithContent(prompt);
  }

  async function handleCheckWorkflowErrors() {
    if (loadingAction) return;
    const nodeNames = selectedNodes.map(n => n.title || n.type).join('、');
    const prompt = `请深度体检选中的 ${selectedNodes.length} 个节点（${nodeNames}）：检查各节点参数是否缺失、分辨率/宽高比是否兼容、是否存在断流或未连接的必须端口。`;
    void sendChatWithContent(prompt);
  }

  async function handleOptimizeWorkflowTopology() {
    if (loadingAction) return;
    const prompt = `请对当前选中的多节点工作流进行系统重构与优化：提升生成管线执行效率、规范节点命名与排版层次，并减少不必要的中间冗余分支。`;
    void sendChatWithContent(prompt);
  }

  async function handleCreateConceptWorkflow() {
    if (loadingAction) return;
    const prompt = `请为当前画布构思一个端到端的 AI 原生创意工作流：包含“灵感生成 -> 视觉参考 -> 提示词编排 -> 批量生图 -> 风格精修”的完整节点链条与参数建议。`;
    void sendChatWithContent(prompt);
  }

  async function handleAutoLayoutSuggestion() {
    if (loadingAction) return;
    const totalNodes = canvasNodes.length;
    const prompt = `当前画布共有 ${totalNodes} 个节点，请提供一份清晰的网格拓扑排版方案与空间分区规则（如输入层、模型层、输出层），以保持工作流整洁可读。`;
    void sendChatWithContent(prompt);
  }

  async function coCreateMetaInstructionBrief() {
    if (!canCoCreateBrief) {
      return;
    }

    const currentAttachments = attachments;
    const mentions = currentMentions;
    const content = currentComposerText.trim() ||
      (selectedNodeContextText?.trim() || selectedNodeContextImages.length
        ? '请基于当前选中节点的内置提示词、上游输入和图片，先判断信息是否足够；如果足够，直接整理可写入节点的最终需求。'
        : mentions.length || currentAttachments.length
        ? '请根据我上传或 @ 的图片和当前画布上下文，先帮我澄清需求。'
        : '请基于当前选中节点，先帮我澄清需求。');
    appendMessage({ role: 'user', content: `需求共创：\n${content}`, attachments: currentAttachments, imageMentions: mentions });
    setComposerParts([]);
    setDraftText('');
    setMentionPickerOpen(false);
    await callAssistant(
      'co-create-brief',
      coCreateMetaInstructionSystemPrompt,
      buildAssistantUserContent({
        content,
        attachments: currentAttachments,
        mentions,
        selectedNodes,
        selectedNodeContextText,
      }),
      { images: assistantLlmImages({ attachments: currentAttachments, mentions }) },
    );
  }

  async function finalizeMetaInstructionRequirement() {
    if (!canFinalizeRequirement) {
      return;
    }

    const currentAttachments = attachments;
    const mentions = currentMentions;
    const latestInput = currentComposerText.trim();
    const content = [
      '请基于我们到目前为止的完整对话，整理一份可以直接写入电商海报通用节点的最终需求。',
      latestInput ? `用户最新补充：\n${latestInput}` : '用户没有在输入区追加新内容，请以聊天记录中的最新共识为准。',
    ].join('\n\n');

    appendMessage({
      role: 'user',
      content: `整理最终需求：\n${latestInput || '请根据以上对话整理。'}`,
      attachments: currentAttachments,
      imageMentions: mentions,
    });
    setComposerParts([]);
    setDraftText('');
    setMentionPickerOpen(false);

    let userContent: string;
    let requestImages: LLMImageAttachment[];
    try {
      userContent = buildAssistantUserContent({
        content,
        attachments: currentAttachments,
        mentions,
        selectedNodes,
        selectedNodeContextText,
      });
      requestImages = assistantLlmImages({ attachments: currentAttachments, mentions });
    } catch (error) {
      appendMessage({ role: 'assistant', content: normalizeAssistantError(assistantErrorFromUnknown(error)), tone: 'error' });
      return;
    }

    await callAssistant(
      'finalize-requirement',
      finalizeMetaInstructionSystemPrompt,
      userContent,
      { images: requestImages },
    );
  }

  async function writeMetaInstructionDraft(rawContent: string, run: boolean) {
    const content = (extractMetaInstructionInput(rawContent) || rawContent).trim();
    if (!content) {
      return;
    }
    if (!selectedMetaInstructionCount) {
      appendMessage({ role: 'assistant', content: '请先在画布中选择一个电商海报通用节点。', tone: 'error' });
      return;
    }
    if (run) {
      setPendingImageRun(defaultPendingImageRun(content));
      return;
    }

    await runLocalAssistantAction('write-ecommerce-poster', async () => {
      const result = await onWriteMetaInstructionNode(content, { run: false });
      appendMessage({
        role: 'assistant',
        content: result.message,
        tone: result.ok ? 'success' : 'error',
      });
    });
  }

  async function writePendingImageRunOnly() {
    if (!pendingImageRun) {
      return;
    }

    const runContent = pendingImageRun.content;
    const choice = imageModelChoices.find((item) => item.id === pendingImageRun.modelChoiceId) ?? defaultImageModelChoice;
    const provider = choice.provider;
    const model = choice.id === 'gpt-image-2'
      ? openAIImageModelForSize(pendingImageRun.imageSize)
      : choice.model;
    setPendingImageRun(null);
    await runLocalAssistantAction('write-ecommerce-poster', async () => {
      const result = await onWriteMetaInstructionNode(runContent, {
        run: false,
        imageProviderId: provider?.id,
        imageModel: model,
        imageAspectRatio: pendingImageRun.aspectRatio,
        imageSize: pendingImageRun.imageSize,
        branchCount: pendingImageRun.count,
        imageConcurrency: META_INSTRUCTION_IMAGE_CONCURRENCY,
      });
      appendMessage({
        role: 'assistant',
        content: result.message,
        tone: result.ok ? 'success' : 'error',
      });
    });
  }

  async function confirmImageModelAndRun() {
    if (!pendingImageRun) {
      return;
    }

    const runContent = pendingImageRun.content;
    const choice = imageModelChoices.find((item) => item.id === pendingImageRun.modelChoiceId) ?? defaultImageModelChoice;
    const provider = choice.provider;
    const model = choice.id === 'gpt-image-2'
      ? openAIImageModelForSize(pendingImageRun.imageSize)
      : choice.model;
    const modelDetail = choice.detail;
    if (!provider || !model || choice.disabled) {
      appendMessage({ role: 'assistant', content: '请先选择可用的生图模型。', tone: 'error' });
      return;
    }

    const generationSummary = `${modelDetail} / ${pendingImageRun.aspectRatio} / ${pendingImageRun.imageSize} / x${pendingImageRun.count} / 并发 ${META_INSTRUCTION_IMAGE_CONCURRENCY}`;
    setPendingImageRun(null);
    await runLocalAssistantAction('write-run-ecommerce-poster', async () => {
      const result = await onWriteMetaInstructionNode(runContent, {
        run: true,
        imageProviderId: provider.id,
        imageModel: model,
        imageAspectRatio: pendingImageRun.aspectRatio,
        imageSize: pendingImageRun.imageSize,
        branchCount: pendingImageRun.count,
        imageConcurrency: META_INSTRUCTION_IMAGE_CONCURRENCY,
      });
      appendMessage({
        role: 'assistant',
        content: `${result.message}\n生图设置：${generationSummary}`,
        tone: result.ok ? 'success' : 'error',
      });
    });
  }

  async function optimizePrompt() {
    const content = currentComposerText.trim();
    if (!content) {
      return;
    }
    const mentions = currentMentions;
    appendMessage({ role: 'user', content: `优化提示词：\n${content}`, imageMentions: mentions });
    await callAssistant(
      'optimize-prompt',
      optimizePromptSystemPrompt,
      buildAssistantUserContent({
        content: `原始提示词：\n${content}`,
        attachments,
        mentions,
        selectedNodes,
        selectedNodeContextText,
      }),
      { updateInput: true, images: assistantLlmImages({ attachments, mentions }) },
    );
  }

  async function writeScript() {
    const content = currentComposerText.trim();
    if (!content) {
      return;
    }
    const mentions = currentMentions;
    appendMessage({ role: 'user', content: `写剧本：\n${content}`, imageMentions: mentions });
    await callAssistant(
      'write-script',
      writeScriptSystemPrompt,
      buildAssistantUserContent({
        content: `创作要求：\n${content}`,
        attachments,
        mentions,
        selectedNodes,
        selectedNodeContextText,
      }),
      { images: assistantLlmImages({ attachments, mentions }) },
    );
  }

  function unifyLighting() {
    if (loadingAction) {
      return;
    }
    if (!selectedNodes.length) {
      appendMessage({ role: 'assistant', content: '请先在画布中选择需要统一光影的节点。', tone: 'error' });
      return;
    }
    const instruction = instructionForLighting(currentComposerText);
    onAppendPromptToSelectedNodes(instruction);
    appendMessage({
      role: 'assistant',
      content: `已把统一光影要求追加到 ${selectedNodes.length} 个选中节点。`,
      tone: 'success',
    });
  }

  async function createNodeFromAttachment(attachment: AssistantImageAttachment) {
    await onCreateImageNodeFromAsset({
      id: attachment.assetId || attachment.id,
      name: attachment.name,
      mimeType: attachment.mimeType,
      dataUrl: attachment.dataUrl,
      createdAt: new Date().toISOString(),
    });
  }

  function showAttachmentPreview(attachment: AssistantImageAttachment, event: { currentTarget: HTMLElement }) {
    const target = event.currentTarget.getBoundingClientRect();
    const previewWidth = Math.min(280, window.innerWidth - 24);
    const previewHeight = 252;
    const gap = 12;
    const canPlaceRight = target.right + gap + previewWidth <= window.innerWidth - 12;
    const x = canPlaceRight
      ? target.right + gap
      : Math.max(12, target.left - gap - previewWidth);
    const y = Math.min(
      Math.max(12, target.top + target.height / 2 - previewHeight / 2),
      Math.max(12, window.innerHeight - previewHeight - 12),
    );
    setHoverPreview({ attachment, x, y });
  }

  function hideAttachmentPreview() {
    setHoverPreview(null);
  }

  function renderAttachment(attachment: AssistantImageAttachment, compact = false) {
    return (
      <figure
        key={attachment.id}
        className={`ai-assistant-image-card ${compact ? 'is-compact' : ''}`}
        draggable
        title="拖到画布生成图片节点"
        onMouseEnter={(event) => showAttachmentPreview(attachment, event)}
        onMouseLeave={hideAttachmentPreview}
        onFocus={(event) => showAttachmentPreview(attachment, event)}
        onBlur={hideAttachmentPreview}
        onDragStart={(event: DragEvent<HTMLElement>) => {
          hideAttachmentPreview();
          dragAssistantAttachment(event, attachment);
        }}
      >
        <img src={attachment.dataUrl} alt={attachment.name} />
        <figcaption>
          <span>{attachment.name}</span>
          {!compact ? (
            <button type="button" onClick={() => void createNodeFromAttachment(attachment)}>
              加入画布
            </button>
          ) : null}
        </figcaption>
      </figure>
    );
  }

  const pendingImageChoice = pendingImageRun
    ? imageModelChoices.find((choice) => choice.id === pendingImageRun.modelChoiceId) ?? defaultImageModelChoice
    : undefined;
  const pendingTargetDimensionsLabel = pendingImageRun
    ? imageGenerationDimensionsLabel(pendingImageRun.aspectRatio, pendingImageRun.imageSize)
    : '';

  function patchPendingImageRun(patch: Partial<Omit<PendingImageRun, 'content'>>) {
    setPendingImageRun((current) => (current ? { ...current, ...patch } : current));
  }

  return (
    <>
      <div className="ai-assistant-controls">
        {/* Dynamic Contextual Actions */}
        <div className="ai-copilot-context-actions" aria-label="上下文协同操作">
          <div className="ai-copilot-context-actions__header">
            <span className="ai-copilot-context-actions__title" title={selectedNodes.length === 1 ? (selectedNodes[0].title || selectedNodes[0].type) : undefined}>
              {selectedNodes.length === 1
                ? `🎯 活动节点: ${selectedNodes[0].title || selectedNodes[0].type}`
                : isWorkflowSelected
                ? `⚡ 已选 ${selectedNodes.length} 个节点拓扑管线`
                : `🌐 全局空间创作 (${canvasNodes.length} 个节点)`}
            </span>
            <span className={`ai-copilot-context-actions__badge ${selectedNodes.length ? 'is-focused' : ''}`}>
              {loadingAction ? '思考中...' : selectedNodes.length ? '已关联节点' : '全局上下文'}
            </span>
          </div>

          <div className="ai-copilot-action-chips">
            {isSingleImageSelected ? (
              <>
                <button
                  type="button"
                  className="ai-copilot-chip"
                  title="智能优化并扩充所选图像的生图提示词与构图"
                  disabled={Boolean(loadingAction)}
                  onClick={() => void handleOptimizePromptForNode()}
                >
                  <Wand2 size={13} />
                  <span>优化提示词</span>
                </button>
                <button
                  type="button"
                  className="ai-copilot-chip"
                  title="基于当前画面构思 4 组不同视角的衍生变体"
                  disabled={Boolean(loadingAction)}
                  onClick={() => void handleGenerateVariations()}
                >
                  <GitFork size={13} />
                  <span>生成变体</span>
                </button>
                <button
                  type="button"
                  className="ai-copilot-chip"
                  title="增强材质纹理与微距细节，补充高清晰度光影修饰"
                  disabled={Boolean(loadingAction)}
                  onClick={() => void handleEnhanceDetails()}
                >
                  <Sparkles size={13} />
                  <span>增强细节</span>
                </button>
                <button
                  type="button"
                  className="ai-copilot-chip"
                  title="为当前画面探索 3 种高阶视觉艺术风格"
                  disabled={Boolean(loadingAction)}
                  onClick={() => void handleAdjustStyle()}
                >
                  <Palette size={13} />
                  <span>调整风格</span>
                </button>
                <button
                  type="button"
                  className="ai-copilot-chip"
                  title="把统一光影说明追加到当前选中节点"
                  disabled={Boolean(loadingAction)}
                  onClick={unifyLighting}
                >
                  <SunMedium size={13} />
                  <span>统一光影</span>
                </button>
              </>
            ) : isWorkflowSelected ? (
              <>
                <button
                  type="button"
                  className="ai-copilot-chip"
                  title="智能分析所选节点并推荐最优端口拓扑连线"
                  disabled={Boolean(loadingAction)}
                  onClick={() => void handleAutoWireWorkflow()}
                >
                  <Link size={13} />
                  <span>自动连线</span>
                </button>
                <button
                  type="button"
                  className="ai-copilot-chip"
                  title="体检所选节点，检查参数缺失、端口未接或分辨率不匹配"
                  disabled={Boolean(loadingAction)}
                  onClick={() => void handleCheckWorkflowErrors()}
                >
                  <Stethoscope size={13} />
                  <span>检查错误</span>
                </button>
                <button
                  type="button"
                  className="ai-copilot-chip"
                  title="重构工作流拓扑结构，精简冗余并提升渲染效率"
                  disabled={Boolean(loadingAction)}
                  onClick={() => void handleOptimizeWorkflowTopology()}
                >
                  <Rocket size={13} />
                  <span>优化工作流</span>
                </button>
                <button
                  type="button"
                  className="ai-copilot-chip"
                  title="基于所选节点与对话历史整理需求规格"
                  disabled={!canFinalizeRequirement}
                  onClick={() => void finalizeMetaInstructionRequirement()}
                >
                  {loadingAction === 'finalize-requirement' ? <Loader2 className="is-spinning" size={13} /> : <Clapperboard size={13} />}
                  <span>整理需求</span>
                </button>
                <button
                  type="button"
                  className="ai-copilot-chip"
                  title="把统一光影说明追加到画布选中节点"
                  disabled={Boolean(loadingAction)}
                  onClick={unifyLighting}
                >
                  <SunMedium size={13} />
                  <span>统一光影</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="ai-copilot-chip"
                  title="构思端到端的完整 AI 原生创意工作流管线"
                  disabled={Boolean(loadingAction)}
                  onClick={() => void handleCreateConceptWorkflow()}
                >
                  <Sparkles size={13} />
                  <span>创建概念工作流</span>
                </button>
                <button
                  type="button"
                  className="ai-copilot-chip"
                  title="基于对话历史提炼完整项目规格与标准指令需求"
                  disabled={!canFinalizeRequirement}
                  onClick={() => void finalizeMetaInstructionRequirement()}
                >
                  {loadingAction === 'finalize-requirement' ? <Loader2 className="is-spinning" size={13} /> : <Clapperboard size={13} />}
                  <span>整理项目需求</span>
                </button>
                <button
                  type="button"
                  className="ai-copilot-chip"
                  title="生成空间网格拓扑排版与节点分层建议"
                  disabled={Boolean(loadingAction)}
                  onClick={() => void handleAutoLayoutSuggestion()}
                >
                  <LayoutGrid size={13} />
                  <span>自动整理排版</span>
                </button>
                <button
                  type="button"
                  className="ai-copilot-chip"
                  title="自动优化输入区里的提示词"
                  disabled={!canRunTextAction}
                  onClick={() => void optimizePrompt()}
                >
                  {loadingAction === 'optimize-prompt' ? <Loader2 className="is-spinning" size={13} /> : <Wand2 size={13} />}
                  <span>提示词优化</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Thinking Timeline */}
        {loadingAction ? (
          <AiThinkingTimeline
            steps={thinkingSteps}
            activeTask={activeTaskTitle}
            defaultExpanded={true}
          />
        ) : null}

        {messages.length ? (
          <div className="ai-assistant-history-bar">
            <span className="ai-assistant-history-count">{messages.length} 条对话</span>
            <button
              type="button"
              className="ai-assistant-clear-btn"
              title="清空当前项目的 AI 助手聊天记录"
              disabled={Boolean(loadingAction)}
              onClick={clearChatHistory}
            >
              <Trash2 size={12} /> 清空记录
            </button>
          </div>
        ) : null}
      </div>

          <AssistantMessageList
            messages={messages}
            loading={Boolean(loadingAction && loadingAction !== 'write-ecommerce-poster' && loadingAction !== 'write-run-ecommerce-poster')}
            messagesEndRef={messagesEndRef}
            renderAttachment={renderAttachment}
            selectedMetaInstructionCount={selectedMetaInstructionCount}
            writingAction={loadingAction}
            loadingStatus={loadingStatus}
            onWriteMetaInstructionDraft={(content, options) => {
              void writeMetaInstructionDraft(content, Boolean(options?.run));
            }}
          />

          {pendingImageRun ? (
            <div className="ai-assistant-model-choice ai-assistant-generation-confirm" role="dialog" aria-modal="false" aria-label="生成设置确认">
              <div className="ai-assistant-model-choice__header">
                <ImageIcon size={15} />
                <div>
                  <strong>生成设置确认</strong>
                  <span>只按下方规格生成，不额外预览。</span>
                </div>
              </div>
              <div className="ai-assistant-generation-grid">
                <label>
                  <span>模型</span>
                  <select
                    value={pendingImageRun.modelChoiceId}
                    disabled={Boolean(loadingAction)}
                    onChange={(event) => patchPendingImageRun({ modelChoiceId: event.target.value as ImageModelChoice['id'] })}
                  >
                    {imageModelChoices.map((choice) => (
                      <option key={choice.id} value={choice.id} disabled={choice.disabled}>
                        {choice.disabled ? choice.title : `${choice.title} / ${choice.detail}`}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>比例</span>
                  <select
                    value={pendingImageRun.aspectRatio}
                    disabled={Boolean(loadingAction)}
                    onChange={(event) => patchPendingImageRun({ aspectRatio: event.target.value as CanvasGenerationConfig['aspectRatio'] })}
                  >
                    {metaInstructionAspectRatios.map((ratio) => (
                      <option key={ratio} value={ratio}>{ratio}</option>
                    ))}
                  </select>
                </label>
                <div className="ai-assistant-generation-field ai-assistant-generation-field--wide">
                  <span>分辨率</span>
                  <div className="ai-assistant-generation-segmented" role="group" aria-label="图片分辨率">
                    {metaInstructionImageSizes.map((size) => (
                      <button
                        key={size}
                        type="button"
                        className={pendingImageRun.imageSize === size ? 'is-active' : ''}
                        disabled={Boolean(loadingAction)}
                        onClick={() => patchPendingImageRun({ imageSize: size })}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                </div>
                <label>
                  <span>数量</span>
                  <select
                    value={pendingImageRun.count}
                    disabled={Boolean(loadingAction)}
                    onChange={(event) => patchPendingImageRun({ count: Number(event.target.value) })}
                  >
                    {metaInstructionCountOptions.map((count) => (
                      <option key={count} value={count}>x{count}</option>
                    ))}
                  </select>
                </label>
                <div className="ai-assistant-generation-chip">
                  <span>并发</span>
                  <strong>{META_INSTRUCTION_IMAGE_CONCURRENCY}</strong>
                </div>
                <div className="ai-assistant-generation-chip ai-assistant-generation-field--wide">
                  <span>目标</span>
                  <strong>{pendingTargetDimensionsLabel}</strong>
                </div>
              </div>
              <p className="ai-assistant-generation-note">
                {pendingImageChoice?.detail ?? '请选择生图模型'} · 共 {pendingImageRun.count} 张
              </p>
              <div className="ai-assistant-generation-actions">
                <button
                  type="button"
                  disabled={Boolean(loadingAction)}
                  onClick={() => void writePendingImageRunOnly()}
                >
                  只写入节点
                </button>
                <button
                  className="is-primary"
                  type="button"
                  disabled={Boolean(loadingAction) || Boolean(pendingImageChoice?.disabled)}
                  onClick={() => void confirmImageModelAndRun()}
                >
                  {loadingAction === 'write-run-ecommerce-poster' ? <Loader2 className="is-spinning" size={14} /> : <Send size={14} />}
                  确认生成
                </button>
                <button
                  className="is-ghost"
                  type="button"
                  disabled={Boolean(loadingAction)}
                  onClick={() => setPendingImageRun(null)}
                >
                  取消
                </button>
              </div>
            </div>
          ) : null}

          <footer className="ai-assistant-composer">
            {warning ? <p className="ai-assistant-warning">{warning}</p> : null}
            <AssistantImagePool
              attachments={attachments}
              renderAttachment={renderAttachment}
              onRemoveAttachment={removeAttachment}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(event: ChangeEvent<HTMLInputElement>) => {
                if (event.target.files) {
                  void addFiles(event.target.files);
                }
                event.target.value = '';
              }}
            />
            <AiCommandBar
              value={draftText}
              onChange={setDraftText}
              onSubmit={(text) => void sendChatWithContent(text)}
              availableNodes={canvasNodes}
              loading={Boolean(loadingAction)}
              onDropFiles={(files) => void addFiles(files)}
              placeholder="输入指令，支持 / 快捷命令 与 @ 节点引用..."
              onUploadImage={() => fileInputRef.current?.click()}
              onCoCreate={() => void coCreateMetaInstructionBrief()}
              canCoCreate={canCoCreateBrief}
              coCreateLoading={loadingAction === 'co-create-brief'}
            />
          </footer>
      {hoverPreview ? createPortal(
      <aside
        className="ai-assistant-image-hover-preview"
        style={{ left: hoverPreview.x, top: hoverPreview.y }}
        aria-hidden="true"
      >
        <img src={hoverPreview.attachment.dataUrl} alt="" />
        <span>{hoverPreview.attachment.name}</span>
      </aside>,
      document.body,
    ) : null}
    </>
  );
});
