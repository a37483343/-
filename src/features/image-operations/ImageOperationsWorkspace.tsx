import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { WorkspaceNavigationCallbacks } from '../../app/WorkspaceRoutes';
import { runCanvasNode } from '../../canvas/execution/canvasRunner';
import { createDefaultImageSkillConfig } from '../../canvas/imageSkills/imageSkillRegistry';
import { imageDownloadName } from '../../canvas/runtime/canvasImageFileAssets';
import { ImageSkillWorkbench } from '../../components/canvas/image-skill/ImageSkillWorkbench';
import { CanvasAssetPreview } from '../../components/canvas/nodes/image-preview/CanvasAssetPreview';
import { ToastViewport } from '../../components/ToastViewport';
import { PromptDiagnosticWorkspace } from './PromptDiagnosticWorkspace';
import { ImageSkillReferenceADemo } from './ImageSkillReferenceADemo';
import { refreshManagedAiCatalog } from '../business/managedAiCatalog';
import {
  IMAGE_OPERATIONS_WORKSPACE_ROLE,
  imageOperationsManagedImageProviders,
  resolveImageOperationsNode,
} from './imageOperationsNode';
import {
  applyImageOperationsEditPatch,
  createImageOperationsEditNode,
} from './imageOperationsImageEdit';
import { useToastStore } from '../../store/toastStore';
import { createDefaultGenerationConfig } from '../../store/workflow/workflowDefaults';
import { subscribeWorkflowPersistenceStatus } from '../../store/workflow/workflowPersistence';
import { useWorkflowStore } from '../../store/workflowStore';
import type { CanvasGenerationHistoryItem, CanvasNodeData } from '../../types';
import { getImageAsset } from '../../utils/assetRepository';
import {
  appendImageOperationsHistory,
  mergeImageOperationsHistory,
  readImageOperationsHistory,
  replaceImageOperationsHistory,
} from '../../utils/imageOperationsHistoryStorage';

interface ImageOperationsWorkspaceProps {
  projectId: string;
  projectName?: string;
  navigation: WorkspaceNavigationCallbacks;
  onOpenAccount: () => void;
}

interface PreviewTarget {
  assetId: string;
  title: string;
}

interface ImageEditSession {
  sourceItem: CanvasGenerationHistoryItem;
  node: CanvasNodeData;
}

const LazyImageEditWorkspace = lazy(() => (
  import('../../components/canvas/image-edit/ImageEditWorkspace').then((module) => ({
    default: module.ImageEditWorkspace,
  }))
));

