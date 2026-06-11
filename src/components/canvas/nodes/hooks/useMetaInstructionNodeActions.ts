import type { MouseEvent } from 'react';
import type { ImageGenerationSize } from '../../../../services/llm';
import type {
  CanvasGenerationConfig,
  CanvasMetaInstructionBranch,
  CanvasMetaInstructionState,
  CanvasNodeData,
  ImageProviderConfig,
} from '../../../../types';
import {
  canonicalImageModel,
  providerPrimaryImageModels,
  type ImageModelOption,
} from '../shared/providerModelOptions';
import { createTextGenerationConfig } from './useCanvasNodeProviderModel';

async function writeTextToClipboard(text: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  document.body.appendChild(textarea);
  textarea.select();

  try {
    if (!document.execCommand('copy')) {
      throw new Error('Copy command failed');
    }
  } finally {
    document.body.removeChild(textarea);
  }
}

function metaInstructionBranchCopyText(branch: CanvasMetaInstructionBranch) {
  return [branch.title.trim(), branch.prompt.trim()].filter(Boolean).join('\n\n');
}

function hasMetaInstructionBranchCopy(branch: CanvasMetaInstructionBranch) {
  return Boolean(metaInstructionBranchCopyText(branch).trim());
}

function metaInstructionBranchesCopyText(branches: CanvasMetaInstructionBranch[]) {
  return branches
    .map((branch, index) => {
      const title = branch.title.trim() || `分支 ${index + 1}`;
      const prompt = branch.prompt.trim();
      return prompt ? `${index + 1}. ${title}\n${prompt}` : `${index + 1}. ${title}`;
    })
    .filter((item) => item.trim())
    .join('\n\n');
}

interface MetaInstructionNodeActionsInput {
  node: CanvasNodeData;
  config?: CanvasNodeData['generationConfig'];
  textConfig: NonNullable<CanvasNodeData['generationConfig']>;
  imageProviders: ImageProviderConfig[];
  selectedTextProviderId?: string;
  selectedTextModel: string;
  selectedMetaAspectRatio: CanvasGenerationConfig['aspectRatio'];
  selectedMetaImageSize: ImageGenerationSize;
  selectedMetaBranchCount: number;
  selectedMetaImageProvider?: ImageProviderConfig;
  selectedMetaImageModel: string;
  branches: CanvasMetaInstructionBranch[];
  isMetaInstruction: boolean;
  isMetaInstructionBusy: boolean;
  canRunMetaInstruction: boolean;
  metaInstructionLabel: string;
  hasEffectiveMetaInstructionSource: boolean;
  selectedTextProviderIssue: string;
  imageConcurrency: number;
  onPatch: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  onRerunMetaInstructionBranches?: (node: CanvasNodeData, branchIds?: string[]) => void;
  onImageModelMenuOpenChange: (open: boolean) => void;
  pushToast: (toast: { tone: 'success' | 'error' | 'info'; title: string; detail?: string }) => void;
  onGenerate: (node: CanvasNodeData) => void;
}

