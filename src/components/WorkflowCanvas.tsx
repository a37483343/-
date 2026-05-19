import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  Bot,
  Clipboard,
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
  TerminalSquare,
  Trash2,
  Type,
  Upload,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { ChangeEvent, MouseEvent, PointerEvent, ReactNode, WheelEvent } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { canConnectPorts, getPortDefinition, PORTS } from '../canvas/nodeRegistry';
import { runCanvasNode } from '../canvas/execution/canvasRunner';
import { testImageProvider } from '../services/imageGeneration';
import { callLLM } from '../services/llm';
import type { LLMMessage, ProviderType } from '../services/llm';
import { providerTypeLabel, PROVIDER_META, useApiStore } from '../store/apiStore';
import { createWorkflowId, useWorkflowStore } from '../store/workflowStore';
import { useToastStore } from '../store/toastStore';
import type {
  CanvasEdgeData,
  CanvasEdgeHandle,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPoint,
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

const MIN_ZOOM = 0.45;
const MAX_ZOOM = 1.8;
const WORLD_WIDTH = 3200;
const WORLD_HEIGHT = 2200;
const SNAP_THRESHOLD_SCREEN = 8;
const SOURCE_HANDLE_OFFSET = 32;
const TARGET_INPUT_OFFSET = 2;
const DEFAULT_TEST_PROMPT = '你好，请用一句话回复连接成功。';
const IMAGE_MODEL_PATTERN = /(image|imagen|dall-e|midjourney|seedream|gimage|flux)/i;

const typeMeta: Record<CanvasNodeType, { label: string; icon: ReactNode }> = {
  api: { label: 'API 璁剧疆', icon: <Settings2 size={18} /> },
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
  if (node.status === 'generating') {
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
      className={`free-node api-node ${selected ? 'is-selected' : ''}`}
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
  if (node.type === 'api') {
    return <ApiNode selected={selected} node={node} onPointerDown={onPointerDown} onSelect={onSelect} onDelete={onDelete} />;
  }

  const meta = typeMeta[node.type];
  const config = node.generationConfig;
  const isGenerator = node.type === 'generator';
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
      node.status !== 'generating',
  );
  const className = [
    'free-node',
    `free-node--${node.type}`,
    selected ? 'is-selected' : '',
    isConnectTarget ? 'is-connect-target' : '',
    isGenerator ? 'generator-node' : '',
    node.status === 'generating' ? 'is-generating' : '',
  ].filter(Boolean).join(' ');

  function patchConfig(patch: Partial<NonNullable<CanvasNodeData['generationConfig']>>) {
    if (!config) {
      return;
    }
    onPatch(node.id, { generationConfig: { ...config, ...patch } });
  }

  return (
    <div
      className={className}
      {...(isGenerator ? { 'data-connect-target': node.id } : {})}
      style={{ width: node.size.width, minHeight: node.size.height }}
      onPointerDown={(event) => onPointerDown(event, node.id)}
      onClick={(event) => onSelect(node.id, event.shiftKey || event.ctrlKey || event.metaKey)}
    >
      <button className="node-delete-button" type="button" title="删除节点" onClick={() => onDelete(node.id)}>
        <Trash2 size={15} />
      </button>

      {node.type === 'image' ? (
        <>
          <button
            className="connection-handle connection-handle--left"
            type="button"
            data-connect-source={node.id}
            title="拖拽连接到图片生成节点"
            onPointerDown={(event) => onConnectStart(event, node, 'left')}
          >
            <Plus size={18} />
          </button>
          <button
            className="connection-handle connection-handle--right"
            type="button"
            data-connect-source={node.id}
            title="拖拽连接到图片生成节点"
            onPointerDown={(event) => onConnectStart(event, node, 'right')}
          >
            <Plus size={18} />
          </button>
        </>
      ) : null}

      {node.type === 'text' ? (
        <button
          className="connection-handle connection-handle--right"
          type="button"
          data-connect-source={node.id}
          title="拖拽文本到图片生成节点"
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
      </div>

      {node.type === 'image' ? (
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
              {node.status === 'generating' ? <Loader2 className="is-spinning" size={20} /> : <Send size={20} />}
            </button>
          </div>
          {node.error ? <p className="free-node-error">{node.error}</p> : null}
          <GeneratedStrip assetIds={node.outputAssetIds} />
        </>
      ) : null}

      {node.type !== 'image' && !isGenerator ? (
        <>
          <textarea
            value={node.prompt ?? ''}
            placeholder={`${meta.label} 节点内容...`}
            onPointerDown={stopNodeInput}
            onChange={(event) => onPatch(node.id, { prompt: event.target.value })}
          />
          {node.type !== 'text' ? (
            <span className="free-node-note">当前节点可编排、可连接占位；真实生成能力将在后续阶段接入。</span>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export function WorkflowCanvas() {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; world: CanvasPoint; nodeId?: string; edgeId?: string } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [selectionBox, setSelectionBox] = useState<SelectionBox | null>(null);
  const [connectionDraft, setConnectionDraft] = useState<Extract<DragState, { kind: 'connect' }> | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const nodes = useWorkflowStore((state) => state.canvasNodes);
  const selectedCanvasNodeIds = useWorkflowStore((state) => state.selectedCanvasNodeIds);
  const canvasEdges = useWorkflowStore((state) => state.canvasEdges);
  const selectedCanvasEdgeId = useWorkflowStore((state) => state.selectedCanvasEdgeId);
  const viewport = useWorkflowStore((state) => state.viewport);
  const imageProviders = useWorkflowStore((state) => state.imageProviders);
  const logs = useWorkflowStore((state) => state.logs);
  const addCanvasNode = useWorkflowStore((state) => state.addCanvasNode);
  const updateCanvasNode = useWorkflowStore((state) => state.updateCanvasNode);
  const deleteCanvasNode = useWorkflowStore((state) => state.deleteCanvasNode);
  const selectCanvasNode = useWorkflowStore((state) => state.selectCanvasNode);
  const selectCanvasNodes = useWorkflowStore((state) => state.selectCanvasNodes);
  const addCanvasEdge = useWorkflowStore((state) => state.addCanvasEdge);
  const deleteCanvasEdge = useWorkflowStore((state) => state.deleteCanvasEdge);
  const selectCanvasEdge = useWorkflowStore((state) => state.selectCanvasEdge);
  const setViewport = useWorkflowStore((state) => state.setViewport);
  const resetViewport = useWorkflowStore((state) => state.resetViewport);
  const clearLogs = useWorkflowStore((state) => state.clearLogs);
  const pushToast = useToastStore((state) => state.pushToast);

  const selectedNodes = useMemo(
    () => nodes.filter((node) => selectedCanvasNodeIds.includes(node.id)),
    [nodes, selectedCanvasNodeIds],
  );
  const selectedBounds = useMemo(() => boundsForNodes(selectedNodes), [selectedNodes]);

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
    addCanvasNode('image', position, {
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
    event.preventDefault();
    event.stopPropagation();
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    const node = nodes.find((item) => item.id === nodeId);
    if (!node) {
      return;
    }
    if (!selectedCanvasNodeIds.includes(nodeId)) {
      selectCanvasNode(nodeId, additive ? 'add' : 'replace');
    }
    const dragIds = selectedCanvasNodeIds.includes(nodeId) ? selectedCanvasNodeIds : [nodeId];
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
    event.preventDefault();
    setMenu(null);
    selectCanvasEdge(undefined);

    if (event.button === 1 || event.altKey) {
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

    if (drag.kind === 'node') {
      const dx = Math.round((event.clientX - drag.startX) / viewport.zoom);
      const dy = Math.round((event.clientY - drag.startY) / viewport.zoom);
      const snapped = snapDragToNodes(drag.nodeOrigins, nodes, dx, dy, viewport.zoom);
      setSnapGuides(snapped.guides);
      drag.nodeOrigins.forEach((origin) => {
        updateCanvasNode(origin.id, { position: { x: origin.x + snapped.dx, y: origin.y + snapped.dy } });
      });
      return;
    }

    if (drag.kind === 'pan') {
      setViewport({
        ...viewport,
        x: Math.round(drag.originX + event.clientX - drag.startX),
        y: Math.round(drag.originY + event.clientY - drag.startY),
      });
      return;
    }

    if (drag.kind === 'select') {
      const screen = toCanvasScreen(event.clientX, event.clientY);
      const world = toWorld(event.clientX, event.clientY);
      setSelectionBox((box) => box ? { ...box, current: screen, currentWorld: world } : box);
      return;
    }

    const nextDraft = {
      ...drag,
      currentWorld: toWorld(event.clientX, event.clientY),
    };
    dragRef.current = nextDraft;
    setConnectionDraft(nextDraft);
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
        title: '连接目标不是图片生成节点',
        detail: hovered?.type === 'image'
          ? '这是参考图片节点，不是图片生成节点。请拖到“图片生成”卡片，或拖到空白处自动创建图片生成节点。'
          : '请拖到图片生成节点，或拖到空白画布自动创建图片生成节点。',
      });
      return;
    }

    const movedDistance = Math.hypot(drag.currentWorld.x - drag.startWorld.x, drag.currentWorld.y - drag.startWorld.y);
    if (!toNode && (hoveredNodeId === fromNode.id || movedDistance < 24)) {
      pushToast({ tone: 'error', title: '连接未完成', detail: '请从手柄拖到图片生成节点，或拖到空白画布自动创建图片生成节点。' });
      return;
    }

    if (!toNode) {
      const position = toWorld(event.clientX, event.clientY);
      toNode = addCanvasNode('generator', { x: position.x + 56, y: position.y - 120 });
      pushToast({ tone: 'success', title: '已创建图片生成节点', detail: '已自动把当前节点连接到新的图片生成节点。' });
    }

    if (toNode.type !== 'generator' || toNode.id === fromNode.id) {
      pushToast({ tone: 'error', title: '连接失败', detail: '请把图片或文本节点连接到图片生成节点。' });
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
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    releasePointer(event.pointerId);

    if (drag.kind === 'select' && selectionBox) {
      const width = Math.abs(selectionBox.current.x - selectionBox.start.x);
      const height = Math.abs(selectionBox.current.y - selectionBox.start.y);
      const selected = width < 4 && height < 4
        ? []
        : nodes.filter((node) => isNodeInsideBox(node, selectionBox)).map((node) => node.id);
      selectCanvasNodes(selectionBox.additive ? Array.from(new Set([...selectedCanvasNodeIds, ...selected])) : selected);
      setSelectionBox(null);
    }

    if (drag.kind === 'connect') {
      completeConnection(event, drag);
      setConnectionDraft(null);
    }

    setSnapGuides([]);
    dragRef.current = null;
  }

  function zoomCanvas(event: WheelEvent<HTMLDivElement>) {
    if (isInteractiveTarget(event.target)) {
      return;
    }
    event.preventDefault();
    const nextZoom = clamp(viewport.zoom - event.deltaY * 0.001, MIN_ZOOM, MAX_ZOOM);
    setViewport({ ...viewport, zoom: Number(nextZoom.toFixed(2)) });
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
      <div
        className={`workflow-canvas free-canvas ${dragOver ? 'is-drag-over' : ''}`}
        ref={canvasRef}
        onPointerDown={startCanvasPointer}
        onPointerMove={moveDrag}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
        onLostPointerCapture={() => {
          dragRef.current = null;
          setSelectionBox(null);
          setConnectionDraft(null);
          setSnapGuides([]);
        }}
        onWheel={zoomCanvas}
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
        <div className="canvas-topbar canvas-float">
          <div className="canvas-brand">
            <Layers3 size={18} />
            <strong>AI 节点画布</strong>
            <span>{nodes.length} 个节点 / {canvasEdges.length} 条连线</span>
          </div>
          <div className="canvas-topbar-actions">
            <button type="button" className="ghost-button compact-button" onClick={() => addNode('api', toWorld(window.innerWidth / 2, 160))}>
              <Settings2 size={15} /> API 节点
            </button>
            <button type="button" className="ghost-button compact-button" onClick={() => setLogsOpen((value) => !value)}>
              <TerminalSquare size={15} /> 日志 {logs.length}
            </button>
          </div>
        </div>

        <div
          className="canvas-world free-canvas-world"
          style={{
            width: WORLD_WIDTH,
            height: WORLD_HEIGHT,
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
          }}
        >
          <svg className="canvas-edge-layer" width={WORLD_WIDTH} height={WORLD_HEIGHT}>
            {canvasEdges.map((edge: CanvasEdgeData) => {
              const from = nodes.find((node) => node.id === edge.fromNodeId);
              const to = nodes.find((node) => node.id === edge.toNodeId);
              if (!from || !to) {
                return null;
              }
              return (
                <path
                  key={edge.id}
                  data-edge-id={edge.id}
                  className={`canvas-edge ${selectedCanvasEdgeId === edge.id ? 'is-selected' : ''} canvas-edge--${edge.type}`}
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
                className="canvas-edge canvas-edge--draft"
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
              className="node-position"
              data-node-id={node.id}
              style={{ transform: `translate(${node.position.x}px, ${node.position.y}px)` }}
            >
              <CanvasNode
                node={node}
                imageProviders={imageProviders}
                selected={selectedCanvasNodeIds.includes(node.id)}
                isConnectTarget={Boolean(connectionDraft && node.type === 'generator' && node.id !== connectionDraft.fromNodeId)}
                inputSummary={node.type === 'generator' ? getGeneratorInputSummary(node.id) : undefined}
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

        <div className="canvas-float canvas-zoom">
          <button className="icon-button" type="button" title="缩小" onClick={() => setViewport({ ...viewport, zoom: clamp(viewport.zoom - 0.1, MIN_ZOOM, MAX_ZOOM) })}>
            <Minus size={16} />
          </button>
          <span>{Math.round(viewport.zoom * 100)}%</span>
          <button className="icon-button" type="button" title="放大" onClick={() => setViewport({ ...viewport, zoom: clamp(viewport.zoom + 0.1, MIN_ZOOM, MAX_ZOOM) })}>
            <Plus size={16} />
          </button>
          <button className="ghost-button" type="button" onClick={resetViewport}>适应屏幕</button>
        </div>

        <div className="canvas-float canvas-hint">
          拖拽移动画布 / Alt 框选节点 / 右键打开菜单 / Delete 删除所选
        </div>

        {menu ? (
          <div className="canvas-menu" style={{ left: menu.x, top: menu.y }}>
            {menu.edgeId ? (
              <MenuItem icon={<Trash2 size={16} />} onClick={() => { deleteCanvasEdge(menu.edgeId!); setMenu(null); }}>
                删除连线
              </MenuItem>
            ) : null}
            {menu.nodeId ? (
              <MenuItem icon={<Trash2 size={16} />} onClick={() => void deleteNodesWithAssets([menu.nodeId!])}>
                删除节点
              </MenuItem>
            ) : null}
            <MenuItem icon={<Upload size={16} />} onClick={() => fileInputRef.current?.click()}>
              上传
            </MenuItem>
            <MenuItem icon={<Settings2 size={16} />} onClick={() => addNode('api')}>
              添加 API 节点
            </MenuItem>
            <MenuItem icon={<Type size={16} />} onClick={() => addNode('text')}>
              添加文本节点
            </MenuItem>
            <MenuItem icon={<ImageIcon size={16} />} onClick={() => addNode('image')}>
              添加图片节点
            </MenuItem>
            <MenuItem icon={<ImageIcon size={16} />} onClick={() => addNode('generator')}>
              添加图片生成节点
            </MenuItem>
            <MenuItem icon={<FileVideo size={16} />} onClick={() => addNode('video')}>
              添加视频节点
            </MenuItem>
            <MenuItem icon={<FileAudio size={16} />} onClick={() => addNode('audio')}>
              添加音频节点
            </MenuItem>
            <MenuItem icon={<Bot size={16} />} onClick={() => addNode('agent')}>
              添加 Agent 节点
            </MenuItem>
            <MenuItem icon={<Maximize2 size={16} />} onClick={() => { resetViewport(); setMenu(null); }}>
              适应屏幕
            </MenuItem>
            <MenuItem icon={<Clipboard size={16} />} onClick={() => void pasteImageAt()}>
              粘贴
            </MenuItem>
          </div>
        ) : null}

        {selectedNodes.length ? (
          <div className="canvas-float selected-node-mini">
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
          </div>
        ) : selectedCanvasEdgeId ? (
          <div className="canvas-float selected-node-mini">
            <strong>已选择连线</strong>
            <span>按 Delete 删除</span>
          </div>
        ) : null}

        <div className={`canvas-log-drawer ${logsOpen ? 'is-open' : ''}`}>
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
        </div>
      </div>
    </section>
  );
}
