import {
  ChevronDown,
  ChevronRight,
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
import type { DragEvent, KeyboardEvent, ReactNode } from 'react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { AssistantImageAttachment } from '../assistant/assistantTypes';
import {
  extractCodexImagePrompts,
  type CodexImageStitchResult,
  type CodexImageWorkflowResult,
} from '../canvas/codexImageWorkflow';
import { codexModelLabel, codexModelSupportsFastMode } from '../codex/codexModels';
import {
  CODEX_SKILL_DROP_EVENT,
  collectCodexSkillImportFiles,
  dispatchCodexSkillDrop,
  type CodexSkillDropDetail,
} from '../codex/codexSkillDrop';
import {
  useAgentEngineStore,
  type CodexConnectionStatus,
  type CodexPanelMessage,
} from '../store/agentEngineStore';
import type {
  CodexImageReferenceInput,
  CodexSkillImportFile,
  CodexSkillImportInput,
  CodexSkillImportPreview,
  CodexSkillInfo,
} from '../services/codexSidecar';
import { CodexSkillImportReview } from './codex/CodexSkillImportReview';
import { CodexSkillPicker } from './codex/CodexSkillPicker';
import { CodexSlashMenu } from './codex/CodexSlashMenu';
import type { CanvasCodexReasoningEffort, CanvasCodexSpeed, CanvasNodeData } from '../types';
import { GlassButton } from './ui/GlassButton';

interface CodexSidecarPanelProps {
  projectId: string;
  selectedNodes: CanvasNodeData[];
  selectedNodeContextText?: string;
  selectedNodeContextImages?: AssistantImageAttachment[];
  codexGeneratedImageAssetIds?: string[];
  onAppendPromptToSelectedNodes: (instruction: string) => number | void;
  onCreateCodexImageWorkflow?: (content: string) => Promise<CodexImageWorkflowResult>;
  onStitchCodexImageWorkflow?: (imageAssetIds: string[]) => Promise<CodexImageStitchResult>;
  onAssistantBusyChange?: (busy: boolean) => void;
}

const EMPTY_MESSAGES: CodexPanelMessage[] = [];
const EMPTY_ASSET_IDS: string[] = [];
const CODEX_REFERENCE_IMAGE_LIMIT = 6;
type CodexTraceMode = 'brief' | 'process' | 'debug';

const CODEX_TRACE_MODE_STORAGE_KEY = 'ai-canvas-codex-trace-mode-v1';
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
  { value: 'fast', label: '快速', description: '1.5x speed, increased usage' },
];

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
  | { type: 'list'; ordered: boolean; items: string[] }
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
    return 'Sidecar 未连接';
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

function buildCodexPrompt({
  draft,
  selectedNodes,
  selectedNodeContextText,
  selectedNodeContextImages = [],
}: {
  draft: string;
  selectedNodes: CanvasNodeData[];
  selectedNodeContextText?: string;
  selectedNodeContextImages?: AssistantImageAttachment[];
}) {
  const parts = [
    draft.trim(),
    selectedNodes.length ? `\n\n[Selected canvas nodes]\n${selectedNodeSummary(selectedNodes)}` : '',
    selectedNodeContextText?.trim()
      ? `\n\n[Canvas upstream context]\n${selectedNodeContextText.trim().slice(0, 12000)}`
      : '',
    selectedNodeContextImages.length
      ? `\n\n[Selected image context]\n这些图片已作为参考图传入 Codex。回答前请先识别图片中的产品、主体、包装文字、颜色、材质、形状和可见细节。\n${selectedNodeContextImages.map((image, index) => `${index + 1}. ${image.name} (${image.mimeType}) - attached`).join('\n')}`
      : '',
  ];
  return parts.filter(Boolean).join('');
}

