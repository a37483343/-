import {
  Gauge,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  TerminalSquare,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { AssistantImageAttachment } from '../assistant/assistantTypes';
import { fetchCodexAssetBlob } from '../services/codexSidecar';
import {
  useAgentEngineStore,
  type CodexConnectionStatus,
  type CodexPanelMessage,
} from '../store/agentEngineStore';
import type { CanvasCodexReasoningEffort, CanvasNodeData } from '../types';
import { createAssetId, type ImageAssetRecord } from '../utils/assetRepository';
import { GlassButton } from './ui/GlassButton';

interface CodexSidecarPanelProps {
  projectId: string;
  selectedNodes: CanvasNodeData[];
  selectedNodeContextText?: string;
  selectedNodeContextImages?: AssistantImageAttachment[];
  onCreateImageNodeFromAsset: (asset: ImageAssetRecord, screenPoint?: { x: number; y: number }) => void | Promise<void>;
  onAssistantBusyChange?: (busy: boolean) => void;
}

const EMPTY_MESSAGES: CodexPanelMessage[] = [];
const reasoningOptions: Array<{ value: CanvasCodexReasoningEffort; label: string }> = [
  { value: 'low', label: '低' },
  { value: 'medium', label: '中' },
  { value: 'high', label: '高' },
  { value: 'xhigh', label: '超高' },
];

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
      ? `\n\n[Selected image context]\n${selectedNodeContextImages.map((image, index) => `${index + 1}. ${image.name} (${image.mimeType})`).join('\n')}`
      : '',
  ];
  return parts.filter(Boolean).join('');
}

function renderMessageLabel(message: CodexPanelMessage) {
  if (message.kind === 'image') {
    return 'Codex Image';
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

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Cannot read image blob.'));
    reader.readAsDataURL(blob);
  });
}

