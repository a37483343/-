import { PanelRight, Play, Trash2, WandSparkles, X } from 'lucide-react';
import { lazy, memo, Suspense, useEffect, useState } from 'react';
import type { PointerEvent } from 'react';
import type { ProviderConfig } from '../../services/llm';
import type {
  CanvasGenerationHistoryItem,
  CanvasGenerationConfig,
  CanvasNodeData,
  CanvasNodeStatus,
  CanvasNodeType,
  ImageProviderConfig,
  VideoProviderConfig,
} from '../../types';
import { GlassButton } from '../ui/GlassButton';
import { GlassPanel } from '../ui/GlassPanel';
import { GenerationHistoryPanel } from './nodes/views/image/GenerationHistoryPanel';
import { useCanvasRenderDiagnostics } from '../../canvas/hooks/useCanvasRenderDiagnostics';
import { VideoNodeInspector } from './nodes/views/video/VideoNodeInspector';
import { subscribeToImageSkillWorkbenchRequests } from './image-skill/imageSkillWorkbenchEvents';

const LazyImageSkillWorkbench = lazy(() => (
  import('./image-skill/ImageSkillWorkbench').then((module) => ({ default: module.ImageSkillWorkbench }))
));

interface CanvasInspectorProps {
  selectedNode?: CanvasNodeData;
  textProviders: ProviderConfig[];
  imageProviders: ImageProviderConfig[];
  videoProviders: VideoProviderConfig[];
  inputSummary?: { images: number; texts: number };
  referenceAssetCount?: number;
  referenceAssetIds?: string[];
  historyExpanded: boolean;
  getNodeTypeLabel: (type: CanvasNodeType) => string;
  getStatusClass: (status: CanvasNodeStatus) => string;
  getStatusLabel: (status: CanvasNodeStatus) => string;
  onPatchNode: (id: string, patch: Partial<CanvasNodeData>) => void;
  onClose: () => void;
  onRunNode: (id: string) => void;
  onDeleteNode: (id: string) => void;
  onToggleHistory: (nodeId: string) => void;
  onSetHistoryOutput: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void;
  onCreateNodeFromHistory: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void;
  onDeleteHistoryItem: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void;
  onCreateBranchFromHistory: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
  onDownloadImage: (assetId: string, title: string) => void;
  onOpenApiSettings: () => void;
}

function stopInspectorInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

