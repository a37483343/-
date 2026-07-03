import { PanelRight, Play, Trash2 } from 'lucide-react';
import { memo } from 'react';
import type { PointerEvent } from 'react';
import type { ProviderConfig } from '../../services/llm';
import { OPENAI_IMAGE_MODELS, canonicalOpenAIImageModel } from '../../services/llm/openaiImageModels';
import type {
  CanvasGenerationHistoryItem,
  CanvasNodeData,
  CanvasNodeStatus,
  CanvasNodeType,
  ImageProviderConfig,
} from '../../types';
import { GlassButton } from '../ui/GlassButton';
import { GlassPanel } from '../ui/GlassPanel';
import { GenerationHistoryPanel } from './nodes/views/image/GenerationHistoryPanel';
import { useCanvasRenderDiagnostics } from '../../canvas/hooks/useCanvasRenderDiagnostics';
import { imageModelDisplayLabel } from './nodes/shared/providerModelOptions';

interface CanvasInspectorProps {
  selectedNode?: CanvasNodeData;
  textProviders: ProviderConfig[];
  imageProviders: ImageProviderConfig[];
  historyExpanded: boolean;
  getNodeTypeLabel: (type: CanvasNodeType) => string;
  getStatusClass: (status: CanvasNodeStatus) => string;
  getStatusLabel: (status: CanvasNodeStatus) => string;
  onPatchNode: (id: string, patch: Partial<CanvasNodeData>) => void;
  onRunNode: (id: string) => void;
  onDeleteNode: (id: string) => void;
  onToggleHistory: (nodeId: string) => void;
  onSetHistoryOutput: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void;
  onCreateNodeFromHistory: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void;
  onDeleteHistoryItem: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
}

function stopInspectorInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

const GEMINI_IMAGE_MODELS = [
  'gemini-2.5-flash-image',
  'nano-banana',
  'nanobanana2',
  'gemini-3.1-flash-image',
  'gemini-3.1-flash-image-preview',
  'nano-banana-pro',
  'gemini-3-pro-image',
  'gemini-3-pro-image-preview',
];

function recommendedImageModels(provider: ImageProviderConfig | undefined) {
  if (provider?.type === 'gemini') {
    return GEMINI_IMAGE_MODELS;
  }
  if (provider?.type === 'openai') {
    return [...OPENAI_IMAGE_MODELS];
  }
  return [];
}

