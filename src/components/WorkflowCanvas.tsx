import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  Bot,
  Clipboard,
  Download,
  Eye,
  EyeOff,
  FileAudio,
  FileVideo,
  Image as ImageIcon,
  KeyRound,
  Layers3,
  Link2,
  Loader2,
  Maximize2,
  MessageSquare,
  Minus,
  Plus,
  Send,
  Settings2,
  Images,
  Map as MapIcon,
  PanelRight,
  Play,
  Save,
  Square,
  TerminalSquare,
  Trash2,
  Type,
  Upload,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { CSSProperties, ChangeEvent, MouseEvent, PointerEvent, ReactNode, WheelEvent } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { canConnectPorts, getPortDefinition, PORTS } from '../canvas/nodeRegistry';
import { runCanvasNode } from '../canvas/execution/canvasRunner';
import { testImageProvider } from '../services/imageGeneration';
import { callLLM } from '../services/llm';
import type { LLMMessage, ProviderType } from '../services/llm';
import { usePointerGlow } from '../hooks/usePointerGlow';
import { providerTypeLabel, PROVIDER_META, useApiStore } from '../store/apiStore';
import { createWorkflowId, useWorkflowStore } from '../store/workflowStore';
import { useToastStore } from '../store/toastStore';
import type {
  CanvasEdgeData,
  CanvasEdgeHandle,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPoint,
  CanvasViewport,
  ImageProviderConfig,
} from '../types';
import {
  createAssetId,
  deleteImageAssets,
  fileToDataUrl,
  getImageAsset,
  saveImageAsset,
  type ImageAssetRecord,
} from '../utils/imageAssets';
import { GlassButton } from './ui/GlassButton';
import { GlassPanel } from './ui/GlassPanel';

const MIN_ZOOM = 0.45;
const MAX_ZOOM = 1.8;
const MINIMAP_MIN_WIDTH = 3200;
const MINIMAP_MIN_HEIGHT = 2200;
const MINIMAP_PADDING = 420;
const SNAP_THRESHOLD_SCREEN = 8;
const SOURCE_HANDLE_OFFSET = 32;
const TARGET_INPUT_OFFSET = 2;
const DEFAULT_TEST_PROMPT = '你好，请用一句话回复连接成功。';
const IMAGE_MODEL_PATTERN = /(image|imagen|dall-e|midjourney|seedream|gimage|flux)/i;

const typeMeta: Record<CanvasNodeType, { label: string; icon: ReactNode }> = {
  prompt: { label: 'Prompt 节点', icon: <MessageSquare size={18} /> },
  'model-call': { label: '模型调用节点', icon: <Send size={18} /> },
  result: { label: '结果节点', icon: <ImageIcon size={18} /> },
  'text-organize': { label: '文本整理节点', icon: <Type size={18} /> },
  'media-prompt': { label: '图片/视频提示词节点', icon: <FileVideo size={18} /> },
  api: { label: 'API 设置', icon: <Settings2 size={18} /> },
  text: { label: '文本', icon: <Type size={18} /> },
  image: { label: '图片', icon: <ImageIcon size={18} /> },
  video: { label: '视频', icon: <FileVideo size={18} /> },
  audio: { label: '音频', icon: <FileAudio size={18} /> },
  agent: { label: 'Agent', icon: <Bot size={18} /> },
  generator: { label: '图片生成', icon: <ImageIcon size={18} /> },
};

const aspectRatios = ['1:1', '2:3', '3:2', '4:5', '5:4', '9:16', '16:9'] as const;
const providerTypes = Object.keys(PROVIDER_META) as ProviderType[];

const imageModelLabels: Record<string, string> = {
  'gemini-2.5-flash-image': 'Nano Banana / Gemini 2.5 Flash Image',
  'gemini-3-pro-image-preview': 'Nano Banana Pro / Gemini 3 Pro Image Preview',
};

function fullImageModelLabel(model: string) {
  return imageModelLabels[model] ?? model;
}

function shortImageModelLabel(model: string) {
  return fullImageModelLabel(model).split('/')[0].trim();
}

function estimateImageCredits(config: NonNullable<CanvasNodeData['generationConfig']>) {
  return Math.max(1, Number(config.count) || 1);
}

function aspectRatioIconMeta(ratio: string) {
  const [width = 1, height = 1] = ratio.split(':').map((part) => Number(part) || 1);
  if (width === height) {
    return { className: 'ratio-icon ratio-icon--square', label: '方形比例' };
  }
  if (width > height) {
    return { className: 'ratio-icon ratio-icon--landscape', label: '横向比例' };
  }
  return { className: 'ratio-icon ratio-icon--portrait', label: '竖向比例' };
}

function generationDisabledReason(
  node: CanvasNodeData,
  provider: ImageProviderConfig | undefined,
  config: CanvasNodeData['generationConfig'],
  inputSummary?: { images: number; texts: number },
) {
  if (isNodeRunning(node.status)) {
    return '正在生成图片';
  }
  if (!config || config.mode !== 'image') {
    return '当前只支持图片生成模式';
  }
  if (!provider?.baseUrl.trim()) {
    return '请先在 API 节点填写图片 API Base URL';
  }
  if (!provider?.apiKey.trim()) {
    return '请先在 API 节点填写图片 API Key';
  }
  if (!provider?.model.trim() && !config.model.trim()) {
    return '请先选择图片生成模型';
  }
  if (!node.prompt?.trim() && !inputSummary?.texts && !inputSummary?.images) {
    return '请先填写生成描述，或连接文本/图片节点提供提示词';
  }
  return '生成图片';
}

function isNodeRunning(status: CanvasNodeData['status']) {
  return status === 'running' || status === 'generating';
}

function isNodeError(status: CanvasNodeData['status']) {
  return status === 'error' || status === 'failed';
}

function isResultNode(node: CanvasNodeData) {
  return node.type === 'result' || node.type === 'image';
}

function isPromptNode(node: CanvasNodeData) {
  return node.type === 'prompt' || node.type === 'text' || node.type === 'text-organize' || node.type === 'media-prompt';
}

function isModelCallNode(node: CanvasNodeData) {
  return node.type === 'model-call' || node.type === 'generator';
}

function canvasStatusClass(status: CanvasNodeData['status']) {
  if (isNodeRunning(status)) {
    return 'running';
  }
  if (isNodeError(status)) {
    return 'error';
  }
  return status;
}

function canvasStatusLabel(status: CanvasNodeData['status']) {
  if (isNodeRunning(status)) {
    return 'running';
  }
  if (isNodeError(status)) {
    return 'error';
  }
  return status;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tone?: 'normal' | 'error';
}

interface SelectionBox {
  start: CanvasPoint;
  current: CanvasPoint;
  startWorld: CanvasPoint;
  currentWorld: CanvasPoint;
  additive: boolean;
}

interface CanvasRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  centerX: number;
  centerY: number;
  width: number;
  height: number;
}

interface MinimapBounds extends CanvasRect {
  viewportLeft: number;
  viewportTop: number;
  viewportWidth: number;
  viewportHeight: number;
}

type SnapGuide =
  | { axis: 'vertical'; x: number; from: number; to: number }
  | { axis: 'horizontal'; y: number; from: number; to: number };

type AlignMode = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';

type DragState =
  | {
      kind: 'node';
      pointerId: number;
      startX: number;
      startY: number;
      nodeOrigins: Array<{ id: string; x: number; y: number }>;
    }
  | {
      kind: 'pan';
      pointerId: number;
      startX: number;
      startY: number;
      originX: number;
      originY: number;
    }
  | {
      kind: 'select';
      pointerId: number;
      additive: boolean;
    }
  | {
      kind: 'connect';
      pointerId: number;
      fromNodeId: string;
      fromHandle: CanvasEdgeHandle;
      fromPortId: string;
      startWorld: CanvasPoint;
      currentWorld: CanvasPoint;
    };

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function screenToWorld(point: CanvasPoint, viewport: { x: number; y: number; zoom: number }) {
  return {
    x: Math.round((point.x - viewport.x) / viewport.zoom),
    y: Math.round((point.y - viewport.y) / viewport.zoom),
  };
}

function normalizeViewport(viewport: CanvasViewport): CanvasViewport {
  return {
    x: Math.round(viewport.x),
    y: Math.round(viewport.y),
    zoom: Number(clamp(viewport.zoom, MIN_ZOOM, MAX_ZOOM).toFixed(2)),
  };
}

function viewportZoomedAroundPoint(
  viewport: CanvasViewport,
  nextZoom: number,
  screenPoint: CanvasPoint,
) {
  const zoom = Number(clamp(nextZoom, MIN_ZOOM, MAX_ZOOM).toFixed(2));
  const worldX = (screenPoint.x - viewport.x) / viewport.zoom;
  const worldY = (screenPoint.y - viewport.y) / viewport.zoom;

  return normalizeViewport({
    x: Math.round(screenPoint.x - worldX * zoom),
    y: Math.round(screenPoint.y - worldY * zoom),
    zoom,
  });
}

function isInteractiveTarget(target: EventTarget) {
  return Boolean(
    (target as HTMLElement).closest('button, input, select, textarea, a, .canvas-float, .canvas-menu, .connection-handle'),
  );
}

function textModelWarning(model: string) {
  return IMAGE_MODEL_PATTERN.test(model)
    ? '当前选择的是图片生成模型，不适合用于临时对话。文本测试请换成 gemini-2.5-flash、gemini-2.5-pro、deepseek-chat 或其他聊天模型。'
    : undefined;
}

async function fileToAsset(file: File): Promise<ImageAssetRecord> {
  return {
    id: createAssetId('asset'),
    name: file.name || 'uploaded-image',
    mimeType: file.type || 'image/png',
    dataUrl: await fileToDataUrl(file),
    createdAt: new Date().toISOString(),
  };
}

function assetIdsForNode(node?: CanvasNodeData) {
  if (!node) {
    return [];
  }
  return [node.assetId, ...(node.outputAssetIds ?? [])];
}

function stopNodeInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

function nodeHandlePoint(node: CanvasNodeData, handle: CanvasEdgeHandle): CanvasPoint {
  const centerY = node.position.y + node.size.height / 2;
  if (handle === 'input') {
    return { x: node.position.x - TARGET_INPUT_OFFSET, y: centerY };
  }
  if (handle === 'left') {
    return { x: node.position.x - SOURCE_HANDLE_OFFSET, y: centerY };
  }
  if (handle === 'right') {
    return { x: node.position.x + node.size.width + SOURCE_HANDLE_OFFSET, y: centerY };
  }
  return { x: node.position.x + node.size.width, y: centerY };
}

function edgePath(from: CanvasPoint, to: CanvasPoint) {
  const distance = Math.max(80, Math.abs(to.x - from.x) * 0.48);
  return `M ${from.x} ${from.y} C ${from.x + distance} ${from.y}, ${to.x - distance} ${to.y}, ${to.x} ${to.y}`;
}

