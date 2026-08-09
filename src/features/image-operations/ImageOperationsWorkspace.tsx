import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { WorkspaceNavigationCallbacks } from '../../app/WorkspaceRoutes';
import { runCanvasNode } from '../../canvas/execution/canvasRunner';
import { createDefaultImageSkillConfig } from '../../canvas/imageSkills/imageSkillRegistry';
import { imageDownloadName } from '../../canvas/runtime/canvasImageFileAssets';
import { ImageSkillWorkbench } from '../../components/canvas/image-skill/ImageSkillWorkbench';
import { CanvasAssetPreview } from '../../components/canvas/nodes/image-preview/CanvasAssetPreview';
import { ToastViewport } from '../../components/ToastViewport';
import { PromptDiagnosticWorkspace } from './PromptDiagnosticWorkspace';
import { ImageSkillReferenceADemo } from './ImageSkillReferenceADemo';
import { useToastStore } from '../../store/toastStore';
import { createDefaultGenerationConfig } from '../../store/workflow/workflowDefaults';
import { useWorkflowStore } from '../../store/workflowStore';
import type { CanvasGenerationHistoryItem, CanvasNodeData } from '../../types';
import { getImageAsset } from '../../utils/assetRepository';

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

function isImageOperationsNode(node: CanvasNodeData) {
  return node.generationConfig?.mode === 'image' && Boolean(node.generationConfig.imageSkill);
}

export function ImageOperationsWorkspace({
  projectId,
  projectName,
  navigation,
  onOpenAccount,
}: ImageOperationsWorkspaceProps) {
  const currentProjectId = useWorkflowStore((state) => state.currentProjectId);
  const canvasNodes = useWorkflowStore((state) => state.canvasNodes);
  const imageProviders = useWorkflowStore((state) => state.imageProviders);
  const activeImageProviderId = useWorkflowStore((state) => state.activeImageProviderId);
  const loadProject = useWorkflowStore((state) => state.loadProject);
  const addCanvasNode = useWorkflowStore((state) => state.addCanvasNode);
  const selectCanvasNodes = useWorkflowStore((state) => state.selectCanvasNodes);
  const updateCanvasNode = useWorkflowStore((state) => state.updateCanvasNode);
  const pushToast = useToastStore((state) => state.pushToast);
  const initializedProjectRef = useRef<string | undefined>(undefined);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget>();
  const [operationMode, setOperationMode] = useState<'image' | 'prompt-diagnosis'>('image');
  const [diagnosticSeedPrompt, setDiagnosticSeedPrompt] = useState('');
  const demoOptions = useMemo(() => {
    if (typeof window === 'undefined') return { referenceA: false, visualQA: false };
    const params = new URLSearchParams(window.location.search);
    return {
      referenceA: params.get('imageSkillDemo') === 'reference-a',
      visualQA: params.get('imageSkillQA') === '1',
    };
  }, []);

  const operationsNode = useMemo(() => (
    canvasNodes.find(isImageOperationsNode)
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
    if (demoOptions.referenceA) return;
    if (currentProjectId !== projectId || operationsNode || initializedProjectRef.current === projectId) {
      return;
    }
    initializedProjectRef.current = projectId;
    const provider = imageProviders.find((item) => item.id === activeImageProviderId);
    const generationConfig = createDefaultGenerationConfig(activeImageProviderId);
    addCanvasNode('model-call', { x: 120, y: 120 }, {
      title: '运营生图任务',
      size: { width: 620, height: 430 },
      prompt: '',
      generationConfig: {
        ...generationConfig,
        model: provider?.model ?? generationConfig.model,
        imageSkill: createDefaultImageSkillConfig(),
      },
    });
  }, [
    activeImageProviderId,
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
    selectCanvasNodes([]);
    navigation.onOpenCanvas();
  }

  function openImageSkill(skillId?: string, prompt?: string) {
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
          onOpenApiSettings={navigation.onOpenSettings}
          onPatchNode={updateCanvasNode}
          onApplyPrompt={applyDiagnosticPrompt}
        />
        <ToastViewport />
      </main>
    );
  }

  return (
    <main className="image-ops-page image-ops-page--with-workspace-rail">
      <ImageSkillWorkbench
        node={operationsNode}
        imageProviders={imageProviders}
        referenceAssetIds={[]}
        onClose={returnToCanvas}
        closeLabel="返回无限画布"
        onOpenWorkspace={navigation.onOpenProjects}
        onOpenPromptDiagnostic={openPromptDiagnostic}
        onPatchNode={updateCanvasNode}
        onRunNode={(nodeId) => runCanvasNode(nodeId)}
        onSetHistoryOutput={(item) => {
          updateCanvasNode(operationsNode.id, { outputAssetIds: [item.assetId] });
          pushToast({ tone: 'success', title: '已设为当前输出' });
        }}
        onCreateNodeFromHistory={addHistoryImageToCanvas}
        onCreateBranchFromHistory={createHistoryBranch}
        onDownloadImage={(assetId, title) => { void downloadImage(assetId, title); }}
        onOpenImagePreview={(assetId, title) => setPreviewTarget({ assetId, title })}
        onOpenApiSettings={navigation.onOpenSettings}
        onOpenAccount={onOpenAccount}
      />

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