function codexReferenceImagesFromContext(images: AssistantImageAttachment[]): CodexImageReferenceInput[] {
  return images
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
    return 'Canvas Workflow';
  }
  if (message.kind === 'thinking') {
    return 'Thinking';
  }
  if (message.kind === 'tool') {
    return 'Tool';
  }
  if (message.kind === 'error') {
    return 'Error';
  }
  if (message.role === 'user') {
    return 'You';
  }
  if (message.role === 'system') {
    return 'System';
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

  const contextMarker = clean.match(/\n{2,}\[(?:Selected canvas nodes|Canvas upstream context|Selected image context|Reference image files)\]/i);
  if (contextMarker && typeof contextMarker.index === 'number') {
    clean = clean.slice(0, contextMarker.index).trim();
  }

  if (/^\[(?:Selected canvas nodes|Canvas upstream context|Selected image context|Reference image files)\]/i.test(clean)) {
    return '';
  }
  return clean;
}

function displayContentForMessage(message: CodexPanelMessage) {
  return stripCanvasContextBlocks(message.content);
}

function rawContentForMessage(message: CodexPanelMessage) {
  return (message.rawContent || message.content).trim();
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
  let list: { ordered: boolean; items: string[] } | undefined;
  let codeLines: string[] | undefined;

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
    blocks.push({ type: 'list', ordered: list.ordered, items: [...list.items] });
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
    const ordered = line.match(/^\d+[.)、]\s+(.+)$/);
    if (unordered || ordered) {
      flushParagraph();
      const nextOrdered = Boolean(ordered);
      if (!list || list.ordered !== nextOrdered) {
        flushList();
        list = { ordered: nextOrdered, items: [] };
      }
      list.items.push((ordered?.[1] || unordered?.[1] || '').trim());
      return;
    }

    flushList();
    if (isFormattedHeading(line)) {
      flushParagraph();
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
            <ListTag key={`${block.type}-${index}`}>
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
    .map((line) => line.trim())
    .filter(Boolean);
  return (lines[0] || 'Codex activity')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 120);
}

