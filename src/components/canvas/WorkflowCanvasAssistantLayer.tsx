import { memo, Suspense, lazy } from 'react';
import type { AssistantImageAttachment } from '../../assistant/assistantTypes';
import type { CodexImageStitchResult, CodexImageWorkflowResult } from '../../canvas/codexImageWorkflow';
import type { ImageGenerationSize, ProviderConfig } from '../../services/llm';
import type {
  CanvasEdgeData,
  CanvasGenerationConfig,
  CanvasNodeData,
  CanvasPoint,
  ImageProviderConfig,
} from '../../types';
import type { ImageAssetRecord } from '../../utils/assetRepository';
import { AIAssistantSidebar } from '../AIAssistantSidebar';

const LazyKnowledgeBasePanel = lazy(() => (
  import('../KnowledgeBasePanel').then((module) => ({ default: module.KnowledgeBasePanel }))
));

const EMPTY_ASSISTANT_NODES: CanvasNodeData[] = [];

interface MetaInstructionWriteOptions {
  run?: boolean;
  imageProviderId?: string;
  imageModel?: string;
  imageAspectRatio?: CanvasGenerationConfig['aspectRatio'];
  imageSize?: ImageGenerationSize;
  branchCount?: number;
  imageConcurrency?: number;
}

interface WorkflowCanvasAssistantLayerProps {
  projectId: string | null | undefined;
  knowledgePanelOpen: boolean;
  knowledgeNodeCount: number;
  getKnowledgeCanvasSnapshot: () => { nodes: CanvasNodeData[]; edges: CanvasEdgeData[] };
  selectedNode?: CanvasNodeData;
  knowledgePanelInitialPosition: CanvasPoint;
  onCloseKnowledgePanel: () => void;
  aiAssistantCollapsed: boolean;
  selectedNodes: CanvasNodeData[];
  selectedCount: number;
  activeTextProvider?: ProviderConfig;
  imageProviders: ImageProviderConfig[];
  selectedNodeContextText: string;
  selectedNodeContextImages: AssistantImageAttachment[];
  codexGeneratedImageAssetIds: string[];
  onCreateImageNodeFromAsset: (asset: ImageAssetRecord, screenPoint?: CanvasPoint) => void | Promise<void>;
  onAppendPromptToSelectedNodes: (instruction: string) => number | void;
  onCreateCodexImageWorkflow?: (content: string) => Promise<CodexImageWorkflowResult>;
  onStitchCodexImageWorkflow?: (imageAssetIds: string[]) => Promise<CodexImageStitchResult>;
  onWriteMetaInstructionNode: (
    instruction: string,
    options?: MetaInstructionWriteOptions,
  ) => { ok: boolean; message: string } | Promise<{ ok: boolean; message: string }>;
  onAssistantCollapsedChange: (collapsed: boolean) => void;
}

export const WorkflowCanvasAssistantLayer = memo(function WorkflowCanvasAssistantLayer({
  projectId,
  knowledgePanelOpen,
  knowledgeNodeCount,
  getKnowledgeCanvasSnapshot,
  selectedNode,
  knowledgePanelInitialPosition,
  onCloseKnowledgePanel,
  aiAssistantCollapsed,
  selectedNodes,
  selectedCount,
  activeTextProvider,
  imageProviders,
  selectedNodeContextText,
  selectedNodeContextImages,
  codexGeneratedImageAssetIds,
  onCreateImageNodeFromAsset,
  onAppendPromptToSelectedNodes,
  onCreateCodexImageWorkflow,
  onStitchCodexImageWorkflow,
  onWriteMetaInstructionNode,
  onAssistantCollapsedChange,
}: WorkflowCanvasAssistantLayerProps) {
  return (
    <>
      {knowledgePanelOpen ? (
        <Suspense fallback={null}>
          <LazyKnowledgeBasePanel
            projectId={projectId ?? undefined}
            nodeCount={knowledgeNodeCount}
            getCanvasSnapshot={getKnowledgeCanvasSnapshot}
            selectedNode={selectedNode}
            initialPosition={knowledgePanelInitialPosition}
            onClose={onCloseKnowledgePanel}
          />
        </Suspense>
      ) : null}

      <AIAssistantSidebar
        projectId={projectId ?? 'default'}
        collapsed={aiAssistantCollapsed}
        selectedNodes={aiAssistantCollapsed ? EMPTY_ASSISTANT_NODES : selectedNodes}
        selectedCount={selectedCount}
        activeTextProvider={activeTextProvider}
        imageProviders={imageProviders}
        selectedNodeContextText={selectedNodeContextText}
        selectedNodeContextImages={selectedNodeContextImages}
        codexGeneratedImageAssetIds={codexGeneratedImageAssetIds}
        onCreateImageNodeFromAsset={onCreateImageNodeFromAsset}
        onAppendPromptToSelectedNodes={onAppendPromptToSelectedNodes}
        onCreateCodexImageWorkflow={onCreateCodexImageWorkflow}
        onStitchCodexImageWorkflow={onStitchCodexImageWorkflow}
        onWriteMetaInstructionNode={onWriteMetaInstructionNode}
        onCollapsedChange={onAssistantCollapsedChange}
      />
    </>
  );
});