function sourcePortForNode(node: CanvasNodeData) {
  if (getPortDefinition(node, PORTS.textOut, 'output')) {
    return PORTS.textOut;
  }
  if (getPortDefinition(node, PORTS.imageOut, 'output')) {
    return PORTS.imageOut;
  }
  return undefined;
}

function generatorInputPortForSource(node: CanvasNodeData) {
  const sourcePort = sourcePortForNode(node);
  if (sourcePort === PORTS.textOut) {
    return PORTS.generatorPromptIn;
  }
  if (sourcePort === PORTS.imageOut) {
    return PORTS.generatorReferencesIn;
  }
  return undefined;
}

function nodeRect(node: Pick<CanvasNodeData, 'position' | 'size'>): CanvasRect {
  const left = node.position.x;
  const top = node.position.y;
  const width = node.size.width;
  const height = node.size.height;
  const right = left + width;
  const bottom = top + height;
  return {
    left,
    top,
    right,
    bottom,
    centerX: left + width / 2,
    centerY: top + height / 2,
    width,
    height,
  };
}

function boundsForRects(rects: CanvasRect[]): CanvasRect | undefined {
  if (!rects.length) {
    return undefined;
  }
  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  const right = Math.max(...rects.map((rect) => rect.right));
  const bottom = Math.max(...rects.map((rect) => rect.bottom));
  const width = right - left;
  const height = bottom - top;
  return {
    left,
    top,
    right,
    bottom,
    centerX: left + width / 2,
    centerY: top + height / 2,
    width,
    height,
  };
}

function translateRect(rect: CanvasRect, dx: number, dy: number): CanvasRect {
  return {
    ...rect,
    left: rect.left + dx,
    top: rect.top + dy,
    right: rect.right + dx,
    bottom: rect.bottom + dy,
    centerX: rect.centerX + dx,
    centerY: rect.centerY + dy,
  };
}

function boundsForNodes(nodes: CanvasNodeData[]) {
  return boundsForRects(nodes.map(nodeRect));
}

function minimapBoundsForCanvas(
  nodes: CanvasNodeData[],
  viewport: CanvasViewport,
  canvasSize: { width: number; height: number },
): MinimapBounds {
  const viewportWidth = canvasSize.width / viewport.zoom;
  const viewportHeight = canvasSize.height / viewport.zoom;
  const viewportLeft = -viewport.x / viewport.zoom;
  const viewportTop = -viewport.y / viewport.zoom;
  const viewportRect: CanvasRect = {
    left: viewportLeft,
    top: viewportTop,
    right: viewportLeft + viewportWidth,
    bottom: viewportTop + viewportHeight,
    centerX: viewportLeft + viewportWidth / 2,
    centerY: viewportTop + viewportHeight / 2,
    width: viewportWidth,
    height: viewportHeight,
  };
  const contentBounds = boundsForRects([viewportRect, ...nodes.map(nodeRect)]) ?? viewportRect;
  const width = Math.max(MINIMAP_MIN_WIDTH, contentBounds.width + MINIMAP_PADDING * 2);
  const height = Math.max(MINIMAP_MIN_HEIGHT, contentBounds.height + MINIMAP_PADDING * 2);
  const centerX = contentBounds.centerX;
  const centerY = contentBounds.centerY;
  const left = centerX - width / 2;
  const top = centerY - height / 2;

  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    centerX,
    centerY,
    width,
    height,
    viewportLeft,
    viewportTop,
    viewportWidth,
    viewportHeight,
  };
}

function boundsForDraggedNodes(
  origins: Array<{ id: string; x: number; y: number }>,
  nodes: CanvasNodeData[],
) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  return boundsForRects(
    origins.flatMap((origin) => {
      const node = byId.get(origin.id);
      if (!node) {
        return [];
      }
      return nodeRect({ position: { x: origin.x, y: origin.y }, size: node.size });
    }),
  );
}

function axisSnapMatch(
  movingRect: CanvasRect,
  staticNodes: CanvasNodeData[],
  axis: 'x' | 'y',
  threshold: number,
) {
  const movingPoints = axis === 'x'
    ? [movingRect.left, movingRect.centerX, movingRect.right]
    : [movingRect.top, movingRect.centerY, movingRect.bottom];
  let best:
    | {
        distance: number;
        delta: number;
        coordinate: number;
        staticRect: CanvasRect;
      }
    | undefined;

  staticNodes.forEach((node) => {
    const staticRect = nodeRect(node);
    const staticPoints = axis === 'x'
      ? [staticRect.left, staticRect.centerX, staticRect.right]
      : [staticRect.top, staticRect.centerY, staticRect.bottom];

    movingPoints.forEach((movingPoint) => {
      staticPoints.forEach((staticPoint) => {
        const delta = staticPoint - movingPoint;
        const distance = Math.abs(delta);
        if (distance <= threshold && (!best || distance < best.distance)) {
          best = { distance, delta, coordinate: staticPoint, staticRect };
        }
      });
    });
  });

  return best;
}

function snapDragToNodes(
  draggedOrigins: Array<{ id: string; x: number; y: number }>,
  nodes: CanvasNodeData[],
  dx: number,
  dy: number,
  zoom: number,
) {
  const originBounds = boundsForDraggedNodes(draggedOrigins, nodes);
  if (!originBounds) {
    return { dx, dy, guides: [] as SnapGuide[] };
  }

  const draggedIds = new Set(draggedOrigins.map((origin) => origin.id));
  const staticNodes = nodes.filter((node) => !draggedIds.has(node.id));
  const threshold = SNAP_THRESHOLD_SCREEN / zoom;
  const movingRect = translateRect(originBounds, dx, dy);
  const xMatch = axisSnapMatch(movingRect, staticNodes, 'x', threshold);
  const yMatch = axisSnapMatch(movingRect, staticNodes, 'y', threshold);
  const snappedDx = dx + (xMatch?.delta ?? 0);
  const snappedDy = dy + (yMatch?.delta ?? 0);
  const snappedRect = translateRect(originBounds, snappedDx, snappedDy);
  const guides: SnapGuide[] = [];

  if (xMatch) {
    guides.push({
      axis: 'vertical',
      x: xMatch.coordinate,
      from: Math.min(snappedRect.top, xMatch.staticRect.top),
      to: Math.max(snappedRect.bottom, xMatch.staticRect.bottom),
    });
  }
  if (yMatch) {
    guides.push({
      axis: 'horizontal',
      y: yMatch.coordinate,
      from: Math.min(snappedRect.left, yMatch.staticRect.left),
      to: Math.max(snappedRect.right, yMatch.staticRect.right),
    });
  }

  return { dx: snappedDx, dy: snappedDy, guides };
}

function isNodeInsideBox(node: CanvasNodeData, box: SelectionBox) {
  const left = Math.min(box.startWorld.x, box.currentWorld.x);
  const right = Math.max(box.startWorld.x, box.currentWorld.x);
  const top = Math.min(box.startWorld.y, box.currentWorld.y);
  const bottom = Math.max(box.startWorld.y, box.currentWorld.y);
  const nodeRight = node.position.x + node.size.width;
  const nodeBottom = node.position.y + node.size.height;
  return node.position.x <= right && nodeRight >= left && node.position.y <= bottom && nodeBottom >= top;
}

function MenuItem({ children, icon, onClick }: { children: ReactNode; icon: ReactNode; onClick: () => void }) {
  return (
    <button className="canvas-menu-item" type="button" onClick={onClick}>
      {icon}
      <span>{children}</span>
    </button>
  );
}

function CanvasAssetPreview({ assetId, alt }: { assetId?: string; alt: string }) {
  const [asset, setAsset] = useState<ImageAssetRecord | undefined>();

  useEffect(() => {
    let mounted = true;
    getImageAsset(assetId)
      .then((record) => {
        if (mounted) {
          setAsset(record);
        }
      })
      .catch(() => {
        if (mounted) {
          setAsset(undefined);
        }
      });
    return () => {
      mounted = false;
    };
  }, [assetId]);

  if (!asset) {
    return (
      <div className="free-image-placeholder">
        <ImageIcon size={34} />
      </div>
    );
  }

  return <img className="free-image" src={asset.dataUrl} alt={alt} draggable={false} />;
}

function GeneratedStrip({ assetIds }: { assetIds?: string[] }) {
  if (!assetIds?.length) {
    return null;
  }

  return (
    <div className="generated-strip">
      {assetIds.map((assetId) => (
        <CanvasAssetPreview key={assetId} assetId={assetId} alt="生成图片" />
      ))}
    </div>
  );
}

interface ApiNodeProps {
  selected: boolean;
  node: CanvasNodeData;
  onPointerDown: (event: PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onSelect: (id: string, additive: boolean) => void;
  onDelete: (id: string) => void;
}

function ApiNode({ selected, node, onPointerDown, onSelect, onDelete }: ApiNodeProps) {
  const nodeGlowRef = useRef<HTMLDivElement | null>(null);
  usePointerGlow(nodeGlowRef);
  const providers = useApiStore((state) => state.providers);
  const activeProviderId = useApiStore((state) => state.activeProviderId);
  const setActiveProvider = useApiStore((state) => state.setActiveProvider);
  const addProfile = useApiStore((state) => state.addProfile);
  const deleteProfile = useApiStore((state) => state.deleteProfile);
  const updateProvider = useApiStore((state) => state.updateProvider);
  const setProviderStatus = useApiStore((state) => state.setProviderStatus);
  const imageProviders = useWorkflowStore((state) => state.imageProviders);
  const activeImageProviderId = useWorkflowStore((state) => state.activeImageProviderId);
  const updateImageProvider = useWorkflowStore((state) => state.updateImageProvider);
  const addLog = useWorkflowStore((state) => state.addLog);
  const pushToast = useToastStore((state) => state.pushToast);
  const [showKey, setShowKey] = useState(false);
  const [showImageKey, setShowImageKey] = useState(false);
  const [chatInput, setChatInput] = useState(DEFAULT_TEST_PROMPT);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);

  const activeProvider = providers.find((provider) => provider.id === activeProviderId) ?? providers[0];
  const activeImageProvider = imageProviders.find((provider) => provider.id === activeImageProviderId) ?? imageProviders[0];
  const imageProviderStatus = activeImageProvider.status ?? 'idle';
  const warning = textModelWarning(activeProvider.model);
  const chatHistory = useMemo<LLMMessage[]>(
    () => chatMessages
      .filter((message) => message.tone !== 'error')
      .map((message) => ({ role: message.role, content: message.content })),
    [chatMessages],
  );
  const canChat = Boolean(
    activeProvider.baseUrl.trim() &&
      activeProvider.apiKey.trim() &&
      activeProvider.model.trim() &&
      chatInput.trim() &&
      !chatLoading &&
      !warning,
  );
  const canTestImageProvider = Boolean(
    activeImageProvider.baseUrl.trim() &&
      activeImageProvider.apiKey.trim() &&
      activeImageProvider.model.trim() &&
      imageProviderStatus !== 'loading',
  );