export const CanvasInspector = memo(function CanvasInspector({
  selectedNode,
  textProviders,
  imageProviders,
  videoProviders,
  inputSummary,
  referenceAssetCount,
  referenceAssetIds = [],
  historyExpanded,
  getNodeTypeLabel,
  getStatusClass,
  getStatusLabel,
  onPatchNode,
  onClose,
  onRunNode,
  onDeleteNode,
  onToggleHistory,
  onSetHistoryOutput,
  onCreateNodeFromHistory,
  onDeleteHistoryItem,
  onCreateBranchFromHistory,
  onOpenImagePreview,
  onDownloadImage,
  onOpenApiSettings,
}: CanvasInspectorProps) {
  const [imageSkillWorkbenchOpen, setImageSkillWorkbenchOpen] = useState(false);
  const generationConfig = selectedNode?.generationConfig;
  const isVideoInspector = selectedNode?.type === 'video';
  const usesInlineGenerationControls = selectedNode?.type === 'model-call'
    || selectedNode?.type === 'generator';
  const showsGenerationSummary = Boolean(
    generationConfig && (usesInlineGenerationControls || selectedNode?.type === 'image'),
  );
  const generationProviderLabel = generationConfig?.mode === 'image'
    ? imageProviders.find((provider) => provider.id === generationConfig.providerId)?.label
    : generationConfig?.mode === 'video'
      ? videoProviders.find((provider) => provider.id === generationConfig.providerId)?.label
      : textProviders.find((provider) => provider.id === generationConfig?.providerId)?.profileName;

  useEffect(() => {
    if (!isVideoInspector) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isVideoInspector, onClose]);

  useEffect(() => {
    if (selectedNode?.generationConfig?.mode !== 'image' || !usesInlineGenerationControls) {
      setImageSkillWorkbenchOpen(false);
    }
  }, [selectedNode?.id, selectedNode?.generationConfig?.mode, usesInlineGenerationControls]);

  useEffect(() => subscribeToImageSkillWorkbenchRequests((nodeId) => {
    if (nodeId === selectedNode?.id && generationConfig?.mode === 'image') {
      setImageSkillWorkbenchOpen(true);
    }
  }), [generationConfig?.mode, selectedNode?.id]);

  function patchGenerationConfig(patch: Partial<CanvasGenerationConfig>) {
    if (!selectedNode?.generationConfig) {
      return;
    }
    onPatchNode(selectedNode.id, {
      generationConfig: {
        ...selectedNode.generationConfig,
        ...patch,
      },
    });
  }

  useCanvasRenderDiagnostics('CanvasInspector', {
    nodeId: selectedNode?.id,
    nodeType: selectedNode?.type,
    historyExpanded,
  });
  return (
    <>
      {isVideoInspector ? (
        <button
          className="canvas-video-inspector-scrim"
          type="button"
          tabIndex={-1}
          aria-label="关闭视频参数面板"
          onClick={onClose}
        />
      ) : null}
      <GlassPanel
        className={`canvas-inspector canvas-float ${isVideoInspector ? 'canvas-inspector--video' : ''}`.trim()}
        role={isVideoInspector ? 'dialog' : undefined}
        aria-label={isVideoInspector ? '视频生成参数' : undefined}
      >
      <div className="canvas-inspector-header">
        <div>
          <p className="eyebrow">{isVideoInspector ? 'Video Inspector' : 'Inspector'}</p>
          <strong>{selectedNode ? isVideoInspector ? '视频生成参数' : '节点属性' : '未选中节点'}</strong>
        </div>
        <div className="canvas-inspector-header-actions">
          <PanelRight size={18} aria-hidden="true" />
          <button type="button" title="关闭属性面板" aria-label="关闭属性面板" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
      </div>
      {selectedNode ? (
        <>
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
          {isVideoInspector ? (
            <VideoNodeInspector
              node={selectedNode}
              videoProviders={videoProviders}
              inputSummary={inputSummary}
              referenceAssetCount={referenceAssetCount}
              referenceAssetIds={referenceAssetIds}
              onPatchNode={onPatchNode}
            />
          ) : null}
          {generationConfig && !isVideoInspector && !showsGenerationSummary ? (
            <>
              <label>
                <span>模型服务商</span>
                <select
                  value={generationConfig.providerId}
                  onPointerDown={stopInspectorInput}
                  onChange={(event) => {
                    const provider = generationConfig.mode === 'image'
                      ? imageProviders.find((item) => item.id === event.target.value)
                      : generationConfig.mode === 'video'
                        ? videoProviders.find((item) => item.id === event.target.value)
                        : textProviders.find((item) => item.id === event.target.value);
                    patchGenerationConfig({
                      providerId: event.target.value,
                      model: provider?.model ?? generationConfig.model,
                    });
                  }}
                >
                  {generationConfig.mode === 'image'
                    ? imageProviders.map((provider) => (
                      <option key={provider.id} value={provider.id}>{provider.label}</option>
                    ))
                    : generationConfig.mode === 'video'
                      ? videoProviders.map((provider) => (
                        <option key={provider.id} value={provider.id}>{provider.label}</option>
                      ))
                      : textProviders.map((provider) => (
                        <option key={provider.id} value={provider.id}>{provider.profileName}</option>
                      ))}
                </select>
              </label>
              <label>
                <span>模型</span>
                <input
                  value={generationConfig.model}
                  onPointerDown={stopInspectorInput}
                  onChange={(event) => patchGenerationConfig({ model: event.target.value })}
                />
              </label>
              {generationConfig.mode === 'image' ? (
                <div className="canvas-inspector-field-grid">
                  <label>
                    <span>画面比例</span>
                    <select
                      value={generationConfig.aspectRatio}
                      onPointerDown={stopInspectorInput}
                      onChange={(event) => patchGenerationConfig({
                        aspectRatio: event.target.value as CanvasGenerationConfig['aspectRatio'],
                      })}
                    >
                      <option value="auto">自动</option>
                      <option value="1:1">1:1</option>
                      <option value="2:3">2:3</option>
                      <option value="4:3">4:3</option>
                      <option value="3:4">3:4</option>
                      <option value="16:9">16:9</option>
                      <option value="9:16">9:16</option>
                    </select>
                  </label>
                  <label>
                    <span>输出质量</span>
                    <select
                      value={generationConfig.imageSize}
                      onPointerDown={stopInspectorInput}
                      onChange={(event) => patchGenerationConfig({
                        imageSize: event.target.value as CanvasGenerationConfig['imageSize'],
                      })}
                    >
                      <option value="1K">1K</option>
                      <option value="2K">2K</option>
                      <option value="4K">4K</option>
                    </select>
                  </label>
                  <label>
                    <span>生成数量</span>
                    <select
                      value={generationConfig.count}
                      onPointerDown={stopInspectorInput}
                      onChange={(event) => patchGenerationConfig({ count: Number(event.target.value) })}
                    >
                      <option value={1}>1 张</option>
                      <option value={2}>2 张</option>
                      <option value={4}>4 张</option>
                    </select>
                  </label>
                </div>
              ) : null}
              {generationConfig.mode === 'video' ? (
                <div className="canvas-inspector-field-grid">
                  <label>
                    <span>视频画幅</span>
                    <select
                      value={generationConfig.videoAspectRatio ?? '16:9'}
                      onPointerDown={stopInspectorInput}
                      onChange={(event) => patchGenerationConfig({
                        videoAspectRatio: event.target.value as CanvasGenerationConfig['videoAspectRatio'],
                      })}
                    >
                      <option value="16:9">16:9</option>
                      <option value="9:16">9:16</option>
                      <option value="1:1">1:1</option>
                      <option value="4:3">4:3</option>
                      <option value="3:4">3:4</option>
                    </select>
                  </label>
                  <label>
                    <span>清晰度</span>
                    <select
                      value={generationConfig.videoResolution ?? '720p'}
                      onPointerDown={stopInspectorInput}
                      onChange={(event) => patchGenerationConfig({
                        videoResolution: event.target.value as CanvasGenerationConfig['videoResolution'],
                      })}
                    >
                      <option value="480p">480p</option>
                      <option value="720p">720p</option>
                      <option value="1080p">1080p</option>
                    </select>
                  </label>
                  <label>
                    <span>视频时长</span>
                    <select
                      value={generationConfig.videoDurationSeconds ?? 5}
                      onPointerDown={stopInspectorInput}
                      onChange={(event) => patchGenerationConfig({ videoDurationSeconds: Number(event.target.value) })}
                    >
                      <option value={5}>5 秒</option>
                      <option value={10}>10 秒</option>
                    </select>
                  </label>
                </div>
              ) : null}
            </>
          ) : null}
          {generationConfig && showsGenerationSummary ? (
            <section className="canvas-inspector-generation-summary" aria-label="生成参数摘要">
              <div>
                <span>服务商</span>
                <strong>{generationProviderLabel ?? generationConfig.providerId}</strong>
              </div>
              <div>
                <span>模型</span>
                <strong>{generationConfig.model}</strong>
              </div>
              {generationConfig.mode === 'image' ? (
                <div>
                  <span>输出规格</span>
                  <strong>{generationConfig.aspectRatio} · {generationConfig.imageSize} · {generationConfig.count} 张</strong>
                </div>
              ) : null}
              {generationConfig.mode === 'video' ? (
                <div>
                  <span>输出规格</span>
                  <strong>{generationConfig.videoAspectRatio ?? '16:9'} · {generationConfig.videoResolution ?? '720p'} · {generationConfig.videoDurationSeconds ?? 5} 秒</strong>
                </div>
              ) : null}
              {usesInlineGenerationControls ? <p>生成参数请直接在节点内调整。</p> : null}
            </section>
          ) : null}
          {selectedNode.type !== 'image' && !isVideoInspector && !usesInlineGenerationControls ? (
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
          </div>
          <div className="canvas-inspector-actions">
            {generationConfig?.mode === 'image' && usesInlineGenerationControls ? (
              <GlassButton data-testid="open-image-skill-workbench" variant="primary" onClick={() => setImageSkillWorkbenchOpen(true)}>
                <WandSparkles size={15} />
                打开生图工作台
              </GlassButton>
            ) : selectedNode.type !== 'image' ? (
              <GlassButton variant="primary" onClick={() => onRunNode(selectedNode.id)}>
                <Play size={15} />
                {generationConfig?.mode === 'image'
                  ? '生成并添加到画布'
                  : generationConfig?.mode === 'video'
                    ? '生成视频'
                    : '运行节点'}
              </GlassButton>
            ) : null}
            <GlassButton variant="danger" onClick={() => onDeleteNode(selectedNode.id)}>
              <Trash2 size={15} /> 删除节点
            </GlassButton>
          </div>
        </>
      ) : (
        <p className="muted-text">选择一个节点后，可在这里编辑标题、Prompt、模型与查看运行状态。API Key 不会显示在属性面板中。</p>
      )}
      </GlassPanel>
      {imageSkillWorkbenchOpen && selectedNode && generationConfig?.mode === 'image' ? (
        <Suspense fallback={null}>
          <LazyImageSkillWorkbench
            node={selectedNode}
            imageProviders={imageProviders}
            referenceAssetIds={referenceAssetIds}
            onClose={() => setImageSkillWorkbenchOpen(false)}
            onPatchNode={onPatchNode}
            onRunNode={onRunNode}
            onSetHistoryOutput={(item) => onSetHistoryOutput(selectedNode, item)}
            onCreateNodeFromHistory={(item) => onCreateNodeFromHistory(selectedNode, item)}
            onCreateBranchFromHistory={(item) => onCreateBranchFromHistory(selectedNode, item)}
            onDownloadImage={onDownloadImage}
            onOpenImagePreview={onOpenImagePreview}
            onOpenApiSettings={onOpenApiSettings}
          />
        </Suspense>
      ) : null}
    </>
  );
});