export const CodexSidecarPanel = memo(function CodexSidecarPanel({
  projectId,
  selectedNodes,
  selectedNodeContextText,
  selectedNodeContextImages = [],
  onCreateImageNodeFromAsset,
  onAssistantBusyChange,
}: CodexSidecarPanelProps) {
  const messagesByProject = useAgentEngineStore((state) => state.messagesByProject);
  const busyProjectIds = useAgentEngineStore((state) => state.busyProjectIds);
  const codexStatus = useAgentEngineStore((state) => state.codexStatus);
  const codexError = useAgentEngineStore((state) => state.codexError);
  const codexInfo = useAgentEngineStore((state) => state.codexInfo);
  const model = useAgentEngineStore((state) => state.model);
  const sidecarUrl = useAgentEngineStore((state) => state.sidecarUrl);
  const reasoningEffort = useAgentEngineStore((state) => state.reasoningEffort);
  const setReasoningEffort = useAgentEngineStore((state) => state.setReasoningEffort);
  const connectProjectEvents = useAgentEngineStore((state) => state.connectProjectEvents);
  const detectCodex = useAgentEngineStore((state) => state.detectCodex);
  const sendCodexMessage = useAgentEngineStore((state) => state.sendCodexMessage);
  const interruptCodexTurn = useAgentEngineStore((state) => state.interruptCodexTurn);
  const clearCodexMessages = useAgentEngineStore((state) => state.clearCodexMessages);
  const updateCodexMessage = useAgentEngineStore((state) => state.updateCodexMessage);
  const [draft, setDraft] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const importingImageIdsRef = useRef<Set<string>>(new Set());

  const messages = messagesByProject[projectId] ?? EMPTY_MESSAGES;
  const busy = Boolean(busyProjectIds[projectId]);
  const selectedSummary = useMemo(() => selectedNodeSummary(selectedNodes), [selectedNodes]);
  const canSend = Boolean(draft.trim()) && !busy;

  useEffect(() => {
    connectProjectEvents(projectId);
  }, [connectProjectEvents, projectId]);

  useEffect(() => {
    if (codexStatus === 'idle') {
      void detectCodex();
    }
  }, [codexStatus, detectCodex]);

  useEffect(() => {
    onAssistantBusyChange?.(busy);
  }, [busy, onAssistantBusyChange]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length, messages[messages.length - 1]?.content]);

  useEffect(() => {
    messages.forEach((message) => {
      if (message.kind !== 'image' || !message.imagePath || message.imageDataUrl || importingImageIdsRef.current.has(message.id)) {
        return;
      }
      importingImageIdsRef.current.add(message.id);
      void (async () => {
        try {
          const blob = await fetchCodexAssetBlob(message.imagePath!, sidecarUrl);
          const dataUrl = await blobToDataUrl(blob);
          updateCodexMessage(projectId, message.id, {
            imageDataUrl: dataUrl,
            imageMimeType: blob.type || 'image/png',
          });
        } catch (error) {
          updateCodexMessage(projectId, message.id, {
            kind: 'error',
            content: error instanceof Error ? error.message : '无法读取 Codex 图片。',
            status: 'error',
          });
        } finally {
          importingImageIdsRef.current.delete(message.id);
        }
      })();
    });
  }, [messages, projectId, sidecarUrl, updateCodexMessage]);

  async function submitDraft() {
    if (!canSend) {
      return;
    }
    const prompt = buildCodexPrompt({
      draft,
      selectedNodes,
      selectedNodeContextText,
      selectedNodeContextImages,
    });
    setDraft('');
    await sendCodexMessage(projectId, prompt);
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void submitDraft();
    }
  }

  async function importCodexImage(message: CodexPanelMessage) {
    if (!message.imageDataUrl) {
      return;
    }
    const asset: ImageAssetRecord = {
      id: createAssetId('codex-image'),
      name: 'codex-image.png',
      mimeType: message.imageMimeType || 'image/png',
      dataUrl: message.imageDataUrl,
      createdAt: new Date().toISOString(),
    };
    await onCreateImageNodeFromAsset(asset);
    updateCodexMessage(projectId, message.id, { imageAssetId: asset.id });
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
    setDraft('基于当前画布上下文生成一张高质量图片，并在完成后把图片结果返回给画布。');
  }

  return (
    <div className="codex-sidecar-panel">
      <section className="codex-sidecar-status">
        <div className={`codex-status-pill is-${codexStatus}`}>
          <TerminalSquare size={14} />
          <span>{statusText(codexStatus)}</span>
        </div>
        <button
          type="button"
          className="codex-panel-icon-button"
          title="重新检测 Codex"
          onClick={() => void detectCodex()}
        >
          <RefreshCw size={14} />
        </button>
      </section>

      <section className="codex-sidecar-controls">
        <div className="codex-quick-actions">
          <button type="button" onClick={() => quickPrompt('change-node')}><Sparkles size={13} /> 变更选中节点</button>
          <button type="button" onClick={() => quickPrompt('optimize')}><Wand2 size={13} /> 提示词优化</button>
          <button type="button" onClick={() => quickPrompt('generate-image')}><ImageIcon size={13} /> 生成图片</button>
        </div>
        <div className="codex-control-row">
          <span>模型</span>
          <strong>{model}</strong>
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
        <div className="codex-control-row">
          <span>CLI</span>
          <strong>{codexInfo?.version || codexInfo?.command || '未检测'}</strong>
        </div>
      </section>

      {selectedSummary ? (
        <section className="codex-context-strip">
          <span>{selectedNodes.length} 个选中节点</span>
          <strong>{selectedNodes[0]?.title}</strong>
        </section>
      ) : null}

      <div ref={scrollRef} className="codex-message-list" role="log" aria-live="polite">
        {messages.length ? messages.map((message) => (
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
              {message.status === 'streaming' ? <Loader2 className="is-spinning" size={12} /> : null}
            </header>
            {message.kind === 'image' ? (
              <div className="codex-image-card">
                {message.imageDataUrl ? (
                  <img src={message.imageDataUrl} alt="Codex generated result" />
                ) : (
                  <div className="codex-image-loading">
                    <Loader2 className="is-spinning" size={16} />
                    <span>读取 Codex 图片...</span>
                  </div>
                )}
                <footer>
                  <span>{message.imagePath ? '本机 Codex 输出' : 'Codex Image'}</span>
                  <button
                    type="button"
                    disabled={!message.imageDataUrl || Boolean(message.imageAssetId)}
                    onClick={() => void importCodexImage(message)}
                  >
                    {message.imageAssetId ? '已加入画布' : '导入画布'}
                  </button>
                </footer>
              </div>
            ) : (
              <pre>{message.content || (message.status === 'streaming' ? 'Codex 正在生成...' : '')}</pre>
            )}
          </article>
        )) : (
          <div className="codex-empty-state">
            <TerminalSquare size={24} />
            <span>等待 Codex 输入</span>
          </div>
        )}
      </div>

      {codexError ? <p className="codex-error-line">{codexError}</p> : null}

      <footer className="codex-composer">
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
          value={draft}
          rows={4}
          placeholder="向本机 Codex 发送任务..."
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleComposerKeyDown}
        />
        <div className="codex-composer-actions">
          <span className="codex-attach-hint"><Paperclip size={14} /> 可读取选中节点上下文</span>
          <GlassButton
            className="compact-button"
            title="清空 Codex 消息"
            disabled={busy || !messages.length}
            onClick={() => clearCodexMessages(projectId)}
          >
            <Trash2 size={15} />
          </GlassButton>
          <GlassButton
            className="compact-button"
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
