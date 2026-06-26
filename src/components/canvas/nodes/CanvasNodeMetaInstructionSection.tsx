import type { MouseEvent, PointerEvent } from 'react';
import type {
  CanvasGenerationConfig,
  CanvasMetaInstructionBranch,
  CanvasNodeData,
  ImageProviderConfig,
} from '../../../types';
import type { ImageGenerationSize } from '../../../services/llm';
import type { ImageModelOption } from './shared/providerModelOptions';
import {
  META_INSTRUCTION_IMAGE_CONCURRENCY,
  fixedAspectRatios,
  imageSizes,
  metaInstructionCountOptions,
} from './canvasNodeCardConstants';
import { MetaInstructionControls } from './views/meta-instruction/MetaInstructionControls';

interface MetaInstructionImageSourceOption {
  key: string;
  label: string;
  provider: ImageProviderConfig;
}

interface MetaInstructionAspectRatioIcon {
  className: string;
  label: string;
}

interface CanvasNodeMetaInstructionSectionProps {
  visible: boolean;
  node: CanvasNodeData;
  imageSources: MetaInstructionImageSourceOption[];
  selectedImageProvider?: ImageProviderConfig;
  selectedImageModel: string;
  imageModelOptions: ImageModelOption[];
  imageModelMenuOpen: boolean;
  selectedAspectRatio: CanvasGenerationConfig['aspectRatio'];
  selectedAspectRatioIcon: MetaInstructionAspectRatioIcon;
  selectedImageSize: ImageGenerationSize;
  targetDimensionsLabel: string;
  compactDimensionsLabel: string;
  branchCount: number;
  branches: CanvasMetaInstructionBranch[];
  failedBranches: CanvasMetaInstructionBranch[];
  runningBranchCount: number;
  queuedBranchCount: number;
  modelInfo: string;
  canRun: boolean;
  runTitle: string;
  label: string;
  canCopyBranches: boolean;
  canRerunBranches: boolean;
  lightweight: boolean;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onImageModelMenuOpenChange: (open: boolean) => void;
  onSelectImageModel: (option: ImageModelOption) => void;
  onSelectImageProvider: (provider: ImageProviderConfig) => void;
  onPatchImageSettings: (patch: {
    aspectRatio?: CanvasGenerationConfig['aspectRatio'];
    imageSize?: ImageGenerationSize;
    count?: number;
  }) => void;
  onRun: (event: MouseEvent<HTMLButtonElement>) => void;
  onCopyAllBranches: () => void;
  onCopyBranch: (branch: CanvasMetaInstructionBranch) => void;
  onRerunBranches: (branchIds: string[]) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
}

export function CanvasNodeMetaInstructionSection({
  visible,
  node,
  imageSources,
  selectedImageProvider,
  selectedImageModel,
  imageModelOptions,
  imageModelMenuOpen,
  selectedAspectRatio,
  selectedAspectRatioIcon,
  selectedImageSize,
  targetDimensionsLabel,
  compactDimensionsLabel,
  branchCount,
  branches,
  failedBranches,
  runningBranchCount,
  queuedBranchCount,
  modelInfo,
  canRun,
  runTitle,
  label,
  canCopyBranches,
  canRerunBranches,
  lightweight,
  onStopPointerDown,
  onImageModelMenuOpenChange,
  onSelectImageModel,
  onSelectImageProvider,
  onPatchImageSettings,
  onRun,
  onCopyAllBranches,
  onCopyBranch,
  onRerunBranches,
  onOpenImagePreview,
}: CanvasNodeMetaInstructionSectionProps) {
  if (!visible) {
    return null;
  }

  return (
    <MetaInstructionControls
      node={node}
      imageConcurrency={META_INSTRUCTION_IMAGE_CONCURRENCY}
      imageSizeOptions={imageSizes}
      countOptions={metaInstructionCountOptions}
      fixedAspectRatios={fixedAspectRatios}
      imageSources={imageSources}
      selectedImageProvider={selectedImageProvider}
      selectedImageModel={selectedImageModel}
      imageModelOptions={imageModelOptions}
      imageModelMenuOpen={imageModelMenuOpen}
      selectedAspectRatio={selectedAspectRatio}
      selectedAspectRatioIcon={selectedAspectRatioIcon}
      selectedImageSize={selectedImageSize}
      targetDimensionsLabel={targetDimensionsLabel}
      compactDimensionsLabel={compactDimensionsLabel}
      branchCount={branchCount}
      branches={branches}
      failedBranches={failedBranches}
      runningBranchCount={runningBranchCount}
      queuedBranchCount={queuedBranchCount}
      modelInfo={modelInfo}
      canRun={canRun}
      runTitle={runTitle}
      label={label}
      canCopyBranches={canCopyBranches}
      canRerunBranches={canRerunBranches}
      lightweight={lightweight}
      onStopPointerDown={onStopPointerDown}
      onImageModelMenuOpenChange={onImageModelMenuOpenChange}
      onSelectImageModel={onSelectImageModel}
      onSelectImageProvider={onSelectImageProvider}
      onPatchImageSettings={onPatchImageSettings}
      onRun={onRun}
      onCopyAllBranches={onCopyAllBranches}
      onCopyBranch={onCopyBranch}
      onRerunBranches={onRerunBranches}
      onOpenImagePreview={onOpenImagePreview}
    />
  );
}
