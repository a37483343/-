import { AlertCircle, ArrowRight, Bot, ImagePlus, Link2, Loader2 } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import type { ChangeEvent, MouseEvent, PointerEvent } from 'react';
import type { GeneratorTextInputSource } from '../../../../../canvas/generatorInputSources';
import type { ImageGenerationSize, ProviderConfig, ProviderType } from '../../../../../services/llm';
import type { TextModelOption } from '../../../../../services/llm/textModels';
import type { CanvasGenerationConfig, CanvasNodeData } from '../../../../../types';
import {
  getCachedCanvasImageAsset,
  getCachedCanvasImageThumbnail,
} from '../../../../../stores/canvasAssetStore';
import {
  createAssetId,
  ensureImageAssetPreview,
  fileToDataUrl,
  saveImageAsset,
} from '../../../../../utils/assetRepository';
import { NodeModeChips } from '../../shared';
import { CanvasAssetPreview } from '../../image-preview/CanvasAssetPreview';
import { GeneratedOutputSummary } from './GeneratedOutputSummary';
import { GeneratorReferencePreview } from './GeneratorInputPreviews';
import { ImageModelPicker, TextModelPicker, VideoModelPicker } from './GeneratorModelPickers';
import { GeneratorPromptMentionEditor } from './GeneratorPromptMentionEditor';
import { CanvasVideoModelControls } from '../video/CanvasVideoModelControls';
import {
  GeneratorAspectRatioSelect,
  GeneratorCompactParameterStrip,
  GeneratorCodexBackendSelect,
  GeneratorCountSelect,
  GeneratorImageSizeSelect,
  GeneratorModeSelect,
  GeneratorOutputMetrics,
  GeneratorSubmitButton,
} from './GeneratorToolbarControls';
import type { CanvasNodePatchHandler } from '../types';
import type { ImageModelOption, VideoModelOption } from '../../shared/providerModelOptions';

export interface GeneratorControlsState {
  node: CanvasNodeData;
  config: NonNullable<CanvasNodeData['generationConfig']>;
  modeLabels: Record<CanvasGenerationConfig['mode'], string>;
  hasReferenceInput: boolean;
  referenceAssetIds?: string[];
  inputSummary?: { images: number; texts: number };
  inputTextSources?: GeneratorTextInputSource[];
  textProviders: ProviderConfig[];
  selectedTextModel: string;
  selectedTextProviderType?: ProviderType;
  textModelMenuOpen: boolean;
  isCodexImageNode: boolean;
  codexImageBackend: NonNullable<CanvasGenerationConfig['codexImageBackend']>;
  codexBackendTitle: string;
  selectedModel: string;
  selectedProviderId?: string;
  imageModelOptions: ImageModelOption[];
  imageModelMenuOpen: boolean;
  selectedVideoModel: string;
  selectedVideoProviderId?: string;
  videoModelOptions: VideoModelOption[];
  videoModelMenuOpen: boolean;
  selectedDisplayAspectRatio: CanvasGenerationConfig['aspectRatio'];
  selectedAspectRatioIcon: { className: string; label: string };
  visibleAspectRatios: readonly CanvasGenerationConfig['aspectRatio'][];
  showImageSizeSelect: boolean;
  selectedApiImageSize: ImageGenerationSize;
  targetDimensionsLabel: string;
  imageSizeOptions: readonly ImageGenerationSize[];
  countOptions: readonly number[];
  creditEstimate: number;
  isOpenAIQuota: boolean;
  canGenerate: boolean;
  generateTitle: string;
  running: boolean;
  imagePreviewHidden: boolean;
  imagePreviewCollapsed: boolean;
}

export interface GeneratorControlsActions {
  onPatch: CanvasNodePatchHandler;
  onTextToImage: () => void;
  onReferenceMode: () => void;
  onNextPhase: (label: string) => void;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onModeChange: (mode: CanvasGenerationConfig['mode']) => void;
  onTextModelMenuOpenChange: (open: boolean) => void;
  onSelectTextModel: (option: TextModelOption) => void;
  onCodexBackendChange: (backend: NonNullable<CanvasGenerationConfig['codexImageBackend']>) => void;
  onImageModelMenuOpenChange: (open: boolean) => void;
  onSelectImageModel: (option: ImageModelOption) => void;
  onVideoModelMenuOpenChange: (open: boolean) => void;
  onSelectVideoModel: (option: VideoModelOption) => void;
  onAspectRatioChange: (aspectRatio: CanvasGenerationConfig['aspectRatio']) => void;
  onImageSizeChange: (imageSize: ImageGenerationSize) => void;
  onCountChange: (count: number) => void;
  onGenerateClick: (event: MouseEvent<HTMLButtonElement>) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
  onSelectWorkflowStep?: (stepIndex: number) => void;
}

