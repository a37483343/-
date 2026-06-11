import { useCallback, useState, type DragEvent } from 'react';
import type { AssistantImageDragPayload } from '../../assistant/assistantTypes';
import { AI_ASSISTANT_IMAGE_DRAG_TYPE } from '../../assistant/assistantComposerModel';
import { collectCodexSkillImportFiles, dispatchCodexSkillDrop } from '../../codex/codexSkillDrop';
import type { ToastMessage } from '../../store/toastStore';
import type { CanvasPoint } from '../../types';
import { createAssetId, type ImageAssetRecord } from '../../utils/assetRepository';
import { imageFilesFromDataTransfer } from '../../utils/imageTransfer';
import { isLikelyCodexSkillTransfer } from '../runtime/canvasImageFileAssets';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

interface UseWorkflowCanvasDropHandlersOptions {
  agentEngine: string;
  toWorld: (x: number, y: number) => CanvasPoint;
  addAssistantImageAsset: (asset: ImageAssetRecord, position?: CanvasPoint) => void | Promise<void>;
  addImageFiles: (files: File[], position: CanvasPoint) => void | Promise<void>;
  pushToast: PushToast;
}

export function useWorkflowCanvasDropHandlers({
  agentEngine,
  toWorld,
  addAssistantImageAsset,
  addImageFiles,
  pushToast,
}: UseWorkflowCanvasDropHandlersOptions) {
  const [dragOver, setDragOver] = useState(false);

  const handleDragOver = useCallback((event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDragOver(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setDragOver(false);
  }, []);

  const handleDrop = useCallback(async (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragOver(false);
    const dropPosition = toWorld(event.clientX, event.clientY);
    const assistantImagePayload = event.dataTransfer.getData(AI_ASSISTANT_IMAGE_DRAG_TYPE);
    const imageFiles = imageFilesFromDataTransfer(event.dataTransfer);
    const shouldTrySkillDrop = agentEngine === 'codex-sidecar' && isLikelyCodexSkillTransfer(event.dataTransfer);

    if (assistantImagePayload) {
      try {
        const payload = JSON.parse(assistantImagePayload) as AssistantImageDragPayload;
        if (payload.dataUrl && payload.mimeType) {
          await addAssistantImageAsset({
            id: payload.assetId || payload.id || createAssetId('assistant-image'),
            name: payload.name || 'ai-assistant-image.png',
            mimeType: payload.mimeType,
            dataUrl: payload.dataUrl,
            createdAt: new Date().toISOString(),
          }, dropPosition);
          return;
        }
      } catch {
        pushToast({ tone: 'error', title: '无法读取 AI 助手图片' });
        return;
      }
    }

    if (imageFiles.length && !shouldTrySkillDrop) {
      await addImageFiles(imageFiles, dropPosition);
      return;
    }

    const skillDrop = shouldTrySkillDrop
      ? await collectCodexSkillImportFiles(event.dataTransfer)
      : { files: [] };
    if (skillDrop.error || skillDrop.archive || skillDrop.files.length) {
      dispatchCodexSkillDrop({ files: skillDrop.files, archive: skillDrop.archive, error: skillDrop.error, source: 'canvas' });
      return;
    }
    if (imageFiles.length) {
      await addImageFiles(imageFiles, dropPosition);
    }
  }, [addAssistantImageAsset, addImageFiles, agentEngine, pushToast, toWorld]);

  return {
    dragOver,
    setDragOver,
    handleDragOver,
    handleDragLeave,
    handleDrop,
  };
}
