import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Clipboard,
  Gauge,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Puzzle,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  TerminalSquare,
  Trash2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import type { CSSProperties, DragEvent, KeyboardEvent, ReactNode } from 'react';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AssistantImageAttachment } from '../assistant/assistantTypes';
import {
  extractCodexImagePrompts,
  type CodexImageStitchResult,
  type CodexImageWorkflowOptions,
  type CodexImageWorkflowResult,
} from '../canvas/codexImageWorkflow';
import { codexModelLabel, codexModelSupportsFastMode } from '../codex/codexModels';
import { searchKnowledge } from '../knowledge-base/knowledgeSearch';
import { clampTextToTokenBudget } from '../knowledge-base/tokenEstimate';
import type { KnowledgeSearchResult } from '../knowledge-base/types';
import {
  CODEX_SKILL_DROP_EVENT,
  collectCodexSkillImportFiles,
  dispatchCodexSkillDrop,
  type CodexSkillDropDetail,
} from '../codex/codexSkillDrop';
import { isCodexRequestContextText, localizeCodexRuntimeText } from '../codex/codexLocalization';
import {
  useAgentEngineStore,
  type CodexConnectionStatus,
  type CodexPanelMessage,
} from '../store/agentEngineStore';
import { useWorkflowStore } from '../store/workflowStore';
import { selectWorkflowImageProviders } from '../store/workflow/workflowSelectors';
import type {
  CodexImageReferenceInput,
  CodexSkillCreateInput,
  CodexSkillImportFile,
  CodexSkillImportInput,
  CodexSkillImportPreview,
  CodexSkillInfo,
} from '../services/codexSidecar';
import { CodexSkillCreateDialog } from './codex/CodexSkillCreateDialog';
import { CodexSkillImportReview } from './codex/CodexSkillImportReview';
import { CodexSkillPicker } from './codex/CodexSkillPicker';
import { CodexSlashMenu } from './codex/CodexSlashMenu';
import type { CanvasCodexImageBackend, CanvasCodexReasoningEffort, CanvasCodexSpeed, CanvasGenerationConfig, CanvasNodeData } from '../types';
import { imageGenerationDimensionsLabel, resolveImageGenerationDimensions } from '../services/imageDimensions';
import {
  IMAGE_ASPECT_RATIO_OPTIONS,
  isAutoImageAspectRatio,
  isFixedImageAspectRatio,
} from '../services/imageAspectRatios';
import {
  gptImageApiResolutionPresets,
  imageResolutionDimensionsLabel,
  normalizeGptImageApiAspectRatio,
  normalizeGptImageApiTargetDimensions,
} from '../services/imageResolutionPresets';
import type { ImageGenerationSize } from '../services/llm';
import { openAIImageModelForSize, openAIImageModelLabel } from '../services/llm/openaiImageModels';
import { imageModelOptionsForProviders } from './canvas/nodes/shared/providerModelOptions';
import { GlassButton } from './ui/GlassButton';

interface CodexSidecarPanelProps {
  projectId: string;
  selectedNodes: CanvasNodeData[];
  selectedNodeContextText?: string;
  selectedNodeContextImages?: AssistantImageAttachment[];
  codexGeneratedImageAssetIds?: string[];
  onAppendPromptToSelectedNodes: (instruction: string) => number | void;
  onCreateCodexImageWorkflow?: (content: string, options?: CodexImageWorkflowOptions) => Promise<CodexImageWorkflowResult>;
  onStitchCodexImageWorkflow?: (imageAssetIds: string[]) => Promise<CodexImageStitchResult>;
  onAssistantBusyChange?: (busy: boolean) => void;
}

const EMPTY_MESSAGES: CodexPanelMessage[] = [];
const EMPTY_ASSET_IDS: string[] = [];
const CODEX_REFERENCE_IMAGE_LIMIT = 6;
type CodexTraceMode = 'brief' | 'process' | 'debug';
type CodexPanelKnowledgeLimit = 3 | 5 | 8;

const CODEX_TRACE_MODE_STORAGE_KEY = 'ai-canvas-codex-trace-mode-v1';
const CODEX_PANEL_KNOWLEDGE_ENABLED_STORAGE_KEY = 'ai-canvas-codex-panel-knowledge-enabled-v1';
const CODEX_PANEL_KNOWLEDGE_LIMIT_STORAGE_KEY = 'ai-canvas-codex-panel-knowledge-limit-v1';
const CODEX_PANEL_KNOWLEDGE_CONTEXT_TOKEN_BUDGET = 3600;
const SKILL_DRAFT_JSON_START = 'CANVAS_SKILL_DRAFT_JSON_START';
const SKILL_DRAFT_JSON_END = 'CANVAS_SKILL_DRAFT_JSON_END';
const codexPanelKnowledgeLimits: CodexPanelKnowledgeLimit[] = [3, 5, 8];
const traceModeOptions: Array<{ value: CodexTraceMode; label: string; title: string }> = [
  { value: 'brief', label: '简洁', title: '只显示用户输入和最终回复' },
  { value: 'process', label: '过程', title: '显示运行过程、工具调用和最近事件' },
  { value: 'debug', label: '调试', title: '显示完整请求、隐藏上下文和内部画布事件' },
];

const reasoningOptions: Array<{ value: CanvasCodexReasoningEffort; label: string }> = [
  { value: 'low', label: '低' },
  { value: 'medium', label: '中' },
  { value: 'high', label: '高' },
  { value: 'xhigh', label: '超高' },
];

const speedOptions: Array<{ value: CanvasCodexSpeed; label: string; description: string }> = [
  { value: 'balanced', label: '标准', description: '默认速度' },
  { value: 'fast', label: '快速', description: '1.5 倍速度，会增加用量' },
];

const codexImageAspectRatios = IMAGE_ASPECT_RATIO_OPTIONS;
const codexNativeImageSizes = ['1K'] as const;
const codexApiImageSizes = ['2K', '4K'] as const;
const codexProviderImageSizes = ['1K', '2K', '4K'] as const satisfies readonly ImageGenerationSize[];

type CodexImageAspectRatio = CanvasGenerationConfig['aspectRatio'];

function aspectRatioPreviewStyle(ratio: CodexImageAspectRatio): CSSProperties {
  if (isAutoImageAspectRatio(ratio)) {
    return {
      '--codex-aspect-preview-width': '14px',
      '--codex-aspect-preview-height': '14px',
    } as CSSProperties;
  }

  const [rawWidth, rawHeight] = ratio.split(':').map((part) => Number(part) || 1);
  const maxWidth = 18;
  const maxHeight = 12;
  const scale = Math.min(maxWidth / rawWidth, maxHeight / rawHeight);
  return {
    '--codex-aspect-preview-width': `${Math.max(3, Math.round(rawWidth * scale))}px`,
    '--codex-aspect-preview-height': `${Math.max(3, Math.round(rawHeight * scale))}px`,
  } as CSSProperties;
}

interface CodexAspectRatioSelectProps {
  value: CodexImageAspectRatio;
  options: readonly CodexImageAspectRatio[];
  onChange: (value: CodexImageAspectRatio) => void;
}

function CodexAspectRatioSelect({ value, options, onChange }: CodexAspectRatioSelectProps) {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties | undefined>();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  function updateMenuPosition() {
    const trigger = rootRef.current?.querySelector<HTMLElement>('.codex-aspect-select-trigger');
    if (!trigger || typeof window === 'undefined') {
      return;
    }
    const rect = trigger.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const width = Math.max(126, rect.width + 20);
    const left = Math.min(Math.max(8, rect.left), Math.max(8, viewportWidth - width - 8));
    const spaceBelow = viewportHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openAbove = spaceBelow < 250 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(180, Math.min(340, openAbove ? spaceAbove - 6 : spaceBelow - 6));
    setMenuStyle({
      left,
      width,
      maxHeight,
      top: openAbove ? undefined : rect.bottom + 6,
      bottom: openAbove ? viewportHeight - rect.top + 6 : undefined,
    });
  }

  useLayoutEffect(() => {
    if (open) {
      updateMenuPosition();
    }
  }, [open, options.length, value]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    const handleReposition = () => updateMenuPosition();
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open]);

  const menu = open ? (
    <div ref={menuRef} className="codex-aspect-select-menu" style={menuStyle} onPointerDown={(event) => event.stopPropagation()}>
      {options.map((ratio) => (
        <button
          key={ratio}
          type="button"
          className={ratio === value ? 'is-selected' : ''}
          onClick={() => {
            onChange(ratio);
            setOpen(false);
          }}
        >
          <span>{ratio}</span>
          <i className="codex-aspect-preview" style={aspectRatioPreviewStyle(ratio)} aria-hidden="true" />
          {ratio === value ? <Check size={11} /> : <span aria-hidden="true" />}
        </button>
      ))}
    </div>
  ) : null;

  return (
    <div ref={rootRef} className={`codex-aspect-select ${open ? 'is-open' : ''}`}>
      <button
        type="button"
        className="codex-composer-select-shell codex-aspect-select-trigger"
        title="图片比例"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span>比例</span>
        <strong>{value}</strong>
        <i className="codex-aspect-preview" style={aspectRatioPreviewStyle(value)} aria-hidden="true" />
        <ChevronDown size={13} />
      </button>
      {menu && typeof document !== 'undefined' ? createPortal(menu, document.body) : null}
    </div>
  );
}

interface CodexActivitySummary {
  total: number;
  toolCount: number;
  thinkingCount: number;
  latestLabel: string;
  latestText: string;
  toolSummary: string;
  recent: Array<{
    id: string;
    kind: CodexPanelMessage['kind'];
    label: string;
    text: string;
    rawText: string;
    createdAt: string;
    source?: CodexPanelMessage['source'];
  }>;
}

interface CodexMessageActionState {
  writeLabel?: string;
  copyLabel?: string;
  imageStatus?: 'running' | 'done' | 'error' | 'stitching' | 'stitched';
  imageLabel?: string;
  imageResult?: CodexImageWorkflowResult;
}

interface CodexCanvasStitchState {
  status: 'idle' | 'stitching' | 'done' | 'error';
  label?: string;
  assetKey?: string;
}

interface CodexSkillImportState {
  input: CodexSkillImportInput;
  files: CodexSkillImportFile[];
  preview?: CodexSkillImportPreview;
  status: 'previewing' | 'ready' | 'installing' | 'error';
  error?: string;
}

interface CodexSkillDraftRequest {
  startedAt: number;
  request: string;
}

interface CodexPanelKnowledgeSource {
  id: string;
  title: string;
  source: string;
  path?: string;
}

interface CodexPanelKnowledgeContext {
  text: string;
  sources: CodexPanelKnowledgeSource[];
}

interface CodexSlashState {
  open: boolean;
  query: string;
  mode: 'primary' | 'support';
  from: number;
  to: number;
}

type CodexTextBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; lines: string[] }
  | { type: 'list'; ordered: boolean; items: string[]; start?: number }
  | { type: 'code'; text: string };

function statusText(status: CodexConnectionStatus) {
  if (status === 'ready') {
    return '已就绪';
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
    return '连接器未连接';
  }
  if (status === 'error') {
    return '连接异常';
  }
  return '待连接';
}

function selectedNodeSummary(nodes: CanvasNodeData[]) {
  if (!nodes.length) {
    return '';
  }

  return nodes.slice(0, 8).map((node, index) => {
    const content = (node.textOutput || node.prompt || '').trim();
    return [
      `${index + 1}. ${node.title} (${node.type})`,
      content ? content.slice(0, 1000) : '',
    ].filter(Boolean).join('\n');
  }).join('\n\n');
}

function compactLine(value: string) {
  return value.replace(/\s+/g, ' ').trim();
}

function formatKnowledgeSourceLabel(result: KnowledgeSearchResult) {
  const metadata = result.record.metadata;
  if (metadata?.source === 'obsidian') {
    return metadata.vaultName ? `obsidian:${metadata.vaultName}` : 'obsidian';
  }
  return metadata?.source || 'project';
}

function knowledgeSourcePath(result: KnowledgeSearchResult) {
  const metadata = result.record.metadata;
  return metadata?.sourcePath || metadata?.fileName || metadata?.headingPath?.join(' > ');
}