interface GeneratorControlsProps {
  state: GeneratorControlsState;
  actions: GeneratorControlsActions;
}

export function GeneratorControls({
  state,
  actions,
}: GeneratorControlsProps) {
  const {
    node,
    config,
    modeLabels,
    hasReferenceInput,
    referenceAssetIds,
    inputSummary,
    inputTextSources,
    textProviders,
    selectedTextModel,
    selectedTextProviderType,
    textModelMenuOpen,
    isCodexImageNode,
    codexImageBackend,
    codexBackendTitle,
    selectedModel,
    selectedProviderId,
    imageModelOptions,
    imageModelMenuOpen,
    selectedVideoModel,
    selectedVideoProviderId,
    videoModelOptions,
    videoModelMenuOpen,
    selectedDisplayAspectRatio,
    selectedAspectRatioIcon,
    visibleAspectRatios,
    showImageSizeSelect,
    selectedApiImageSize,
    targetDimensionsLabel,
    imageSizeOptions,
    countOptions,
    creditEstimate,
    isOpenAIQuota,
    canGenerate,
    generateTitle,
    running,
    imagePreviewHidden,
    imagePreviewCollapsed,
  } = state;
  const {
    onPatch,
    onTextToImage,
    onReferenceMode,
    onNextPhase,
    onStopPointerDown,
    onModeChange,
    onTextModelMenuOpenChange,
    onSelectTextModel,
    onCodexBackendChange,
    onImageModelMenuOpenChange,
    onSelectImageModel,
    onVideoModelMenuOpenChange,
    onSelectVideoModel,
    onAspectRatioChange,
    onImageSizeChange,
    onCountChange,
    onGenerateClick,
    onOpenImagePreview,
    onSelectWorkflowStep,
  } = actions;
  const loadReferenceAsset = useCallback(async (assetId: string) => {
    const thumbnail = await getCachedCanvasImageThumbnail(assetId).catch(() => undefined);
    return thumbnail ?? await getCachedCanvasImageAsset(assetId).catch(() => undefined);
  }, []);
  const renderAssetPreview = useCallback((assetId: string, alt: string) => (
    <CanvasAssetPreview assetId={assetId} alt={alt} onOpen={onOpenImagePreview} />
  ), [onOpenImagePreview]);
  const patchGenerationConfig = useCallback((patch: Partial<NonNullable<CanvasNodeData['generationConfig']>>) => {
    onPatch(node.id, {
      generationConfig: {
        ...config,
        ...patch,
      },
    });
  }, [config, node.id, onPatch]);
  const referenceFileInputRef = useRef<HTMLInputElement | null>(null);
  const [referenceUploading, setReferenceUploading] = useState(false);
  const [referenceUploadError, setReferenceUploadError] = useState<string>();
  const uniqueReferenceAssetIds = Array.from(new Set(referenceAssetIds ?? []));
  const referenceCount = uniqueReferenceAssetIds.length;
  const imageInputMode = config.imageInputMode === 'reference' || hasReferenceInput ? 'reference' : 'text';
  const referenceModeActive = config.mode === 'image' && imageInputMode === 'reference';
  const maxReferenceCount = 4;

  async function handleReferenceUpload(event: ChangeEvent<HTMLInputElement>) {
    const availableCount = Math.max(0, maxReferenceCount - referenceCount);
    const files = Array.from(event.target.files ?? [])
      .filter((file) => file.type.startsWith('image/'))
      .slice(0, availableCount);
    event.target.value = '';
    if (!files.length) return;

    setReferenceUploading(true);
    setReferenceUploadError(undefined);
    try {
      const assets = await Promise.all(files.map(async (file) => {
        const dataUrl = await fileToDataUrl(file);
        const asset = await ensureImageAssetPreview({
          id: createAssetId('node-reference'),
          name: file.name,
          mimeType: file.type || 'image/png',
          dataUrl,
          createdAt: new Date().toISOString(),
        });
        await saveImageAsset(asset);
        return asset;
      }));
      onPatch(node.id, {
        referencedAssetIds: Array.from(new Set([
          ...(node.referencedAssetIds ?? []),
          ...assets.map((asset) => asset.id),
        ])),
        generationConfig: { ...config, imageInputMode: 'reference' },
      });
    } catch (error) {
      setReferenceUploadError(error instanceof Error ? error.message : '参考图上传失败，请重试。');
    } finally {
      setReferenceUploading(false);
    }
  }
  const isVideoReferenceGenerator = node.workflowTemplate?.kind === 'video-reference' && node.workflowTemplate.stepIndex === 2;
  const hasTemplateTextInput = (inputSummary?.texts ?? 0) > 0;
  const templateReadinessComplete = hasTemplateTextInput;
  const missingTemplateReadinessItems = [
    hasTemplateTextInput
      ? undefined
      : {
          label: '缺第 1 步提示词',
          detail: '先连接或填写左侧提示词',
          stepIndex: 1,
          actionLabel: '去写提示词',
        },
  ].filter(Boolean) as Array<{ label: string; detail: string; stepIndex: number; actionLabel: string }>;

  return (
    <>
      <div className={`generator-control-header ${referenceModeActive ? 'is-reference-mode' : ''}`.trim()}>
        <input
          ref={referenceFileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          hidden
          onChange={(event) => void handleReferenceUpload(event)}
        />
        <div className="generator-mode-group">
          <NodeModeChips
            mode={config.mode}
            nodeType={node.type}
            hasReferenceInput={hasReferenceInput}
            imageInputMode={config.mode === 'image' ? imageInputMode : undefined}
            referenceCount={config.mode === 'image' ? referenceCount : undefined}
            maxReferenceCount={maxReferenceCount}
            onTextToImage={onTextToImage}
            onReferenceMode={onReferenceMode}
            onNextPhase={onNextPhase}
            onStopPointerDown={onStopPointerDown}
          />
        </div>
        {referenceModeActive ? (
          <div className="node-source-row generator-source-tray" aria-label="参考图操作">
            <button
              className="generator-reference-add"
              type="button"
              disabled={referenceUploading || referenceCount >= maxReferenceCount}
              title={referenceCount >= maxReferenceCount ? '最多添加 4 张参考图' : '从本地添加参考图'}
              onPointerDown={onStopPointerDown}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                referenceFileInputRef.current?.click();
              }}
            >
              {referenceUploading ? <Loader2 className="is-spinning" size={14} /> : <ImagePlus size={14} />}
              <span>{referenceUploading ? '上传中' : '添加参考图'}</span>
            </button>
            <button
              className="generator-reference-link"
              type="button"
              title={`连接图片节点作为参考图；当前 ${inputSummary?.images ?? 0} 张`}
              aria-label="连接图片节点作为参考图"
              onPointerDown={onStopPointerDown}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onReferenceMode();
              }}
            >
              <Link2 size={14} />
            </button>
            {referenceUploadError ? <span className="generator-reference-error" role="status">上传失败</span> : null}
          </div>
        ) : config.mode !== 'image' ? (
          <div className="node-source-row generator-source-tray" aria-label="节点输入来源">
            <GeneratorReferencePreview assetIds={referenceAssetIds} renderAssetPreview={renderAssetPreview} />
            <div className="generator-input-summary" title="已连接输入来源">
              <Link2 size={14} />
              <span className="generator-input-summary__full">
                输入来源：{inputSummary?.images ?? 0} 张参考图 / {inputSummary?.texts ?? 0} 段文本
              </span>
              <span className="generator-input-summary__compact">
                {inputSummary?.images ?? 0} 图 / {inputSummary?.texts ?? 0} 文
              </span>
            </div>
          </div>
        ) : null}
      </div>
      {config.mode === 'agent' ? (
        <div className="node-next-phase-banner">
          <span>
            <Bot size={14} />
            Agent 编排
          </span>
          <strong>可读取画布上下文并创建提示词分支。</strong>
        </div>
      ) : null}
      {isVideoReferenceGenerator && !templateReadinessComplete ? (
        <div
          className="generator-readiness-panel generator-readiness-panel--repair has-missing"
          aria-label="视频同款链路生成前检查"
        >
          {missingTemplateReadinessItems.map((item) => (
            <div className="generator-readiness-item is-missing" key={item.label}>
              <AlertCircle size={14} />
              <span>{item.label}</span>
              <small>{item.detail}</small>
              {onSelectWorkflowStep ? (
                <button
                  className="generator-readiness-item__action"
                  type="button"
                  onPointerDown={onStopPointerDown}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onSelectWorkflowStep(item.stepIndex);
                  }}
                >
                  <span>{item.actionLabel}</span>
                  <ArrowRight size={13} />
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      <GeneratorPromptMentionEditor
        node={node}
        referenceAssetIds={referenceAssetIds}
        textInputSources={inputTextSources}
        onPatch={onPatch}
        loadReferenceAsset={loadReferenceAsset}
        renderAssetPreview={renderAssetPreview}
        onStopPointerDown={onStopPointerDown}
      />
      <div className={`generator-toolbar ${isVideoReferenceGenerator ? 'generator-toolbar--workflow-template' : ''}`.trim()}>
        <GeneratorModeSelect
          mode={config.mode}
          modeLabels={modeLabels}
          onModeChange={onModeChange}
          onStopPointerDown={onStopPointerDown}
        />
        {config.mode === 'text' || config.mode === 'agent' ? (
          <TextModelPicker
            selectedModel={selectedTextModel}
            selectedProviderType={selectedTextProviderType}
            providers={textProviders}
            open={textModelMenuOpen}
            onOpenChange={onTextModelMenuOpenChange}
            onSelect={onSelectTextModel}
          />
        ) : config.mode === 'video' ? (
          <VideoModelPicker
            selectedModel={selectedVideoModel}
            selectedProviderId={selectedVideoProviderId}
            options={videoModelOptions}
            open={videoModelMenuOpen}
            onOpenChange={onVideoModelMenuOpenChange}
            onSelect={onSelectVideoModel}
          />
        ) : isCodexImageNode ? (
          <GeneratorCodexBackendSelect
            backend={codexImageBackend}
            title={codexBackendTitle}
            onBackendChange={onCodexBackendChange}
            onStopPointerDown={onStopPointerDown}
          />
        ) : (
          <ImageModelPicker
            selectedModel={selectedModel}
            selectedProviderId={selectedProviderId}
            options={imageModelOptions}
            open={imageModelMenuOpen}
            onOpenChange={onImageModelMenuOpenChange}
            onSelect={onSelectImageModel}
          />
        )}
        {config.mode === 'image' ? (
          <>
            <GeneratorAspectRatioSelect
              displayAspectRatio={selectedDisplayAspectRatio}
              iconClassName={selectedAspectRatioIcon.className}
              iconLabel={selectedAspectRatioIcon.label}
              visibleAspectRatios={visibleAspectRatios}
              onAspectRatioChange={onAspectRatioChange}
              onStopPointerDown={onStopPointerDown}
            />
            {showImageSizeSelect ? (
              <GeneratorImageSizeSelect
                apiImageSize={selectedApiImageSize}
                targetDimensionsLabel={targetDimensionsLabel}
                sizeOptions={imageSizeOptions}
                onImageSizeChange={onImageSizeChange}
                onStopPointerDown={onStopPointerDown}
              />
            ) : null}
            <GeneratorCountSelect
              count={config.count}
              countOptions={countOptions}
              onCountChange={onCountChange}
              onStopPointerDown={onStopPointerDown}
            />
            <GeneratorCompactParameterStrip
              count={config.count}
              countOptions={countOptions}
              displayAspectRatio={selectedDisplayAspectRatio}
              iconClassName={selectedAspectRatioIcon.className}
              iconLabel={selectedAspectRatioIcon.label}
              selectedApiImageSize={selectedApiImageSize}
              showImageSizeSelect={showImageSizeSelect}
              targetDimensionsLabel={targetDimensionsLabel}
              sizeOptions={imageSizeOptions}
              visibleAspectRatios={visibleAspectRatios}
              onAspectRatioChange={onAspectRatioChange}
              onCountChange={onCountChange}
              onImageSizeChange={onImageSizeChange}
              onStopPointerDown={onStopPointerDown}
            />
            <GeneratorOutputMetrics
              creditEstimate={creditEstimate}
              count={config.count}
            />
          </>
        ) : null}
        {config.mode === 'video' ? (
          <CanvasVideoModelControls
            compact
            config={config}
            onPatchConfig={patchGenerationConfig}
            onStopPointerDown={onStopPointerDown}
          />
        ) : null}
        <GeneratorSubmitButton
          canGenerate={canGenerate}
          generateTitle={generateTitle}
          label={isVideoReferenceGenerator ? (running ? '生成中' : '生成图片') : undefined}
          mode={config.mode}
          onClick={onGenerateClick}
          onStopPointerDown={onStopPointerDown}
          running={running}
        />
      </div>
      {node.error ? <p className="free-node-error">{node.error}</p> : null}
      {(config.mode === 'text' || config.mode === 'agent') && node.textOutput ? (
        <div className="generator-text-output">{node.textOutput}</div>
      ) : null}
      {imagePreviewHidden || imagePreviewCollapsed ? null : (
        <GeneratedOutputSummary
          assetIds={node.outputAssetIds}
          onOpen={onOpenImagePreview}
          onStopPointerDown={onStopPointerDown}
        />
      )}
    </>
  );
}