  function appendChat(message: Omit<ChatMessage, 'id'>) {
    setChatMessages((items) => [...items, { ...message, id: createWorkflowId('chat') }].slice(-10));
  }

  function writeApiLog(
    status: 'started' | 'success' | 'failed',
    message: string,
    startedAt: string,
    error?: string,
    endedAt?: string,
  ) {
    addLog({
      id: createWorkflowId('log'),
      nodeId: 'api',
      providerName: activeProvider.profileName,
      model: activeProvider.model,
      status,
      message,
      startedAt,
      endedAt,
      durationMs: endedAt ? Date.parse(endedAt) - Date.parse(startedAt) : undefined,
      error,
    });
  }

  async function testConnection() {
    const startedAt = new Date().toISOString();
    if (warning) {
      setProviderStatus(activeProvider.id, 'error', warning);
      writeApiLog('failed', '文本 API 测试失败：模型类型不匹配', startedAt, warning, startedAt);
      pushToast({ tone: 'error', title: '模型类型不匹配', detail: warning });
      return;
    }

    setProviderStatus(activeProvider.id, 'loading');
    writeApiLog('started', '开始测试文本大模型 API', startedAt);
    const result = await callLLM({
      provider: activeProvider.providerType,
      baseUrl: activeProvider.baseUrl,
      apiKey: activeProvider.apiKey,
      model: activeProvider.model,
      messages: [{ role: 'user', content: 'ping' }],
      temperature: 0,
      maxTokens: 16,
      timeoutMs: 15000,
    });
    const endedAt = new Date().toISOString();

    setProviderStatus(activeProvider.id, result.ok ? 'success' : 'error', result.ok ? undefined : result.error);
    writeApiLog(result.ok ? 'success' : 'failed', result.ok ? '文本 API 连接成功' : '文本 API 连接失败', startedAt, result.error, endedAt);
    pushToast({
      tone: result.ok ? 'success' : 'error',
      title: result.ok ? '连接成功' : '连接失败',
      detail: result.ok ? `${activeProvider.profileName} 可以正常调用。` : result.error,
    });
  }

  async function sendChat() {
    const content = chatInput.trim();
    if (!content) {
      return;
    }

    if (!activeProvider.baseUrl.trim() || !activeProvider.apiKey.trim() || !activeProvider.model.trim()) {
      const message = '请先填写 Base URL、API Key 和 Model。';
      appendChat({ role: 'assistant', content: message, tone: 'error' });
      pushToast({ tone: 'error', title: '无法发送测试消息', detail: message });
      return;
    }

    if (warning) {
      appendChat({ role: 'assistant', content: warning, tone: 'error' });
      setProviderStatus(activeProvider.id, 'error', warning);
      pushToast({ tone: 'error', title: '模型类型不匹配', detail: warning });
      return;
    }

    const startedAt = new Date().toISOString();
    appendChat({ role: 'user', content });
    setChatInput('');
    setChatLoading(true);
    setProviderStatus(activeProvider.id, 'loading');
    writeApiLog('started', '开始临时对话测试', startedAt);

    const result = await callLLM({
      provider: activeProvider.providerType,
      baseUrl: activeProvider.baseUrl,
      apiKey: activeProvider.apiKey,
      model: activeProvider.model,
      messages: [...chatHistory, { role: 'user', content }],
      temperature: 0.3,
      maxTokens: 800,
      timeoutMs: 45000,
    });
    const endedAt = new Date().toISOString();
    setChatLoading(false);
    setProviderStatus(activeProvider.id, result.ok ? 'success' : 'error', result.ok ? undefined : result.error);

    if (result.ok) {
      appendChat({ role: 'assistant', content: result.content || '模型已返回空内容。' });
      writeApiLog('success', '临时对话测试成功', startedAt, undefined, endedAt);
      return;
    }

    appendChat({ role: 'assistant', content: result.error || '调用失败。', tone: 'error' });
    writeApiLog('failed', '临时对话测试失败', startedAt, result.error, endedAt);
  }

  async function testImageConnection() {
    const startedAt = new Date().toISOString();
    if (!activeImageProvider.baseUrl.trim() || !activeImageProvider.apiKey.trim() || !activeImageProvider.model.trim()) {
      const error = '请先填写图片 API 的 Base URL、API Key 和 Model。';
      updateImageProvider(activeImageProvider.id, { status: 'error', error, lastCheckedAt: startedAt });
      pushToast({ tone: 'error', title: '图片 API 配置不完整', detail: error });
      return;
    }

    updateImageProvider(activeImageProvider.id, { status: 'loading', error: undefined });
    addLog({
      id: createWorkflowId('log'),
      nodeId: 'api',
      providerName: activeImageProvider.label,
      model: activeImageProvider.model,
      status: 'started',
      message: '开始测试图片生成 API，会消耗一次图片生成额度',
      startedAt,
    });

    const result = await testImageProvider(activeImageProvider);
    const endedAt = new Date().toISOString();
    updateImageProvider(activeImageProvider.id, {
      status: result.ok ? 'success' : 'error',
      error: result.ok ? undefined : result.error,
      lastCheckedAt: endedAt,
    });
    addLog({
      id: createWorkflowId('log'),
      nodeId: 'api',
      providerName: activeImageProvider.label,
      model: activeImageProvider.model,
      status: result.ok ? 'success' : 'failed',
      message: result.ok ? '图片生成 API 测试成功' : '图片生成 API 测试失败',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error: result.error,
    });
    pushToast({
      tone: result.ok ? 'success' : 'error',
      title: result.ok ? '图片 API 连接成功' : '图片 API 连接失败',
      detail: result.ok ? '测试图片已返回，但不会保存到画布。' : result.error,
    });
  }