export function useMetaInstructionNodeActions({
  node,
  config,
  textConfig,
  imageProviders,
  selectedTextProviderId,
  selectedTextModel,
  selectedMetaAspectRatio,
  selectedMetaImageSize,
  selectedMetaBranchCount,
  selectedMetaImageProvider,
  selectedMetaImageModel,
  branches,
  isMetaInstruction,
  isMetaInstructionBusy,
  canRunMetaInstruction,
  metaInstructionLabel,
  hasEffectiveMetaInstructionSource,
  selectedTextProviderIssue,
  imageConcurrency,
  onPatch,
  onRerunMetaInstructionBranches,
  onImageModelMenuOpenChange,
  pushToast,
  onGenerate,
}: MetaInstructionNodeActionsInput) {
  function patchMetaInstructionImageSettings(patch: {
    providerId?: string;
    providerLabel?: string;
    model?: string;
    aspectRatio?: CanvasGenerationConfig['aspectRatio'];
    imageSize?: ImageGenerationSize;
    count?: number;
  }) {
    const nextAspectRatio = patch.aspectRatio ?? selectedMetaAspectRatio;
    const nextImageSize = patch.imageSize ?? selectedMetaImageSize;
    const nextCount = patch.count ? Math.min(12, Math.max(1, Math.round(patch.count))) : selectedMetaBranchCount;
    const nextProvider = patch.providerId
      ? imageProviders.find((provider) => provider.id === patch.providerId)
      : selectedMetaImageProvider;
    const nextModel = patch.model ?? nextProvider?.model ?? selectedMetaImageModel ?? '';
    const nextSettings = {
      imageProviderId: nextProvider?.id,
      imageProviderLabel: patch.providerLabel ?? nextProvider?.label,
      model: nextModel,
      aspectRatio: nextAspectRatio,
      imageSize: nextImageSize,
    };
    const baseConfig = config ?? createTextGenerationConfig(selectedTextProviderId ?? textConfig.providerId, selectedTextModel || textConfig.model);
    const nextState: CanvasMetaInstructionState = {
      ...(node.metaInstructionState ?? {
        status: 'idle',
        branches: [],
        startedAt: undefined,
        endedAt: undefined,
      }),
      branchCount: nextCount,
      concurrency: imageConcurrency,
      settings: nextSettings,
      branches: node.metaInstructionState?.branches ?? [],
    };

    onPatch(node.id, {
      generationConfig: {
        ...baseConfig,
        count: nextCount,
        aspectRatio: nextAspectRatio,
        imageSize: nextImageSize,
      },
      metaInstructionState: nextState,
    });
  }

  function selectMetaInstructionImageModel(option: ImageModelOption) {
    patchMetaInstructionImageSettings({
      providerId: option.providerId,
      providerLabel: option.providerLabel,
      model: option.model,
    });
    onImageModelMenuOpenChange(false);
  }

  function selectMetaInstructionImageProvider(provider: ImageProviderConfig) {
    const providerModels = providerPrimaryImageModels(provider);
    const preferredModel = providerModels.find((model) => canonicalImageModel(model) === canonicalImageModel(provider.model)) ??
      providerModels[0] ??
      provider.model;
    patchMetaInstructionImageSettings({
      providerId: provider.id,
      providerLabel: provider.label,
      model: preferredModel,
    });
    onImageModelMenuOpenChange(false);
  }

  async function copyMetaInstructionBranch(branch: CanvasMetaInstructionBranch) {
    const text = metaInstructionBranchCopyText(branch);
    if (!text.trim()) {
      pushToast({ tone: 'error', title: '没有可复制的提示词' });
      return;
    }

    try {
      await writeTextToClipboard(text);
      pushToast({ tone: 'success', title: '已复制提示词' });
    } catch {
      pushToast({ tone: 'error', title: '复制失败', detail: '请手动选择文本复制。' });
    }
  }

  async function copyAllMetaInstructionBranches() {
    const text = metaInstructionBranchesCopyText(branches);
    if (!text.trim()) {
      pushToast({ tone: 'error', title: '没有可复制的提示词' });
      return;
    }

    try {
      await writeTextToClipboard(text);
      const count = branches.filter(hasMetaInstructionBranchCopy).length;
      pushToast({ tone: 'success', title: `已复制 ${count} 条提示词` });
    } catch {
      pushToast({ tone: 'error', title: '复制失败', detail: '请手动选择文本复制。' });
    }
  }

  function handleMetaInstructionRunClick(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (isMetaInstructionBusy) {
      return;
    }
    if (!canRunMetaInstruction) {
      pushToast({
        tone: 'error',
        title: `${metaInstructionLabel}暂不能运行`,
        detail: !hasEffectiveMetaInstructionSource ? '请先填写需求，或连接文本/产品图片。' : selectedTextProviderIssue,
      });
      return;
    }
    onGenerate(node);
  }

  function handleMetaInstructionRerun(branchIds?: string[]) {
    if (!onRerunMetaInstructionBranches || isMetaInstructionBusy) {
      return;
    }
    if (!branches.length) {
      pushToast({ tone: 'error', title: '没有可重新生成的分支' });
      return;
    }
    if (branchIds && !branchIds.length) {
      pushToast({ tone: 'error', title: '没有失败分支需要重试' });
      return;
    }
    onRerunMetaInstructionBranches(node, branchIds);
  }

  return {
    canCopyMetaInstructionBranches: Boolean(
      isMetaInstruction &&
        branches.some(hasMetaInstructionBranchCopy),
    ),
    canRerunMetaInstructionBranches: Boolean(
      isMetaInstruction &&
        onRerunMetaInstructionBranches &&
        branches.length &&
        !isMetaInstructionBusy,
    ),
    patchMetaInstructionImageSettings,
    selectMetaInstructionImageModel,
    selectMetaInstructionImageProvider,
    copyMetaInstructionBranch,
    copyAllMetaInstructionBranches,
    handleMetaInstructionRunClick,
    handleMetaInstructionRerun,
  };
}