export function ImageOperationsWorkspace({
  projectId,
  projectName,
  navigation,
  onOpenAccount,
}: ImageOperationsWorkspaceProps) {
  const currentProjectId = useWorkflowStore((state) => state.currentProjectId);
  const currentCanvasId = useWorkflowStore((state) => state.currentCanvasId);
  const canvasNodes = useWorkflowStore((state) => state.canvasNodes);
  const imageProviders = useWorkflowStore((state) => state.imageProviders);
  const loadProject = useWorkflowStore((state) => state.loadProject);
  const addCanvasNode = useWorkflowStore((state) => state.addCanvasNode);
  const selectCanvasNodes = useWorkflowStore((state) => state.selectCanvasNodes);
  const updateCanvasNode = useWorkflowStore((state) => state.updateCanvasNode);
  const persistCanvasState = useWorkflowStore((state) => state.persistCanvasState);
  const pushToast = useToastStore((state) => state.pushToast);
  const initializedProjectRef = useRef<string | undefined>(undefined);
  const persistenceErrorNoticeRef = useRef<string | undefined>(undefined);
  const imageEditSessionRef = useRef<ImageEditSession | undefined>(undefined);
  const [historyArchiveReadyKey, setHistoryArchiveReadyKey] = useState<string>();
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget>();
  const [imageEditSession, setImageEditSession] = useState<ImageEditSession>();
  const [operationMode, setOperationMode] = useState<'image' | 'prompt-diagnosis'>('image');
  const [diagnosticSeedPrompt, setDiagnosticSeedPrompt] = useState('');
  // Keep the managed provider visible while its connection is being checked.
  // Availability is a runtime state and must not erase the backend route name.
  const managedImageProviders = useMemo(
    () => imageOperationsManagedImageProviders(imageProviders),
    [imageProviders],
  );
  const managedImageProvider = managedImageProviders[0];
  const demoOptions = useMemo(() => {
    if (typeof window === 'undefined') return { referenceA: false, visualQA: false };
    const params = new URLSearchParams(window.location.search);
    return {
      referenceA: params.get('imageSkillDemo') === 'reference-a',
      visualQA: params.get('imageSkillQA') === '1',
    };
  }, []);

  const operationsNode = useMemo(() => (
    resolveImageOperationsNode(canvasNodes)
  ), [canvasNodes]);
  const previewItems = useMemo(() => {
    const planOrder = new Map(
      (operationsNode?.generationConfig?.imageSkill?.promptVariants ?? []).map((variant, index) => [variant.id, index]),
    );
    return (operationsNode?.generationHistory ?? [])
      .filter((item) => item.status === 'success' && Boolean(item.assetId))
      .slice()
      .sort((left, right) => (
        (planOrder.get(left.promptVariantId ?? '') ?? Number.MAX_SAFE_INTEGER)
        - (planOrder.get(right.promptVariantId ?? '') ?? Number.MAX_SAFE_INTEGER)
      ));
  }, [operationsNode?.generationConfig?.imageSkill?.promptVariants, operationsNode?.generationHistory]);
  const previewIndex = previewTarget
    ? previewItems.findIndex((item) => item.assetId === previewTarget.assetId)
    : -1;
  function movePreview(direction: -1 | 1) {
    if (previewIndex < 0) return;
    const nextItem = previewItems[previewIndex + direction];
    if (!nextItem) return;
    setPreviewTarget({ assetId: nextItem.assetId, title: nextItem.prompt || nextItem.model });
  }

  useEffect(() => {
    if (demoOptions.referenceA) return;
    if (currentProjectId !== projectId) {
      loadProject(projectId);
    }
  }, [currentProjectId, demoOptions.referenceA, loadProject, projectId]);

  useEffect(() => {
    if (demoOptions.referenceA || currentProjectId !== projectId) return;
    void refreshManagedAiCatalog();
  }, [currentProjectId, demoOptions.referenceA, projectId]);

  useEffect(() => subscribeWorkflowPersistenceStatus((status) => {
    if (status.phase !== 'error' || status.projectId !== projectId) return;
    const noticeKey = `${status.projectId}:${status.updatedAt}:${status.error}`;
    if (persistenceErrorNoticeRef.current === noticeKey) return;
    persistenceErrorNoticeRef.current = noticeKey;
    pushToast({
      tone: 'error',
      title: '项目保存失败',
      detail: '生成结果仍在当前页面中，请不要刷新或关闭页面。请清理浏览器存储空间后重试。',
    });
  }), [projectId, pushToast]);

  useEffect(() => {
    if (currentProjectId !== projectId || !operationsNode) return;
    if (operationsNode.workspaceRole === IMAGE_OPERATIONS_WORKSPACE_ROLE) return;
    updateCanvasNode(operationsNode.id, {
      workspaceRole: IMAGE_OPERATIONS_WORKSPACE_ROLE,
    }, { undo: false });
  }, [currentProjectId, operationsNode, projectId, updateCanvasNode]);

  useEffect(() => {
    if (currentProjectId !== projectId || !operationsNode?.generationConfig || !managedImageProvider) return;
    const currentConfig = operationsNode.generationConfig;
    const nextModel = managedImageProvider.modelList.includes(currentConfig.model)
      ? currentConfig.model
      : managedImageProvider.model;
    if (currentConfig.providerId === managedImageProvider.id && currentConfig.model === nextModel) return;
    updateCanvasNode(operationsNode.id, {
      generationConfig: {
        ...currentConfig,
        providerId: managedImageProvider.id,
        model: nextModel,
      },
    }, { undo: false });
  }, [currentProjectId, managedImageProvider, operationsNode, projectId, updateCanvasNode]);

  useEffect(() => {
    if (demoOptions.referenceA || currentProjectId !== projectId || !operationsNode) return;
    const recoveryKey = `${projectId}:${currentCanvasId ?? 'canvas-main'}:${operationsNode.id}`;
    let cancelled = false;
    setHistoryArchiveReadyKey((current) => current === recoveryKey ? current : undefined);

    void (async () => {
      const archived = await readImageOperationsHistory(projectId);
      const availableArchived = (await Promise.all(archived.map(async (item) => (
        await getImageAsset(item.assetId) ? item : undefined
      )))).filter((item): item is CanvasGenerationHistoryItem => Boolean(item));
      if (cancelled) return;

      const latestNode = useWorkflowStore.getState().canvasNodes.find((node) => node.id === operationsNode.id);
      if (!latestNode) return;
      const currentHistory = latestNode.generationHistory ?? [];
      const mergedHistory = mergeImageOperationsHistory(currentHistory, availableArchived);
      const recoveredCount = mergedHistory.length - currentHistory.length;
      if (recoveredCount > 0) {
        updateCanvasNode(operationsNode.id, {
          generationHistory: mergedHistory,
          outputAssetIds: Array.from(new Set([
            ...(latestNode.outputAssetIds ?? []),
            ...mergedHistory.filter((item) => item.status === 'success').map((item) => item.assetId),
          ])),
        }, { undo: false });
        useWorkflowStore.getState().persistCanvasState();
        pushToast({
          tone: 'success',
          title: '已恢复运营生成记录',
          detail: `从本地资产历史恢复了 ${recoveredCount} 张图片。`,
        });
      }
      await replaceImageOperationsHistory(projectId, mergedHistory);
      if (!cancelled) setHistoryArchiveReadyKey(recoveryKey);
    })().catch((error) => {
      console.error('Unable to recover image operations history', error);
      if (!cancelled) setHistoryArchiveReadyKey(recoveryKey);
    });

    return () => {
      cancelled = true;
    };
  }, [
    currentCanvasId,
    currentProjectId,
    demoOptions.referenceA,
    operationsNode?.id,
    projectId,
    pushToast,
    updateCanvasNode,
  ]);

  useEffect(() => {
    if (!operationsNode || currentProjectId !== projectId) return;
    const recoveryKey = `${projectId}:${currentCanvasId ?? 'canvas-main'}:${operationsNode.id}`;
    if (historyArchiveReadyKey !== recoveryKey) return;
    void replaceImageOperationsHistory(projectId, operationsNode.generationHistory ?? []).catch((error) => {
      console.error('Unable to update image operations history archive', error);
    });
  }, [
    currentCanvasId,
    currentProjectId,
    historyArchiveReadyKey,
    operationsNode?.generationHistory,
    operationsNode?.id,
    projectId,
  ]);

  useEffect(() => {
    if (demoOptions.referenceA) return;
    if (currentProjectId !== projectId || operationsNode || initializedProjectRef.current === projectId) {
      return;
    }
    initializedProjectRef.current = projectId;
    const provider = imageProviders.find((item) => item.id === 'platform-managed-image');
    const generationConfig = createDefaultGenerationConfig('platform-managed-image');
    addCanvasNode('model-call', { x: 120, y: 120 }, {
      title: '运营生图任务',
      size: { width: 620, height: 430 },
      prompt: '',
      generationConfig: {
        ...generationConfig,
        model: provider?.model ?? generationConfig.model,
        imageSkill: createDefaultImageSkillConfig(),
      },
      workspaceRole: IMAGE_OPERATIONS_WORKSPACE_ROLE,
    });
  }, [
    addCanvasNode,
    currentProjectId,
    demoOptions.referenceA,
    imageProviders,
    operationsNode,
    projectId,
  ]);

  function addHistoryImageToCanvas(item: CanvasGenerationHistoryItem) {
    if (!operationsNode) return;
    addCanvasNode('image', {
      x: operationsNode.position.x + operationsNode.size.width + 96,
      y: operationsNode.position.y,
    }, {
      title: `${operationsNode.title} 结果`,
      prompt: item.prompt,
      assetId: item.assetId,
      outputAssetIds: [item.assetId],
      displayAspectRatio: item.aspectRatio,
      status: 'success',
    });
    pushToast({ tone: 'success', title: '结果已加入无限画布' });
  }

  function createHistoryBranch(item: CanvasGenerationHistoryItem) {
    if (!operationsNode?.generationConfig) return;
    addCanvasNode('model-call', {
      x: operationsNode.position.x + operationsNode.size.width + 96,
      y: operationsNode.position.y + 84,
    }, {
      title: `${operationsNode.title} 变体`,
      prompt: item.prompt || operationsNode.prompt,
      size: { ...operationsNode.size },
      referencedAssetIds: [item.assetId],
      outputAssetIds: [],
      generationConfig: {
        ...operationsNode.generationConfig,
        mode: 'image',
        referenceAssetOrder: [item.assetId],
      },
      status: 'idle',
      error: undefined,
    });
    pushToast({ tone: 'success', title: '变体任务已加入无限画布' });
  }

  async function downloadImage(assetId: string, title: string) {
    try {
      const asset = await getImageAsset(assetId);
      if (!asset) throw new Error('图片资产不存在或已被清理。');
      const link = document.createElement('a');
      link.href = asset.dataUrl;
      link.download = imageDownloadName(asset, title);
      link.click();
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '下载失败',
        detail: error instanceof Error ? error.message : '无法读取本地图片资产。',
      });
    }
  }

  function returnToCanvas() {
    closeImageEdit();
    selectCanvasNodes([]);
    navigation.onOpenCanvas();
  }

  function closeImageEdit() {
    imageEditSessionRef.current = undefined;
    setImageEditSession(undefined);
  }

  function openImageEdit(item: CanvasGenerationHistoryItem) {
    if (!operationsNode) return;
    const session = {
      sourceItem: item,
      node: createImageOperationsEditNode(operationsNode, item),
    };
    setPreviewTarget(undefined);
    imageEditSessionRef.current = session;
    setImageEditSession(session);
  }

  const patchImageEditNode = useCallback((
    _nodeId: string,
    patch: Partial<CanvasNodeData>,
    options?: { persist?: boolean; undo?: boolean },
  ) => {
    const session = imageEditSessionRef.current;
    if (!session) return;
    const latestOperationsNode = resolveImageOperationsNode(useWorkflowStore.getState().canvasNodes);
    if (!latestOperationsNode) return;
    const { nextEditorNode, persistedPatch } = applyImageOperationsEditPatch({
      editorNode: session.node,
      operationsNode: latestOperationsNode,
      sourceItem: session.sourceItem,
      patch,
    });
    const nextSession = { ...session, node: nextEditorNode };
    imageEditSessionRef.current = nextSession;
    setImageEditSession(nextSession);
    if (Object.keys(persistedPatch).length) {
      updateCanvasNode(latestOperationsNode.id, persistedPatch, options);
    }
    if (persistedPatch.generationHistory) {
      const previousHistoryIds = new Set((latestOperationsNode.generationHistory ?? []).map((item) => item.id));
      const addedHistory = persistedPatch.generationHistory.filter((item) => !previousHistoryIds.has(item.id));
      if (addedHistory.length) {
        void appendImageOperationsHistory(projectId, addedHistory).catch((error) => {
          pushToast({
            tone: 'error',
            title: '编辑结果归档失败',
            detail: error instanceof Error ? error.message : '编辑结果已保留在当前项目，请稍后重试。',
          });
        });
      }
    }
  }, [projectId, pushToast, updateCanvasNode]);

  function openImageSkill(skillId?: string, prompt?: string) {
    closeImageEdit();
    setOperationMode('image');
    setDiagnosticSeedPrompt('');
    if (!operationsNode || !skillId) return;
    const currentConfig = operationsNode.generationConfig;
    const currentSkill = currentConfig?.imageSkill;
    if (!currentConfig || !currentSkill) return;
    const nextSkill = createDefaultImageSkillConfig(skillId, prompt ?? currentSkill.brief);
    const latestResultAssetId = operationsNode.generationHistory?.find((item) => item.status === 'success' && item.assetId)?.assetId;
    const referenceSlots = skillId === 'conversation-edit' && latestResultAssetId
      ? { ...currentSkill.referenceSlots, product: latestResultAssetId }
      : currentSkill.referenceSlots;
    updateCanvasNode(operationsNode.id, {
      prompt: prompt ?? operationsNode.prompt,
      ...(skillId === 'conversation-edit' && latestResultAssetId
        ? { referencedAssetIds: Array.from(new Set([...(operationsNode.referencedAssetIds ?? []), latestResultAssetId])) }
        : {}),
      generationConfig: {
        ...currentConfig,
        imageSkill: {
          ...nextSkill,
          referenceSlots,
          quickRequirements: currentSkill.quickRequirements,
        },
      },
    });
  }

  function openPromptDiagnostic(seedPrompt?: string) {
    closeImageEdit();
    setDiagnosticSeedPrompt(
      seedPrompt?.trim()
        || operationsNode?.prompt?.trim()
        || operationsNode?.generationConfig?.imageSkill?.brief?.trim()
        || '',
    );
    setOperationMode('prompt-diagnosis');
  }

  function applyDiagnosticPrompt(prompt: string, skillId: string) {
    if (!operationsNode?.generationConfig) return;
    const imageSkill = operationsNode.generationConfig.imageSkill;
    updateCanvasNode(operationsNode.id, {
      prompt,
      textOutput: prompt,
      generationConfig: imageSkill
        ? {
            ...operationsNode.generationConfig,
            imageSkill: { ...imageSkill, brief: prompt },
          }
        : operationsNode.generationConfig,
    });
    pushToast({ tone: 'success', title: '优化 Prompt 已应用', detail: `下一步任务：${skillId}` });
  }

  if (demoOptions.referenceA) {
    return (
      <main className="image-ops-page">
        <ImageSkillReferenceADemo
          qaMode={demoOptions.visualQA}
          onClose={returnToCanvas}
          onOpenWorkspace={navigation.onOpenProjects}
        />
        <ToastViewport />
      </main>
    );
  }

  if (!operationsNode) {
    return (
      <main className="image-ops-page-loading" aria-busy="true">
        <span />
        <strong>正在准备运营生图工作台</strong>
        <small>{projectName ?? '当前项目'}</small>
      </main>
    );
  }

  if (operationMode === 'prompt-diagnosis') {
    return (
      <main className="image-ops-page">
        <PromptDiagnosticWorkspace
          node={operationsNode}
          projectName={projectName}
          initialPrompt={diagnosticSeedPrompt}
          onOpenImageSkill={openImageSkill}
          onOpenWorkspace={navigation.onOpenProjects}
          onOpenCanvas={returnToCanvas}
          onPatchNode={updateCanvasNode}
          onApplyPrompt={applyDiagnosticPrompt}
        />
        <ToastViewport />
      </main>
    );
  }

  const currentHistoryArchiveKey = [projectId, currentCanvasId ?? 'canvas-main', operationsNode.id].join(':');

  return (
    <main
      className="image-ops-page image-ops-page--with-workspace-rail"
      data-image-operations-project-id={projectId}
    >
      <ImageSkillWorkbench
        key={`${projectId}:${operationsNode.id}`}
        node={operationsNode}
        imageProviders={managedImageProviders}
        referenceAssetIds={[]}
        onClose={returnToCanvas}
        closeLabel="返回无限画布"
        onOpenWorkspace={navigation.onOpenProjects}
        onOpenVideoOperations={navigation.onOpenOperationsVideo}
        onOpenPromptDiagnostic={openPromptDiagnostic}
        onPatchNode={updateCanvasNode}
        onPersistState={persistCanvasState}
        historyRecoveryReady={historyArchiveReadyKey === currentHistoryArchiveKey}
        onArchiveHistory={(history) => appendImageOperationsHistory(projectId, history)}
        onReplaceHistoryArchive={(history) => replaceImageOperationsHistory(projectId, history)}
        onRunNode={(nodeId) => runCanvasNode(nodeId, 'operations')}
        onSetHistoryOutput={(item) => {
          updateCanvasNode(operationsNode.id, { outputAssetIds: [item.assetId] });
          pushToast({ tone: 'success', title: '已设为当前输出' });
        }}
        onCreateNodeFromHistory={addHistoryImageToCanvas}
        onCreateBranchFromHistory={createHistoryBranch}
        onOpenImageEdit={openImageEdit}
        onDownloadImage={(assetId, title) => { void downloadImage(assetId, title); }}
        onOpenImagePreview={(assetId, title) => setPreviewTarget({ assetId, title })}
        onOpenAccount={onOpenAccount}
      />

      {imageEditSession ? (
        <Suspense fallback={(
          <div className="image-edit-workspace" role="status" aria-busy="true">
            <div className="image-ops-page-loading">
              <span />
              <strong>正在打开图片编辑器</strong>
              <small>{imageEditSession.sourceItem.promptVariantTitle ?? projectName ?? '当前图片'}</small>
            </div>
          </div>
        )}>
          <LazyImageEditWorkspace
            key={imageEditSession.sourceItem.id}
            node={imageEditSession.node}
            imageProviders={managedImageProviders}
            activeImageProviderId={managedImageProvider?.id}
            onClose={closeImageEdit}
            onPatchNode={patchImageEditNode}
          />
        </Suspense>
      ) : null}

      {previewTarget ? (
        <div className="image-ops-preview-backdrop" role="presentation" onPointerDown={() => setPreviewTarget(undefined)}>
          <section
            className="image-ops-preview-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={previewTarget.title}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <header className="image-ops-preview-dialog__toolbar">
              <div>
                <strong>{previewIndex >= 0 ? '\u7b2c ' + (previewIndex + 1) + ' \u5f20' : '\u56fe\u7247\u9884\u89c8'}</strong>
                {previewIndex >= 0 ? <span>{previewIndex + 1} / {previewItems.length}</span> : null}
              </div>
              {previewIndex >= 0 ? (
                <div>
                  <button type="button" title="\u4e0a\u4e00\u5f20" aria-label="\u4e0a\u4e00\u5f20" disabled={previewIndex === 0} onClick={() => movePreview(-1)}>
                    <ChevronLeft size={18} />
                  </button>
                  <button type="button" title="\u4e0b\u4e00\u5f20" aria-label="\u4e0b\u4e00\u5f20" disabled={previewIndex === previewItems.length - 1} onClick={() => movePreview(1)}>
                    <ChevronRight size={18} />
                  </button>
                </div>
              ) : null}
            </header>
            <button type="button" title="关闭预览" aria-label="关闭预览" onClick={() => setPreviewTarget(undefined)}>
              <X size={18} />
            </button>
            <CanvasAssetPreview assetId={previewTarget.assetId} alt={previewTarget.title} renderMode="full" />
          </section>
        </div>
      ) : null}
      <ToastViewport />
    </main>
  );
}