  return (
    <div
      ref={nodeGlowRef}
      className={`free-node canvas-node api-node ${selected ? 'is-selected selected' : ''}`}
      style={{ width: node.size.width, minHeight: node.size.height }}
      onPointerDown={(event) => onPointerDown(event, node.id)}
      onClick={(event) => onSelect(node.id, event.shiftKey || event.ctrlKey || event.metaKey)}
    >
      <button className="node-delete-button" type="button" title="删除节点" onClick={() => onDelete(node.id)}>
        <Trash2 size={15} />
      </button>
      <div className="node-card-header">
        <span className="node-card-icon"><Settings2 size={18} /></span>
        <div>
          <strong>API 设置</strong>
          <small>文本模型测试 / 图片生成配置</small>
        </div>
        <span className={`api-status-dot api-status-dot--${activeProvider.status}`} />
      </div>

      <div className="api-node-section">
        <div className="api-node-title">
          <KeyRound size={15} />
          <span>文本大模型 API</span>
        </div>
        <div className="profile-strip">
          {providers.map((provider) => (
            <button
              key={provider.id}
              type="button"
              className={provider.id === activeProvider.id ? 'tab-button is-active' : 'tab-button'}
              onPointerDown={stopNodeInput}
              onClick={() => setActiveProvider(provider.id)}
            >
              {provider.profileName}
            </button>
          ))}
        </div>
        <div className="api-mini-actions">
          <button type="button" className="ghost-button compact-button" onPointerDown={stopNodeInput} onClick={() => addProfile(activeProvider.providerType)}>
            <Plus size={14} /> 新增
          </button>
          <button
            type="button"
            className="danger-button compact-button"
            onPointerDown={stopNodeInput}
            onClick={() => {
              if (!deleteProfile(activeProvider.id)) {
                pushToast({ tone: 'error', title: '至少保留一个 API Profile' });
              }
            }}
          >
            <Trash2 size={14} /> 删除
          </button>
        </div>
        <div className="api-form-grid">
          <label>
            <span>Profile 名称</span>
            <input value={activeProvider.profileName} onPointerDown={stopNodeInput} onChange={(event) => updateProvider(activeProvider.id, { profileName: event.target.value })} />
          </label>
          <label>
            <span>Provider</span>
            <select
              value={activeProvider.providerType}
              onPointerDown={stopNodeInput}
              onChange={(event) => {
                const providerType = event.target.value as ProviderType;
                updateProvider(activeProvider.id, { providerType, profileName: PROVIDER_META[providerType].label });
              }}
            >
              {providerTypes.map((type) => (
                <option key={type} value={type}>{providerTypeLabel(type)}</option>
              ))}
            </select>
          </label>
          <label className="span-2">
            <span>Base URL</span>
            <input value={activeProvider.baseUrl} placeholder="https://api.example.com/v1" onPointerDown={stopNodeInput} onChange={(event) => updateProvider(activeProvider.id, { baseUrl: event.target.value })} />
          </label>
          <label>
            <span>API Key</span>
            <div className="inline-input-button">
              <input type={showKey ? 'text' : 'password'} value={activeProvider.apiKey} placeholder="sk-..." onPointerDown={stopNodeInput} onChange={(event) => updateProvider(activeProvider.id, { apiKey: event.target.value })} />
              <button type="button" className="icon-button" onPointerDown={stopNodeInput} onClick={() => setShowKey((value) => !value)}>
                {showKey ? <WifiOff size={15} /> : <Wifi size={15} />}
              </button>
            </div>
          </label>
          <label>
            <span>Model</span>
            <input value={activeProvider.model} list="api-node-models" onPointerDown={stopNodeInput} onChange={(event) => updateProvider(activeProvider.id, { model: event.target.value })} />
            <datalist id="api-node-models">
              {activeProvider.modelList.map((model) => (
                <option key={model} value={model} />
              ))}
            </datalist>
          </label>
        </div>
        {warning ? <p className="free-node-error">{warning}</p> : null}
        {activeProvider.error ? <p className="free-node-error">{activeProvider.error}</p> : null}
        <button className="primary-button node-wide-button" type="button" disabled={activeProvider.status === 'loading' || Boolean(warning)} onPointerDown={stopNodeInput} onClick={() => void testConnection()}>
          <Wifi size={16} /> {activeProvider.status === 'loading' ? '测试中...' : '测试接口'}
        </button>
      </div>

      <div className="api-node-section">
        <div className="api-node-title">
          <MessageSquare size={15} />
          <span>临时对话测试</span>
        </div>
        <div className="node-chat-list">
          {chatMessages.length === 0 ? <p>发送一句话，验证当前文本模型能否真实回复。</p> : null}
          {chatMessages.map((message) => (
            <article className={`node-chat-message node-chat-message--${message.role} ${message.tone === 'error' ? 'is-error' : ''}`} key={message.id}>
              <strong>{message.role === 'user' ? '你' : '模型'}</strong>
              <span>{message.content}</span>
            </article>
          ))}
          {chatLoading ? (
            <article className="node-chat-message node-chat-message--assistant">
              <strong>模型</strong>
              <span>正在请求...</span>
            </article>
          ) : null}
        </div>
        <textarea className="node-chat-input" value={chatInput} placeholder={DEFAULT_TEST_PROMPT} onPointerDown={stopNodeInput} onChange={(event) => setChatInput(event.target.value)} />
        <div className="api-mini-actions">
          <button className="primary-button compact-button" type="button" disabled={!canChat} onPointerDown={stopNodeInput} onClick={() => void sendChat()}>
            <Send size={15} /> 发送
          </button>
          <button className="ghost-button compact-button" type="button" disabled={chatLoading} onPointerDown={stopNodeInput} onClick={() => setChatMessages([])}>
            清空
          </button>
        </div>
      </div>

      <div className="api-node-section">
        <div className="api-node-title">
          <ImageIcon size={15} />
          <span>图片生成 API</span>
        </div>
        <div className="api-form-grid">
          <label>
            <span>名称</span>
            <input value={activeImageProvider.label} onPointerDown={stopNodeInput} onChange={(event) => updateImageProvider(activeImageProvider.id, { label: event.target.value })} />
          </label>
          <label>
            <span>模型</span>
            <input value={activeImageProvider.model} onPointerDown={stopNodeInput} onChange={(event) => updateImageProvider(activeImageProvider.id, { model: event.target.value })} />
          </label>
          <label className="span-2">
            <span>Base URL</span>
            <input value={activeImageProvider.baseUrl} onPointerDown={stopNodeInput} onChange={(event) => updateImageProvider(activeImageProvider.id, { baseUrl: event.target.value })} />
          </label>
          <label className="span-2">
            <span>API Key</span>
            <div className="inline-input-button">
              <input type={showImageKey ? 'text' : 'password'} value={activeImageProvider.apiKey} placeholder="图片生成 API Key" onPointerDown={stopNodeInput} onChange={(event) => updateImageProvider(activeImageProvider.id, { apiKey: event.target.value })} />
              <button type="button" className="icon-button" title={showImageKey ? '隐藏图片 API Key' : '显示图片 API Key'} onPointerDown={stopNodeInput} onClick={() => setShowImageKey((value) => !value)}>
                {showImageKey ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </label>
        </div>
        <span className={`api-status-dot api-status-dot--${imageProviderStatus}`} title={imageProviderStatus} />
        {imageProviderStatus === 'success' ? (
          <p className="free-node-success">图片 API 连接成功，测试图片已返回但不会保存到画布。</p>
        ) : null}
        {activeImageProvider.error ? <p className="free-node-error">{activeImageProvider.error}</p> : null}
        {activeImageProvider.lastCheckedAt ? (
          <p className="free-node-note">上次测试：{new Date(activeImageProvider.lastCheckedAt).toLocaleString()}</p>
        ) : null}
        <button
          className="primary-button node-wide-button"
          type="button"
          disabled={!canTestImageProvider}
          title={canTestImageProvider ? '真实生成一张小图测试接口，会消耗一次图片生成额度' : '请先填写图片 API 的 Base URL、API Key 和 Model'}
          onPointerDown={stopNodeInput}
          onClick={() => void testImageConnection()}
        >
          {imageProviderStatus === 'loading' ? <Loader2 className="is-spinning" size={16} /> : <Wifi size={16} />}
          {imageProviderStatus === 'loading' ? '测试中...' : '测试图片接口'}
        </button>
        <p className="free-node-note">Gemini 支持参考图输入。Base URL 需要填 API 端点，不要填官网首页。</p>
      </div>
    </div>
  );
}

interface CanvasNodeProps {
  node: CanvasNodeData;
  imageProviders: ImageProviderConfig[];
  selected: boolean;
  onPointerDown: (event: PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onSelect: (id: string, additive: boolean) => void;
  onDelete: (id: string) => void;
  onPatch: (id: string, patch: Partial<CanvasNodeData>) => void;
  onGenerate: (node: CanvasNodeData) => void;
  onConnectStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => void;
  isConnectTarget?: boolean;
  inputSummary?: { images: number; texts: number };
}

function CanvasNode({
  node,
  imageProviders,
  selected,
  onPointerDown,
  onSelect,
  onDelete,
  onPatch,
  onGenerate,
  onConnectStart,
  isConnectTarget,
  inputSummary,
}: CanvasNodeProps) {
  const nodeGlowRef = useRef<HTMLDivElement | null>(null);
  usePointerGlow(nodeGlowRef);

  if (node.type === 'api') {
    return <ApiNode selected={selected} node={node} onPointerDown={onPointerDown} onSelect={onSelect} onDelete={onDelete} />;
  }

  const meta = typeMeta[node.type];
  const config = node.generationConfig;
  const isGenerator = isModelCallNode(node);
  const isResult = isResultNode(node);
  const isPrompt = isPromptNode(node);
  const selectedProvider = imageProviders.find((provider) => provider.id === config?.providerId) ?? imageProviders[0];
  const selectedModel = config?.model || selectedProvider?.model || '';
  const selectedAspectRatio = config?.aspectRatio ?? '16:9';
  const selectedAspectRatioIcon = aspectRatioIconMeta(selectedAspectRatio);
  const creditEstimate = config ? estimateImageCredits(config) : 0;
  const hasPromptSource = Boolean(node.prompt?.trim() || inputSummary?.texts || inputSummary?.images);
  const generateTitle = generationDisabledReason(node, selectedProvider, config, inputSummary);
  const canGenerate = Boolean(
    isGenerator &&
      config?.mode === 'image' &&
      selectedProvider?.baseUrl.trim() &&
      selectedProvider?.apiKey.trim() &&
      (config.model.trim() || selectedProvider.model.trim()) &&
      hasPromptSource &&
      !isNodeRunning(node.status),
  );
  const className = [
    'free-node',
    'canvas-node',
    `free-node--${node.type}`,
    selected ? 'is-selected' : '',
    selected ? 'selected' : '',
    isConnectTarget ? 'is-connect-target' : '',
    isGenerator ? 'generator-node' : '',
    isNodeRunning(node.status) ? 'is-running is-generating' : '',
    node.status === 'success' ? 'is-success' : '',
    isNodeError(node.status) ? 'is-error' : '',
  ].filter(Boolean).join(' ');

  function patchConfig(patch: Partial<NonNullable<CanvasNodeData['generationConfig']>>) {
    if (!config) {
      return;
    }
    onPatch(node.id, { generationConfig: { ...config, ...patch } });
  }

  return (
    <div
      ref={nodeGlowRef}
      className={className}
      {...(isGenerator ? { 'data-connect-target': node.id } : {})}
      style={{ width: node.size.width, minHeight: node.size.height }}
      onPointerDown={(event) => onPointerDown(event, node.id)}
      onClick={(event) => onSelect(node.id, event.shiftKey || event.ctrlKey || event.metaKey)}
    >
      <button className="node-delete-button" type="button" title="删除节点" onClick={() => onDelete(node.id)}>
        <Trash2 size={15} />
      </button>

      {isResult ? (
        <>
          <button
            className="connection-handle connection-handle--left"
            type="button"
            data-connect-source={node.id}
            title="拖拽连接到模型调用节点"
            onPointerDown={(event) => onConnectStart(event, node, 'left')}
          >
            <Plus size={18} />
          </button>
          <button
            className="connection-handle connection-handle--right"
            type="button"
            data-connect-source={node.id}
            title="拖拽连接到模型调用节点"
            onPointerDown={(event) => onConnectStart(event, node, 'right')}
          >
            <Plus size={18} />
          </button>
        </>
      ) : null}

      {isPrompt ? (
        <button
          className="connection-handle connection-handle--right"
          type="button"
          data-connect-source={node.id}
          title="拖拽连接到模型调用节点"
          onPointerDown={(event) => onConnectStart(event, node, 'right')}
        >
          <Link2 size={16} />
        </button>
      ) : null}

      {isGenerator ? (
        <button className="connection-handle connection-handle--input" type="button" data-connect-target={node.id} title="连接输入">
          <Link2 size={16} />
        </button>
      ) : null}

      <div className="free-node-title">
        {meta.icon}
        <input value={node.title} onPointerDown={stopNodeInput} onChange={(event) => onPatch(node.id, { title: event.target.value })} />
        <span
          className={`canvas-node-status-dot canvas-node-status-dot--${canvasStatusClass(node.status)}`}
          title={`节点状态：${canvasStatusLabel(node.status)}`}
        />
      </div>

      {isResult ? (
        <div className="image-node-body">
          <CanvasAssetPreview assetId={node.assetId} alt={node.title} />
          <textarea
            value={node.prompt ?? ''}
            placeholder="填写这张图片的角色、场景、风格，或作为参考图的说明..."
            onPointerDown={stopNodeInput}
            onChange={(event) => onPatch(node.id, { prompt: event.target.value })}
          />
        </div>
      ) : null}

      {isGenerator && config ? (
        <>
          <div className="generator-thumb"><ImageIcon size={18} /></div>
          <div className="generator-input-summary">
            <Link2 size={14} />
            <span>输入来源：{inputSummary?.images ?? 0} 张参考图 / {inputSummary?.texts ?? 0} 段文本</span>
          </div>
          <textarea
            value={node.prompt ?? ''}
            placeholder="描述你想生成的画面..."
            onPointerDown={stopNodeInput}
            onChange={(event) => onPatch(node.id, { prompt: event.target.value })}
          />
          <div className="generator-toolbar">
            <label>
              <ImageIcon size={14} />
              <select value={config.mode} onPointerDown={stopNodeInput} onChange={(event) => patchConfig({ mode: event.target.value as typeof config.mode })}>
                <option value="image">图片生成</option>
                <option value="video">视频生成</option>
                <option value="audio">音频生成</option>
                <option value="text">文本生成</option>
                <option value="agent">Agent 模式</option>
              </select>
            </label>
            <label className="generator-select-shell generator-select-shell--model" title={fullImageModelLabel(selectedModel)}>
              <ImageIcon size={14} />
              <span className="generator-select-value">{shortImageModelLabel(selectedModel)}</span>
              <select
                value={selectedModel}
                aria-label="图片模型"
                onPointerDown={stopNodeInput}
                onChange={(event) => patchConfig({ model: event.target.value })}
              >
                {Array.from(new Set([selectedProvider.model, ...(selectedProvider.modelList ?? [])])).map((model) => (
                  <option key={model} value={model}>{shortImageModelLabel(model)}</option>
                ))}
              </select>
            </label>
            <label className="generator-select-shell generator-select-shell--ratio" title={`${selectedAspectRatioIcon.label} ${selectedAspectRatio}`}>
              <span className={selectedAspectRatioIcon.className} aria-hidden="true" />
              <span className="generator-select-value">{selectedAspectRatio}</span>
              <select value={config.aspectRatio} aria-label="图片比例" onPointerDown={stopNodeInput} onChange={(event) => patchConfig({ aspectRatio: event.target.value as typeof config.aspectRatio })}>
                {aspectRatios.map((ratio) => (
                  <option key={ratio} value={ratio}>{ratio}</option>
                ))}
              </select>
            </label>
            <label className="generator-select-shell generator-select-shell--count" title={`生成 ${config.count} 张`}>
              <Images size={14} />
              <span className="generator-select-value">x{config.count}</span>
              <select value={config.count} aria-label="生成数量" onPointerDown={stopNodeInput} onChange={(event) => patchConfig({ count: Number(event.target.value) })}>
                {[1, 2, 3, 4].map((count) => (
                  <option key={count} value={count}>x{count}</option>
                ))}
              </select>
            </label>
            <span className="credit-estimate" title="本地预估，真实扣费以服务商为准">
              预计消耗：{creditEstimate} 积分
            </span>
            <button
              className="generate-submit"
              type="button"
              disabled={!canGenerate}
              title={canGenerate ? '生成图片' : generateTitle}
              onPointerDown={stopNodeInput}
              onClick={() => onGenerate(node)}
            >
              {isNodeRunning(node.status) ? <Loader2 className="is-spinning" size={20} /> : <Send size={20} />}
            </button>
          </div>
          {node.error ? <p className="free-node-error">{node.error}</p> : null}
          <GeneratedStrip assetIds={node.outputAssetIds} />
        </>
      ) : null}

      {!isResult && !isGenerator ? (
        <>
          <textarea
            value={node.prompt ?? ''}
            placeholder={`${meta.label} 节点内容...`}
            onPointerDown={stopNodeInput}
            onChange={(event) => onPatch(node.id, { prompt: event.target.value })}
          />
          {node.type !== 'prompt' && node.type !== 'text' ? (
            <span className="free-node-note">当前节点可编排、可连接占位；真实生成能力将在后续阶段接入。</span>
          ) : null}
        </>
      ) : null}

      <div className="canvas-node-footer">
        <span className={`canvas-node-status-dot canvas-node-status-dot--${canvasStatusClass(node.status)}`} />
        <span>{canvasStatusLabel(node.status)}</span>
        <span>{meta.label}</span>
      </div>
    </div>
  );
}

export function WorkflowCanvas() {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasImportRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const dragFrameRef = useRef<number | null>(null);
  const dragPointRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const interactionCommitTimerRef = useRef<number | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; world: CanvasPoint; nodeId?: string; edgeId?: string } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [selectionBox, setSelectionBox] = useState<SelectionBox | null>(null);
  const [connectionDraft, setConnectionDraft] = useState<Extract<DragState, { kind: 'connect' }> | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [isInteracting, setIsInteracting] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [draggingNodeIds, setDraggingNodeIds] = useState<string[]>([]);
  const nodes = useWorkflowStore((state) => state.canvasNodes);
  const selectedCanvasNodeIds = useWorkflowStore((state) => state.selectedCanvasNodeIds);
  const canvasEdges = useWorkflowStore((state) => state.canvasEdges);
  const selectedCanvasEdgeId = useWorkflowStore((state) => state.selectedCanvasEdgeId);
  const viewport = useWorkflowStore((state) => state.viewport);
  const canvasPrefs = useWorkflowStore((state) => state.canvasPrefs);
  const imageProviders = useWorkflowStore((state) => state.imageProviders);
  const logs = useWorkflowStore((state) => state.logs);
  const addCanvasNode = useWorkflowStore((state) => state.addCanvasNode);
  const updateCanvasNode = useWorkflowStore((state) => state.updateCanvasNode);
  const moveCanvasNodes = useWorkflowStore((state) => state.moveCanvasNodes);
  const deleteCanvasNode = useWorkflowStore((state) => state.deleteCanvasNode);
  const selectCanvasNode = useWorkflowStore((state) => state.selectCanvasNode);
  const selectCanvasNodes = useWorkflowStore((state) => state.selectCanvasNodes);
  const addCanvasEdge = useWorkflowStore((state) => state.addCanvasEdge);
  const deleteCanvasEdge = useWorkflowStore((state) => state.deleteCanvasEdge);
  const selectCanvasEdge = useWorkflowStore((state) => state.selectCanvasEdge);
  const setCanvasGraph = useWorkflowStore((state) => state.setCanvasGraph);
  const clearCanvasGraph = useWorkflowStore((state) => state.clearCanvasGraph);
  const updateCanvasPrefs = useWorkflowStore((state) => state.updateCanvasPrefs);
  const setViewport = useWorkflowStore((state) => state.setViewport);
  const resetViewport = useWorkflowStore((state) => state.resetViewport);
  const persistCanvasState = useWorkflowStore((state) => state.persistCanvasState);
  const clearLogs = useWorkflowStore((state) => state.clearLogs);
  const pushToast = useToastStore((state) => state.pushToast);

