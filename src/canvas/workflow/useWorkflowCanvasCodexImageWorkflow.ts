import { useCallback, useEffect, useRef, useState } from 'react';
import { createImageNodeFromAsset } from '../canvasCommands';
import {
  extractCodexImagePrompts,
  stitchImageAssetsVertically,
  type CodexImageStitchResult,
  type CodexImageWorkflowOptions,
  type CodexImageWorkflowResult,
} from '../codexImageWorkflow';
import { PORTS } from '../nodeRegistry';
import { compactCodexWorkflowFailure } from '../runtime/canvasAssistantContext';
import { previewAssetIdsForGeneratorSource } from '../generatorInputSources';
import { referenceInputHandleForIndex } from '../referenceInputSlots';
import { assetIdsForNode, uniqueAssetIds } from '../features/assets/nodeAssetIds';
import { boundsForRects, nodeRect } from '../features/viewport/viewportGeometry';
import { sizeForDisplayAspectRatio } from '../render/canvasNodeGeometry';
import { codexImageFailureDetail, generateCodexImageAndWait } from '../../services/codexSidecar';
import { resolveImageGenerationDimensions } from '../../services/imageDimensions';
import {
  firstImageTargetDimensions,
  isAutoImageAspectRatio,
  isFixedImageAspectRatio,
} from '../../services/imageAspectRatios';
import type { ImageGenerationSize } from '../../services/llm';
import { openAIImageModelForSize } from '../../services/llm/openaiImageModels';
import {
  normalizeGptImageApiAspectRatio,
  normalizeGptImageApiTargetDimensions,
} from '../../services/imageResolutionPresets';
import {
  resolveCodexAuthConfig,
  useAgentEngineStore,
  type CodexPanelMessage,
} from '../../store/agentEngineStore';
import { createWorkflowId, useWorkflowStore } from '../../store/workflowStore';
import type {
  CanvasGenerationConfig,
  CanvasNodeData,
} from '../../types';
import {
  getImageAsset,
  saveImageAsset,
  type ImageAssetRecord,
} from '../../utils/assetRepository';
import type { CodexAspectRatioDialogState } from '../../components/canvas/CanvasDialogs';
import {
  CODEX_IMAGE_GENERATION_TIMEOUT_MS,
  DROPPED_IMAGE_NODE_GAP,
} from './workflowCanvasConstants';
import {
  codexSidebarImageTitle,
  importCodexGeneratedImage as importCodexGeneratedImageAsset,
} from './codex-image/codexImageAssets';
import { codexDirectImagePrompt } from './codex-image/codexImagePrompts';
import {
  codexReferenceImagesForNodes,
  codexReferenceOutputPort,
} from './codex-image/codexImageReferences';
import type { UseWorkflowCanvasCodexImageWorkflowOptions } from './codex-image/codexImageWorkflowTypes';