function activityLabel(message: CodexPanelMessage) {
  if (message.content.trim() === 'Codex request context') {
    return 'Request';
  }
  if (message.kind === 'thinking') {
    return 'Thinking';
  }
  return cleanActivityText(message.content).split(/\s+/).slice(0, 4).join(' ') || 'Tool';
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
  return skill?.name || 'Skill';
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

function summarizeCodexActivity(messages: CodexPanelMessage[]): CodexActivitySummary {
  const recent = messages.slice(-8).map((message) => ({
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
  const codexInfo = useAgentEngineStore((state) => state.codexInfo);
  const codexAuthMode = useAgentEngineStore((state) => state.codexAuthMode);
  const model = useAgentEngineStore((state) => state.model);
  const independentBaseUrl = useAgentEngineStore((state) => state.independentBaseUrl);
  const independentApiKey = useAgentEngineStore((state) => state.independentApiKey);
  const independentQuotaLabel = useAgentEngineStore((state) => state.independentQuotaLabel);
  const reasoningEffort = useAgentEngineStore((state) => state.reasoningEffort);
  const speed = useAgentEngineStore((state) => state.speed);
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
  const setPrimarySkillId = useAgentEngineStore((state) => state.setPrimarySkillId);
  const addSupportingSkillId = useAgentEngineStore((state) => state.addSupportingSkillId);
  const removeSupportingSkillId = useAgentEngineStore((state) => state.removeSupportingSkillId);
  const clearCodexSkillSelection = useAgentEngineStore((state) => state.clearCodexSkillSelection);
  const togglePinnedSkillId = useAgentEngineStore((state) => state.togglePinnedSkillId);
  const setIncludeAllLocalSkills = useAgentEngineStore((state) => state.setIncludeAllLocalSkills);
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
  const [draft, setDraft] = useState('');
  const [traceMode, setTraceMode] = useState<CodexTraceMode>(() => readInitialTraceMode());
  const [activityExpanded, setActivityExpanded] = useState(false);
  const [settingsExpanded, setSettingsExpanded] = useState(false);
  const [messageActionState, setMessageActionState] = useState<Record<string, CodexMessageActionState>>({});
  const [canvasStitchState, setCanvasStitchState] = useState<CodexCanvasStitchState>({ status: 'idle' });
  const [skillImportState, setSkillImportState] = useState<CodexSkillImportState | undefined>();
  const [slashState, setSlashState] = useState<CodexSlashState>({ open: false, query: '', mode: 'primary', from: 0, to: 0 });
  const [now, setNow] = useState(() => Date.now());
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const activityDetailsRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const messages = messagesByProject[projectId] ?? EMPTY_MESSAGES;
  const visibleMessages = useMemo(() => messages.filter((message) => !shouldHideCodexMessage(message)), [messages]);
  const traceMessages = useMemo(
    () => {
      if (traceMode === 'brief') {
        return [];
      }
      return messages.filter((message) => (
        isCodexActivityMessage(message) &&
        (traceMode === 'debug' || !shouldHideCodexMessage(message))
      ));
    },
    [messages, traceMode],
  );
  const debugContextMessages = useMemo(
    () => messages.filter((message) => (
      Boolean(message.rawContent?.trim()) ||
      message.content.trim() === 'Codex request context' ||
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
  const activitySummary = useMemo(() => summarizeCodexActivity(activityMessages), [activityMessages]);
  const latestActivityMessage = activityMessages[activityMessages.length - 1];
  const activityScrollKey = [
    activityMessages.length,
    latestActivityMessage?.id,
    latestActivityMessage?.content.length,
    debugContextMessages.length,
  ].filter((value) => value !== undefined).join(':');
  const busy = Boolean(busyProjectIds[projectId]);
  const selectedSummary = useMemo(() => selectedNodeSummary(selectedNodes), [selectedNodes]);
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
  const lastCodexEventAt = useMemo(() => {
    const timestamps = messages
      .map((message) => Date.parse(message.createdAt))
      .filter((value) => Number.isFinite(value));
    return timestamps.length ? Math.max(...timestamps) : Date.now();
  }, [messages]);
  const secondsSinceActivity = Math.max(0, Math.floor((now - lastCodexEventAt) / 1000));
  const activityStale = busy && secondsSinceActivity >= 60;
  const showTracePanel = traceMode !== 'brief' && (busy || activityMessages.length > 0 || traceMode === 'debug');
  const showTraceDetails = traceMode !== 'brief' && (activityExpanded || busy || traceMode === 'debug');
  const runtimeModeLabel = codexAuthMode === 'independent' ? independentQuotaLabel || '独立 API' : '本机 Codex';
  const runtimeSummary = [
    codexModelLabel(model),
    runtimeModeLabel,
    codexAuthMode === 'default' && activeSkillNames.length ? selectedSkillLabel : undefined,
    `${selectedReasoning.label}推理`,
    codexAuthMode === 'default' ? `${effectiveSpeed === 'fast' && fastModeSupported ? '快速' : '标准'}速度` : undefined,
    codexStatus === 'ready' && codexInfo?.version ? 'CLI ready' : statusText(codexStatus),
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
    if (!busy) {
      setActivityExpanded(false);
      return undefined;
    }
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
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
              error: error instanceof Error ? error.message : 'Skill 导入预览失败',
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
            error: error instanceof Error ? error.message : 'Skill 导入预览失败',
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

  async function submitDraft() {
    if (!canSend) {
      return;
    }
    const visibleDraft = draft.trim();
    const prompt = buildCodexPrompt({
      draft,
      selectedNodes,
      selectedNodeContextText,
      selectedNodeContextImages,
    });
    const referenceImages = codexReferenceImagesFromContext(selectedNodeContextImages);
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
        error: error instanceof Error ? error.message : 'Skill 安装失败',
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

  function patchMessageActionState(messageId: string, patch: CodexMessageActionState) {
    setMessageActionState((current) => ({
      ...current,
      [messageId]: {
        ...current[messageId],
        ...patch,
      },
    }));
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
      const result = await onCreateCodexImageWorkflow(displayContentForMessage(message));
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
            disabled={imageBusy}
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
              <span><Puzzle size={13} /> Skills</span>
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
              />
              <small>{codexSkillsError || (activeSkillNames.length ? `本轮默认使用：${activeSkillNames.join(' + ')}` : 'Auto lets Codex decide.')}</small>
            </div>
            <div className="codex-skill-row codex-skill-row--legacy">
              <span><Puzzle size={13} /> Skill</span>
              <div className="codex-skill-control">
                <select
                  value={selectedSkillId}
                  aria-label="Codex Skill"
                  disabled={codexAuthMode !== 'default' || codexSkillsStatus === 'loading'}
                  onChange={(event) => setSelectedSkillId(event.target.value)}
                >
                  <option value="">Auto</option>
                  {codexSkills.map((skill) => (
                    <option key={skill.id} value={skill.id}>
                      {skill.name} · {skill.sourceLabel}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  title="Refresh local Codex skills"
                  disabled={codexSkillsStatus === 'loading'}
                  onClick={() => void refreshCodexSkills()}
                >
                  {codexSkillsStatus === 'loading' ? <Loader2 className="is-spinning" size={13} /> : <RefreshCw size={13} />}
                </button>
              </div>
              {codexSkillsError || (selectedSkillId && !selectedSkill) ? (
                <small>{codexSkillsError || 'Selected skill is unavailable.'}</small>
              ) : (
                <small>{selectedSkill ? selectedSkill.description || selectedSkill.sourceLabel : 'Auto lets Codex decide.'}</small>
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

      {showTracePanel ? (
        <section className={`codex-activity ${busy ? 'is-running' : ''} ${showTraceDetails ? 'is-expanded' : ''} is-${traceMode}`}>
          <button
            type="button"
            className="codex-activity__summary"
            onClick={() => setActivityExpanded((value) => !value)}
          >
            <span className="codex-activity__pulse" aria-hidden="true">
              <span className="codex-activity__beacon" />
            </span>
            <span className="codex-activity__copy">
              <strong className="codex-activity__title">
                <span>{busy ? `正在执行：${activitySummary.latestLabel}` : `最近活动：${activitySummary.latestLabel}`}</span>
                {busy ? <em>RUNNING</em> : null}
                {traceMode === 'debug' ? <em>DEBUG</em> : null}
              </strong>
              <small>
                {activityStale
                  ? `超过 ${secondsSinceActivity}s 无新事件，可能卡住`
                  : activitySummary.toolSummary || activitySummary.latestText}
                {activitySummary.total ? ` · ${activitySummary.total} 步` : ''}
              </small>
            </span>
            {showTraceDetails ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>
          {showTraceDetails ? (
            <div ref={activityDetailsRef} className="codex-activity__details">
              {activitySummary.recent.map((item) => (
                <div key={item.id} className={`codex-activity__item is-${item.kind}`}>
                  <span>{formatActivityTime(item.createdAt) || item.label}</span>
                  <strong title={item.rawText}>
                    <b>{item.label}</b>
                    {activitySourceLabel(item.source)} · {item.text}
                  </strong>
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
                {message.status === 'streaming' ? <Loader2 className="is-spinning" size={12} /> : null}
              </header>
              {message.kind === 'image' ? (
                <div className="codex-canvas-artifact-note">
                  <ImageIcon size={14} />
                  <span>图片结果不会在聊天区展示。请使用上方“创建图片节点”流程，让画布自动生成并承接图片结果。</span>
                </div>
              ) : (
                <>
                  <CodexMessageBody content={bodyContent} />
                  {message.role === 'assistant' && message.kind === 'message' && displayContent.trim()
                    ? renderAssistantMessageActions(message)
                    : null}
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

      {codexError ? <p className="codex-error-line">{codexError}</p> : null}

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
        {selectedNodeContextImages.length ? (
          <div className="codex-attachment-strip">
            {selectedNodeContextImages.slice(0, 3).map((image) => (
              <span key={image.id}>
                <img src={image.previewDataUrl || image.dataUrl} alt="" />
                {image.name}
              </span>
            ))}
          </div>
        ) : null}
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
    </div>
  );
});