  const selectedNodes = useMemo(
    () => nodes.filter((node) => selectedCanvasNodeIds.includes(node.id)),
    [nodes, selectedCanvasNodeIds],
  );
  const selectedNode = selectedNodes[0];
  const selectedBounds = useMemo(() => boundsForNodes(selectedNodes), [selectedNodes]);
  const lowEffects = nodes.length > 40;
  const minimapBounds = useMemo(
    () => minimapBoundsForCanvas(nodes, viewport, {
      width: canvasRef.current?.clientWidth ?? window.innerWidth,
      height: canvasRef.current?.clientHeight ?? window.innerHeight,
    }),
    [nodes, viewport],
  );
  const nodesRef = useRef(nodes);
  const viewportRef = useRef(viewport);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    viewportRef.current = viewport;
  }, [viewport]);

  useEffect(() => () => {
    if (dragFrameRef.current !== null) {
      window.cancelAnimationFrame(dragFrameRef.current);
    }
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
    }
  }, []);

  const toWorld = useCallback((clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return screenToWorld(
      {
        x: clientX - (rect?.left ?? 0),
        y: clientY - (rect?.top ?? 0),
      },
      viewport,
    );
  }, [viewport]);

  const toCanvasScreen = useCallback((clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return {
      x: Math.round(clientX - (rect?.left ?? 0)),
      y: Math.round(clientY - (rect?.top ?? 0)),
    };
  }, []);

  function getCanvasSize() {
    const rect = canvasRef.current?.getBoundingClientRect();
    return {
      width: rect?.width ?? window.innerWidth,
      height: rect?.height ?? window.innerHeight,
    };
  }

  function applyViewport(nextViewport: CanvasViewport, options?: { persist?: boolean }) {
    viewportRef.current = nextViewport;
    setViewport(nextViewport, options);
  }

  function clientToWorld(clientX: number, clientY: number, activeViewport = viewportRef.current) {
    const rect = canvasRef.current?.getBoundingClientRect();
    return screenToWorld(
      {
        x: clientX - (rect?.left ?? 0),
        y: clientY - (rect?.top ?? 0),
      },
      activeViewport,
    );
  }

  function beginInteraction() {
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
      interactionCommitTimerRef.current = null;
    }
    setIsInteracting(true);
  }

  function scheduleInteractionCommit(delay = 140) {
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
    }
    interactionCommitTimerRef.current = window.setTimeout(() => {
      interactionCommitTimerRef.current = null;
      setIsInteracting(false);
      persistCanvasState();
    }, delay);
  }

  function flushDragFrame() {
    dragFrameRef.current = null;
    const point = dragPointRef.current;
    const drag = dragRef.current;
    if (!point || !drag) {
      return;
    }

    const activeViewport = viewportRef.current;
    const activeNodes = nodesRef.current;

    if (drag.kind === 'node') {
      const dx = Math.round((point.clientX - drag.startX) / activeViewport.zoom);
      const dy = Math.round((point.clientY - drag.startY) / activeViewport.zoom);
      const snapped = snapDragToNodes(drag.nodeOrigins, activeNodes, dx, dy, activeViewport.zoom);
      setSnapGuides(snapped.guides);
      moveCanvasNodes(
        drag.nodeOrigins.map((origin) => ({
          id: origin.id,
          position: { x: origin.x + snapped.dx, y: origin.y + snapped.dy },
        })),
        { persist: false },
      );
      return;
    }

    if (drag.kind === 'pan') {
      applyViewport(
        normalizeViewport({
          ...activeViewport,
          x: Math.round(drag.originX + point.clientX - drag.startX),
          y: Math.round(drag.originY + point.clientY - drag.startY),
        }),
        { persist: false },
      );
      return;
    }

    if (drag.kind === 'select') {
      const screen = toCanvasScreen(point.clientX, point.clientY);
      const world = clientToWorld(point.clientX, point.clientY, activeViewport);
      setSelectionBox((box) => box ? { ...box, current: screen, currentWorld: world } : box);
      return;
    }

    const nextDraft = {
      ...drag,
      currentWorld: clientToWorld(point.clientX, point.clientY, activeViewport),
    };
    dragRef.current = nextDraft;
    setConnectionDraft(nextDraft);
  }

  function scheduleDragFrame(clientX: number, clientY: number) {
    dragPointRef.current = { clientX, clientY };
    if (dragFrameRef.current === null) {
      dragFrameRef.current = window.requestAnimationFrame(flushDragFrame);
    }
  }

  function flushPendingDragFrame() {
    if (dragFrameRef.current !== null) {
      window.cancelAnimationFrame(dragFrameRef.current);
      flushDragFrame();
    }
  }

  function zoomViewportAtScreenPoint(nextZoom: number, screenPoint: CanvasPoint, options?: { persist?: boolean }) {
    applyViewport(
      viewportZoomedAroundPoint(viewportRef.current, nextZoom, screenPoint),
      options,
    );
  }

  function zoomViewportFromCenter(delta: number) {
    const canvasSize = getCanvasSize();
    zoomViewportAtScreenPoint(viewportRef.current.zoom + delta, {
      x: Math.round(canvasSize.width / 2),
      y: Math.round(canvasSize.height / 2),
    });
  }

  async function deleteNodesWithAssets(ids: string[]) {
    const uniqueIds = Array.from(new Set(ids));
    const deletedNodes = nodes.filter((node) => uniqueIds.includes(node.id));
    uniqueIds.forEach((id) => deleteCanvasNode(id));
    await deleteImageAssets(deletedNodes.flatMap(assetIdsForNode));
  }

  async function addImageFile(file: File, position: CanvasPoint) {
    if (!file.type.startsWith('image/')) {
      pushToast({ tone: 'error', title: '不支持的文件', detail: '请拖入 PNG、JPG 或 WebP 图片。' });
      return;
    }
    const asset = await fileToAsset(file);
    await saveImageAsset(asset);
    addCanvasNode('result', position, {
      title: asset.name.replace(/\.[^.]+$/, '') || '图片',
      prompt: '',
      assetId: asset.id,
      size: { width: 560, height: 420 },
    });
    pushToast({ tone: 'success', title: '图片已加入画布' });
  }

  function addNode(type: CanvasNodeType, position = menu?.world ?? { x: 140, y: 140 }) {
    addCanvasNode(type, position);
    setMenu(null);
  }

  function saveCanvas() {
    pushToast({ tone: 'success', title: '画布已保存', detail: '节点、连线和视图状态会自动写入本地存储。' });
  }

  function exportCanvas() {
    const payload = JSON.stringify({
      version: 1,
      exportedAt: new Date().toISOString(),
      viewport,
      nodes,
      edges: canvasEdges,
    }, null, 2);
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `liquid-canvas-${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
    pushToast({ tone: 'success', title: '画布已导出' });
  }

  async function importCanvasFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    try {
      const payload = JSON.parse(await file.text()) as {
        nodes?: CanvasNodeData[];
        edges?: CanvasEdgeData[];
        viewport?: typeof viewport;
      };
      if (!Array.isArray(payload.nodes) || !Array.isArray(payload.edges)) {
        throw new Error('导入文件缺少 nodes 或 edges。');
      }
      setCanvasGraph(payload.nodes, payload.edges);
      if (payload.viewport && typeof payload.viewport.zoom === 'number') {
        applyViewport(normalizeViewport(payload.viewport));
      }
      pushToast({ tone: 'success', title: '画布已导入', detail: `${payload.nodes.length} 个节点 / ${payload.edges.length} 条连线` });
    } catch (error) {
      pushToast({ tone: 'error', title: '导入失败', detail: error instanceof Error ? error.message : '文件格式不正确。' });
    }
  }

  function clearCanvas() {
    clearCanvasGraph();
    setMenu(null);
    pushToast({ tone: 'success', title: '画布已清空' });
  }

  function clearCanvasSelection() {
    selectCanvasNode(undefined);
    selectCanvasEdge(undefined);
    setMenu(null);
  }

  async function runSelectedNode() {
    const node = selectedNode ?? nodes.find(isModelCallNode);
    if (!node) {
      pushToast({ tone: 'error', title: '没有可运行节点', detail: '请先创建或选中模型调用节点。' });
      return;
    }
    await runCanvasNode(node.id);
  }

  function stopRunningNodes() {
    const running = nodes.filter((node) => isNodeRunning(node.status));
    running.forEach((node) => updateCanvasNode(node.id, { status: 'error', error: '已手动停止。' }));
    pushToast({
      tone: running.length ? 'error' : 'info',
      title: running.length ? '已停止运行节点' : '当前没有运行中的节点',
    });
  }

  function focusMinimapPoint(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const worldX = minimapBounds.left + ((event.clientX - rect.left) / rect.width) * minimapBounds.width;
    const worldY = minimapBounds.top + ((event.clientY - rect.top) / rect.height) * minimapBounds.height;
    const canvasRect = canvasRef.current?.getBoundingClientRect();
    applyViewport(normalizeViewport({
      ...viewport,
      x: Math.round((canvasRect?.width ?? window.innerWidth) / 2 - worldX * viewport.zoom),
      y: Math.round((canvasRect?.height ?? window.innerHeight) / 2 - worldY * viewport.zoom),
    }));
  }

  function capturePointer(pointerId: number) {
    if (!canvasRef.current?.hasPointerCapture(pointerId)) {
      canvasRef.current?.setPointerCapture(pointerId);
    }
  }

  function releasePointer(pointerId: number) {
    if (canvasRef.current?.hasPointerCapture(pointerId)) {
      canvasRef.current.releasePointerCapture(pointerId);
    }
  }

  function handleNodeSelect(id: string, additive: boolean) {
    selectCanvasNode(id, additive ? 'toggle' : 'replace');
  }

  function alignSelectedNodes(mode: AlignMode) {
    if (selectedNodes.length < 2 || !selectedBounds) {
      return;
    }

    selectedNodes.forEach((node) => {
      const nextPosition = { ...node.position };
      if (mode === 'left') {
        nextPosition.x = selectedBounds.left;
      }
      if (mode === 'centerX') {
        nextPosition.x = Math.round(selectedBounds.centerX - node.size.width / 2);
      }
      if (mode === 'right') {
        nextPosition.x = selectedBounds.right - node.size.width;
      }
      if (mode === 'top') {
        nextPosition.y = selectedBounds.top;
      }
      if (mode === 'centerY') {
        nextPosition.y = Math.round(selectedBounds.centerY - node.size.height / 2);
      }
      if (mode === 'bottom') {
        nextPosition.y = selectedBounds.bottom - node.size.height;
      }
      updateCanvasNode(node.id, { position: nextPosition });
    });
  }

  function startNodeDrag(event: PointerEvent<HTMLDivElement>, nodeId: string) {
    if ((event.target as HTMLElement).closest('button, input, select, textarea, .connection-handle')) {
      return;
    }
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    beginInteraction();
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    const node = nodes.find((item) => item.id === nodeId);
    if (!node) {
      return;
    }
    if (!selectedCanvasNodeIds.includes(nodeId)) {
      selectCanvasNode(nodeId, additive ? 'add' : 'replace');
    }
    const dragIds = selectedCanvasNodeIds.includes(nodeId) ? selectedCanvasNodeIds : [nodeId];
    setDraggingNodeIds(dragIds);
    dragRef.current = {
      kind: 'node',
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      nodeOrigins: nodes
        .filter((item) => dragIds.includes(item.id))
        .map((item) => ({ id: item.id, x: item.position.x, y: item.position.y })),
    };
    capturePointer(event.pointerId);
  }

  function startConnect(event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) {
    event.preventDefault();
    event.stopPropagation();
    beginInteraction();
    const fromPortId = sourcePortForNode(node);
    if (!fromPortId) {
      pushToast({ tone: 'error', title: '暂不支持该连接', detail: '当前节点没有可连接的输出端口。' });
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const handleCenter = toWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
    dragRef.current = {
      kind: 'connect',
      pointerId: event.pointerId,
      fromNodeId: node.id,
      fromHandle: handle,
      fromPortId,
      startWorld: handleCenter,
      currentWorld: handleCenter,
    };
    setConnectionDraft(dragRef.current);
    selectCanvasNode(node.id, 'replace');
    capturePointer(event.pointerId);
  }

  function startCanvasPointer(event: PointerEvent<HTMLDivElement>) {
    if (isInteractiveTarget(event.target)) {
      return;
    }
    if (event.button === 2) {
      return;
    }
    event.preventDefault();
    setMenu(null);

    if (event.button === 1) {
      beginInteraction();
      setIsPanning(true);
      dragRef.current = {
        kind: 'pan',
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: viewport.x,
        originY: viewport.y,
      };
      capturePointer(event.pointerId);
      return;
    }

    if (event.button !== 0) {
      return;
    }

    selectCanvasEdge(undefined);
    beginInteraction();
    const screen = toCanvasScreen(event.clientX, event.clientY);
    const world = toWorld(event.clientX, event.clientY);
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    setSelectionBox({ start: screen, current: screen, startWorld: world, currentWorld: world, additive });
    dragRef.current = { kind: 'select', pointerId: event.pointerId, additive };
    capturePointer(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();

    scheduleDragFrame(event.clientX, event.clientY);
  }

  function completeConnection(event: PointerEvent<HTMLDivElement>, drag: Extract<DragState, { kind: 'connect' }>) {
    const element = document.elementFromPoint(event.clientX, event.clientY);
    const target = element?.closest<HTMLElement>('[data-connect-target]');
    const hoveredNode = element?.closest<HTMLElement>('.node-position');
    const targetNodeId = target?.dataset.connectTarget;
    const hoveredNodeId = hoveredNode?.dataset.nodeId;
    const fromNode = nodes.find((node) => node.id === drag.fromNodeId);
    if (!fromNode) {
      pushToast({ tone: 'error', title: '连接失败', detail: '起点节点不存在。' });
      return;
    }
    const toPortId = generatorInputPortForSource(fromNode);
    if (!toPortId) {
      pushToast({ tone: 'error', title: '暂不支持该连接', detail: '当前节点没有可连接到生成器的输出端口。' });
      return;
    }

    let toNode = nodes.find((node) => node.id === targetNodeId);
    if (!toNode && hoveredNodeId && hoveredNodeId !== fromNode.id) {
      const hovered = nodes.find((node) => node.id === hoveredNodeId);
      pushToast({
        tone: 'error',
        title: '连接目标不是模型调用节点',
        detail: hovered && isResultNode(hovered)
          ? '这是结果节点，不是模型调用节点。请拖到“模型调用”卡片，或拖到空白处自动创建模型调用节点。'
          : '请拖到模型调用节点，或拖到空白画布自动创建模型调用节点。',
      });
      return;
    }

    const movedDistance = Math.hypot(drag.currentWorld.x - drag.startWorld.x, drag.currentWorld.y - drag.startWorld.y);
    if (!toNode && (hoveredNodeId === fromNode.id || movedDistance < 24)) {
      pushToast({ tone: 'error', title: '连接未完成', detail: '请从手柄拖到模型调用节点，或拖到空白画布自动创建模型调用节点。' });
      return;
    }

    if (!toNode) {
      const position = toWorld(event.clientX, event.clientY);
      toNode = addCanvasNode('model-call', { x: position.x + 56, y: position.y - 120 });
      pushToast({ tone: 'success', title: '已创建模型调用节点', detail: '已自动把当前节点连接到新的模型调用节点。' });
    }

    if (!isModelCallNode(toNode) || toNode.id === fromNode.id) {
      pushToast({ tone: 'error', title: '连接失败', detail: '请把 Prompt 或结果节点连接到模型调用节点。' });
      return;
    }

    if (!canConnectPorts(fromNode, drag.fromPortId, toNode, toPortId)) {
      pushToast({ tone: 'error', title: '连接失败', detail: '两个端口的类型不匹配。' });
      return;
    }

    const edge = addCanvasEdge({
      fromNodeId: fromNode.id,
      fromHandle: drag.fromHandle,
      fromPortId: drag.fromPortId,
      toNodeId: toNode.id,
      toHandle: 'input',
      toPortId,
      type: toPortId === PORTS.generatorReferencesIn ? 'reference' : 'prompt',
    });
    if (edge) {
      pushToast({ tone: 'success', title: '已创建节点连接' });
    } else {
      pushToast({ tone: 'error', title: '连接未创建', detail: '这两个节点之间可能已经有相同连接。' });
    }
  }

  function stopDrag(event: PointerEvent<HTMLDivElement>) {
    let drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    flushPendingDragFrame();
    drag = dragRef.current ?? drag;
    releasePointer(event.pointerId);

    const finalSelectionBox = drag.kind === 'select' && selectionBox && dragPointRef.current
      ? {
          ...selectionBox,
          current: toCanvasScreen(dragPointRef.current.clientX, dragPointRef.current.clientY),
          currentWorld: clientToWorld(dragPointRef.current.clientX, dragPointRef.current.clientY),
        }
      : selectionBox;

    if (drag.kind === 'select' && finalSelectionBox) {
      const width = Math.abs(finalSelectionBox.current.x - finalSelectionBox.start.x);
      const height = Math.abs(finalSelectionBox.current.y - finalSelectionBox.start.y);
      const selected = width < 4 && height < 4
        ? []
        : nodes.filter((node) => isNodeInsideBox(node, finalSelectionBox)).map((node) => node.id);
      selectCanvasNodes(finalSelectionBox.additive ? Array.from(new Set([...selectedCanvasNodeIds, ...selected])) : selected);
      setSelectionBox(null);
    }

    if (drag.kind === 'connect') {
      completeConnection(event, drag);
      setConnectionDraft(null);
    }

    setSnapGuides([]);
    setIsInteracting(false);
    setIsPanning(false);
    setDraggingNodeIds([]);
    dragRef.current = null;
    dragPointRef.current = null;
    persistCanvasState();
  }

  function zoomCanvas(event: WheelEvent<HTMLDivElement>) {
    if (isInteractiveTarget(event.target)) {
      return;
    }
    event.preventDefault();
    const screenPoint = toCanvasScreen(event.clientX, event.clientY);
    const nextZoom = viewportRef.current.zoom - event.deltaY * 0.001;
    zoomViewportAtScreenPoint(nextZoom, screenPoint, { persist: false });
    beginInteraction();
    scheduleInteractionCommit();
  }

  function openContextMenu(event: MouseEvent<Element>) {
    event.preventDefault();
    const nodeId = (event.target as HTMLElement).closest<HTMLElement>('.node-position')?.dataset.nodeId;
    const edgeId = (event.target as HTMLElement).closest<SVGPathElement>('[data-edge-id]')?.dataset.edgeId;
    const world = toWorld(event.clientX, event.clientY);
    setMenu({ x: event.clientX, y: event.clientY, world, nodeId, edgeId });
    if (nodeId) {
      selectCanvasNode(nodeId, 'replace');
    } else if (edgeId) {
      selectCanvasEdge(edgeId);
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) {
      await addImageFile(file, menu?.world ?? { x: 140, y: 140 });
    }
    event.target.value = '';
    setMenu(null);
  }

  async function pasteImageAt(position = menu?.world ?? { x: 140, y: 140 }) {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find((value) => value.startsWith('image/'));
        if (type) {
          const blob = await item.getType(type);
          await addImageFile(new File([blob], 'pasted-image.png', { type }), position);
          return;
        }
      }
      pushToast({ tone: 'error', title: '剪贴板没有图片' });
    } catch {
      pushToast({ tone: 'error', title: '无法读取剪贴板', detail: '浏览器可能未授权剪贴板读取。' });
    } finally {
      setMenu(null);
    }
  }

  function getGeneratorInputSummary(nodeId: string) {
    return canvasEdges
      .filter((edge) => edge.toNodeId === nodeId)
      .reduce((summary, edge) => {
        if (edge.toPortId === PORTS.generatorReferencesIn) {
          summary.images += 1;
        }
        if (edge.toPortId === PORTS.generatorPromptIn) {
          summary.texts += 1;
        }
        return summary;
      }, { images: 0, texts: 0 });
  }

  async function generateForNode(node: CanvasNodeData) {
    await runCanvasNode(node.id);
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.target as HTMLElement).closest('input, textarea, select')) {
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selectedCanvasNodeIds.length) {
          event.preventDefault();
          void deleteNodesWithAssets(selectedCanvasNodeIds);
          return;
        }
        if (selectedCanvasEdgeId) {
          event.preventDefault();
          deleteCanvasEdge(selectedCanvasEdgeId);
        }
      }
    }

    function handlePaste(event: ClipboardEvent) {
      const imageItem = Array.from(event.clipboardData?.items ?? []).find((item) => item.type.startsWith('image/'));
      if (!imageItem || !canvasRef.current) {
        return;
      }
      event.preventDefault();
      const file = imageItem.getAsFile();
      if (file) {
        void addImageFile(file, { x: 160, y: 160 });
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('paste', handlePaste);
    };
  }, [selectedCanvasNodeIds, selectedCanvasEdgeId, nodes, canvasEdges]);

  return (
    <section className="canvas-stage">
      <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={handleFileChange} />
      <input ref={canvasImportRef} type="file" accept="application/json,.json" hidden onChange={(event) => void importCanvasFile(event)} />
      <div
        className={[
          'workflow-canvas',
          'free-canvas',
          'canvas-root',
          dragOver ? 'is-drag-over' : '',
          isInteracting ? 'is-interacting' : '',
          isPanning ? 'is-panning' : '',
          lowEffects ? 'is-low-effects' : '',
          canvasPrefs.reduceTransparency ? 'reduce-transparency' : '',
          canvasPrefs.reduceMotion ? 'reduce-motion' : '',
        ].filter(Boolean).join(' ')}
        ref={canvasRef}
        onPointerDown={startCanvasPointer}
        onPointerMove={moveDrag}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
        onLostPointerCapture={() => {
          if (dragFrameRef.current !== null) {
            window.cancelAnimationFrame(dragFrameRef.current);
            dragFrameRef.current = null;
          }
          dragRef.current = null;
          dragPointRef.current = null;
          setIsInteracting(false);
          setIsPanning(false);
          setDraggingNodeIds([]);
          setSelectionBox(null);
          setConnectionDraft(null);
          setSnapGuides([]);
          persistCanvasState();
        }}
        onWheel={zoomCanvas}
        onAuxClick={(event) => {
          if (event.button === 1) {
            event.preventDefault();
          }
        }}
        onContextMenu={openContextMenu}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={async (event) => {
          event.preventDefault();
          setDragOver(false);
          const file = Array.from(event.dataTransfer.files).find((item) => item.type.startsWith('image/'));
          if (file) {
            await addImageFile(file, toWorld(event.clientX, event.clientY));
          }
        }}
      >
        <div
          className="canvas-grid"
          style={{
            '--grid-x': `${viewport.x}px`,
            '--grid-y': `${viewport.y}px`,
            '--grid-size': `${Math.max(18, Math.round(32 * viewport.zoom))}px`,
          } as CSSProperties}
        />

        <GlassPanel className="canvas-topbar canvas-float floating-glass-toolbar">
          <div className="canvas-brand">
            <Layers3 size={18} />
            <strong>AI 节点画布</strong>
            <span>{nodes.length} 个节点 / {canvasEdges.length} 条连线</span>
          </div>
          <div className="canvas-topbar-actions">
            <GlassButton className="compact-button" onClick={() => addNode('api', toWorld(window.innerWidth / 2 - 520, 180))}>
              <Settings2 size={15} /> API 设置
            </GlassButton>
            <GlassButton className="compact-button" onClick={() => addNode('prompt', toWorld(window.innerWidth / 2 - 240, 180))}>
              <MessageSquare size={15} /> Prompt
            </GlassButton>
            <GlassButton className="compact-button" onClick={() => addNode('model-call', toWorld(window.innerWidth / 2, 180))}>
              <Send size={15} /> 模型调用
            </GlassButton>
            <GlassButton className="compact-button" onClick={() => addNode('result', toWorld(window.innerWidth / 2 + 260, 180))}>
              <ImageIcon size={15} /> 结果
            </GlassButton>
            <GlassButton className="compact-button" variant="primary" onClick={() => void runSelectedNode()}>
              <Play size={15} /> 运行
            </GlassButton>
            <GlassButton className="compact-button" variant="warning" onClick={stopRunningNodes}>
              <Square size={15} /> 停止
            </GlassButton>
            <GlassButton className="compact-button" onClick={saveCanvas}>
              <Save size={15} /> 保存
            </GlassButton>
            <GlassButton className="compact-button" onClick={() => canvasImportRef.current?.click()}>
              <Upload size={15} /> 导入
            </GlassButton>
            <GlassButton className="compact-button" onClick={exportCanvas}>
              <Download size={15} /> 导出
            </GlassButton>
            <GlassButton className="compact-button" variant="danger" onClick={clearCanvas}>
              <Trash2 size={15} /> 清空
            </GlassButton>
            <GlassButton className="compact-button" active={canvasPrefs.showMinimap} onClick={() => updateCanvasPrefs({ showMinimap: !canvasPrefs.showMinimap })}>
              <MapIcon size={15} /> 小地图
            </GlassButton>
            <GlassButton className="compact-button" onClick={() => setLogsOpen((value) => !value)}>
              <TerminalSquare size={15} /> 日志 {logs.length}
            </GlassButton>
          </div>
        </GlassPanel>

        <div
          className="canvas-world free-canvas-world"
          style={{
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
          }}
        >
          <svg className="canvas-edge-layer">
            {canvasEdges.map((edge: CanvasEdgeData) => {
              const from = nodes.find((node) => node.id === edge.fromNodeId);
              const to = nodes.find((node) => node.id === edge.toNodeId);
              if (!from || !to) {
                return null;
              }
              const runningEdge = isNodeRunning(from.status) || isNodeRunning(to.status);
              return (
                <path
                  key={edge.id}
                  data-edge-id={edge.id}
                  className={[
                    'canvas-edge',
                    'connection-path',
                    selectedCanvasEdgeId === edge.id ? 'is-selected active' : '',
                    runningEdge ? 'is-running active' : '',
                    `canvas-edge--${edge.type}`,
                  ].filter(Boolean).join(' ')}
                  d={edgePath(nodeHandlePoint(from, edge.fromHandle), nodeHandlePoint(to, edge.toHandle))}
                  onClick={(event) => {
                    event.stopPropagation();
                    selectCanvasEdge(edge.id);
                  }}
                  onContextMenu={openContextMenu}
                />
              );
            })}
            {connectionDraft ? (
              <path
                className="canvas-edge connection-path canvas-edge--draft active"
                d={edgePath(
                  connectionDraft.startWorld,
                  connectionDraft.currentWorld,
                )}
              />
            ) : null}
          </svg>

          {nodes.map((node) => (
            <div
              key={node.id}
              className={`node-position ${draggingNodeIds.includes(node.id) ? 'is-dragging' : ''}`}
              data-node-id={node.id}
              style={{ transform: `translate(${node.position.x}px, ${node.position.y}px)` }}
            >
              <CanvasNode
                node={node}
                imageProviders={imageProviders}
                selected={selectedCanvasNodeIds.includes(node.id)}
                isConnectTarget={Boolean(connectionDraft && isModelCallNode(node) && node.id !== connectionDraft.fromNodeId)}
                inputSummary={isModelCallNode(node) ? getGeneratorInputSummary(node.id) : undefined}
                onPointerDown={startNodeDrag}
                onSelect={handleNodeSelect}
                onDelete={(id) => void deleteNodesWithAssets([id])}
                onPatch={updateCanvasNode}
                onGenerate={(item) => void generateForNode(item)}
                onConnectStart={startConnect}
              />
            </div>
          ))}

          {snapGuides.map((guide, index) => (
            <div
              key={`${guide.axis}-${index}`}
              className={`canvas-snap-guide canvas-snap-guide--${guide.axis}`}
              style={guide.axis === 'vertical'
                ? { left: guide.x, top: guide.from, height: Math.max(1, guide.to - guide.from) }
                : { left: guide.from, top: guide.y, width: Math.max(1, guide.to - guide.from) }}
            />
          ))}
        </div>

        {selectionBox ? (
          <div
            className="canvas-selection-box"
            style={{
              left: Math.min(selectionBox.start.x, selectionBox.current.x),
              top: Math.min(selectionBox.start.y, selectionBox.current.y),
              width: Math.abs(selectionBox.current.x - selectionBox.start.x),
              height: Math.abs(selectionBox.current.y - selectionBox.start.y),
            }}
          />
        ) : null}

        <GlassPanel className="canvas-float canvas-zoom">
          <GlassButton className="icon-button" title="缩小" onClick={() => zoomViewportFromCenter(-0.1)}>
            <Minus size={16} />
          </GlassButton>
          <span>{Math.round(viewport.zoom * 100)}%</span>
          <GlassButton className="icon-button" title="放大" onClick={() => zoomViewportFromCenter(0.1)}>
            <Plus size={16} />
          </GlassButton>
          <GlassButton onClick={resetViewport}>适应视图</GlassButton>
        </GlassPanel>

        <GlassPanel className="canvas-float canvas-hint">
          左键框选 / 滚轮缩放 / 按住鼠标滚轮移动画布 / 右键菜单 / Delete 删除
        </GlassPanel>

        {menu ? (
          <GlassPanel className="canvas-menu" style={{ left: menu.x, top: menu.y }}>
            <MenuItem icon={<Settings2 size={16} />} onClick={() => addNode('api')}>
              添加 API 设置节点
            </MenuItem>
            <MenuItem icon={<MessageSquare size={16} />} onClick={() => addNode('prompt')}>
              添加 Prompt 节点
            </MenuItem>
            <MenuItem icon={<Send size={16} />} onClick={() => addNode('model-call')}>
              添加模型调用节点
            </MenuItem>
            <MenuItem icon={<ImageIcon size={16} />} onClick={() => addNode('result')}>
              添加结果节点
            </MenuItem>
            <MenuItem icon={<Type size={16} />} onClick={() => addNode('text-organize')}>
              添加文本整理节点
            </MenuItem>
            <MenuItem icon={<FileVideo size={16} />} onClick={() => addNode('media-prompt')}>
              添加图片/视频提示词节点
            </MenuItem>
            <MenuItem icon={<Clipboard size={16} />} onClick={() => void pasteImageAt()}>
              粘贴节点
            </MenuItem>
            <MenuItem icon={<Maximize2 size={16} />} onClick={() => { resetViewport(); setMenu(null); }}>
              适应屏幕
            </MenuItem>
            <MenuItem icon={<PanelRight size={16} />} onClick={clearCanvasSelection}>
              清空选择
            </MenuItem>
          </GlassPanel>
        ) : null}

        <GlassPanel className="canvas-inspector canvas-float">
          <div className="canvas-inspector-header">
            <div>
              <p className="eyebrow">Inspector</p>
              <strong>{selectedNode ? '节点属性' : '未选中节点'}</strong>
            </div>
            <PanelRight size={18} />
          </div>
          {selectedNode ? (
            <div className="canvas-inspector-body">
              <label>
                <span>节点名称</span>
                <input
                  value={selectedNode.title}
                  onPointerDown={stopNodeInput}
                  onChange={(event) => updateCanvasNode(selectedNode.id, { title: event.target.value })}
                />
              </label>
              <label>
                <span>节点类型</span>
                <input value={typeMeta[selectedNode.type].label} readOnly />
              </label>
              {selectedNode.generationConfig ? (
                <>
                  <label>
                    <span>模型服务商</span>
                    <select
                      value={selectedNode.generationConfig.providerId}
                      onPointerDown={stopNodeInput}
                      onChange={(event) => updateCanvasNode(selectedNode.id, {
                        generationConfig: { ...selectedNode.generationConfig!, providerId: event.target.value },
                      })}
                    >
                      {imageProviders.map((provider) => (
                        <option key={provider.id} value={provider.id}>{provider.label}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>模型</span>
                    <input
                      value={selectedNode.generationConfig.model}
                      onPointerDown={stopNodeInput}
                      onChange={(event) => updateCanvasNode(selectedNode.id, {
                        generationConfig: { ...selectedNode.generationConfig!, model: event.target.value },
                      })}
                    />
                  </label>
                </>
              ) : null}
              <label>
                <span>Prompt</span>
                <textarea
                  value={selectedNode.prompt ?? ''}
                  onPointerDown={stopNodeInput}
                  onChange={(event) => updateCanvasNode(selectedNode.id, { prompt: event.target.value })}
                />
              </label>
              <div className="canvas-inspector-status">
                <span className={`canvas-node-status-dot canvas-node-status-dot--${canvasStatusClass(selectedNode.status)}`} />
                <span>{canvasStatusLabel(selectedNode.status)}</span>
              </div>
              {selectedNode.error ? (
                <details className="canvas-inspector-error">
                  <summary>错误信息</summary>
                  <pre>{selectedNode.error}</pre>
                </details>
              ) : null}
              <div className="canvas-inspector-actions">
                <GlassButton variant="primary" onClick={() => void runCanvasNode(selectedNode.id)}>
                  <Play size={15} /> 测试单节点运行
                </GlassButton>
                <GlassButton variant="danger" onClick={() => void deleteNodesWithAssets([selectedNode.id])}>
                  <Trash2 size={15} /> 删除节点
                </GlassButton>
              </div>
            </div>
          ) : (
            <p className="muted-text">选择一个节点后，可在这里编辑标题、Prompt、模型与查看运行状态。API Key 不会显示在属性面板中。</p>
          )}
        </GlassPanel>

        {canvasPrefs.showMinimap ? (
          <GlassPanel className="canvas-minimap canvas-float" onClick={focusMinimapPoint}>
            <div className="canvas-minimap-title">
              <MapIcon size={14} />
              <span>Minimap</span>
            </div>
            <div className="canvas-minimap-stage">
              {nodes.map((node) => (
                <span
                  key={node.id}
                  className={`canvas-minimap-node ${selectedCanvasNodeIds.includes(node.id) ? 'is-selected' : ''}`}
                  style={{
                    left: `${((node.position.x - minimapBounds.left) / minimapBounds.width) * 100}%`,
                    top: `${((node.position.y - minimapBounds.top) / minimapBounds.height) * 100}%`,
                    width: `${Math.max(2, (node.size.width / minimapBounds.width) * 100)}%`,
                    height: `${Math.max(2, (node.size.height / minimapBounds.height) * 100)}%`,
                  }}
                />
              ))}
              <span
                className="canvas-minimap-viewport"
                style={{
                  left: `${((minimapBounds.viewportLeft - minimapBounds.left) / minimapBounds.width) * 100}%`,
                  top: `${((minimapBounds.viewportTop - minimapBounds.top) / minimapBounds.height) * 100}%`,
                  width: `${Math.min(100, (minimapBounds.viewportWidth / minimapBounds.width) * 100)}%`,
                  height: `${Math.min(100, (minimapBounds.viewportHeight / minimapBounds.height) * 100)}%`,
                }}
              />
            </div>
          </GlassPanel>
        ) : null}

        <GlassPanel className="canvas-status-bar canvas-float">
          <span>{nodes.length} nodes</span>
          <span>{canvasEdges.length} edges</span>
          <label>
            <input
              type="checkbox"
              checked={canvasPrefs.reduceTransparency}
              onChange={(event) => updateCanvasPrefs({ reduceTransparency: event.target.checked })}
            />
            减少透明
          </label>
          <label>
            <input
              type="checkbox"
              checked={canvasPrefs.reduceMotion}
              onChange={(event) => updateCanvasPrefs({ reduceMotion: event.target.checked })}
            />
            减少动画
          </label>
        </GlassPanel>

        {selectedNodes.length ? (
          <GlassPanel className="canvas-float selected-node-mini">
            <div className="selected-node-mini-main">
              <div>
                <strong>{selectedNodes.length === 1 ? selectedNodes[0].title : `${selectedNodes.length} 个节点`}</strong>
                <span>{selectedNodes.length === 1 ? typeMeta[selectedNodes[0].type].label : '多选'}</span>
              </div>
              <button
                className="icon-button selected-node-delete"
                type="button"
                title="删除所选节点"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  void deleteNodesWithAssets(selectedCanvasNodeIds);
                }}
              >
                <Trash2 size={15} />
              </button>
            </div>
            {selectedNodes.length >= 2 ? (
              <div className="selected-node-align-tools" aria-label="对齐所选节点">
                <button className="icon-button" type="button" title="左对齐" onPointerDown={(event) => event.stopPropagation()} onClick={() => alignSelectedNodes('left')}>
                  <AlignStartVertical size={15} />
                </button>
                <button className="icon-button" type="button" title="水平居中对齐" onPointerDown={(event) => event.stopPropagation()} onClick={() => alignSelectedNodes('centerX')}>
                  <AlignCenterVertical size={15} />
                </button>
                <button className="icon-button" type="button" title="右对齐" onPointerDown={(event) => event.stopPropagation()} onClick={() => alignSelectedNodes('right')}>
                  <AlignEndVertical size={15} />
                </button>
                <button className="icon-button" type="button" title="顶部对齐" onPointerDown={(event) => event.stopPropagation()} onClick={() => alignSelectedNodes('top')}>
                  <AlignStartHorizontal size={15} />
                </button>
                <button className="icon-button" type="button" title="垂直居中对齐" onPointerDown={(event) => event.stopPropagation()} onClick={() => alignSelectedNodes('centerY')}>
                  <AlignCenterHorizontal size={15} />
                </button>
                <button className="icon-button" type="button" title="底部对齐" onPointerDown={(event) => event.stopPropagation()} onClick={() => alignSelectedNodes('bottom')}>
                  <AlignEndHorizontal size={15} />
                </button>
              </div>
            ) : null}
          </GlassPanel>
        ) : selectedCanvasEdgeId ? (
          <GlassPanel className="canvas-float selected-node-mini">
            <strong>已选择连线</strong>
            <span>按 Delete 删除</span>
          </GlassPanel>
        ) : null}

        <GlassPanel className={`canvas-log-drawer ${logsOpen ? 'is-open' : ''}`}>
          <div className="canvas-log-header">
            <strong>运行日志</strong>
            <div>
              <button className="ghost-button compact-button" type="button" onClick={clearLogs}>清空</button>
              <button className="ghost-button compact-button" type="button" onClick={() => setLogsOpen(false)}>收起</button>
            </div>
          </div>
          <div className="canvas-log-list">
            {logs.length === 0 ? <p>暂无运行日志</p> : null}
            {logs.map((log) => (
              <article className={`canvas-log-item canvas-log-item--${log.status}`} key={log.id}>
                <span>{log.status === 'success' ? '成功' : log.status === 'failed' ? '失败' : '运行中'}</span>
                <strong>{log.message}</strong>
                <small>{log.providerName} / {log.model} / {new Date(log.startedAt).toLocaleString()}</small>
                {log.error ? <pre>{log.error}</pre> : null}
              </article>
            ))}
          </div>
        </GlassPanel>
      </div>
    </section>
  );
}