export function useWorkflowCanvasCodexImageWorkflow({
  nodesRef,
  selectedCanvasNodeIdsRef,
  currentProjectId,
  codexMessages,
  aiAssistantCollapsed,
  addCanvasNode,
  addCanvasEdge,
  updateCanvasNode,
  selectCanvasNodes,
  runCanvasNodeWithImagePreview,
  toWorld,
  updateCodexMessage,
  pushToast,
}: UseWorkflowCanvasCodexImageWorkflowOptions) {
  const processedCodexImageMessageKeysRef = useRef<Set<string>>(new Set());
  const codexSidebarImageNextWorldYRef = useRef<number | null>(null);
  const [codexAspectRatioDialog, setCodexAspectRatioDialog] = useState<CodexAspectRatioDialogState | null>(null);
  const codexAspectRatioResolveRef = useRef<((aspectRatio?: CanvasGenerationConfig['aspectRatio']) => void) | null>(null);

  useEffect(() => () => {
    codexAspectRatioResolveRef.current?.(undefined);
    codexAspectRatioResolveRef.current = null;
  }, []);

  useEffect(() => {
    processedCodexImageMessageKeysRef.current.clear();
    codexSidebarImageNextWorldYRef.current = null;
  }, [currentProjectId]);

  const codexSelectedReferenceNodes = useCallback(() => {
    const selectedIdSet = new Set(selectedCanvasNodeIdsRef.current);
    return nodesRef.current.filter((node) => (
      selectedIdSet.has(node.id) &&
      previewAssetIdsForGeneratorSource(node).length > 0 &&
      Boolean(codexReferenceOutputPort(node))
    )).slice(0, 4);
  }, [nodesRef, selectedCanvasNodeIdsRef]);

  const codexImageWorkflowAnchor = useCallback((referenceNodes: CanvasNodeData[]) => {
    const selectedNodes = nodesRef.current.filter((node) => selectedCanvasNodeIdsRef.current.includes(node.id));
    const relatedBounds = boundsForRects((selectedNodes.length ? selectedNodes : referenceNodes).map(nodeRect));
    if (relatedBounds) {
      return {
        x: relatedBounds.right + 180,
        y: relatedBounds.top,
      };
    }
    return toWorld(Math.max(120, window.innerWidth - 1180), 132);
  }, [nodesRef, selectedCanvasNodeIdsRef, toWorld]);

  const requestCodexAspectRatioChoice = useCallback((state: CodexAspectRatioDialogState) => {
    codexAspectRatioResolveRef.current?.(undefined);
    setCodexAspectRatioDialog(state);
    return new Promise<CanvasGenerationConfig['aspectRatio'] | undefined>((resolve) => {
      codexAspectRatioResolveRef.current = resolve;
    });
  }, []);

  const resolveCodexAspectRatioChoice = useCallback((aspectRatio?: CanvasGenerationConfig['aspectRatio']) => {
    const resolve = codexAspectRatioResolveRef.current;
    codexAspectRatioResolveRef.current = null;
    setCodexAspectRatioDialog(null);
    resolve?.(aspectRatio);
  }, []);

  const importCodexGeneratedImage = useCallback(async (path: string, itemTitle: string, imageIndex: number) => {
    const sidecarUrl = useAgentEngineStore.getState().sidecarUrl;
    return importCodexGeneratedImageAsset(path, itemTitle, imageIndex, sidecarUrl);
  }, []);

  const codexSidebarImageNodeAnchor = useCallback(() => {
    const screenX = aiAssistantCollapsed
      ? Math.max(120, window.innerWidth - 620)
      : Math.max(120, window.innerWidth - 1040);
    return toWorld(screenX, 132);
  }, [aiAssistantCollapsed, toWorld]);

  const createCodexSidebarImageNodeFromMessage = useCallback(async (projectId: string, message: CodexPanelMessage) => {
    const imagePath = message.imagePath?.trim();
    if (!imagePath) {
      return undefined;
    }

    const title = codexSidebarImageTitle(message);
    const asset = await importCodexGeneratedImage(imagePath, title, 0);
    if (useWorkflowStore.getState().currentProjectId !== projectId) {
      return undefined;
    }
    const anchor = codexSidebarImageNodeAnchor();
    const position = {
      x: anchor.x,
      y: Math.max(anchor.y, codexSidebarImageNextWorldYRef.current ?? anchor.y),
    };
    const node = await createImageNodeFromAsset({
      asset,
      position,
      deps: { addNode: addCanvasNode, saveImageAsset },
      titleFallback: title,
      prompt: `鏉ヨ嚜鍙充晶 Codex\n\n${title}`,
    });
    codexSidebarImageNextWorldYRef.current = position.y + node.size.height + DROPPED_IMAGE_NODE_GAP;
    updateCodexMessage(projectId, message.id, {
      imageAssetId: asset.id,
      content: `${title}\nImage added to canvas automatically.`,
      status: 'complete',
    });
    return node;
  }, [addCanvasNode, codexSidebarImageNodeAnchor, importCodexGeneratedImage, updateCodexMessage]);

  const createCodexImageWorkflow = useCallback(async (
    content: string,
    options?: CodexImageWorkflowOptions,
  ): Promise<CodexImageWorkflowResult> => {
    const promptItems = extractCodexImagePrompts(content, 20);
    if (!promptItems.length) {
      const message = 'No split image prompts were detected. Ask Codex to output prompts as Screen 1, Screen 2, etc.';
      pushToast({ tone: 'error', title: 'Cannot create image nodes', detail: message });
      return {
        ok: false,
        message,
        promptCount: 0,
        generatedCount: 0,
        generatorNodeIds: [],
        previewNodeIds: [],
        imageAssetIds: [],
      };
    }

    const selectedImageConfig = nodesRef.current
      .filter((node) => selectedCanvasNodeIdsRef.current.includes(node.id))
      .map((node) => node.generationConfig)
      .find((config) => config?.mode === 'image' || config?.aspectRatio);
    const codexSettings = useAgentEngineStore.getState();
    const workflowState = useWorkflowStore.getState();
    const requestedBackend = options?.backend === 'openai-image-api' || options?.backend === 'image-provider-api'
      ? options.backend
      : 'codex-native';
    const requestedImageProvider = requestedBackend === 'image-provider-api'
      ? workflowState.imageProviders.find((provider) => provider.id === options?.imageProviderId) ??
        workflowState.imageProviders.find((provider) => provider.id === workflowState.activeImageProviderId) ??
        workflowState.imageProviders[0]
      : undefined;
    const requestedImageModel = options?.imageModel?.trim() || requestedImageProvider?.model;
    if (requestedBackend === 'image-provider-api' && (!requestedImageProvider || !requestedImageModel)) {
      const message = 'Please choose an available image provider and model first.';
      pushToast({ tone: 'error', title: 'Cannot create image nodes', detail: message });
      return {
        ok: false,
        message,
        promptCount: promptItems.length,
        generatedCount: 0,
        generatorNodeIds: [],
        previewNodeIds: [],
        imageAssetIds: [],
      };
    }
    const imageSize: ImageGenerationSize = options
      ? requestedBackend === 'openai-image-api'
        ? options.imageSize === '4K' ? '4K' : '2K'
        : requestedBackend === 'image-provider-api'
          ? options.imageSize ?? selectedImageConfig?.imageSize ?? '2K'
          : '1K'
      : selectedImageConfig?.imageSize ?? '2K';
    const defaultAspectRatio = options?.aspectRatio ?? selectedImageConfig?.aspectRatio ?? '1:1';
    const missingAspectRatioItems = promptItems.filter((item) => !item.aspectRatio);
    const manualAspectRatio = missingAspectRatioItems.length
      ? await requestCodexAspectRatioChoice({
          promptCount: promptItems.length,
          missingCount: missingAspectRatioItems.length,
          defaultRatio: defaultAspectRatio,
          imageSize,
        })
      : undefined;
    if (missingAspectRatioItems.length && !manualAspectRatio) {
      const message = 'Image node creation was canceled.';
      pushToast({ tone: 'info', title: 'Image generation canceled', detail: message });
      return {
        ok: false,
        message,
        promptCount: promptItems.length,
        generatedCount: 0,
        generatorNodeIds: [],
        previewNodeIds: [],
        imageAssetIds: [],
      };
    }

    const resolvedPromptItems = promptItems.map((item) => {
      const rawAspectRatio = item.aspectRatio ?? manualAspectRatio ?? defaultAspectRatio;
      return {
        ...item,
        aspectRatio: requestedBackend === 'openai-image-api' && isFixedImageAspectRatio(rawAspectRatio)
          ? normalizeGptImageApiAspectRatio(rawAspectRatio, imageSize)
          : rawAspectRatio,
      };
    });
    const referenceNodes = codexSelectedReferenceNodes();
    const referenceImages = await codexReferenceImagesForNodes(referenceNodes);
    const autoTargetDimensions = firstImageTargetDimensions(referenceImages);
    const anchor = codexImageWorkflowAnchor(referenceNodes);
    const codexAuth = resolveCodexAuthConfig();
    let nextY = anchor.y;
    const createdNodes = resolvedPromptItems.map((item, index) => {
      const generatorSize = sizeForDisplayAspectRatio(item.aspectRatio);
      const targetDimensions = requestedBackend === 'openai-image-api'
        ? isAutoImageAspectRatio(item.aspectRatio)
          ? autoTargetDimensions ?? options?.targetDimensions
          : normalizeGptImageApiTargetDimensions(item.aspectRatio, imageSize, options?.targetDimensions) ??
            resolveImageGenerationDimensions(item.aspectRatio, imageSize)
        : undefined;
      const imageModel = requestedBackend === 'openai-image-api'
        ? openAIImageModelForSize(imageSize)
        : requestedBackend === 'image-provider-api'
          ? requestedImageModel ?? requestedImageProvider?.model ?? ''
          : codexSettings.model;
      const generatorNode = addCanvasNode('model-call', { x: anchor.x, y: nextY }, {
        title: item.title || `Codex 鍥剧墖 ${index + 1}`,
        prompt: item.prompt,
        generationConfig: {
          mode: 'image',
          providerId: requestedBackend === 'image-provider-api'
            ? requestedImageProvider?.id ?? 'openai-image'
            : 'codex-sidecar',
          model: imageModel,
          aspectRatio: item.aspectRatio,
          imageSize,
          count: 1,
          strength: selectedImageConfig?.strength ?? 85,
          ...(requestedBackend === 'image-provider-api'
            ? {}
            : { codexImageBackend: requestedBackend }),
          ...(requestedBackend === 'openai-image-api'
            ? {
                openAIImageProviderId: options?.openAIImageProviderId,
                targetDimensions,
              }
            : {}),
        },
        size: generatorSize,
        status: 'idle',
        error: undefined,
        outputAssetIds: [],
        generationHistory: [],
      });
      referenceNodes.forEach((referenceNode, referenceIndex) => {
        const fromPortId = codexReferenceOutputPort(referenceNode);
        if (!fromPortId) {
          return;
        }
        addCanvasEdge({
          fromNodeId: referenceNode.id,
          fromHandle: 'right',
          fromPortId,
          toNodeId: generatorNode.id,
          toHandle: referenceInputHandleForIndex(referenceIndex + 1),
          toPortId: PORTS.generatorReferencesIn,
          type: 'reference',
        });
      });

      nextY += generatorSize.height + 72;
      return generatorNode;
    });

    selectCanvasNodes(createdNodes.map((node) => node.id));
    pushToast({
      tone: 'success',
      title: 'Image generation nodes created',
      detail: `Created ${createdNodes.length} image generation nodes and started generation.`,
    });

    const generatedAssetIds: string[] = [];
    const successfulNodeIds: string[] = [];
    const failureMessages: string[] = [];
    const apiWorkflowLabel = requestedBackend === 'openai-image-api'
      ? 'GPT Image 2 API'
      : requestedImageProvider?.label ?? 'Image API';
    for (const [index, generatorNode] of createdNodes.entries()) {
      const item = resolvedPromptItems[index];
      if (!item) {
        continue;
      }
      const generationConfig = generatorNode.generationConfig;
      const aspectRatio = generationConfig?.aspectRatio ?? item.aspectRatio;
      const nodeImageSize = generationConfig?.imageSize ?? imageSize;
      const nodeAutoTargetDimensions = isAutoImageAspectRatio(aspectRatio)
        ? firstImageTargetDimensions(referenceImages) ?? generationConfig?.targetDimensions
        : generationConfig?.targetDimensions;
      try {
        updateCanvasNode(generatorNode.id, { status: 'running', error: undefined }, { undo: false, persist: false });
        if (requestedBackend !== 'codex-native') {
          const apiResult = await runCanvasNodeWithImagePreview(generatorNode);
          const latestNode = useWorkflowStore.getState().canvasNodes.find((node) => node.id === generatorNode.id);
          const assetIds = uniqueAssetIds(apiResult.outputs?.imageAssetIds ?? latestNode?.outputAssetIds ?? []);
          if (!apiResult.ok || !assetIds.length) {
            const error = apiResult.error ?? latestNode?.error ?? `${apiWorkflowLabel} did not return an image.`;
            failureMessages.push(`${item.title || `Image ${index + 1}`}: ${compactCodexWorkflowFailure(error)}`);
            continue;
          }
          generatedAssetIds.push(...assetIds);
          successfulNodeIds.push(generatorNode.id);
          continue;
        }
        const result = await generateCodexImageAndWait({
          projectId: currentProjectId || 'default',
          prompt: codexDirectImagePrompt(
            item.prompt,
            index,
            createdNodes.length,
            referenceImages.length > 0,
            aspectRatio,
            nodeImageSize,
            nodeAutoTargetDimensions,
          ),
          model: codexSettings.model,
          reasoningEffort: codexSettings.reasoningEffort,
          speed: codexAuth.authMode === 'default' ? codexSettings.speed : undefined,
          authMode: codexAuth.authMode,
          apiBaseUrl: codexAuth.apiBaseUrl,
          apiKey: codexAuth.apiKey,
          quotaLabel: codexAuth.quotaLabel,
          baseUrl: codexSettings.sidecarUrl,
          timeoutMs: CODEX_IMAGE_GENERATION_TIMEOUT_MS,
          referenceImages,
          source: 'canvas-node',
        });

        const imagePaths = result.imagePaths?.filter(Boolean) ?? [];
        if (!result.ok || !imagePaths.length) {
          const error = codexImageFailureDetail(result);
          failureMessages.push(`${item.title || `Image ${index + 1}`}: ${compactCodexWorkflowFailure(error)}`);
          updateCanvasNode(generatorNode.id, { status: 'error', error }, { undo: false });
          continue;
        }

        const assets = await Promise.all(imagePaths.map((imagePath, imageIndex) => (
          importCodexGeneratedImage(imagePath, item.title || `Codex 鍥剧墖 ${index + 1}`, imageIndex)
        )));
        const assetIds = assets.map((asset) => asset.id);
        generatedAssetIds.push(...assetIds);
        successfulNodeIds.push(generatorNode.id);
        const createdAt = new Date().toISOString();
        const generationHistory = assets.map((asset) => ({
          id: createWorkflowId('history'),
          assetId: asset.id,
          providerLabel: 'Codex Sidecar',
          model: codexSettings.model,
          prompt: item.prompt,
          aspectRatio,
          imageSize: nodeImageSize,
          createdAt: asset.createdAt || createdAt,
          status: 'success' as const,
        }));
        updateCanvasNode(generatorNode.id, {
          status: 'success',
          error: undefined,
          assetId: assetIds[0],
          outputAssetIds: assetIds,
          generationHistory,
          generationConfig: generationConfig ? { ...generationConfig, aspectRatio, imageSize: nodeImageSize } : undefined,
          size: sizeForDisplayAspectRatio(aspectRatio),
        }, { undo: false });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Codex image generation failed.';
        failureMessages.push(`${item.title || `Image ${index + 1}`}: ${compactCodexWorkflowFailure(message)}`);
        updateCanvasNode(generatorNode.id, { status: 'error', error: message }, { undo: false });
      }
    }

    const imageAssetIds = uniqueAssetIds(generatedAssetIds);
    const failedCount = createdNodes.length - successfulNodeIds.length;
    const ok = imageAssetIds.length > 0;
    const workflowToastLabel = requestedBackend === 'codex-native' ? 'Codex' : apiWorkflowLabel;
    const failureSummary = failureMessages.length
      ? `Failures: ${failureMessages.slice(0, 2).join('; ')}${failureMessages.length > 2 ? `; ${failureMessages.length - 2} more failed nodes` : ''}`
      : 'Check node errors for details.';
    const message = ok
      ? `Generated ${successfulNodeIds.length}/${createdNodes.length} image nodes.${failedCount > 0 ? ` ${failedCount} failed. ${failureSummary}` : ' You can continue stitching detail-page images.'}`
      : `Image nodes were created, but ${workflowToastLabel} did not return images. ${failureSummary}`;
    pushToast({
      tone: ok ? 'success' : 'error',
      title: ok ? `${workflowToastLabel} image generation complete` : `${workflowToastLabel} image generation failed`,
      detail: message,
    });

    return {
      ok,
      message,
      promptCount: createdNodes.length,
      generatedCount: imageAssetIds.length,
      generatorNodeIds: createdNodes.map((node) => node.id),
      previewNodeIds: [],
      imageAssetIds,
    };
  }, [
    addCanvasEdge,
    addCanvasNode,
    codexImageWorkflowAnchor,
    codexReferenceImagesForNodes,
    codexSelectedReferenceNodes,
    currentProjectId,
    importCodexGeneratedImage,
    nodesRef,
    pushToast,
    requestCodexAspectRatioChoice,
    runCanvasNodeWithImagePreview,
    selectCanvasNodes,
    selectedCanvasNodeIdsRef,
    updateCanvasNode,
  ]);

  const stitchCodexImageWorkflow = useCallback(async (imageAssetIds: string[]): Promise<CodexImageStitchResult> => {
    const uniqueIds = uniqueAssetIds(imageAssetIds);
    if (uniqueIds.length < 2) {
      return { ok: false, message: 'At least 2 generated images are required for stitching.' };
    }

    const loadedAssets = (await Promise.all(uniqueIds.map((assetId) => getImageAsset(assetId))))
      .filter(Boolean) as ImageAssetRecord[];
    if (loadedAssets.length < 2) {
      return { ok: false, message: 'Not enough local image assets could be loaded.' };
    }

    const stitchedAsset = await stitchImageAssetsVertically(loadedAssets, {
      name: 'codex-detail-page.png',
      background: '#ffffff',
    });
    await saveImageAsset(stitchedAsset);

    const relatedAssetIdSet = new Set(uniqueIds);
    const relatedNodes = nodesRef.current.filter((node) => (
      assetIdsForNode(node).some((assetId) => Boolean(assetId && relatedAssetIdSet.has(assetId)))
    ));
    const relatedBounds = boundsForRects(relatedNodes.map(nodeRect));
    const nodePosition = relatedBounds
      ? { x: relatedBounds.right + 180, y: relatedBounds.top }
      : toWorld(Math.max(120, window.innerWidth - 920), Math.max(96, window.innerHeight / 2 - 260));
    const stitchedNode = await createImageNodeFromAsset({
      asset: stitchedAsset,
      position: nodePosition,
      deps: { addNode: addCanvasNode, saveImageAsset },
      titleFallback: 'Codex detail page',
      prompt: `Auto-stitched from ${loadedAssets.length} Codex generated images.`,
    });
    selectCanvasNodes([stitchedNode.id]);
    const message = `Stitched ${loadedAssets.length} images and created a detail-page image node.`;
    pushToast({ tone: 'success', title: 'Detail-page image created', detail: message });
    return {
      ok: true,
      message,
      imageAssetId: stitchedAsset.id,
      nodeId: stitchedNode.id,
    };
  }, [addCanvasNode, nodesRef, pushToast, selectCanvasNodes, toWorld]);

  useEffect(() => {
    if (!currentProjectId) {
      return undefined;
    }

    const pendingMessages = codexMessages.filter((message) => {
      if (
        message.kind !== 'image' ||
        message.source === 'canvas-node' ||
        !message.imagePath ||
        message.imageAssetId ||
        message.status === 'error'
      ) {
        return false;
      }
      const key = `${message.id}:${message.imagePath}`;
      if (processedCodexImageMessageKeysRef.current.has(key)) {
        return false;
      }
      processedCodexImageMessageKeysRef.current.add(key);
      return true;
    });

    if (!pendingMessages.length) {
      return undefined;
    }

    let cancelled = false;
    const projectId = currentProjectId;
    void (async () => {
      const createdNodeIds: string[] = [];
      for (const message of pendingMessages) {
        if (cancelled) {
          return;
        }
        try {
          const node = await createCodexSidebarImageNodeFromMessage(projectId, message);
          if (node) {
            createdNodeIds.push(node.id);
          }
        } catch (error) {
          const title = codexSidebarImageTitle(message);
          const detail = error instanceof Error ? error.message : 'Could not load the Codex generated image.';
          updateCodexMessage(projectId, message.id, {
            content: `${title}\nFailed to add image to canvas automatically: ${detail}`,
            status: 'error',
          });
          pushToast({ tone: 'error', title: 'Failed to add Codex image to canvas', detail });
        }
      }
      if (!cancelled && createdNodeIds.length) {
        selectCanvasNodes(createdNodeIds);
        pushToast({
          tone: 'success',
          title: createdNodeIds.length === 1 ? 'Codex image added to canvas' : `${createdNodeIds.length} Codex images added to canvas`,
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    codexMessages,
    createCodexSidebarImageNodeFromMessage,
    currentProjectId,
    pushToast,
    selectCanvasNodes,
    updateCodexMessage,
  ]);

  return {
    codexAspectRatioDialog,
    resolveCodexAspectRatioChoice,
    createCodexImageWorkflow,
    stitchCodexImageWorkflow,
  };
}