function formatCodexPanelKnowledgeResult(result: KnowledgeSearchResult, index: number) {
  const record = result.record;
  const metadata = record.metadata;
  const path = knowledgeSourcePath(result);
  const heading = metadata?.headingPath?.join(' > ');
  const tags = [
    ...record.tags,
    ...(metadata?.obsidianTags ?? []),
  ].filter(Boolean).slice(0, 10);
  const content = clampTextToTokenBudget(record.content.trim(), 650).text;
  return [
    `### Source ${index + 1}: ${compactLine(record.title)}`,
    `type: ${record.type}`,
    `source: ${formatKnowledgeSourceLabel(result)}`,
    path ? `path: ${path}` : '',
    heading ? `heading: ${heading}` : '',
    tags.length ? `tags: ${Array.from(new Set(tags)).join(', ')}` : '',
    result.matchedFields.length ? `matched: ${result.matchedFields.join(', ')}` : '',
    '',
    content,
  ].filter(Boolean).join('\n');
}

function buildCodexPanelKnowledgeContext({
  projectId,
  draft,
  selectedNodes,
  selectedNodeContextText,
  limit,
}: {
  projectId: string;
  draft: string;
  selectedNodes: CanvasNodeData[];
  selectedNodeContextText?: string;
  limit: CodexPanelKnowledgeLimit;
}): CodexPanelKnowledgeContext {
  const keyword = [
    draft,
    selectedNodeSummary(selectedNodes),
    selectedNodeContextText,
  ].filter(Boolean).join('\n').trim();
  if (!keyword) {
    return { text: '', sources: [] };
  }

  const results = searchKnowledge({
    projectId,
    keyword,
    limit,
  });
  if (!results.length) {
    return { text: '', sources: [] };
  }

  const rawContext = [
    '[Project knowledge]',
    'Use these project knowledge records as private reference for this Codex turn. Prefer direct user instructions when they conflict with stored knowledge. Cite a source only when it helps the answer.',
    '',
    ...results.map(formatCodexPanelKnowledgeResult),
  ].join('\n');
  const clamped = clampTextToTokenBudget(rawContext, CODEX_PANEL_KNOWLEDGE_CONTEXT_TOKEN_BUDGET);
  return {
    text: clamped.text,
    sources: results.map((result) => ({
      id: result.record.id,
      title: result.record.title,
      source: formatKnowledgeSourceLabel(result),
      path: knowledgeSourcePath(result),
    })),
  };
}

function buildCodexPrompt({
  draft,
  selectedNodes,
  selectedNodeContextText,
  selectedNodeContextImages = [],
  imageOutputSettingsInstruction,
  knowledgeContextText,
}: {
  draft: string;
  selectedNodes: CanvasNodeData[];
  selectedNodeContextText?: string;
  selectedNodeContextImages?: AssistantImageAttachment[];
  imageOutputSettingsInstruction?: string;
  knowledgeContextText?: string;
}) {
  const uniqueContextImages = uniqueAssistantImageAttachments(selectedNodeContextImages);
  const parts = [
    draft.trim(),
    imageOutputSettingsInstruction ? `\n\n${imageOutputSettingsInstruction}` : '',
    knowledgeContextText?.trim()
      ? `\n\n${knowledgeContextText.trim()}`
      : '',
    selectedNodes.length ? `\n\n[Selected canvas nodes]\n${selectedNodeSummary(selectedNodes)}` : '',
    selectedNodeContextText?.trim()
      ? `\n\n[Canvas upstream context]\n${selectedNodeContextText.trim().slice(0, 12000)}`
      : '',
    uniqueContextImages.length
      ? `\n\n[Selected image context]\n这些图片已作为参考图传入 Codex。回答前请先识别图片中的产品、主体、包装文字、颜色、材质、形状和可见细节。\n${uniqueContextImages.map((image, index) => `${index + 1}. ${image.name} (${image.mimeType}) - attached`).join('\n')}`
      : '',
  ];
  return parts.filter(Boolean).join('');
}

function aspectRatioOrientationLabel(aspectRatio: CanvasGenerationConfig['aspectRatio']) {
  if (!isFixedImageAspectRatio(aspectRatio)) {
    return 'automatic';
  }
  const [width, height] = aspectRatio.split(':').map((part) => Number(part) || 1);
  if (height > width) {
    return 'portrait';
  }
  if (width > height) {
    return 'landscape';
  }
  return 'square';
}

function buildCodexImageOutputSettingsInstruction({
  settings,
  backendLabel,
  modelLabel,
  dimensionsLabel,
}: {
  settings: CodexImageWorkflowOptions;
  backendLabel: string;
  modelLabel: string;
  dimensionsLabel: string;
}) {
  const aspectRatio = settings.aspectRatio ?? '1:1';
  const imageSize = settings.imageSize ?? '1K';
  const resolvedDimensions = settings.targetDimensions ??
    (isFixedImageAspectRatio(aspectRatio)
      ? resolveImageGenerationDimensions(aspectRatio, imageSize)
      : undefined);
  const orientation = aspectRatioOrientationLabel(aspectRatio);
  const dimensionText = resolvedDimensions
    ? `${resolvedDimensions.width} x ${resolvedDimensions.height}px`
    : dimensionsLabel;

  return [
    '[Canvas image output settings]',
    'If this request generates or edits an image artifact for the canvas, the app-selected output settings below are mandatory and override any default square output.',
    `- Aspect ratio: ${aspectRatio}${orientation !== 'automatic' ? ` (${orientation})` : ''}.`,
    `- Target output: ${dimensionText}.`,
    `- UI selection: ${backendLabel} / ${modelLabel} / ${imageSize}.`,
    aspectRatio === '1:1'
      ? '- Square output is allowed because the selected aspect ratio is 1:1.'
      : '- Do not output a 1:1 square image. Do not add borders, padding, or letterboxing to fake the ratio; the final image artifact canvas itself must match the selected ratio.',
    '- If you are preparing prompts for the canvas to generate later, keep analysis and reports separate from the final prompts.',
    '- Put only the final image-generation prompts under a heading exactly named: [Final image prompts].',
    '- Under [Final image prompts], use one numbered item per image to generate. Each item must be a complete standalone prompt, numbered 1, 2, 3... in order.',
  ].join('\n');
}

function imageAttachmentIdentity(image: AssistantImageAttachment) {
  const dataUrl = image.dataUrl || image.previewDataUrl || '';
  if (dataUrl) {
    return `data:${dataUrl.length}:${dataUrl.slice(0, 96)}:${dataUrl.slice(-96)}`;
  }
  if (image.assetId) {
    return `asset:${image.assetId}`;
  }
  return `fallback:${image.id}:${image.name}:${image.mimeType}`;
}