function imageModelOptions(provider: ImageProviderConfig | undefined, currentModel: string) {
  const seen = new Set<string>();
  return [
    currentModel,
    provider?.model,
    ...(provider?.modelList ?? []),
    ...recommendedImageModels(provider),
  ]
    .map((model) => canonicalOpenAIImageModel(model))
    .filter(Boolean)
    .filter((model) => {
      const key = model.toLowerCase();
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
}

export const CanvasInspector = memo(function CanvasInspector({
  selectedNode,
  textProviders,
  imageProviders,
  historyExpanded,
  getNodeTypeLabel,
  getStatusClass,
  getStatusLabel,
  onPatchNode,
  onRunNode,
  onDeleteNode,
  onToggleHistory,
  onSetHistoryOutput,
  onCreateNodeFromHistory,
  onDeleteHistoryItem,
  onOpenImagePreview,
}: CanvasInspectorProps) {
  useCanvasRenderDiagnostics('CanvasInspector', {
    nodeId: selectedNode?.id,
    nodeType: selectedNode?.type,
    historyExpanded,
  });
  const selectedImageProvider = selectedNode?.generationConfig?.mode === 'image'
    ? imageProviders.find((provider) => provider.id === selectedNode.generationConfig?.providerId)
    : undefined;
  const selectedImageModel = selectedNode?.generationConfig?.mode === 'image'
    ? canonicalOpenAIImageModel(selectedNode.generationConfig.model)
    : '';
  const selectedImageModelOptions = selectedNode?.generationConfig?.mode === 'image'
    ? imageModelOptions(selectedImageProvider, selectedNode.generationConfig.model)
    : [];

  return (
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
              onPointerDown={stopInspectorInput}
              onChange={(event) => onPatchNode(selectedNode.id, { title: event.target.value })}
            />
          </label>
          <label>
            <span>节点类型</span>
            <input value={getNodeTypeLabel(selectedNode.type)} readOnly />
          </label>
          {selectedNode.generationConfig ? (
            <>
              <label>
                <span>模型服务商</span>
                <select
                  value={selectedNode.generationConfig.providerId}
                  onPointerDown={stopInspectorInput}
                  onChange={(event) => {
                    const provider = selectedNode.generationConfig?.mode === 'image'
                      ? imageProviders.find((item) => item.id === event.target.value)
                      : textProviders.find((item) => item.id === event.target.value);
                    onPatchNode(selectedNode.id, {
                      generationConfig: {
                        ...selectedNode.generationConfig!,
                        providerId: event.target.value,
                        model: provider?.model ?? selectedNode.generationConfig!.model,
                      },
                    });
                  }}
                >
                  {(selectedNode.generationConfig.mode === 'image' ? imageProviders : textProviders).map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {'profileName' in provider ? provider.profileName : provider.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>模型</span>
                {selectedNode.generationConfig.mode === 'image' ? (
                  <select
                    value={selectedImageModel}
                    onPointerDown={stopInspectorInput}
                    onChange={(event) => onPatchNode(selectedNode.id, {
                      generationConfig: { ...selectedNode.generationConfig!, model: event.target.value },
                    })}
                  >
                    {selectedImageModelOptions.map((model) => (
                      <option key={model} value={model}>{imageModelDisplayLabel(model)} / {model}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={selectedNode.generationConfig.model}
                    onPointerDown={stopInspectorInput}
                    onChange={(event) => onPatchNode(selectedNode.id, {
                      generationConfig: { ...selectedNode.generationConfig!, model: event.target.value },
                    })}
                  />
                )}
              </label>
            </>
          ) : null}
          {selectedNode.type !== 'image' ? (
            <label>
              <span>Prompt</span>
              <textarea
                value={selectedNode.prompt ?? ''}
                onPointerDown={stopInspectorInput}
                onChange={(event) => onPatchNode(selectedNode.id, { prompt: event.target.value })}
              />
            </label>
          ) : null}
          <div className="canvas-inspector-status">
            <span className={`canvas-node-status-dot canvas-node-status-dot--${getStatusClass(selectedNode.status)}`} />
            <span>{getStatusLabel(selectedNode.status)}</span>
          </div>
          {selectedNode.generationConfig?.mode === 'image' ? (
            <GenerationHistoryPanel
              node={selectedNode}
              expanded={historyExpanded}
              onToggle={() => onToggleHistory(selectedNode.id)}
              onSetOutput={(item) => onSetHistoryOutput(selectedNode, item)}
              onCreateNode={(item) => onCreateNodeFromHistory(selectedNode, item)}
              onDeleteItem={(item) => onDeleteHistoryItem(selectedNode, item)}
              onOpenImagePreview={onOpenImagePreview}
            />
          ) : null}
          {selectedNode.error ? (
            <details className="canvas-inspector-error">
              <summary>错误信息</summary>
              <pre>{selectedNode.error}</pre>
            </details>
          ) : null}
          <div className="canvas-inspector-actions">
            {selectedNode.type !== 'image' ? (
              <GlassButton variant="primary" onClick={() => onRunNode(selectedNode.id)}>
                <Play size={15} /> 测试单节点运行
              </GlassButton>
            ) : null}
            <GlassButton variant="danger" onClick={() => onDeleteNode(selectedNode.id)}>
              <Trash2 size={15} /> 删除节点
            </GlassButton>
          </div>
        </div>
      ) : (
        <p className="muted-text">选择一个节点后，可在这里编辑标题、Prompt、模型与查看运行状态。API Key 不会显示在属性面板中。</p>
      )}
    </GlassPanel>
  );
});