function uniqueAssistantImageAttachments(images: AssistantImageAttachment[]) {
  const seen = new Set<string>();
  return images.filter((image) => {
    const key = imageAttachmentIdentity(image);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function codexReferenceImagesFromContext(images: AssistantImageAttachment[]): CodexImageReferenceInput[] {
  return uniqueAssistantImageAttachments(images)
    .filter((image) => image.dataUrl?.startsWith('data:image/'))
    .slice(0, CODEX_REFERENCE_IMAGE_LIMIT)
    .map((image) => ({
      name: image.name,
      mimeType: image.mimeType,
      dataUrl: image.dataUrl,
    }));
}

function renderMessageLabel(message: CodexPanelMessage) {
  if (message.kind === 'image') {
    return '画布工作流';
  }
  if (message.kind === 'thinking') {
    return '思考';
  }
  if (message.kind === 'tool') {
    return '工具';
  }
  if (message.kind === 'error') {
    return '错误';
  }
  if (message.role === 'user') {
    return '你';
  }
  if (message.role === 'system') {
    return '系统';
  }
  return 'Codex';
}

function shouldHideCodexMessage(message: CodexPanelMessage) {
  if (message.source === 'canvas-node') {
    return true;
  }
  if (message.kind !== 'tool') {
    return false;
  }
  const content = message.content.trim();
  if (/^(userMessage|agentMessage|message|reasoning)$/i.test(content)) {
    return true;
  }
  return (
    content.includes('codex stderr') &&
    (
      content.includes('failed to warm featured plugin ids cache') ||
      content.includes('remote plugin sync request to https://chatgpt.com/backend-api/plugins/featured failed') ||
      content.includes('remote installed plugin bundle sync failed') ||
      content.includes('chatgpt authentication required for remote plugin catalog') ||
      content.includes('failed to load skill ') ||
      content.includes('Failed to create shell snapshot for powershell') ||
      content.includes('Shell snapshot not supported yet for PowerShell')
    )
  );
}

function isCodexActivityMessage(message: CodexPanelMessage) {
  return message.kind === 'tool' || message.kind === 'thinking';
}

function stripCanvasContextBlocks(content: string) {
  let clean = content.trim();
  if (!clean) {
    return '';
  }

  if (/^Generate exactly one image artifact for the canvas\./i.test(clean)) {
    const imagePromptMarker = clean.match(/\[(?:Image prompt|Image\s+\d+\s+of\s+\d+)\]\s*/i);
    if (imagePromptMarker && typeof imagePromptMarker.index === 'number') {
      clean = clean.slice(imagePromptMarker.index + imagePromptMarker[0].length).trim();
    }
  }

  const contextMarker = clean.match(/\n{2,}\[(?:Project knowledge|Selected canvas nodes|Canvas upstream context|Selected image context|Reference image files)\]/i);
  if (contextMarker && typeof contextMarker.index === 'number') {
    clean = clean.slice(0, contextMarker.index).trim();
  }

  if (/^\[(?:Project knowledge|Selected canvas nodes|Canvas upstream context|Selected image context|Reference image files)\]/i.test(clean)) {
    return '';
  }
  return clean;
}

function displayContentForMessage(message: CodexPanelMessage) {
  const content = stripCanvasContextBlocks(message.content);
  return message.role === 'system' || message.kind !== 'message'
    ? localizeCodexRuntimeText(content)
    : content;
}

function rawContentForMessage(message: CodexPanelMessage) {
  return (message.rawContent || message.content).trim();
}

async function writeTextToClipboard(text: string) {
  const value = text.trim();
  if (!value) {
    return;
  }

  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  try {
    const copied = document.execCommand('copy');
    if (!copied) {
      throw new Error('复制失败');
    }
  } finally {
    document.body.removeChild(textarea);
  }
}

function readInitialTraceMode(): CodexTraceMode {
  if (typeof window === 'undefined') {
    return 'process';
  }
  const stored = window.localStorage.getItem(CODEX_TRACE_MODE_STORAGE_KEY);
  return stored === 'brief' || stored === 'debug' || stored === 'process'
    ? stored
    : 'process';
}

function readInitialCodexPanelKnowledgeEnabled() {
  if (typeof window === 'undefined') {
    return true;
  }
  return window.localStorage.getItem(CODEX_PANEL_KNOWLEDGE_ENABLED_STORAGE_KEY) !== 'false';
}

function readInitialCodexPanelKnowledgeLimit(): CodexPanelKnowledgeLimit {
  if (typeof window === 'undefined') {
    return 5;
  }
  const stored = Number(window.localStorage.getItem(CODEX_PANEL_KNOWLEDGE_LIMIT_STORAGE_KEY));
  return codexPanelKnowledgeLimits.includes(stored as CodexPanelKnowledgeLimit)
    ? stored as CodexPanelKnowledgeLimit
    : 5;
}

function isFormattedHeading(line: string) {
  return /^(?:#{1,4}\s+|第\s*\d+\s*(?:屏|步|部分|页|幕)\b)/.test(line.trim());
}

function headingText(line: string) {
  return line
    .replace(/^#{1,4}\s+/, '')
    .replace(/^\*\*(.+)\*\*$/, '$1')
    .trim();
}

function renderInlineText(text: string): ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).filter(Boolean).map((part, index) => {
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={`${part}-${index}`}>{part.slice(1, -1)}</code>;
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={`${part}-${index}`}>{part.slice(2, -2)}</strong>;
    }
    return part;
  });
}

function parseCodexTextBlocks(content: string): CodexTextBlock[] {
  const blocks: CodexTextBlock[] = [];
  const paragraph: string[] = [];
  let list: { ordered: boolean; items: string[]; start?: number } | undefined;
  let codeLines: string[] | undefined;
  let nextOrderedListStart = 1;

  function flushParagraph() {
    if (!paragraph.length) {
      return;
    }
    blocks.push({ type: 'paragraph', lines: [...paragraph] });
    paragraph.length = 0;
  }

  function flushList() {
    if (!list) {
      return;
    }
    blocks.push({ type: 'list', ordered: list.ordered, items: [...list.items], start: list.start });
    if (list.ordered) {
      nextOrderedListStart = (list.start ?? nextOrderedListStart) + list.items.length;
    }
    list = undefined;
  }

  function flushCode() {
    if (!codeLines) {
      return;
    }
    blocks.push({ type: 'code', text: codeLines.join('\n') });
    codeLines = undefined;
  }

  content.replace(/\r\n/g, '\n').split('\n').forEach((rawLine) => {
    const line = rawLine.trim();
    if (line.startsWith('```')) {
      if (codeLines) {
        flushCode();
      } else {
        flushParagraph();
        flushList();
        codeLines = [];
      }
      return;
    }
    if (codeLines) {
      codeLines.push(rawLine);
      return;
    }
    if (!line) {
      flushParagraph();
      flushList();
      return;
    }

    const unordered = line.match(/^[-*]\s+(.+)$/);
    const ordered = line.match(/^(\d+)[.)、]\s+(.+)$/);
    if (unordered || ordered) {
      flushParagraph();
      const nextOrdered = Boolean(ordered);
      if (!list || list.ordered !== nextOrdered) {
        flushList();
        const explicitStart = ordered ? Number(ordered[1]) : undefined;
        const start = nextOrdered
          ? explicitStart && explicitStart > 1
            ? explicitStart
            : nextOrderedListStart
          : undefined;
        list = { ordered: nextOrdered, items: [], start };
      }
      list.items.push((ordered?.[2] || unordered?.[1] || '').trim());
      return;
    }

    flushList();
    if (isFormattedHeading(line)) {
      flushParagraph();
      nextOrderedListStart = 1;
      blocks.push({ type: 'heading', text: headingText(line) });
      return;
    }
    paragraph.push(line);
  });

  flushCode();
  flushParagraph();
  flushList();
  return blocks;
}

function CodexMessageBody({ content }: { content: string }) {
  const blocks = parseCodexTextBlocks(content);
  return (
    <div className="codex-message-body">
      {blocks.map((block, index) => {
        if (block.type === 'heading') {
          return <h4 key={`${block.type}-${index}`}>{renderInlineText(block.text)}</h4>;
        }
        if (block.type === 'list') {
          const ListTag = block.ordered ? 'ol' : 'ul';
          return (
            <ListTag key={`${block.type}-${index}`} start={block.ordered ? block.start : undefined}>
              {block.items.map((item, itemIndex) => (
                <li key={`${item}-${itemIndex}`}>{renderInlineText(item)}</li>
              ))}
            </ListTag>
          );
        }
        if (block.type === 'code') {
          return <pre key={`${block.type}-${index}`}>{block.text}</pre>;
        }
        return (
          <p key={`${block.type}-${index}`}>
            {block.lines.map((line, lineIndex) => (
              <span key={`${line}-${lineIndex}`}>
                {lineIndex ? <br /> : null}
                {renderInlineText(line)}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

function cleanActivityText(content: string) {
  const lines = content
    .split(/\r?\n/)
    .map((line) => localizeCodexRuntimeText(line).trim())
    .filter(Boolean);
  return (lines[0] || 'Codex 活动')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 120);
}

function activityLabel(message: CodexPanelMessage) {
  if (isCodexRequestContextText(message.content)) {
    return '请求';
  }
  if (message.kind === 'thinking') {
    return '思考中';
  }
  return cleanActivityText(message.content).split(/\s+/).slice(0, 4).join(' ') || '工具';
}

function activitySourceLabel(source?: CodexPanelMessage['source']) {
  if (source === 'canvas-node') {
    return '画布节点';
  }
  if (source === 'sidebar') {
    return '对话';
  }
  return 'Codex';
}

function skillShortName(skill?: CodexSkillInfo) {
  return skill?.name || '技能';
}

function newSkillRequestFromDraft(value: string) {
  const clean = value.trim();
  if (!clean) {
    return undefined;
  }
  const slash = clean.match(/^\/newskill(?:\s+([\s\S]+))?$/i);
  if (slash) {
    return slash[1]?.trim() || '把当前画布 Codex 对话总结成一个可复用的本机 skill。';
  }
  const asksToCreateSkill = /(?:保存|创建|新建|生成).{0,24}(?:skill|技能)|(?:skill|技能).{0,24}(?:保存|创建|新建|生成)/i.test(clean);
  const referencesConversation = /(?:刚才|当前|这段|这个|流程|对话|上下文|经验|规则|工作流)/i.test(clean);
  return asksToCreateSkill && referencesConversation ? clean : undefined;
}

function transcriptForSkillDraft(messages: CodexPanelMessage[]) {
  return messages
    .filter((message) => message.role === 'user' || message.role === 'assistant')
    .map((message) => {
      const text = displayContentForMessage(message)
        .replace(new RegExp(`${SKILL_DRAFT_JSON_START}[\\s\\S]*?${SKILL_DRAFT_JSON_END}`, 'g'), '')
        .trim();
      if (!text) {
        return undefined;
      }
      return {
        role: message.role === 'user' ? 'User' : 'Codex',
        text: text.slice(0, 1800),
      };
    })
    .filter(Boolean)
    .slice(-12)
    .map((item) => `${item?.role}: ${item?.text}`)
    .join('\n\n')
    .slice(0, 12000);
}

function buildNewSkillDraftPrompt({
  request,
  messages,
  selectedNodeContextText,
}: {
  request: string;
  messages: CodexPanelMessage[];
  selectedNodeContextText?: string;
}) {
  const transcript = transcriptForSkillDraft(messages) || 'No prior visible conversation is available.';
  const selectedContext = selectedNodeContextText?.trim()
    ? selectedNodeContextText.trim().slice(0, 5000)
    : '';
  return [
    'You are drafting a local Codex skill from the current AI canvas Codex conversation.',
    'Generate a concise, reusable skill draft. Do not install or write files.',
    '',
    'Return exactly one JSON object between these two markers and no other text:',
    SKILL_DRAFT_JSON_START,
    '{"name":"lowercase-kebab-case-name","description":"Clear trigger description for when this skill should be used.","instructions":"Markdown instructions for the skill body."}',
    SKILL_DRAFT_JSON_END,
    '',
    'Rules:',
    '- The name should be short and stable. Prefer lowercase kebab-case ASCII.',
    '- The description must explain when Codex should use the skill.',
    '- The instructions must be Markdown, concise, and procedural.',
    '- Include workflow steps, input requirements, output expectations, and validation rules when available.',
    '- Do not include secrets, API keys, machine-specific credentials, or irrelevant transcript details.',
    '- If the transcript is thin, draft the best useful skill from the user request and make assumptions explicit.',
    '',
    `[User request]\n${request}`,
    '',
    `[Recent canvas Codex conversation]\n${transcript}`,
    selectedContext ? `\n[Selected canvas context]\n${selectedContext}` : '',
  ].filter(Boolean).join('\n');
}

function stripJsonFence(value: string) {
  return value
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function parseCodexSkillDraft(content: string): CodexSkillCreateInput | undefined {
  const raw = content.trim();
  if (!raw) {
    return undefined;
  }
  const markerPattern = new RegExp(`${SKILL_DRAFT_JSON_START}\\s*([\\s\\S]*?)\\s*${SKILL_DRAFT_JSON_END}`);
  const marked = raw.match(markerPattern)?.[1];
  const candidate = stripJsonFence(marked || raw.match(/\{[\s\S]*\}/)?.[0] || '');
  if (!candidate) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(candidate) as Partial<CodexSkillCreateInput>;
    const name = String(parsed.name || '').replace(/\s+/g, ' ').trim();
    const description = String(parsed.description || '').replace(/\s+/g, ' ').trim();
    const instructions = String(parsed.instructions || '').replace(/\r\n/g, '\n').trim();
    if (!name || !description || !instructions) {
      return undefined;
    }
    return { name, description, instructions };
  } catch {
    return undefined;
  }
}

function slashStateFromDraft(value: string, caret: number): CodexSlashState | undefined {
  const beforeCaret = value.slice(0, caret);
  const match = beforeCaret.match(/(?:^|\s)(\/(?:skill|addskill)\s*([^\n/]*))$/i);
  if (!match || match.index === undefined) {
    return undefined;
  }
  const command = match[1].toLowerCase();
  return {
    open: true,
    query: match[2] || '',
    mode: command.startsWith('/addskill') ? 'support' : 'primary',
    from: match.index + (match[0].startsWith(' ') ? 1 : 0),
    to: caret,
  };
}

function formatActivityTime(createdAt: string) {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatCodexElapsed(seconds: number) {
  if (seconds < 60) {
    return `${seconds}秒`;
  }
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}分${rest}秒`;
}

function summarizeCodexActivity(messages: CodexPanelMessage[]): CodexActivitySummary {
  const recent = messages.slice(-16).map((message) => ({
    id: message.id,
    kind: message.kind,
    label: activityLabel(message),
    text: cleanActivityText(message.content),
    rawText: rawContentForMessage(message),
    createdAt: message.createdAt,
    source: message.source,
  }));
  const toolCounts = new Map<string, number>();
  messages.forEach((message) => {
    if (message.kind !== 'tool') {
      return;
    }
    const label = activityLabel(message);
    toolCounts.set(label, (toolCounts.get(label) ?? 0) + 1);
  });
  const toolSummary = [...toolCounts.entries()]
    .slice(-3)
    .map(([label, count]) => `${label}${count > 1 ? ` x${count}` : ''}`)
    .join(' · ');
  const latest = recent[recent.length - 1];

  return {
    total: messages.length,
    toolCount: messages.filter((message) => message.kind === 'tool').length,
    thinkingCount: messages.filter((message) => message.kind === 'thinking').length,
    latestLabel: latest?.label || 'Codex',
    latestText: latest?.text || '等待 Codex 输出',
    toolSummary,
    recent,
  };
}

export const CodexSidecarPanel = memo(function CodexSidecarPanel({
  projectId,
  selectedNodes,
  selectedNodeContextText,
  selectedNodeContextImages = [],
  codexGeneratedImageAssetIds = EMPTY_ASSET_IDS,
  onAppendPromptToSelectedNodes,
  onCreateCodexImageWorkflow,
  onStitchCodexImageWorkflow,
  onAssistantBusyChange,
}: CodexSidecarPanelProps) {
  const messagesByProject = useAgentEngineStore((state) => state.messagesByProject);
  const busyProjectIds = useAgentEngineStore((state) => state.busyProjectIds);
  const codexStatus = useAgentEngineStore((state) => state.codexStatus);
  const codexError = useAgentEngineStore((state) => state.codexError);
  const localizedCodexError = useMemo(() => localizeCodexRuntimeText(codexError), [codexError]);
  const codexInfo = useAgentEngineStore((state) => state.codexInfo);
  const codexAuthMode = useAgentEngineStore((state) => state.codexAuthMode);
  const model = useAgentEngineStore((state) => state.model);
  const independentBaseUrl = useAgentEngineStore((state) => state.independentBaseUrl);
  const independentApiKey = useAgentEngineStore((state) => state.independentApiKey);
  const independentQuotaLabel = useAgentEngineStore((state) => state.independentQuotaLabel);
  const reasoningEffort = useAgentEngineStore((state) => state.reasoningEffort);
  const speed = useAgentEngineStore((state) => state.speed);
  const codexImageSettings = useAgentEngineStore((state) => state.codexImageSettings);
  const primarySkillId = useAgentEngineStore((state) => state.primarySkillId);
  const supportingSkillIds = useAgentEngineStore((state) => state.supportingSkillIds);
  const pinnedSkillIds = useAgentEngineStore((state) => state.pinnedSkillIds);
  const recentSkillIds = useAgentEngineStore((state) => state.recentSkillIds);
  const importedSkillIds = useAgentEngineStore((state) => state.importedSkillIds);
  const includeAllLocalSkills = useAgentEngineStore((state) => state.includeAllLocalSkills);
  const codexSkillsLastRefreshedAt = useAgentEngineStore((state) => state.codexSkillsLastRefreshedAt);
  const codexSkills = useAgentEngineStore((state) => state.codexSkills);
  const codexSkillsStatus = useAgentEngineStore((state) => state.codexSkillsStatus);
  const codexSkillsError = useAgentEngineStore((state) => state.codexSkillsError);
  const setReasoningEffort = useAgentEngineStore((state) => state.setReasoningEffort);
  const setSpeed = useAgentEngineStore((state) => state.setSpeed);
  const setCodexImageSettings = useAgentEngineStore((state) => state.setCodexImageSettings);
  const setPrimarySkillId = useAgentEngineStore((state) => state.setPrimarySkillId);
  const addSupportingSkillId = useAgentEngineStore((state) => state.addSupportingSkillId);
  const removeSupportingSkillId = useAgentEngineStore((state) => state.removeSupportingSkillId);
  const clearCodexSkillSelection = useAgentEngineStore((state) => state.clearCodexSkillSelection);
  const togglePinnedSkillId = useAgentEngineStore((state) => state.togglePinnedSkillId);
  const setIncludeAllLocalSkills = useAgentEngineStore((state) => state.setIncludeAllLocalSkills);
  const previewCodexSkillCreate = useAgentEngineStore((state) => state.previewCodexSkillCreate);
  const createCodexSkill = useAgentEngineStore((state) => state.createCodexSkill);
  const previewCodexSkillImport = useAgentEngineStore((state) => state.previewCodexSkillImport);
  const importCodexSkill = useAgentEngineStore((state) => state.importCodexSkill);
  const refreshCodexSkills = useAgentEngineStore((state) => state.refreshCodexSkills);
  const connectProjectEvents = useAgentEngineStore((state) => state.connectProjectEvents);
  const detectCodex = useAgentEngineStore((state) => state.detectCodex);
  const recoverCodex = useAgentEngineStore((state) => state.recoverCodex);
  const restartCodex = useAgentEngineStore((state) => state.restartCodex);
  const sendCodexMessage = useAgentEngineStore((state) => state.sendCodexMessage);
  const interruptCodexTurn = useAgentEngineStore((state) => state.interruptCodexTurn);
  const clearCodexMessages = useAgentEngineStore((state) => state.clearCodexMessages);
  const updateCodexMessage = useAgentEngineStore((state) => state.updateCodexMessage);
  const imageProviders = useWorkflowStore(selectWorkflowImageProviders);
  const [draft, setDraft] = useState('');
  const [traceMode, setTraceMode] = useState<CodexTraceMode>(() => readInitialTraceMode());
  const [knowledgeEnabled, setKnowledgeEnabled] = useState(() => readInitialCodexPanelKnowledgeEnabled());
  const [knowledgeLimit, setKnowledgeLimit] = useState<CodexPanelKnowledgeLimit>(() => readInitialCodexPanelKnowledgeLimit());
  const [lastKnowledgeSources, setLastKnowledgeSources] = useState<CodexPanelKnowledgeSource[]>([]);
  const [activityExpanded, setActivityExpanded] = useState(false);
  const [settingsExpanded, setSettingsExpanded] = useState(false);
  const [messageActionState, setMessageActionState] = useState<Record<string, CodexMessageActionState>>({});
  const [copiedTextKey, setCopiedTextKey] = useState<string | undefined>();
  const [canvasStitchState, setCanvasStitchState] = useState<CodexCanvasStitchState>({ status: 'idle' });
  const [skillImportState, setSkillImportState] = useState<CodexSkillImportState | undefined>();
  const [skillCreateOpen, setSkillCreateOpen] = useState(false);
  const [skillCreateInitialInput, setSkillCreateInitialInput] = useState<CodexSkillCreateInput | undefined>();
  const [skillDraftRequest, setSkillDraftRequest] = useState<CodexSkillDraftRequest | undefined>();
  const [slashState, setSlashState] = useState<CodexSlashState>({ open: false, query: '', mode: 'primary', from: 0, to: 0 });
  const [now, setNow] = useState(() => Date.now());
  const [runStartedAt, setRunStartedAt] = useState<number | undefined>();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const activityDetailsRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const messages = messagesByProject[projectId] ?? EMPTY_MESSAGES;
  const visibleMessages = useMemo(() => messages.filter((message) => !shouldHideCodexMessage(message)), [messages]);
  const processActivityMessages = useMemo(
    () => messages.filter((message) => isCodexActivityMessage(message) && !shouldHideCodexMessage(message)),
    [messages],
  );
  const traceMessages = useMemo(
    () => {
      if (traceMode === 'brief') {
        return [];
      }
      if (traceMode === 'debug') {
        return messages.filter(isCodexActivityMessage);
      }
      return processActivityMessages;
    },
    [messages, processActivityMessages, traceMode],
  );
  const debugContextMessages = useMemo(
    () => messages.filter((message) => (
      Boolean(message.rawContent?.trim()) ||
      isCodexRequestContextText(message.content) ||
      (message.source === 'canvas-node' && Boolean(rawContentForMessage(message)))
    )).slice(-4),
    [messages],
  );
  const activityMessages = useMemo(
    () => traceMessages,
    [traceMessages],
  );
  const mainMessages = useMemo(
    () => visibleMessages.filter((message) => !isCodexActivityMessage(message)),
    [visibleMessages],
  );
  const visibleImageMessageCount = useMemo(
    () => visibleMessages.filter((message) => message.kind === 'image').length,
    [visibleMessages],
  );
  const activitySummary = useMemo(() => summarizeCodexActivity(processActivityMessages), [processActivityMessages]);
  const activityCopyText = useMemo(() => activitySummary.recent
    .map((item) => [
      formatActivityTime(item.createdAt) || item.label,
      item.label,
      activitySourceLabel(item.source),
      item.rawText || item.text,
    ].filter(Boolean).join(' | '))
    .join('\n\n'), [activitySummary.recent]);
  const latestActivityMessage = activityMessages[activityMessages.length - 1];
  const activityScrollKey = [
    activityMessages.length,
    latestActivityMessage?.id,
    latestActivityMessage?.content.length,
    debugContextMessages.length,
  ].filter((value) => value !== undefined).join(':');
  const busy = Boolean(busyProjectIds[projectId]);
  const generatedImageCount = Math.max(
    codexGeneratedImageAssetIds.length,
    visibleImageMessageCount,
  );
  const elapsedSeconds = busy && runStartedAt
    ? Math.max(0, Math.floor((now - runStartedAt) / 1000))
    : 0;
  const selectedSummary = useMemo(() => selectedNodeSummary(selectedNodes), [selectedNodes]);
  const uniqueSelectedNodeContextImages = useMemo(
    () => uniqueAssistantImageAttachments(selectedNodeContextImages),
    [selectedNodeContextImages],
  );
  const canvasCodexImageAssetKey = useMemo(
    () => codexGeneratedImageAssetIds.join('|'),
    [codexGeneratedImageAssetIds],
  );
  const canStitchCanvasImages = Boolean(onStitchCodexImageWorkflow && codexGeneratedImageAssetIds.length > 1);
  const independentReady = Boolean(independentBaseUrl.trim() && independentApiKey.trim());
  const canSend = Boolean(draft.trim()) && !busy && (codexAuthMode === 'default' || independentReady);
  const detectingCodex = codexStatus === 'detecting' || codexStatus === 'reconnecting';
  const selectedReasoning = reasoningOptions.find((option) => option.value === reasoningEffort) ?? reasoningOptions[2];
  const effectiveSpeed: CanvasCodexSpeed = speed === 'fast' ? 'fast' : 'balanced';
  const fastModeSupported = codexModelSupportsFastMode(model);
  const skillsById = useMemo(() => new Map(codexSkills.map((skill) => [skill.id, skill])), [codexSkills]);
  const primarySkill = primarySkillId ? skillsById.get(primarySkillId) : undefined;
  const supportingSkills = useMemo(
    () => supportingSkillIds.map((skillId) => skillsById.get(skillId)).filter(Boolean) as CodexSkillInfo[],
    [skillsById, supportingSkillIds],
  );
  const activeSkillNames = useMemo(
    () => [
      primarySkill ? skillShortName(primarySkill) : '',
      ...supportingSkills.map(skillShortName),
    ].filter(Boolean),
    [primarySkill, supportingSkills],
  );
  const selectedSkillLabel = activeSkillNames.length
    ? activeSkillNames.length > 1
      ? `${activeSkillNames[0]} +${activeSkillNames.length - 1}`
      : activeSkillNames[0]
    : 'Auto skill';
  const selectedSkillId = primarySkillId;
  const selectedSkill = primarySkill;
  const setSelectedSkillId = setPrimarySkillId;
  const openAIImageProviders = useMemo(
    () => imageProviders.filter((provider) => provider.type === 'openai'),
    [imageProviders],
  );
  const imageProviderModelOptions = useMemo(
    () => imageModelOptionsForProviders(imageProviders),
    [imageProviders],
  );
  const hasImageProviderModelOptions = imageProviderModelOptions.length > 0;
  const selectedOpenAIImageProvider = useMemo(
    () => openAIImageProviders.find((provider) => provider.id === codexImageSettings.openAIImageProviderId) ??
      openAIImageProviders.find((provider) => provider.id === 'openai-image') ??
      openAIImageProviders[0],
    [codexImageSettings.openAIImageProviderId, openAIImageProviders],
  );
  const selectedImageProviderModelOption = useMemo(
    () => imageProviderModelOptions.find((option) => (
      option.providerId === codexImageSettings.imageProviderId &&
      option.model === codexImageSettings.imageModel
    )) ??
      imageProviderModelOptions.find((option) => option.providerId === codexImageSettings.imageProviderId) ??
      imageProviderModelOptions.find((option) => option.providerId === 'gemini-image') ??
      imageProviderModelOptions[0],
    [codexImageSettings.imageModel, codexImageSettings.imageProviderId, imageProviderModelOptions],
  );
  const selectedImageProvider = useMemo(
    () => imageProviders.find((provider) => provider.id === selectedImageProviderModelOption?.providerId),
    [imageProviders, selectedImageProviderModelOption?.providerId],
  );
  const codexImageBackend = codexImageSettings.backend;
  const codexImageSize = codexImageBackend === 'openai-image-api'
    ? codexImageSettings.imageSize === '4K' ? '4K' : '2K'
    : codexImageBackend === 'image-provider-api'
      ? codexImageSettings.imageSize === '1K' || codexImageSettings.imageSize === '4K' ? codexImageSettings.imageSize : '2K'
      : '1K';
  const codexImageSizeOptions = codexImageBackend === 'openai-image-api'
    ? codexApiImageSizes
    : codexImageBackend === 'image-provider-api'
      ? codexProviderImageSizes
      : codexNativeImageSizes;
  const codexImageVisibleAspectRatios = codexImageBackend === 'openai-image-api'
    ? codexImageAspectRatios.filter((ratio) => (
        isAutoImageAspectRatio(ratio) ||
        (isFixedImageAspectRatio(ratio) && gptImageApiResolutionPresets(ratio, codexImageSize).length)
      ))
    : codexImageAspectRatios;
  const codexImageAspectRatio = codexImageBackend === 'openai-image-api' && isFixedImageAspectRatio(codexImageSettings.aspectRatio)
    ? normalizeGptImageApiAspectRatio(codexImageSettings.aspectRatio, codexImageSize)
    : codexImageSettings.aspectRatio;
  const codexImageTargetDimensions = codexImageBackend === 'openai-image-api' && isFixedImageAspectRatio(codexImageAspectRatio)
    ? normalizeGptImageApiTargetDimensions(codexImageAspectRatio, codexImageSize, codexImageSettings.targetDimensions)
    : undefined;
  const codexImageDimensionsLabel = codexImageTargetDimensions
    ? imageResolutionDimensionsLabel(codexImageTargetDimensions)
    : imageGenerationDimensionsLabel(codexImageAspectRatio, codexImageSize);
  const codexOpenAIImageReady = Boolean(selectedOpenAIImageProvider?.baseUrl.trim() && selectedOpenAIImageProvider.apiKey.trim());
  const codexProviderImageReady = Boolean(
    selectedImageProvider?.baseUrl.trim() &&
      selectedImageProvider.apiKey.trim() &&
      selectedImageProviderModelOption?.model,
  );
  const codexImageApiReady = codexImageBackend === 'openai-image-api'
    ? codexOpenAIImageReady
    : codexImageBackend === 'image-provider-api'
      ? codexProviderImageReady
      : true;
  const codexProviderImageMissingTitle = hasImageProviderModelOptions
    ? '请先配置当前图片供应商的 Base URL、API Key 和模型。'
    : '暂无可用图片模型。请先配置 Gemini 或 OpenAI 图片供应商。';
  const codexImageApiMissingTitle = codexImageBackend === 'image-provider-api'
    ? codexProviderImageMissingTitle
    : '请先配置 OpenAI 图片供应商的 Base URL 和 API Key。';
  const codexImageBackendLabel = codexImageBackend === 'openai-image-api'
    ? 'GPT Image 2 API'
    : codexImageBackend === 'image-provider-api'
      ? '图片供应商 API'
      : 'Codex 原生';
  const codexImageModelLabel = codexImageBackend === 'openai-image-api'
    ? openAIImageModelLabel(openAIImageModelForSize(codexImageSize))
    : codexImageBackend === 'image-provider-api'
      ? selectedImageProviderModelOption?.detailLabel ?? '图片模型'
      : codexModelLabel(model);
  const codexImageWorkflowOptions = useMemo<CodexImageWorkflowOptions>(() => ({
    backend: codexImageBackend,
    aspectRatio: codexImageAspectRatio,
    imageSize: codexImageSize,
    openAIImageProviderId: selectedOpenAIImageProvider?.id,
    imageProviderId: selectedImageProviderModelOption?.providerId,
    imageModel: selectedImageProviderModelOption?.model,
    targetDimensions: codexImageTargetDimensions,
  }), [
    codexImageAspectRatio,
    codexImageBackend,
    codexImageSize,
    codexImageTargetDimensions,
    selectedImageProviderModelOption?.model,
    selectedImageProviderModelOption?.providerId,
    selectedOpenAIImageProvider?.id,
  ]);
  const lastCodexEventAt = useMemo(() => {
    const timestamps = messages
      .map((message) => Date.parse(message.createdAt))
      .filter((value) => Number.isFinite(value));
    return timestamps.length ? Math.max(...timestamps) : Date.now();
  }, [messages]);
  const secondsSinceActivity = Math.max(0, Math.floor((now - lastCodexEventAt) / 1000));
  const activityStale = busy && secondsSinceActivity >= 60;
  const showTracePanel = traceMode !== 'brief' && (busy || activityMessages.length > 0 || traceMode === 'debug');
  const showTraceDetails = traceMode !== 'brief' && (activityExpanded || traceMode === 'debug');
  const currentTraceModeLabel = traceModeOptions.find((option) => option.value === traceMode)?.label || '过程';
  const runtimeModeLabel = codexAuthMode === 'independent' ? independentQuotaLabel || '独立 API' : '本机 Codex';
  const runtimeSummary = [
    codexModelLabel(model),
    runtimeModeLabel,
    codexAuthMode === 'default' && activeSkillNames.length ? selectedSkillLabel : undefined,
    `${selectedReasoning.label}推理`,
    codexAuthMode === 'default' ? `${effectiveSpeed === 'fast' && fastModeSupported ? '快速' : '标准'}速度` : undefined,
    codexStatus === 'ready' && codexInfo?.version ? 'CLI 就绪' : statusText(codexStatus),
  ].filter(Boolean).join(' · ');

  useEffect(() => {
    connectProjectEvents(projectId);
  }, [connectProjectEvents, projectId]);

  useEffect(() => {
    if (codexStatus === 'idle') {
      void detectCodex();
    }
  }, [codexStatus, detectCodex]);

  useEffect(() => {
    if (codexAuthMode === 'default' && codexSkillsStatus === 'idle') {
      void refreshCodexSkills();
    }
  }, [codexAuthMode, codexSkillsStatus, refreshCodexSkills]);

  useEffect(() => {
    onAssistantBusyChange?.(busy);
  }, [busy, onAssistantBusyChange]);

  useEffect(() => {
    setCanvasStitchState((current) => {
      if (current.status === 'stitching' || !current.assetKey || current.assetKey === canvasCodexImageAssetKey) {
        return current;
      }
      return { status: 'idle' };
    });
  }, [canvasCodexImageAssetKey]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(CODEX_TRACE_MODE_STORAGE_KEY, traceMode);
    }
  }, [traceMode]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(CODEX_PANEL_KNOWLEDGE_ENABLED_STORAGE_KEY, knowledgeEnabled ? 'true' : 'false');
    }
  }, [knowledgeEnabled]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(CODEX_PANEL_KNOWLEDGE_LIMIT_STORAGE_KEY, String(knowledgeLimit));
    }
  }, [knowledgeLimit]);

  useEffect(() => {
    if (!busy) {
      setActivityExpanded(false);
      setRunStartedAt(undefined);
      return undefined;
    }
    const startedAt = Date.now();
    setRunStartedAt((current) => current ?? startedAt);
    setNow(startedAt);
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, [busy]);

  useEffect(() => {
    const handleSkillDrop = (event: Event) => {
      const detail = (event as CustomEvent<CodexSkillDropDetail>).detail;
      if (!detail?.files?.length && !detail?.error) {
        if (!detail?.archive) {
          return;
        }
      }
      if (detail.archive) {
        const input = { archive: detail.archive };
        setSkillImportState({ input, files: [], status: 'previewing' });
        void previewCodexSkillImport(input)
          .then((preview) => {
            setSkillImportState({ input, files: [], preview, status: preview.ok ? 'ready' : 'error', error: preview.error });
          })
          .catch((error) => {
            setSkillImportState({
              input,
              files: [],
              status: 'error',
              error: error instanceof Error ? error.message : '技能导入预览失败',
            });
          });
        return;
      }
      if (detail.error) {
        setSkillImportState({ input: { files: [] }, files: [], status: 'error', error: detail.error });
        return;
      }
      const files = detail.files;
      const input = { files };
      setSkillImportState({ input, files, status: 'previewing' });
      void previewCodexSkillImport(files)
        .then((preview) => {
          setSkillImportState({ input, files, preview, status: preview.ok ? 'ready' : 'error', error: preview.error });
        })
        .catch((error) => {
          setSkillImportState({
            input,
            files,
            status: 'error',
            error: error instanceof Error ? error.message : '技能导入预览失败',
          });
        });
    };
    window.addEventListener(CODEX_SKILL_DROP_EVENT, handleSkillDrop);
    return () => window.removeEventListener(CODEX_SKILL_DROP_EVENT, handleSkillDrop);
  }, [previewCodexSkillImport]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [activityScrollKey, mainMessages.length, mainMessages[mainMessages.length - 1]?.content]);

  useEffect(() => {
    if (!showTraceDetails) {
      return;
    }
    const target = activityDetailsRef.current;
    if (!target) {
      return;
    }
    target.scrollTo({ top: target.scrollHeight, behavior: busy ? 'smooth' : 'auto' });
  }, [activityScrollKey, busy, showTraceDetails, traceMode]);

  useEffect(() => {
    if (!skillDraftRequest || busy) {
      return;
    }
    const assistantMessage = [...mainMessages].reverse().find((message) => {
      const createdAt = Date.parse(message.createdAt);
      return (
        message.role === 'assistant' &&
        message.kind === 'message' &&
        message.status === 'complete' &&
        Number.isFinite(createdAt) &&
        createdAt >= skillDraftRequest.startedAt - 2000
      );
    });
    if (!assistantMessage) {
      return;
    }
    const raw = rawContentForMessage(assistantMessage);
    const draftInput = parseCodexSkillDraft(raw);
    if (draftInput) {
      setSkillCreateInitialInput(draftInput);
      setSkillCreateOpen(true);
      updateCodexMessage(projectId, assistantMessage.id, {
        content: '已根据当前对话生成技能草稿，请在弹窗中确认后创建。',
        rawContent: raw,
      });
    }
    setSkillDraftRequest(undefined);
  }, [busy, mainMessages, projectId, skillDraftRequest, updateCodexMessage]);

  async function submitDraft() {
    if (!canSend) {
      return;
    }
    const visibleDraft = draft.trim();
    const newSkillRequest = newSkillRequestFromDraft(visibleDraft);
    if (newSkillRequest) {
      const prompt = buildNewSkillDraftPrompt({
        request: newSkillRequest,
        messages: mainMessages,
        selectedNodeContextText,
      });
      setDraft('');
      setSlashState({ open: false, query: '', mode: 'primary', from: 0, to: 0 });
      setSkillDraftRequest({ startedAt: Date.now(), request: newSkillRequest });
      setLastKnowledgeSources([]);
      await sendCodexMessage(projectId, prompt, visibleDraft, [], { skipSelectedSkills: true });
      return;
    }
    const knowledgeContext = knowledgeEnabled
      ? buildCodexPanelKnowledgeContext({
        projectId,
        draft: visibleDraft,
        selectedNodes,
        selectedNodeContextText,
        limit: knowledgeLimit,
      })
      : { text: '', sources: [] };
    setLastKnowledgeSources(knowledgeContext.sources);
    const prompt = buildCodexPrompt({
      draft: visibleDraft,
      selectedNodes,
      selectedNodeContextText,
      selectedNodeContextImages: uniqueSelectedNodeContextImages,
      imageOutputSettingsInstruction: buildCodexImageOutputSettingsInstruction({
        settings: codexImageWorkflowOptions,
        backendLabel: codexImageBackendLabel,
        modelLabel: codexImageModelLabel,
        dimensionsLabel: codexImageDimensionsLabel,
      }),
      knowledgeContextText: knowledgeContext.text,
    });
    const referenceImages = codexReferenceImagesFromContext(uniqueSelectedNodeContextImages);
    setDraft('');
    await sendCodexMessage(projectId, prompt, visibleDraft, referenceImages);
  }

  function updateDraftWithSlash(value: string, caret: number) {
    setDraft(value);
    const nextSlashState = slashStateFromDraft(value, caret);
    setSlashState(nextSlashState ?? { open: false, query: '', mode: 'primary', from: caret, to: caret });
  }

  function pickSlashSkill(skill: CodexSkillInfo, mode: 'primary' | 'support') {
    if (mode === 'support') {
      addSupportingSkillId(skill.id);
    } else {
      setPrimarySkillId(skill.id);
    }
    setDraft((current) => {
      const before = current.slice(0, slashState.from);
      const after = current.slice(slashState.to);
      const spacer = before && !/\s$/.test(before) ? ' ' : '';
      return `${before}${spacer}${after.replace(/^\s+/, '')}`;
    });
    setSlashState({ open: false, query: '', mode: 'primary', from: 0, to: 0 });
    window.setTimeout(() => composerRef.current?.focus(), 0);
  }

  async function installDroppedSkill() {
    if (!skillImportState) {
      return;
    }
    const files = skillImportState.files;
    const input = skillImportState.input;
    setSkillImportState((current) => current ? { ...current, status: 'installing' } : current);
    try {
      const result = await importCodexSkill(input, true);
      setSkillImportState({
        input,
        files,
        preview: result,
        status: result.ok ? 'ready' : 'error',
        error: result.error,
      });
      window.setTimeout(() => setSkillImportState(undefined), 1200);
    } catch (error) {
      setSkillImportState({
        input,
        files,
        preview: skillImportState.preview,
        status: 'error',
        error: error instanceof Error ? error.message : '技能安装失败',
      });
    }
  }

  async function handleComposerDrop(event: DragEvent<HTMLElement>) {
    const result = await collectCodexSkillImportFiles(event.dataTransfer);
    if (result.error || result.archive || result.files.length) {
      event.preventDefault();
      event.stopPropagation();
      dispatchCodexSkillDrop({ files: result.files, archive: result.archive, error: result.error, source: 'panel' });
    }
  }

  function clearHistory() {
    setDraft('');
    setMessageActionState({});
    clearCodexMessages(projectId);
  }

  async function startNewCodexConversation() {
    if (busy) {
      return;
    }
    setDraft('');
    setMessageActionState({});
    clearCodexMessages(projectId);
    await restartCodex(projectId, { silent: true });
  }

  function toggleRunUsageDetails() {
    const shouldOpen = traceMode === 'brief' || !activityExpanded;
    if (traceMode === 'brief') {
      setTraceMode('process');
    }
    setActivityExpanded(shouldOpen);
  }

  function patchMessageActionState(messageId: string, patch: CodexMessageActionState) {
    setMessageActionState((current) => ({
      ...current,
      [messageId]: {
        ...current[messageId],
        ...patch,
      },
    }));
  }

  function markCopiedText(key: string, messageId?: string) {
    setCopiedTextKey(key);
    window.setTimeout(() => {
      setCopiedTextKey((current) => current === key ? undefined : current);
      if (messageId) {
        setMessageActionState((current) => {
          const state = current[messageId];
          if (state?.copyLabel !== '已复制') {
            return current;
          }
          return {
            ...current,
            [messageId]: {
              ...state,
              copyLabel: undefined,
            },
          };
        });
      }
    }, 1600);
  }

  async function copyVisibleText(key: string, text: string, messageId?: string) {
    const content = text.trim();
    if (!content) {
      if (messageId) {
        patchMessageActionState(messageId, { copyLabel: '没有可复制内容' });
      }
      return;
    }

    try {
      await writeTextToClipboard(content);
      markCopiedText(key, messageId);
      if (messageId) {
        patchMessageActionState(messageId, { copyLabel: '已复制' });
      }
    } catch (error) {
      if (messageId) {
        patchMessageActionState(messageId, { copyLabel: error instanceof Error ? error.message : '复制失败' });
      }
    }
  }

  function renderCopyButton(key: string, text: string, label = '复制', messageId?: string) {
    const copied = copiedTextKey === key;
    return (
      <button
        type="button"
        className={`codex-copy-button ${copied ? 'is-copied' : ''}`}
        title={copied ? '已复制' : label}
        aria-label={copied ? '已复制' : label}
        disabled={!text.trim()}
        onClick={(event) => {
          event.stopPropagation();
          void copyVisibleText(key, text, messageId);
        }}
      >
        {copied ? <Check size={12} /> : <Clipboard size={12} />}
        <span>{copied ? '已复制' : '复制'}</span>
      </button>
    );
  }

  function appendMessageToSelectedNodes(message: CodexPanelMessage) {
    const content = displayContentForMessage(message).trim();
    if (!content || !selectedNodes.length) {
      patchMessageActionState(message.id, { writeLabel: '未选择节点' });
      return;
    }
    const updatedCount = onAppendPromptToSelectedNodes(content);
    patchMessageActionState(message.id, {
      writeLabel: updatedCount ? `已写入 ${updatedCount} 个节点` : '没有可更新的节点',
    });
  }

  function copyMessageToDraft(message: CodexPanelMessage) {
    const content = displayContentForMessage(message).trim();
    if (!content) {
      return;
    }
    setDraft(content);
  }

  function updateCodexImageBackend(backend: CanvasCodexImageBackend) {
    const nextSize = backend === 'openai-image-api'
      ? codexImageSize === '4K' ? '4K' : '2K'
      : backend === 'image-provider-api'
        ? codexImageSize === '1K' || codexImageSize === '4K' ? codexImageSize : '2K'
        : '1K';
    const nextAspectRatio = backend === 'openai-image-api' && isFixedImageAspectRatio(codexImageAspectRatio)
      ? normalizeGptImageApiAspectRatio(codexImageAspectRatio, nextSize)
      : codexImageAspectRatio;
    setCodexImageSettings({
      backend,
      imageSize: nextSize,
      aspectRatio: nextAspectRatio,
      openAIImageProviderId: backend === 'openai-image-api'
        ? selectedOpenAIImageProvider?.id
        : codexImageSettings.openAIImageProviderId,
      imageProviderId: backend === 'image-provider-api'
        ? selectedImageProviderModelOption?.providerId
        : codexImageSettings.imageProviderId,
      imageModel: backend === 'image-provider-api'
        ? selectedImageProviderModelOption?.model
        : codexImageSettings.imageModel,
      targetDimensions: backend === 'openai-image-api' && isFixedImageAspectRatio(nextAspectRatio)
        ? normalizeGptImageApiTargetDimensions(nextAspectRatio, nextSize, codexImageSettings.targetDimensions)
        : undefined,
    });
  }

  function updateCodexImageAspectRatio(aspectRatio: CanvasGenerationConfig['aspectRatio']) {
    const nextAspectRatio = codexImageBackend === 'openai-image-api' && isFixedImageAspectRatio(aspectRatio)
      ? normalizeGptImageApiAspectRatio(aspectRatio, codexImageSize)
      : aspectRatio;
    setCodexImageSettings({
      aspectRatio: nextAspectRatio,
      targetDimensions: codexImageBackend === 'openai-image-api' && isFixedImageAspectRatio(nextAspectRatio)
        ? normalizeGptImageApiTargetDimensions(nextAspectRatio, codexImageSize)
        : undefined,
    });
  }

  function updateCodexImageSize(imageSize: ImageGenerationSize) {
    const nextSize = codexImageBackend === 'openai-image-api'
      ? imageSize === '4K' ? '4K' : '2K'
      : codexImageBackend === 'image-provider-api'
        ? imageSize
        : '1K';
    const nextAspectRatio = codexImageBackend === 'openai-image-api' && isFixedImageAspectRatio(codexImageAspectRatio)
      ? normalizeGptImageApiAspectRatio(codexImageAspectRatio, nextSize)
      : codexImageAspectRatio;
    setCodexImageSettings({
      imageSize: nextSize,
      aspectRatio: nextAspectRatio,
      targetDimensions: codexImageBackend === 'openai-image-api' && isFixedImageAspectRatio(nextAspectRatio)
        ? normalizeGptImageApiTargetDimensions(nextAspectRatio, nextSize)
        : undefined,
    });
  }

  function updateCodexImageProviderModel(value: string) {
    const option = imageProviderModelOptions.find((item) => item.key === value);
    if (!option) {
      return;
    }
    setCodexImageSettings({
      backend: 'image-provider-api',
      imageProviderId: option.providerId,
      imageModel: option.model,
    });
  }

  function updateCodexImageTargetDimensions(value: string) {
    if (!isFixedImageAspectRatio(codexImageAspectRatio)) {
      return;
    }

    const preset = gptImageApiResolutionPresets(codexImageAspectRatio, codexImageSize)
      .find((item) => item.size === value);
    if (!preset) {
      return;
    }
    setCodexImageSettings({
      targetDimensions: {
        width: preset.width,
        height: preset.height,
      },
    });
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (slashState.open && event.key === 'Escape') {
      event.preventDefault();
      setSlashState({ open: false, query: '', mode: 'primary', from: 0, to: 0 });
      return;
    }
    if (slashState.open && event.key === 'Enter' && !event.shiftKey) {
      const skill = codexSkills.find((item) => (
        `${item.name} ${item.description ?? ''} ${item.sourceLabel}`.toLowerCase().includes(slashState.query.trim().toLowerCase())
      ));
      if (skill) {
        event.preventDefault();
        pickSlashSkill(skill, slashState.mode);
        return;
      }
    }
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void submitDraft();
    }
  }

  async function createImageWorkflowFromMessage(message: CodexPanelMessage) {
    if (!onCreateCodexImageWorkflow) {
      return;
    }
    patchMessageActionState(message.id, {
      imageStatus: 'running',
      imageLabel: '正在画布中创建图片节点并自动生成...',
    });
    try {
      const result = await onCreateCodexImageWorkflow(displayContentForMessage(message), codexImageWorkflowOptions);
      patchMessageActionState(message.id, {
        imageStatus: result.ok ? 'done' : 'error',
        imageLabel: result.message,
        imageResult: result,
      });
    } catch (error) {
      patchMessageActionState(message.id, {
        imageStatus: 'error',
        imageLabel: error instanceof Error ? error.message : '图片生成工作流失败。',
      });
    }
  }

  async function stitchImageWorkflowFromMessage(message: CodexPanelMessage) {
    const imageResult = messageActionState[message.id]?.imageResult;
    if (!onStitchCodexImageWorkflow || !imageResult?.imageAssetIds.length) {
      return;
    }
    patchMessageActionState(message.id, {
      imageStatus: 'stitching',
      imageLabel: '正在拼接详情页长图...',
    });
    try {
      const result = await onStitchCodexImageWorkflow(imageResult.imageAssetIds);
      patchMessageActionState(message.id, {
        imageStatus: result.ok ? 'stitched' : 'done',
        imageLabel: result.message,
      });
    } catch (error) {
      patchMessageActionState(message.id, {
        imageStatus: 'done',
        imageLabel: error instanceof Error ? error.message : '拼接详情页长图失败。',
      });
    }
  }

  async function stitchCanvasImageWorkflow() {
    if (!onStitchCodexImageWorkflow || codexGeneratedImageAssetIds.length < 2) {
      return;
    }
    const imageAssetIds = codexGeneratedImageAssetIds.slice();
    const assetKey = imageAssetIds.join('|');
    setCanvasStitchState({
      status: 'stitching',
      label: '正在拼接详情页长图...',
      assetKey,
    });
    try {
      const result = await onStitchCodexImageWorkflow(imageAssetIds);
      setCanvasStitchState({
        status: result.ok ? 'done' : 'error',
        label: result.message,
        assetKey,
      });
    } catch (error) {
      setCanvasStitchState({
        status: 'error',
        label: error instanceof Error ? error.message : '拼接详情页长图失败。',
        assetKey,
      });
    }
  }

  function renderAssistantMessageActions(message: CodexPanelMessage) {
    const actionState = messageActionState[message.id];
    const displayContent = displayContentForMessage(message);
    const imagePromptCount = onCreateCodexImageWorkflow
      ? extractCodexImagePrompts(displayContent).length
      : 0;
    const imageBusy = actionState?.imageStatus === 'running' || actionState?.imageStatus === 'stitching';
    const imageActionDisabled = imageBusy || !codexImageApiReady;
    const canStitch = Boolean(
      onStitchCodexImageWorkflow &&
      actionState?.imageResult?.imageAssetIds.length &&
      actionState.imageResult.imageAssetIds.length > 1 &&
      actionState.imageStatus !== 'stitched',
    );

    return (
      <footer className="codex-message-actions">
        <button type="button" onClick={() => copyMessageToDraft(message)}>
          复制到输入区
        </button>
        <button
          type="button"
          disabled={!selectedNodes.length}
          onClick={() => appendMessageToSelectedNodes(message)}
        >
          写入选中节点
        </button>
        {imagePromptCount ? (
          <button
            type="button"
            disabled={imageActionDisabled}
            title={codexImageApiReady ? `${codexImageBackendLabel} / ${codexImageModelLabel} / ${codexImageSize} / ${codexImageDimensionsLabel}` : codexImageApiMissingTitle}
            onClick={() => void createImageWorkflowFromMessage(message)}
          >
            {actionState?.imageStatus === 'running' ? <Loader2 className="is-spinning" size={12} /> : <ImageIcon size={12} />}
            创建 {imagePromptCount} 个图片节点
          </button>
        ) : null}
        {canStitch ? (
          <button
            type="button"
            disabled={imageBusy}
            onClick={() => void stitchImageWorkflowFromMessage(message)}
          >
            {actionState?.imageStatus === 'stitching' ? <Loader2 className="is-spinning" size={12} /> : <ImageIcon size={12} />}
            一键拼接详情页
          </button>
        ) : null}
        {actionState?.writeLabel ? <span>{actionState.writeLabel}</span> : null}
        {actionState?.imageLabel ? <small className={`is-${actionState.imageStatus ?? 'idle'}`}>{actionState.imageLabel}</small> : null}
      </footer>
    );
  }

  function quickPrompt(kind: 'change-node' | 'optimize' | 'generate-image') {
    if (kind === 'change-node') {
      setDraft('根据当前选中的画布节点，给出下一步改动方案，并说明应该改哪些节点。');
      return;
    }
    if (kind === 'optimize') {
      setDraft('优化当前选中节点的提示词，保留原始意图，提高可执行性和生成稳定性。');
      return;
    }
    setDraft('基于当前画布上下文拆解图片生成需求，用“第1屏/第2屏/第3屏”的格式输出每张图的完整提示词。不要直接生成图片，我会点击按钮让画布自动创建图片节点并生成。');
  }

  return (
    <div className={`codex-sidecar-panel ${busy ? 'is-busy' : ''}`}>
      <section className={`codex-runtime-shell ${settingsExpanded ? 'is-expanded' : ''} ${busy ? 'is-busy' : ''}`}>
        <div className="codex-runtime-bar">
          <div className={`codex-status-pill is-${codexStatus}`}>
            <TerminalSquare size={14} />
            <span>{statusText(codexStatus)}</span>
          </div>
          <strong>{runtimeSummary}</strong>
          <div className="codex-sidecar-status__actions">
            <button
              type="button"
              className="codex-panel-icon-button"
              title="清空面板记录"
              aria-label="清空面板记录"
              disabled={!messages.length && !codexError && !busy}
              onClick={clearHistory}
            >
              <Trash2 size={14} />
            </button>
            <button
              type="button"
              className="codex-panel-icon-button"
              title={detectingCodex ? '正在检测 Codex' : '重新检测 Codex'}
              aria-label={detectingCodex ? '正在检测 Codex' : '重新检测 Codex'}
              disabled={detectingCodex}
              onClick={() => void recoverCodex(projectId)}
            >
              {detectingCodex ? <Loader2 className="is-spinning" size={14} /> : <RefreshCw size={14} />}
            </button>
            <button
              type="button"
              className="codex-panel-icon-button"
              title={settingsExpanded ? '收起 Codex 设置' : '展开 Codex 设置'}
              onClick={() => setSettingsExpanded((value) => !value)}
            >
              <SlidersHorizontal size={14} />
            </button>
            <button
              type="button"
              className="codex-panel-text-button"
              title="新建 Codex 对话，清空旧上下文"
              aria-label="新建 Codex 对话"
              disabled={busy}
              onClick={() => void startNewCodexConversation()}
            >
              新对话
            </button>
          </div>
        </div>

        {settingsExpanded ? (
          <div className="codex-sidecar-controls">
            <div className="codex-quick-actions">
              <button type="button" onClick={() => quickPrompt('change-node')}><Sparkles size={13} /> 变更选中节点</button>
              <button type="button" onClick={() => quickPrompt('optimize')}><Wand2 size={13} /> 提示词优化</button>
              <button type="button" onClick={() => quickPrompt('generate-image')}><ImageIcon size={13} /> 生成图片</button>
            </div>
            <div className="codex-control-row">
              <span>模型</span>
              <strong>{codexModelLabel(model)}</strong>
            </div>
            <div className="codex-control-row">
              <span>模式</span>
              <strong>{runtimeModeLabel}</strong>
            </div>
            <div className="codex-skill-row codex-skill-row--picker">
              <span><Puzzle size={13} /> 技能</span>
              <CodexSkillPicker
                skills={codexSkills}
                status={codexSkillsStatus}
                error={codexSkillsError}
                disabled={codexAuthMode !== 'default'}
                primarySkillId={primarySkillId}
                supportingSkillIds={supportingSkillIds}
                pinnedSkillIds={pinnedSkillIds}
                recentSkillIds={recentSkillIds}
                importedSkillIds={importedSkillIds}
                includeAllLocalSkills={includeAllLocalSkills}
                lastRefreshedAt={codexSkillsLastRefreshedAt}
                onSetPrimarySkillId={setPrimarySkillId}
                onAddSupportingSkillId={addSupportingSkillId}
                onRemoveSupportingSkillId={removeSupportingSkillId}
                onClearSelection={clearCodexSkillSelection}
                onTogglePinnedSkillId={togglePinnedSkillId}
                onSetIncludeAllLocalSkills={setIncludeAllLocalSkills}
                onRefresh={refreshCodexSkills}
                onCreateSkill={() => {
                  setSkillCreateInitialInput(undefined);
                  setSkillCreateOpen(true);
                }}
              />
              <small>{codexSkillsError || (activeSkillNames.length ? `本轮默认使用：${activeSkillNames.join(' + ')}` : '自动，让 Codex 决定。')}</small>
            </div>
            <div className="codex-skill-row codex-skill-row--legacy">
              <span><Puzzle size={13} /> 技能</span>
              <div className="codex-skill-control">
                <select
                  value={selectedSkillId}
                  aria-label="Codex 技能"
                  disabled={codexAuthMode !== 'default' || codexSkillsStatus === 'loading'}
                  onChange={(event) => setSelectedSkillId(event.target.value)}
                >
                  <option value="">自动</option>
                  {codexSkills.map((skill) => (
                    <option key={skill.id} value={skill.id}>
                      {skill.name} · {skill.sourceLabel}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  title="刷新本地 Codex 技能"
                  disabled={codexSkillsStatus === 'loading'}
                  onClick={() => void refreshCodexSkills()}
                >
                  {codexSkillsStatus === 'loading' ? <Loader2 className="is-spinning" size={13} /> : <RefreshCw size={13} />}
                </button>
              </div>
              {codexSkillsError || (selectedSkillId && !selectedSkill) ? (
                <small>{codexSkillsError || '已选技能不可用。'}</small>
              ) : (
                <small>{selectedSkill ? selectedSkill.description || selectedSkill.sourceLabel : '自动，让 Codex 决定。'}</small>
              )}
            </div>
            <div className="codex-reasoning-row">
              <span><Gauge size={13} /> 推理</span>
              <div>
                {reasoningOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={option.value === reasoningEffort ? 'is-selected' : ''}
                    onClick={() => setReasoningEffort(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="codex-reasoning-row codex-speed-row">
              <span><Zap size={13} /> 速度</span>
              {codexAuthMode === 'default' ? (
                <div>
                  {speedOptions.map((option) => {
                    const disabled = option.value === 'fast' && !fastModeSupported;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        className={option.value === effectiveSpeed ? 'is-selected' : ''}
                        disabled={disabled}
                        title={disabled ? '当前模型不支持 Codex 快速模式' : option.description}
                        onClick={() => {
                          if (!disabled) setSpeed(option.value);
                        }}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <strong title="独立 API Key 模式不接入 Codex 快速模式">标准</strong>
              )}
            </div>
            <div className="codex-control-row">
              <span>CLI</span>
              <strong>{codexInfo?.version || codexInfo?.command || '未检测'}</strong>
            </div>
          </div>
        ) : null}
      </section>

      <section className={`codex-skill-status-strip ${activeSkillNames.length ? 'has-skills' : 'is-auto'}`}>
        <div className="codex-skill-status-strip__label">
          <Puzzle size={13} />
          <span>本轮技能</span>
        </div>
        <CodexSkillPicker
          skills={codexSkills}
          status={codexSkillsStatus}
          error={codexSkillsError}
          disabled={codexAuthMode !== 'default'}
          primarySkillId={primarySkillId}
          supportingSkillIds={supportingSkillIds}
          pinnedSkillIds={pinnedSkillIds}
          recentSkillIds={recentSkillIds}
          importedSkillIds={importedSkillIds}
          includeAllLocalSkills={includeAllLocalSkills}
          lastRefreshedAt={codexSkillsLastRefreshedAt}
          onSetPrimarySkillId={setPrimarySkillId}
          onAddSupportingSkillId={addSupportingSkillId}
          onRemoveSupportingSkillId={removeSupportingSkillId}
          onClearSelection={clearCodexSkillSelection}
          onTogglePinnedSkillId={togglePinnedSkillId}
          onSetIncludeAllLocalSkills={setIncludeAllLocalSkills}
          onRefresh={refreshCodexSkills}
          onCreateSkill={() => {
            setSkillCreateInitialInput(undefined);
            setSkillCreateOpen(true);
          }}
        />
      </section>

      {selectedSummary ? (
        <section className="codex-context-strip">
          <span>{selectedNodes.length} 个选中节点</span>
          <strong>{selectedNodes[0]?.title}</strong>
        </section>
      ) : null}

      {canStitchCanvasImages ? (
        <section className={`codex-canvas-workflow-strip is-${canvasStitchState.status}`}>
          <div className="codex-canvas-workflow-strip__copy">
            <span><ImageIcon size={13} /> 可选操作</span>
            <strong>{codexGeneratedImageAssetIds.length} 张 Codex 图片可拼接</strong>
            {canvasStitchState.label ? <small>{canvasStitchState.label}</small> : null}
          </div>
          <button
            type="button"
            disabled={canvasStitchState.status === 'stitching'}
            onClick={() => void stitchCanvasImageWorkflow()}
          >
            {canvasStitchState.status === 'stitching' ? <Loader2 className="is-spinning" size={13} /> : <ImageIcon size={13} />}
            一键拼接详情页
          </button>
        </section>
      ) : null}

      {!busy ? (
        <section className="codex-trace-mode-strip" aria-label="Codex 显示模式">
        <span>显示</span>
        <div role="tablist" aria-label="Codex 显示模式">
          {traceModeOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={traceMode === option.value}
              className={traceMode === option.value ? 'is-selected' : ''}
              title={option.title}
              onClick={() => setTraceMode(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        </section>
      ) : null}

      {busy || showTracePanel ? (
        <section className={`codex-activity ${busy ? 'is-running codex-activity--trace-card' : ''} ${showTraceDetails ? 'is-expanded' : ''} is-${traceMode}`}>
          <button
            type="button"
            className="codex-activity__summary"
            onClick={busy ? toggleRunUsageDetails : () => setActivityExpanded((value) => !value)}
          >
            {busy ? (
              <span className="codex-activity__pulse" aria-hidden="true">
                <span className="codex-activity__beacon" />
              </span>
            ) : null}
            <span className="codex-activity__copy">
              <strong className="codex-activity__title">
                <span>
                  {busy
                    ? `已处理 ${formatCodexElapsed(elapsedSeconds)} · 思考 ${activitySummary.thinkingCount} 次 · 调用 ${activitySummary.toolCount} 个工具${generatedImageCount ? ` · 生成 ${generatedImageCount} 张图` : ''}`
                    : `最近活动：${activitySummary.latestLabel}`}
                </span>
                {busy ? <em>{currentTraceModeLabel}</em> : null}
                {!busy && traceMode === 'debug' ? <em>DEBUG</em> : null}
              </strong>
              <small>
                {busy
                  ? (activityStale
                    ? `超过 ${secondsSinceActivity}s 无新事件，可能卡住`
                    : activitySummary.toolSummary || activitySummary.latestText)
                  : activitySummary.toolSummary || activitySummary.latestText}
                {activitySummary.total ? ` · ${activitySummary.total} 步` : ''}
              </small>
            </span>
            {showTraceDetails ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>
          {showTraceDetails ? (
            <div ref={activityDetailsRef} className="codex-activity__details">
              {busy ? (
                <div className="codex-activity__mode-row" aria-label="Codex 运行模式">
                  <span>查看</span>
                  <div role="tablist" aria-label="Codex 运行模式">
                    {traceModeOptions.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        role="tab"
                        aria-selected={traceMode === option.value}
                        className={traceMode === option.value ? 'is-selected' : ''}
                        title={option.title}
                        onClick={() => setTraceMode(option.value)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              {activityCopyText ? (
                <div className="codex-activity__copy-all">
                  {renderCopyButton('activity:all', activityCopyText, '复制处理文本')}
                </div>
              ) : null}
              {activitySummary.recent.map((item) => (
                <div key={item.id} className={`codex-activity__item is-${item.kind}`}>
                  <span>{formatActivityTime(item.createdAt) || item.label}</span>
                  <strong title={item.rawText}>
                    <b>{item.label}</b>
                    {activitySourceLabel(item.source)} · {item.text}
                  </strong>
                  {renderCopyButton(`activity:${item.id}`, item.rawText || item.text, '复制这条处理记录')}
                </div>
              ))}
              {traceMode === 'debug' && debugContextMessages.length ? (
                <div className="codex-debug-context">
                  <header>
                    <Puzzle size={13} />
                    <span>隐藏上下文 / 完整请求</span>
                  </header>
                  {debugContextMessages.map((message) => (
                    <details key={`debug-${message.id}`}>
                      <summary>
                        <span>{renderMessageLabel(message)} · {activitySourceLabel(message.source)}</span>
                        <small>{formatActivityTime(message.createdAt)}</small>
                      </summary>
                      <pre>{rawContentForMessage(message) || '无可显示内容'}</pre>
                    </details>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      <div ref={scrollRef} className={`codex-message-list ${busy ? 'is-busy' : ''}`} role="log" aria-live="polite">
        {mainMessages.length ? mainMessages.map((message) => {
          const displayContent = displayContentForMessage(message);
          const actionState = messageActionState[message.id];
          const imageArtifactContent = message.imageAssetId
            ? '图片已自动加入画布。'
            : message.status === 'error'
              ? displayContent || '图片已生成，但自动加入画布失败。'
              : '图片结果已生成，正在加入画布。';
          const copyableContent = message.kind === 'image'
            ? imageArtifactContent
            : displayContent || (message.status === 'streaming' ? 'Codex 正在生成...' : '内部画布上下文已隐藏。');
          const bodyContent = displayContent || (message.status === 'streaming' ? 'Codex 正在生成...' : '内部画布上下文已隐藏。');
          return (
            <article
              key={message.id}
              className={[
                'codex-message',
                `codex-message--${message.role}`,
                `codex-message--${message.kind}`,
                message.status === 'streaming' ? 'is-streaming' : '',
              ].filter(Boolean).join(' ')}
            >
              <header>
                <span>{renderMessageLabel(message)}</span>
                {message.role === 'user' && message.skillNames?.length ? (
                  <em className="codex-message-skill-badge">
                    技能：{message.skillNames[0]}{message.skillNames.length > 1 ? ` +${message.skillNames.length - 1}` : ''}
                  </em>
                ) : null}
                <div className="codex-message-header-actions">
                  {renderCopyButton(`message:${message.id}`, copyableContent, '复制这段文字', message.id)}
                  {message.status === 'streaming' ? <Loader2 className="is-spinning" size={12} /> : null}
                </div>
              </header>
              {message.kind === 'image' ? (
                <div className="codex-canvas-artifact-note">
                  <ImageIcon size={14} />
                  <span>{imageArtifactContent}</span>
                </div>
              ) : (
                <>
                  <CodexMessageBody content={bodyContent} />
                  {message.role === 'assistant' && message.kind === 'message' && displayContent.trim()
                    ? renderAssistantMessageActions(message)
                    : null}
                  {actionState?.copyLabel ? <small className="codex-copy-status">{actionState.copyLabel}</small> : null}
                </>
              )}
            </article>
          );
        }) : (
          <div className="codex-empty-state">
            <TerminalSquare size={24} />
            <span>{busy ? '等待 Codex 最终回复' : '等待 Codex 输入'}</span>
          </div>
        )}
      </div>

      {localizedCodexError ? <p className="codex-error-line">{localizedCodexError}</p> : null}

      <footer
        className="codex-composer"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
        onDragOver={(event) => {
          if (codexAuthMode === 'default') {
            event.preventDefault();
          }
        }}
        onDrop={(event) => void handleComposerDrop(event)}
      >
        {skillImportState ? (
          <CodexSkillImportReview
            files={skillImportState.files}
            preview={skillImportState.preview}
            status={skillImportState.status}
            error={skillImportState.error}
            onInstall={() => void installDroppedSkill()}
            onClose={() => setSkillImportState(undefined)}
          />
        ) : null}
        {activeSkillNames.length ? (
          <div className="codex-skill-pill-bar">
            <span>本轮使用</span>
            {primarySkill ? (
              <button type="button" title={primarySkill.description || primarySkill.sourceLabel} onClick={() => setPrimarySkillId('')}>
                主：{primarySkill.name}
                <X size={11} />
              </button>
            ) : null}
            {supportingSkills.map((skill) => (
              <button key={skill.id} type="button" title={skill.description || skill.sourceLabel} onClick={() => removeSupportingSkillId(skill.id)}>
                辅：{skill.name}
                <X size={11} />
              </button>
            ))}
          </div>
        ) : null}
        {uniqueSelectedNodeContextImages.length ? (
          <div className="codex-attachment-strip">
            {uniqueSelectedNodeContextImages.slice(0, 3).map((image) => (
              <span key={image.id} className="codex-attachment-chip" title={image.name}>
                <img src={image.previewDataUrl || image.dataUrl} alt="" />
                <span className="codex-attachment-name">{image.name}</span>
              </span>
            ))}
          </div>
        ) : null}
        <div className={`codex-composer-image-rail is-${codexImageBackend === 'codex-native' ? 'native' : 'api'}`} aria-label="Codex 图片生成设置">
          <div className="codex-composer-image-rail__mode" role="tablist" aria-label="图片后端">
            <button
              type="button"
              role="tab"
              aria-selected={codexImageBackend === 'codex-native'}
              className={codexImageBackend === 'codex-native' ? 'is-selected' : ''}
              title="Codex 原生图片结果，1K 输出"
              onClick={() => updateCodexImageBackend('codex-native')}
            >
              <Sparkles size={13} />
              <span>Codex</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={codexImageBackend === 'openai-image-api'}
              className={codexImageBackend === 'openai-image-api' ? 'is-selected' : ''}
              title="使用 OpenAI Image API 输出 2K / 4K 图片"
              onClick={() => updateCodexImageBackend('openai-image-api')}
            >
              <ImageIcon size={13} />
              <span>GPT Image 2</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={codexImageBackend === 'image-provider-api'}
              aria-disabled={!hasImageProviderModelOptions}
              className={codexImageBackend === 'image-provider-api' ? 'is-selected' : ''}
              disabled={!hasImageProviderModelOptions}
              title={hasImageProviderModelOptions ? '使用已配置的图片供应商模型' : codexProviderImageMissingTitle}
              onClick={() => updateCodexImageBackend('image-provider-api')}
            >
              <SlidersHorizontal size={13} />
              <span>模型</span>
            </button>
          </div>

          <CodexAspectRatioSelect
            value={codexImageAspectRatio}
            options={codexImageVisibleAspectRatios}
            onChange={updateCodexImageAspectRatio}
          />

          <div className="codex-composer-size-segment" role="tablist" aria-label="Codex 图片尺寸">
            {codexImageSizeOptions.map((size) => (
              <button
                key={size}
                type="button"
                role="tab"
                aria-selected={codexImageSize === size}
                className={codexImageSize === size ? 'is-selected' : ''}
                onClick={() => updateCodexImageSize(size)}
              >
                {size}
              </button>
            ))}
          </div>

          {codexImageBackend === 'openai-image-api' ? (
            <>
              <label className="codex-composer-select-shell codex-composer-select-shell--resolution" title={codexImageDimensionsLabel}>
                <span>像素</span>
                <strong>{codexImageDimensionsLabel.replace(/\s+x\s+/i, 'x')}</strong>
                <ChevronDown size={13} />
                <select
                  value={codexImageTargetDimensions ? `${codexImageTargetDimensions.width}x${codexImageTargetDimensions.height}` : ''}
                  aria-label="GPT Image 2 目标分辨率"
                  onChange={(event) => updateCodexImageTargetDimensions(event.target.value)}
                >
                  {isFixedImageAspectRatio(codexImageAspectRatio) ? (
                    gptImageApiResolutionPresets(codexImageAspectRatio, codexImageSize).map((preset) => (
                      <option key={preset.size} value={preset.size}>{preset.label}</option>
                    ))
                  ) : (
                    <option value="">自动</option>
                  )}
                </select>
              </label>
              <label className={`codex-composer-select-shell codex-composer-select-shell--provider ${codexImageApiReady ? '' : 'is-missing'}`.trim()} title={codexImageApiReady ? selectedOpenAIImageProvider?.label : 'OpenAI 图片供应商未配置'}>
                <span>API</span>
                <strong>{selectedOpenAIImageProvider?.label ?? '未设置'}</strong>
                <ChevronDown size={13} />
                <select
                  value={selectedOpenAIImageProvider?.id ?? ''}
                  aria-label="OpenAI 图片供应商"
                  onChange={(event) => setCodexImageSettings({ openAIImageProviderId: event.target.value })}
                >
                  {openAIImageProviders.map((provider) => (
                    <option key={provider.id} value={provider.id}>{provider.label}</option>
                  ))}
                </select>
              </label>
            </>
          ) : codexImageBackend === 'image-provider-api' ? (
            <label
              className={`codex-composer-select-shell codex-composer-select-shell--provider ${codexImageApiReady ? '' : 'is-missing'}`.trim()}
              title={codexImageApiReady ? selectedImageProviderModelOption?.detailLabel : codexImageApiMissingTitle}
            >
              <span>模型</span>
              <strong>{selectedImageProviderModelOption?.shortLabel ?? '未设置'}</strong>
              <ChevronDown size={13} />
              <select
                value={selectedImageProviderModelOption?.key ?? ''}
                aria-label="图片供应商模型"
                disabled={!hasImageProviderModelOptions}
                onChange={(event) => updateCodexImageProviderModel(event.target.value)}
              >
                {hasImageProviderModelOptions ? imageProviderModelOptions.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.shortLabel} / {option.providerLabel}
                  </option>
                )) : (
                  <option value="">暂无可用图片模型</option>
                )}
              </select>
            </label>
          ) : (
            <span className="codex-composer-image-rail__summary" title={codexImageModelLabel}>
              <Sparkles size={13} />
              {codexImageDimensionsLabel.replace(/\s+x\s+/i, 'x')}
            </span>
          )}
        </div>
        <textarea
          ref={composerRef}
          value={draft}
          rows={4}
          placeholder={busy ? 'Codex 正在执行中，可以先输入下一条任务...' : '向本机 Codex 发送任务...'}
          onChange={(event) => updateDraftWithSlash(event.target.value, event.target.selectionStart ?? event.target.value.length)}
          onClick={(event) => updateDraftWithSlash(event.currentTarget.value, event.currentTarget.selectionStart ?? event.currentTarget.value.length)}
          onKeyUp={(event) => {
            if (event.key === 'Enter' || event.key === 'Escape') {
              return;
            }
            updateDraftWithSlash(event.currentTarget.value, event.currentTarget.selectionStart ?? event.currentTarget.value.length);
          }}
          onKeyDown={handleComposerKeyDown}
          onPointerDown={(event) => event.stopPropagation()}
        />
        <CodexSlashMenu
          open={slashState.open}
          query={slashState.query}
          mode={slashState.mode}
          skills={codexSkills}
          onPick={pickSlashSkill}
          onClose={() => setSlashState({ open: false, query: '', mode: 'primary', from: 0, to: 0 })}
        />
        <div className="codex-composer-actions">
          <span className="codex-attach-hint"><Paperclip size={14} /> 可读取选中节点上下文</span>
          <div className={`codex-knowledge-rail ${knowledgeEnabled ? 'is-enabled' : 'is-disabled'}`}>
            <GlassButton
              className="compact-button codex-knowledge-toggle"
              active={knowledgeEnabled}
              title={knowledgeEnabled ? '已启用项目知识库检索' : '已关闭项目知识库检索'}
              aria-pressed={knowledgeEnabled}
              onClick={() => setKnowledgeEnabled((value) => !value)}
            >
              <BookOpen size={14} />
              <span>知识</span>
              {knowledgeEnabled && lastKnowledgeSources.length ? <strong>{lastKnowledgeSources.length}</strong> : null}
            </GlassButton>
            <div className="codex-knowledge-limit" role="radiogroup" aria-label="知识库检索条数" title="每轮最多检索的知识条数">
              {codexPanelKnowledgeLimits.map((limit) => (
                <button
                  key={limit}
                  type="button"
                  className={knowledgeLimit === limit ? 'is-selected' : ''}
                  disabled={!knowledgeEnabled}
                  aria-checked={knowledgeLimit === limit}
                  role="radio"
                  onClick={() => setKnowledgeLimit(limit)}
                >
                  {limit}
                </button>
              ))}
            </div>
          </div>
          <GlassButton
            className="compact-button"
            title="清空面板记录"
            disabled={!messages.length && !codexError && !busy}
            onClick={clearHistory}
          >
            <Trash2 size={15} />
          </GlassButton>
          <GlassButton
            className={`compact-button codex-stop-button ${busy ? 'is-active' : ''}`}
            title="停止当前 Codex 回合"
            disabled={!busy}
            onClick={() => void interruptCodexTurn(projectId)}
          >
            <Square size={15} />
          </GlassButton>
          <GlassButton
            className="compact-button codex-send-button"
            variant="primary"
            disabled={!canSend}
            onClick={() => void submitDraft()}
          >
            {busy ? <Loader2 className="is-spinning" size={15} /> : <Send size={15} />}
            <span>发送</span>
          </GlassButton>
        </div>
      </footer>
      <CodexSkillCreateDialog
        open={skillCreateOpen}
        initialInput={skillCreateInitialInput}
        onClose={() => setSkillCreateOpen(false)}
        onPreview={previewCodexSkillCreate}
        onCreate={(input) => createCodexSkill(input, true)}
      />
    </div>
  );
});
